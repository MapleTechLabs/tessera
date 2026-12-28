/**
 * The native host: a DOM-less, Effect-native `Renderer.Host` for a Tessera vocabulary that keeps
 * plain nodes and sends each flush to Swift as one wire batch (`wire.ts`).
 *
 * Composed via `NativeTransport`, `NativeCapabilities`, and `CommandTimeout` services, with full
 * `Scope` lifecycle cleanup, typed `HostCommandError`s, Effect `Metric`s, and `Effect.fn` spans.
 */
import { Renderer, type View } from "@effect/ui"
import { Context, Duration, Effect, Layer, Metric, Queue, Result, Schema } from "effect"
import * as Tessera from "../vocabulary/Tessera.ts"
import { getStyleTokenOwners, isStyle } from "../style/style.ts"
import {
	getThemeData,
	isTheme,
	rootToWireTheme,
	serializeStyleForWire,
	themeToWireTheme,
	type ThemeData,
	type WireTheme,
} from "../style/theme.ts"
import type { TokenSystemData } from "../style/tokens.ts"
import {
	NativeCapabilities,
	type NativeCapabilitiesOptions,
	nativeCapabilitiesLayer,
} from "./capabilities.ts"
import * as Revisions from "./revisions.ts"
import { Tree } from "./tree.ts"
import {
	type Batch,
	type CommandName,
	decodeInboundResult,
	type Inbound,
	type Json,
	type Op,
	parseJson,
	WIRE_VERSION,
	WireError,
} from "./wire.ts"

export {
	ExtensionLinkError,
	type ExtensionLinkIssue,
	linkExtensions,
	linkExtensionsResult,
	NativeCapabilities,
	type NativeCapabilitiesConfig,
	type NativeCapabilitiesOptions,
	nativeCapabilitiesLayer,
} from "./capabilities.ts"

export const nativeBatchesTotal = Metric.counter("tessera_native_batches_total", {
	description: "Total wire batches flushed to the native transport",
})
export const nativeResyncsTotal = Metric.counter("tessera_native_resyncs_total", {
	description: "Total full-tree resync batches sent to the native transport",
})
export const nativeInvalidEventsTotal = Metric.counter("tessera_native_invalid_events_total", {
	description: "Inbound native event payloads rejected by schema validation",
})

type Handlers = Readonly<Record<string, View.Handler<unknown, any>>>

export interface NativeNode extends Tessera.HostNode {
	readonly id: number
	readonly tag: string
	readonly children: Array<NativeNode>
	parent: NativeNode | undefined
	text: string
	/** Each prop as last sent: its JSON value, and that value's canonical JSON for dedupe. */
	readonly sent: Map<string, { readonly json: string; readonly value: Json }>
	events: { readonly handlers: Handlers; readonly dispatch: Renderer.Dispatch } | undefined
	/** False once freed: its id is never reused, so a late event or command on it is dropped. */
	live: boolean
	/** Its parent in Swift's tree as last sent; undefined while detached or never inserted. */
	wireParent: NativeNode | undefined
}

/** Outbound transport for native wire batches. */
export class NativeTransport extends Context.Service<
	NativeTransport,
	{
		readonly send: (batch: Batch) => Effect.Effect<void>
		/**
		 * Runs something a moment later. With it, all that changes until then goes out as one batch, so what is only
		 * there for that moment is never drawn. Without it, each commit is sent as it is made.
		 */
		readonly later?: ((run: () => void) => void) | undefined
	}
>()("@mapletechlabs/tessera/NativeTransport") {
	static make = (
		send: (batch: Batch) => void | Effect.Effect<void>,
		{ later }: { readonly later?: ((run: () => void) => void) | undefined } = {},
	): Layer.Layer<NativeTransport> =>
		Layer.succeed(NativeTransport, {
			later,
			send: (batch) => {
				const result = send(batch)
				return Effect.isEffect(result) ? result : Effect.void
			},
		})

	static fromQueue = (queue: Queue.Queue<Batch>): Layer.Layer<NativeTransport> =>
		Layer.succeed(NativeTransport, {
			send: (batch) => Queue.offer(queue, batch).pipe(Effect.asVoid),
		})
}

export interface NativeHostShape {
	readonly host: Renderer.Host<NativeNode>
	readonly container: NativeNode
	/** Live nodes by id; a removed subtree leaves it at once. */
	readonly nodes: ReadonlyMap<number, NativeNode>
	/** An event from Swift on node `id`: its own handler, else the nearest ancestor's. */
	readonly fire: (id: number, event: string, payload?: Json) => Effect.Effect<boolean>
	/** Inbound bridge hook: one inbound message (`["fire", ...]` or `["reply", ...]`). */
	readonly receive: (json: string) => Effect.Effect<void, WireError>
	/** Many inbound messages in one turn as one JSON array; invalid items are skipped. */
	readonly receiveMany: (json: string) => Effect.Effect<void, WireError>
	/** Force a flush of any pending wire ops immediately. */
	readonly flush: Effect.Effect<void>
	/** Commands sent and not yet answered. */
	readonly pendingCommands: Effect.Effect<number>
}

export interface NativeTestHarnessShape {
	readonly tree: Tree
	readonly takeBatches: Effect.Effect<ReadonlyArray<Batch>>
	readonly peekBatches: Effect.Effect<ReadonlyArray<Batch>>
	readonly flush: Effect.Effect<void>
}

export class NativeTestHarness extends Context.Service<NativeTestHarness, NativeTestHarnessShape>()(
	"@mapletechlabs/tessera/NativeTestHarness",
) {}

/**
 * The JSON `JSON.stringify` would write for `value`, as a value, with object keys sorted: its
 * `JSON.stringify` is the canonical form, so equal values dedupe in any key order.
 */
const toJson = (value: unknown): Json => {
	if (value === null || value === undefined || typeof value === "function" || typeof value === "symbol")
		return null
	if (typeof value === "number") return Number.isFinite(value) ? value : null
	if (typeof value === "string" || typeof value === "boolean") return value
	if (typeof value !== "object") return JSON.stringify(value)
	if ("toJSON" in value && typeof value.toJSON === "function") {
		const json: unknown = value.toJSON()
		return toJson(json)
	}
	if (Array.isArray(value)) return value.map(toJson)
	return Object.fromEntries(
		Object.entries(value)
			.filter(
				([, item]) => item !== undefined && typeof item !== "function" && typeof item !== "symbol",
			)
			.sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
			.map(([key, item]) => [key, toJson(item)]),
	)
}

const decodeRectResult = Schema.decodeUnknownResult(Tessera.RectSchema)
const decodeFocusReceiptResult = Schema.decodeUnknownResult(Tessera.FocusReceiptSchema)
const decodeSelectionReceiptResult = Schema.decodeUnknownResult(Tessera.SelectionReceiptSchema)
const decodeRowReceiptResult = Schema.decodeUnknownResult(Tessera.RowReceiptSchema)

interface PendingCommand {
	readonly name: CommandName
	readonly resolve: (ok: boolean, result: Json) => void
}

export class NativeHost extends Context.Service<NativeHost, NativeHostShape>()(
	"@mapletechlabs/tessera/NativeHost",
) {
	/**
	 * Scoped layer providing `NativeHost`, `Renderer.Renderer`, and `Tessera.Host`.
	 * Reads `NativeTransport` (required), `NativeCapabilities` (optional reference),
	 * and `CommandTimeout` (optional reference).
	 */
	static layer: Layer.Layer<NativeHost | Renderer.Renderer | Tessera.Host, never, NativeTransport> =
		Layer.effectContext(
			Effect.gen(function* () {
				const transport = yield* NativeTransport
				const caps = yield* NativeCapabilities
				const runtimeContext = yield* Effect.context<never>()
				const runSync = Effect.runSyncWith(runtimeContext)
				const definitions = caps.definitions

				let closed = false
				let nextId = 0
				let seq = 0
				let pending: Array<Op> = []
				let scheduled = false
				let requiresReset = false
				const nodes = new Map<number, NativeNode>()
				const extensions = new Map(caps.extensions.map((ext) => [ext.name, ext]))

				const emitBatch = (batch: Batch) => {
					runSync(
						Effect.gen(function* () {
							yield* transport.send(batch)
							yield* Metric.update(nativeBatchesTotal, 1)
							if (batch.reset) yield* Metric.update(nativeResyncsTotal, 1)
						}),
					)
				}

				const node = (tag: string, register = true): NativeNode => {
					const made: NativeNode = {
						id: nextId++,
						tag,
						children: [],
						parent: undefined,
						text: "",
						sent: new Map(),
						events: undefined,
						live: true,
						wireParent: undefined,
					}
					if (register) nodes.set(made.id, made)
					return made
				}

				const removed = new Set<NativeNode>()
				const freeRemoved = () => {
					for (const gone of removed) {
						let covered = false
						for (let at = gone.wireParent; at !== undefined && !covered; at = at.wireParent)
							covered = removed.has(at)
						if (!covered && gone.live) pending.push(["remove", gone.id])
					}
					for (const gone of removed) forget(gone)
					removed.clear()
				}

				const validate = (ops: readonly Op[]) => {
					const validateNode = caps.validateNode
					if (!validateNode) return
					const changed = new Set<NativeNode>()
					for (const op of ops) {
						if (op[0] === "style") continue
						const n = nodes.get(op[0] === "insert" || op[0] === "command" ? op[2] : op[1])
						if (!n) continue
						if (n.tag === "ts:slot" && n.parent) changed.add(n.parent)
						changed.add(n)
					}
					for (const n of changed) {
						const check = validateNode(n)
						if (check !== undefined && Result.isFailure(check)) throw check.failure
					}
				}

				const waiting = new Map<number, PendingCommand>()
				const commandOps = new Map<number, Op>()
				const sentIn = new Map<number, number>()
				const settled = (request: number) => {
					waiting.delete(request)
					commandOps.delete(request)
					sentIn.delete(request)
				}

				const validateOrReject = (ops: readonly Op[]) => {
					try {
						validate(ops)
					} catch (error) {
						pending = []
						for (const op of ops)
							if (op[0] === "command") {
								waiting.get(op[1])?.resolve(false, "unsupported")
								settled(op[1])
							}
						requiresReset = true
						throw error
					}
				}

				const flushSync = () => {
					if (closed) return
					freeRemoved()
					if (pending.length === 0 && !themesDirty) return
					let ops = pending
					if (themesDirty) {
						themesDirty = false
						const all: Record<string, WireTheme> = {}
						for (const [id, t] of sentThemes) all[id] = t
						ops = [["props", container.id, { $themes: toJson(all) }], ...ops]
					}
					if (newStyles.length > 0) ops = [...newStyles, ...ops]
					scheduled = false
					validateOrReject(ops)
					if (requiresReset) {
						resync(seq)
						return
					}
					pending = []
					newStyles = []
					for (const op of ops)
						if (op[0] === "command" && commandOps.has(op[1])) sentIn.set(op[1], seq + 1)
					emitBatch({ v: WIRE_VERSION, seq: ++seq, ops })
				}

				const schedule = () => {
					if (scheduled || closed) return
					scheduled = true
					;(transport.later ?? queueMicrotask)(() => {
						if (!scheduled || closed) return
						scheduled = false
						flushSync()
					})
				}

				const push = (op: Op) => {
					pending.push(op)
					schedule()
				}

				const unlink = (child: NativeNode) => {
					const parent = child.parent
					if (parent === undefined) return
					const index = parent.children.indexOf(child)
					if (index >= 0) parent.children.splice(index, 1)
					child.parent = undefined
				}

				const forget = (gone: NativeNode) => {
					nodes.delete(gone.id)
					gone.live = false
					gone.wireParent = undefined
					gone.events = undefined
					textRevs.delete(gone)
					extArgs.delete(gone)
					extNames.delete(gone)
					for (const child of gone.children) {
						child.parent = undefined
						forget(child)
					}
					gone.children.length = 0
				}

				const container = node("#root")

				// ---------------------------------------------------------------------------
				// props: deduped by canonical JSON, controlled values never back in revision
				// ---------------------------------------------------------------------------

				const controlledByTag = new Map<string, ReadonlySet<string>>()
				const controlledOf = (tag: string): ReadonlySet<string> => {
					let found = controlledByTag.get(tag)
					if (found === undefined) {
						const key = tag.slice(3)
						const definition =
							tag.startsWith("ts:") && Object.hasOwn(definitions, key)
								? definitions[key]
								: undefined
						found = new Set(
							definition
								? Object.entries(definition.props)
										.filter(([, prop]) => prop.kind === "controlled")
										.map(([name]) => name)
								: [],
						)
						controlledByTag.set(tag, found)
					}
					return found
				}

				const textRevs = new Map<NativeNode, Map<string, Revisions.Incoming>>()
				const staleRevision = (target: NativeNode, name: string, value: unknown): boolean => {
					if (!controlledOf(target.tag).has(name)) return false
					const revs = textRevs.get(target) ?? new Map<string, Revisions.Incoming>()
					textRevs.set(target, revs)
					const incoming = Revisions.decode(value)
					if (incoming === undefined) {
						revs.delete(name)
						return false
					}
					const last = revs.get(name)
					if (
						last !== undefined &&
						(incoming.edit < last.edit ||
							(incoming.edit === last.edit && incoming.rev < last.rev))
					)
						return true
					revs.set(name, incoming)
					return false
				}

				const extArgs = new Map<NativeNode, unknown>()
				const extNames = new Map<NativeNode, string>()
				const definitionOf = (target: NativeNode) => {
					const name = extNames.get(target)
					return name === undefined ? undefined : extensions.get(name)
				}

				const reapAbandoned = () => {
					for (const op of pending) {
						if (op[0] !== "create") continue
						const root = nodes.get(op[1])
						if (root && !root.parent) removed.add(root)
					}
				}

				const sendArgs = (target: NativeNode) => {
					const value = extArgs.get(target)
					const definition = definitionOf(target)
					if (definition === undefined || value === undefined) return sendProp(target, "args", value)
					const encoded = Schema.encodeUnknownResult(definition.props)(value)
					if (Result.isFailure(encoded)) {
						reapAbandoned()
						throw new WireError({ reason: `invalid props for ${definition.name}` })
					}
					sendProp(target, "args", encoded.success)
				}

				const sendProp = (target: NativeNode, name: string, value: unknown) => {
					if (value === undefined && !target.sent.has(name)) return
					const parsed = value === undefined ? null : toJson(value)
					const json = JSON.stringify(parsed)
					if (target.sent.get(name)?.json === json) return
					if (staleRevision(target, name, value)) return
					if (parsed === null) target.sent.delete(name)
					else target.sent.set(name, { json, value: parsed })
					const last = pending[pending.length - 1]
					if (last !== undefined && last[0] === "props" && last[1] === target.id) {
						pending[pending.length - 1] = ["props", target.id, { ...last[2], [name]: parsed }]
					} else push(["props", target.id, { [name]: parsed }])
				}

				const presentation = (tag: string, value: unknown) => {
					const key = tag.startsWith("ts:") ? tag.slice(3) : undefined
					const resolved = Tessera.resolvePresentationResult(
						tag,
						value,
						key !== undefined && caps.systemControls.includes(key),
					)
					if (Result.isFailure(resolved)) {
						reapAbandoned()
						throw resolved.failure
					}
					return resolved.success
				}

				const sentThemes = new Map<string, WireTheme>()
				let themesDirty = false

				const publishThemeTable = (table: WireTheme) => {
					if (sentThemes.has(table.id)) return
					sentThemes.set(table.id, table)
					themesDirty = true
					schedule()
				}

				/** Every style that was sent, by what it says. */
				const sentStyles = new Map<string, Op>()
				const styleNumbers = new WeakMap<object, number>()
				let newStyles: Array<Op> = []

				const styleNumber = (entries: unknown): number => {
					const known = styleNumbers.get(entries as object)
					if (known !== undefined) return known
					const e = toJson(entries) as ReadonlyArray<Json>
					const key = JSON.stringify(e)
					let op = sentStyles.get(key)
					if (op === undefined) {
						op = ["style", sentStyles.size + 1, { e }]
						sentStyles.set(key, op)
						newStyles.push(op)
					}
					const number = op[1] as number
					styleNumbers.set(entries as object, number)
					return number
				}

				const ensureTokenSystemWire = (data: TokenSystemData) => {
					if (sentThemes.has(data.id)) return
					publishThemeTable(rootToWireTheme(data))
				}

				const ensureThemeWire = (themeData: ThemeData) => {
					ensureTokenSystemWire(themeData.root)
					if (themeData.parent) ensureThemeWire(themeData.parent)
					if (sentThemes.has(themeData.id)) return
					publishThemeTable(themeToWireTheme(themeData))
				}

				const setProp = (target: NativeNode, name: string, value: unknown) => {
					if (name === Tessera.ANNOTATIONS_PROP && value && typeof value === "object") {
						const mode = presentation(target.tag, value)
						if (mode)
							return sendProp(target, name, { ...value, [Tessera.PRESENTATION_KEY]: mode })
					}
					if (name === Tessera.STYLE_PROP) {
						if (isStyle(value)) {
							for (const owner of getStyleTokenOwners(value)) ensureTokenSystemWire(owner)
							const { e, d } = serializeStyleForWire(value as any)
							const s = styleNumber(e)
							return sendProp(target, name, d === undefined ? s : { s, d })
						}
						return sendProp(target, name, undefined)
					}
					if (name === Tessera.THEME_PROP) {
						if (isTheme(value)) {
							const data = getThemeData(value)
							ensureThemeWire(data)
							return sendProp(target, name, data.id)
						}
						return sendProp(target, name, undefined)
					}
					if (target.tag !== "ts:ext") return sendProp(target, name, value)
					if (name === "args") {
						extArgs.set(target, value)
						if (extNames.has(target)) sendArgs(target)
						return
					}
					sendProp(target, name, value)
					if (name !== "ext") return
					if (typeof value === "string") extNames.set(target, value)
					else extNames.delete(target)
					if (extArgs.has(target)) sendArgs(target)
				}

				// ---------------------------------------------------------------------------
				// the Renderer.Host
				// ---------------------------------------------------------------------------

				const bound = new WeakMap<NativeNode, Map<string, number>>()
				const changedBinding = new WeakMap<NativeNode, Map<string, number>>()
				const attached = new WeakMap<NativeNode, number>()

				const host: Renderer.Host<NativeNode> = {
					createElement: (tag, props) => {
						if (props[Tessera.ANNOTATIONS_PROP]) presentation(tag, props[Tessera.ANNOTATIONS_PROP])
						const made = node(tag)
						push(["create", made.id, tag])
						return made
					},
					createText: (text) => {
						const made = node("#text")
						made.text = text
						push(["create", made.id, "#text"])
						push(["text", made.id, text])
						return made
					},
					createContainer: () => node("#container", false),
					setText: (target, text) => {
						if (target.text === text) return
						target.text = text
						push(["text", target.id, text])
					},
					setAttr: () => {},
					setProp,
					insertBefore: (parent, child, ref) => {
						if (child.parent !== parent) attached.set(child, seq + 1)
						unlink(child)
						const index = ref === undefined ? -1 : parent.children.indexOf(ref)
						parent.children.splice(index < 0 ? parent.children.length : index, 0, child)
						child.parent = parent
						removed.delete(child)
						if (parent.tag === "#container") {
							child.wireParent = undefined
							push(["detach", child.id])
						} else {
							child.wireParent = parent
							push(["insert", parent.id, child.id, ref?.id ?? null])
						}
					},
					remove: (gone) => {
						unlink(gone)
						if (!gone.live) return
						removed.add(gone)
						schedule()
					},
					parentOf: (child) => child.parent,
					nextOf: (child) => {
						const parent = child.parent
						return parent === undefined
							? undefined
							: parent.children[parent.children.indexOf(child) + 1]
					},
					setEvents: (target, handlers, dispatch) => {
						const names = Object.keys(handlers).sort()
						const before =
							target.events === undefined ? [] : Object.keys(target.events.handlers).sort()
						const since = bound.get(target)
						const changes = changedBinding.get(target) ?? new Map<string, number>()
						for (const name of new Set([...before, ...names]))
							if (before.includes(name) !== names.includes(name)) changes.set(name, seq + 1)
						changedBinding.set(target, changes)
						bound.set(target, new Map(names.map((name) => [name, since?.get(name) ?? seq + 1])))
						target.events = names.length === 0 ? undefined : { handlers, dispatch }
						if (names.join() !== before.join()) push(["events", target.id, names])
					},
					elements: [Tessera.name],
					controlled: new Set(),
					runsMounts: false,
					commit: transport.later === undefined ? flushSync : () => {
						if (pending.length > 0 || removed.size > 0 || themesDirty) schedule()
					},
				}

				// ---------------------------------------------------------------------------
				// inbound: events and replies
				// ---------------------------------------------------------------------------

				const decodeEvent = (
					at: NativeNode,
					event: string,
					payload: Json,
				): { readonly ok: boolean; value: unknown } => {
					const key = at.tag.startsWith("ts:") ? at.tag.slice(3) : undefined
					const schemas: Readonly<Record<string, Schema.Top>> | undefined =
						at.tag === "ts:ext"
							? definitionOf(at)?.events
							: key && Object.hasOwn(definitions, key)
								? definitions[key]?.events
								: undefined
					if (!schemas || !Object.hasOwn(schemas, event)) {
						runSync(
							Effect.gen(function* () {
								yield* Metric.update(nativeInvalidEventsTotal, 1)
								yield* Effect.logWarning(
									"[native] unregistered element event dropped (pass extended vocabulary definitions to nativeCapabilitiesLayer)",
									{ tag: at.tag, event },
								)
							}),
						)
						return { ok: false, value: undefined }
					}
					const schema = schemas[event]
					// SAFETY: event schemas decode wire JSON and require no services.
					const codec = schema as Schema.Codec<unknown, unknown>
					const decoded = Schema.decodeUnknownResult(codec)(payload)
					if (Result.isFailure(decoded)) {
						runSync(
							Effect.gen(function* () {
								yield* Metric.update(nativeInvalidEventsTotal, 1)
								yield* Effect.logWarning("[native] invalid event payload", {
									tag: at.tag,
									event,
								})
							}),
						)
						return { ok: false, value: undefined }
					}
					return { ok: true, value: decoded.success }
				}

				const fireSync = (id: number, event: string, payload: Json = {}): boolean => {
					for (let at = nodes.get(id); at !== undefined; at = at.parent) {
						const events = at.events
						const handler = events?.handlers[event]
						if (handler === undefined || events === undefined) continue
						const decoded = decodeEvent(at, event, payload)
						return decoded.ok && events.dispatch(event, handler, decoded.value)
					}
					return false
				}

				let nextRequest = 1

				const handle = (message: Inbound) => {
					if (message[0] === "fire") {
						const [, id, event, payload, observed] = message
						const source = nodes.get(id)
						if (!source || !Number.isSafeInteger(observed) || observed > seq || observed < 1)
							return
						let resolved = false
						for (let at: NativeNode | undefined = source; at !== container; at = at.parent) {
							if (!at || observed < (attached.get(at) ?? Infinity) || removed.has(at)) return
							if (resolved) continue
							if (observed < (changedBinding.get(at)?.get(event) ?? 0)) return
							resolved = bound.get(at)?.has(event) === true
						}
						if (resolved) fireSync(id, event, payload)
						return
					}
					if (message[0] === "resync") {
						resync(message[1])
						return
					}
					const entry = waiting.get(message[1])
					if (entry === undefined || !sentIn.has(message[1])) return
					settled(message[1])
					entry.resolve(message[2], message[3])
				}

				const resync = (swiftSeq: number) => {
					freeRemoved()
					pending = []
					scheduled = false
					themesDirty = false
					newStyles = []
					const ops: Array<Op> = [...sentStyles.values()]
					if (sentThemes.size > 0) {
						const themes: Record<string, WireTheme> = {}
						for (const [id, t] of sentThemes) themes[id] = t
						ops.push(["props", container.id, { $themes: toJson(themes) }])
					}
					for (const at of nodes.values()) {
						if (at === container) continue
						ops.push(["create", at.id, at.tag])
						if (at.tag === "#text") ops.push(["text", at.id, at.text])
						if (at.sent.size > 0) {
							const props = Object.fromEntries(
								[...at.sent].map(([name, sent]) => [name, sent.value]),
							)
							ops.push(["props", at.id, props])
						}
						if (at.events !== undefined)
							ops.push(["events", at.id, Object.keys(at.events.handlers).sort()])
					}
					for (const at of nodes.values()) {
						for (const child of at.children) {
							if (child.wireParent === at) ops.push(["insert", at.id, child.id, null])
						}
						if (at.parent?.tag === "#container") ops.push(["detach", at.id])
					}
					const resent: Array<number> = []
					for (const [request, op] of commandOps) {
						const carried = sentIn.get(request)
						if (carried !== undefined && carried <= swiftSeq) continue
						if (op[0] === "command" && nodes.has(op[2])) {
							ops.push(op)
							resent.push(request)
						} else {
							waiting.get(request)?.resolve(false, "the node is not mounted")
							settled(request)
						}
					}
					validateOrReject(ops)
					for (const request of resent) sentIn.set(request, seq + 1)
					emitBatch({ v: WIRE_VERSION, seq: ++seq, ops, reset: true })
					requiresReset = false
				}

				const receive = Effect.fn("tessera.native.receive")(function* (json: string) {
					const parsed = yield* parseJson(json)
					const inbound = yield* Effect.fromResult(decodeInboundResult(parsed))
					handle(inbound)
				})

				const receiveMany = Effect.fn("tessera.native.receiveMany")(function* (json: string) {
					const messages = yield* parseJson(json)
					if (!Array.isArray(messages)) {
						return yield* Effect.fail(new WireError({ reason: "inbound list is not an array" }))
					}
					for (const message of messages) {
						const decoded = decodeInboundResult(message)
						if (Result.isSuccess(decoded)) handle(decoded.success)
					}
				})

				// ---------------------------------------------------------------------------
				// commands: a `command` op each, resolved by its `reply` with `CommandTimeout`
				// ---------------------------------------------------------------------------

				const usualTimeoutMs = Duration.toMillis(Tessera.CommandTimeout.defaultValue())
				const sendCommand = (
					target: Tessera.HostNode,
					name: CommandName,
					args: Json,
				): Effect.Effect<Json, Tessera.HostCommandError> =>
					Effect.gen(function* () {
						const timeout = yield* Tessera.CommandTimeout
						const timeoutMs = Duration.toMillis(timeout)
						const reply = Effect.callback<Json, Tessera.HostCommandError>((resume) => {
							if (closed) {
								resume(
									Effect.fail(
										new Tessera.CommandRefusedError({
											command: name,
											reason: "host closed",
										}),
									),
								)
								return
							}
							const at = target as NativeNode
							let root: NativeNode = at
							while (root.parent && !removed.has(root)) root = root.parent
							if (nodes.get(at.id) !== at || root !== container) {
								resume(
									Effect.fail(
										new Tessera.CommandRefusedError({
											command: name,
											reason: "the node is not mounted",
										}),
									),
								)
								return
							}
							const request = nextRequest++
							// Swift has to give up when the caller does, or it would do it when nobody asks for it any more.
							const isUsual = timeoutMs === usualTimeoutMs || !Number.isFinite(timeoutMs)
							const op: Op = isUsual
								? ["command", request, at.id, name, args]
								: ["command", request, at.id, name, args, Math.round(timeoutMs)]
							commandOps.set(request, op)
							waiting.set(request, {
								name,
								resolve: (ok, result) =>
									resume(
										ok
											? Effect.succeed(result)
											: result === "timedOut"
												? Effect.fail(
														new Tessera.CommandTimedOutError({
															command: name,
															timeoutMs,
														}),
													)
												: result === "unsupported"
													? Effect.fail(
															new Tessera.CommandUnsupportedError({
																command: name,
															}),
														)
													: Effect.fail(
															new Tessera.CommandRefusedError({
																command: name,
																reason:
																	typeof result === "string"
																		? result
																		: JSON.stringify(result),
															}),
														),
									),
							})
							push(op)
							return Effect.sync(() => settled(request))
						})
						const timed = yield* Effect.timeoutOption(reply, timeout)
						if (timed._tag === "None") {
							return yield* Effect.fail(
								new Tessera.CommandTimedOutError({ command: name, timeoutMs }),
							)
						}
						return timed.value
					})

				const commands: Tessera.Host["Service"] = {
					setFocus: Effect.fn("tessera.native.setFocus")(function* (node, focused) {
						const commandName: CommandName = focused ? "focus" : "blur"
						const raw = yield* sendCommand(node, commandName, null)
						const decoded = decodeFocusReceiptResult(raw)
						if (Result.isFailure(decoded) || decoded.success.focused !== focused) {
							return yield* Effect.fail(
								new Tessera.InvalidReceiptError({
									command: commandName,
									reason: "invalid focus receipt",
								}),
							)
						}
						return decoded.success
					}),

					select: Effect.fn("tessera.native.select")(function* (node, range) {
						if (!Tessera.validRange(range)) {
							return yield* Effect.fail(
								new Tessera.CommandRefusedError({
									command: "select",
									reason: "invalid range",
								}),
							)
						}
						const raw = yield* sendCommand(node, "select", { start: range.start, end: range.end })
						const decoded = decodeSelectionReceiptResult(raw)
						if (
							Result.isFailure(decoded) ||
							decoded.success.start !== range.start ||
							decoded.success.end !== range.end
						) {
							return yield* Effect.fail(
								new Tessera.InvalidReceiptError({
									command: "select",
									reason: "invalid selection receipt",
								}),
							)
						}
						return decoded.success
					}),

					scrollTo: Effect.fn("tessera.native.scrollTo")(function* (node, to) {
						yield* sendCommand(node, "scrollTo", to)
					}),

					revealRow: Effect.fn("tessera.native.revealRow")(function* (node, to) {
						if (caps.supportsRevealRow === false) {
							return yield* Effect.fail(
								new Tessera.CommandUnsupportedError({
									command: "revealRow",
									feature: "list.scrollTo",
								}),
							)
						}
						const raw = yield* sendCommand(node, "scrollTo", to)
						const decoded = decodeRowReceiptResult(raw)
						if (
							Result.isFailure(decoded) ||
							decoded.success.key !== to.key ||
							(to.center &&
								(decoded.success.placement === "nearest" ||
									(decoded.success.placement === "exact" &&
										Math.abs(decoded.success.delta) > 2)))
						) {
							return yield* Effect.fail(
								new Tessera.InvalidReceiptError({
									command: "revealRow",
									reason: "invalid row receipt",
								}),
							)
						}
						return decoded.success
					}),

					measure: Effect.fn("tessera.native.measure")(function* (node) {
						const raw = yield* sendCommand(node, "measure", null)
						const decoded = decodeRectResult(raw)
						if (Result.isFailure(decoded)) {
							return yield* Effect.fail(
								new Tessera.InvalidReceiptError({
									command: "measure",
									reason: "the reply is not a rect",
								}),
							)
						}
						return decoded.success
					}),
				}

				// Clean up queued flushes and fail any in-flight commands when the host Scope closes.
				yield* Effect.addFinalizer(() =>
					Effect.sync(() => {
						closed = true
						scheduled = false
						pending = []
						const entries = [...waiting.entries()]
						for (const [request, entry] of entries) {
							settled(request)
							entry.resolve(false, "host closed")
						}
					}),
				)

				const nativeHost: NativeHostShape = {
					host,
					container,
					nodes,
					fire: (id, event, payload) => Effect.sync(() => fireSync(id, event, payload)),
					receive,
					receiveMany,
					flush: Effect.sync(flushSync),
					pendingCommands: Effect.sync(() => waiting.size),
				}

				return Context.empty().pipe(
					Context.add(NativeHost, nativeHost),
					Context.add(Renderer.Renderer, { host }),
					Context.add(Tessera.Host, commands),
				)
			}),
		)

	/**
	 * Deterministic test layer providing `NativeHost`, `NativeTestHarness`, `Renderer.Renderer`,
	 * and `Tessera.Host`. Every emitted batch is validated through the reference `Tree`.
	 */
	static testLayer = (
		options: NativeCapabilitiesOptions & {
			readonly applyToTree?: boolean
			readonly onBatch?: (batch: Batch) => void
		} = {},
	) => {
		const { applyToTree = true, onBatch, ...capOptions } = options
		return Layer.effectContext(
			Effect.gen(function* () {
				const tree = new Tree()
				const sent: Array<Batch> = []
				const transportLayer = NativeTransport.make((batch) => {
					sent.push(batch)
					if (applyToTree) {
						const applied = tree.applyResult(batch)
						if (Result.isFailure(applied)) throw applied.failure
					}
					onBatch?.(batch)
				})
				const capsLayer = nativeCapabilitiesLayer(capOptions)
				const built = yield* Layer.build(
					NativeHost.layer.pipe(Layer.provide(transportLayer), Layer.provide(capsLayer)),
				)
				const native = Context.get(built, NativeHost)
				const harness: NativeTestHarnessShape = {
					tree,
					takeBatches: Effect.sync(() => sent.splice(0)),
					peekBatches: Effect.sync(() => [...sent]),
					flush: Effect.gen(function* () {
						yield* native.flush
						yield* Effect.yieldNow
					}),
				}
				return built.pipe(Context.add(NativeTestHarness, harness))
			}),
		)
	}
}
