/**
 * The native host: a DOM-less `Renderer.Host` for a Tessera vocabulary that keeps plain nodes and
 * sends each flush to Swift as one wire batch (`wire.ts`). Inbound `fire` and `reply` messages arrive
 * through `receive` (Swift's `__hazel.receive(json)`); `Tessera.Host` commands resolve on their reply.
 */
import { Renderer, type View } from "@effect/ui"
import { Effect, Layer, Option, Schema } from "effect"
import * as Tessera from "../vocabulary/Tessera.ts"
import { primitives } from "../primitives.ts"
import type { Definitions } from "../vocabulary/spec.ts"
import * as Revisions from "./revisions.ts"
import {
	type Batch,
	type CommandName,
	decodeInbound,
	type Inbound,
	type Json,
	type Op,
	WIRE_VERSION,
	WireError,
} from "./wire.ts"

export { linkExtensions } from "./capabilities.ts"

const decodeJson = Schema.decodeUnknownOption(Schema.fromJsonString(Schema.Unknown))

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

/** A command Swift answered with `ok: false`, or one on a node the host no longer has. */
export class CommandFailed extends Schema.TaggedError<CommandFailed>()("CommandFailed", {
	command: Schema.String,
	reason: Schema.String,
}) {
	override get message() {
		return `native ${this.command} failed: ${this.reason}`
	}
}

export interface NativeHostOptions {
	/** The same definitions used by defineVocabulary, including any internal elements. */
	readonly definitions?: Definitions
	/** Product-specific capability checks before publishing a batch. */
	readonly validateNode?: (node: NativeNode) => void
	readonly supportsRevealRow?: boolean
	/** Controls for which the installed host has a system presentation. */
	readonly systemControls?: ReadonlyArray<string>
	/** Extensions whose props are encoded and whose events are decoded with their Schemas. */
	readonly extensions?: ReadonlyArray<Tessera.AnyExtension>
}

export interface NativeHost {
	readonly host: Renderer.Host<NativeNode>
	readonly container: NativeNode
	/** An event from Swift on node `id`: its own handler, else the nearest ancestor's. */
	readonly fire: (id: number, event: string, payload?: Json) => boolean
	/** `__hazel.receive(json)`: one inbound message (`["fire", ...]` or `["reply", ...]`). */
	readonly receive: (json: string) => void
	/**
	 * Many inbound messages in one JS turn, as one JSON array of messages: their updates render in one
	 * flush, so Swift gets one batch (separate turns cost about 0.45 ms each).
	 */
	readonly receiveMany: (json: string) => void
	/** Live nodes by id; a removed subtree leaves it at once. */
	readonly nodes: ReadonlyMap<number, NativeNode>
	/** Commands sent and not yet answered, by request id. */
	readonly pendingCommands: () => number
	/** The Layer to mount with: the `Renderer` and the vocabulary's `Tessera.Host`. */
	readonly layer: Layer.Layer<Renderer.Renderer | Tessera.Host>
}

/**
 * The JSON `JSON.stringify` would write for `value`, as a value, with object keys sorted: its
 * `JSON.stringify` is the canonical form, so equal values dedupe in any key order.
 */
const toJson = (value: unknown): Json => {
	if (value === null || value === undefined || typeof value === "function" || typeof value === "symbol")
		return null
	if (typeof value === "number") return Number.isFinite(value) ? value : null
	if (typeof value === "string" || typeof value === "boolean") return value
	// A bigint: `JSON.stringify` refuses it, as it always did here.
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

const isRect = (value: Json): value is Json & Tessera.Rect =>
	typeof value === "object" &&
	value !== null &&
	!Array.isArray(value) &&
	["x", "y", "width", "height"].every((key) => Number.isFinite((value as Record<string, Json>)[key]))

export const makeNativeHost = (send: (batch: Batch) => void, options: NativeHostOptions = {}): NativeHost => {
	const definitions: Definitions = options.definitions ?? primitives
	let nextId = 0
	let seq = 0
	let pending: Array<Op> = []
	let scheduled = false
	let requiresReset = false
	const nodes = new Map<number, NativeNode>()
	const extensions = new Map((options.extensions ?? []).map((ext) => [ext.name, ext]))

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

	// `remove` is the renderer's removeChild: a kept child's nodes are removed, then parked in a
	// container. So a node is freed at the end of the flush, if nothing placed it again by then.
	const removed = new Set<NativeNode>()
	const freeRemoved = () => {
		for (const gone of removed) {
			let covered = false
			for (let at = gone.wireParent; at !== undefined && !covered; at = at.wireParent)
				covered = removed.has(at)
			// Swift frees a subtree with its root: one `remove` for the topmost removed node.
			if (!covered && gone.live) pending.push(["remove", gone.id])
		}
		for (const gone of removed) forget(gone)
		removed.clear()
	}

	// Inspect the final changed graph, including the owner of a changed slot, before publication.
	const validate = (ops: readonly Op[]) => {
		if (!options.validateNode) return
		const changed = new Set<NativeNode>()
		for (const op of ops) {
			const n = nodes.get(op[0] === "insert" || op[0] === "command" ? op[2] : op[1])
			if (!n) continue
			if (n.tag === "ts:slot" && n.parent) changed.add(n.parent)
			changed.add(n)
		}
		for (const n of changed) options.validateNode(n)
	}
	const validateOrReject = (ops: readonly Op[]) => {
		try {
			validate(ops)
		} catch (error) {
			// An unsupported transaction may already contain sensitive prop values.
			// Never replay it, even if a later render removes the offending node.
			pending = []
			for (const op of ops)
				if (op[0] === "command") {
					waiting.get(op[1])?.(false, "unsupported")
					settled(op[1])
				}
			requiresReset = true
			throw error
		}
	}
	const flush = () => {
		freeRemoved()
		if (pending.length === 0) return
		const ops = pending
		scheduled = false
		validateOrReject(ops)
		if (requiresReset) {
			resync(seq)
			return
		}
		pending = []
		for (const op of ops) if (op[0] === "command" && commandOps.has(op[1])) sentIn.set(op[1], seq + 1)
		send({ v: WIRE_VERSION, seq: ++seq, ops })
	}

	// Ops outside a flush (a failure's fallback placed between flushes, a command) go on our own
	// next microtask; a `commit` before it sends them with the flush and leaves it nothing to do.
	const schedule = () => {
		if (scheduled) return
		scheduled = true
		queueMicrotask(() => {
			if (!scheduled) return
			scheduled = false
			flush()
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

	// Frees a removed subtree: out of `nodes`, handlers and revisions dropped.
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

	const keyOf = (tag: string) =>
		tag.startsWith("ts:") && Object.hasOwn(definitions, tag.slice(3)) ? tag.slice(3) : undefined
	const controlledByTag = new Map<string, ReadonlySet<string>>()
	const controlledOf = (tag: string): ReadonlySet<string> => {
		let found = controlledByTag.get(tag)
		if (found === undefined) {
			const key = keyOf(tag)
			const props = key === undefined ? {} : definitions[key]!.props
			found = new Set(Object.keys(props).filter((name) => props[name]!.kind === "controlled"))
			controlledByTag.set(tag, found)
		}
		return found
	}

	// The last revision pair sent per controlled prop; an older one is dropped, not sent.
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
			(incoming.edit < last.edit || (incoming.edit === last.edit && incoming.rev < last.rev))
		)
			return true
		revs.set(name, incoming)
		return false
	}

	// An extension's `args` cross encoded with its props Schema, once its `ext` name is known.
	const extArgs = new Map<NativeNode, unknown>()
	const extNames = new Map<NativeNode, string>()
	const definitionOf = (target: NativeNode) => {
		const name = extNames.get(target)
		return name === undefined ? undefined : extensions.get(name)
	}
	const reapAbandoned = () => {
		// Effect creates parents before their children. On a rejected descendant the
		// renderer can abandon a partially built subtree. Reap only new, unplaced
		// roots at flush. Any subsequent insert (including a park) cancels removal.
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
		try {
			sendProp(target, "args", Schema.encodeUnknownSync(definition.props)(value))
		} catch (error) {
			reapAbandoned()
			throw new WireError(`invalid props for ${definition.name}`)
		}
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
		// The renderer sets one element's props together: they share one `props` op.
		if (last !== undefined && last[0] === "props" && last[1] === target.id) {
			pending[pending.length - 1] = ["props", target.id, { ...last[2], [name]: parsed }]
		} else push(["props", target.id, { [name]: parsed }])
	}

	const presentation = (tag: string, value: unknown) => {
		const key = keyOf(tag)
		try {
			return Tessera.resolvePresentation(
				tag,
				value,
				key !== undefined && options.systemControls?.includes(key) === true,
			)
		} catch (error) {
			reapAbandoned()
			throw error
		}
	}
	const setProp = (target: NativeNode, name: string, value: unknown) => {
		if (name === Tessera.ANNOTATIONS_PROP && value && typeof value === "object") {
			const mode = presentation(target.tag, value)
			if (mode) return sendProp(target, name, { ...value, [Tessera.PRESENTATION_KEY]: mode })
		}
		if (target.tag !== "ts:ext") return sendProp(target, name, value)
		if (name === "args") {
			extArgs.set(target, value)
			// Never serialize the raw value while the provider schema is unknown.
			if (extNames.has(target)) sendArgs(target)
			return
		}
		sendProp(target, name, value)
		if (name !== "ext") return
		if (typeof value === "string") extNames.set(target, value)
		else extNames.delete(target)
		// The name arrived after the args: encode them now.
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
		// A kept child's nodes park here. It stays on this side: placing a node in it is a `detach`.
		createContainer: () => node("#container", false),
		setText: (target, text) => {
			if (target.text === text) return
			target.text = text
			push(["text", target.id, text])
		},
		// `tessera` elements carry no attributes; `Html` is not on this host.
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
			return parent === undefined ? undefined : parent.children[parent.children.indexOf(child) + 1]
		},
		setEvents: (target, handlers, dispatch) => {
			const names = Object.keys(handlers).sort()
			const before = target.events === undefined ? [] : Object.keys(target.events.handlers).sort()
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
		commit: flush,
	}

	// ---------------------------------------------------------------------------
	// inbound: events and replies
	// ---------------------------------------------------------------------------

	// An extension's own event is decoded with its Schema; a payload that does not decode is dropped.
	const decodeEvent = (
		at: NativeNode,
		event: string,
		payload: Json,
	): { readonly ok: boolean; value: unknown } => {
		const key = keyOf(at.tag)
		const schemas: Readonly<Record<string, Schema.Top>> | undefined =
			at.tag === "ts:ext"
				? definitionOf(at)?.events
				: key === undefined
					? undefined
					: definitions[key]!.events
		if (!schemas || !Object.hasOwn(schemas, event)) return { ok: false, value: undefined }
		const schema = schemas[event]
		try {
			// SAFETY: an extension's event Schemas decode wire JSON and need no services.
			const codec = schema as Schema.Codec<unknown, unknown>
			return { ok: true, value: Schema.decodeUnknownSync(codec)(payload) }
		} catch (error) {
			console.error("[native] invalid event payload")
			return { ok: false, value: undefined }
		}
	}

	const fire = (id: number, event: string, payload: Json = {}): boolean => {
		for (let at = nodes.get(id); at !== undefined; at = at.parent) {
			const events = at.events
			const handler = events?.handlers[event]
			if (handler === undefined || events === undefined) continue
			const decoded = decodeEvent(at, event, payload)
			return decoded.ok && events.dispatch(event, handler, decoded.value)
		}
		return false
	}

	const waiting = new Map<number, (ok: boolean, result: Json) => void>()
	/** Each waiting command's op, and the batch that carried it (none while it is still pending). */
	const commandOps = new Map<number, Op>()
	const sentIn = new Map<number, number>()
	const settled = (request: number) => {
		waiting.delete(request)
		commandOps.delete(request)
		sentIn.delete(request)
	}
	let nextRequest = 1

	const handle = (message: Inbound) => {
		if (message[0] === "fire") {
			const [, id, event, payload, observed] = message
			const source = nodes.get(id)
			if (!source || !Number.isSafeInteger(observed) || observed > seq || observed < 1) return
			// The wire carries the source, including for bubbling events. Reject a route
			// that changed since the host saw it, without invalidating unrelated edits.
			let resolved = false
			for (let at: NativeNode | undefined = source; at !== container; at = at.parent) {
				if (!at || observed < (attached.get(at) ?? Infinity) || removed.has(at)) return
				if (resolved) continue
				if (observed < (changedBinding.get(at)?.get(event) ?? 0)) return
				resolved = bound.get(at)?.has(event) === true
			}
			if (resolved) fire(id, event, payload)
			return
		}
		if (message[0] === "resync") {
			resync(message[1])
			return
		}
		const resolve = waiting.get(message[1])
		// A reply to a command interrupted meanwhile has no one waiting: dropped.
		if (resolve === undefined || !sentIn.has(message[1])) return
		settled(message[1])
		resolve(message[2], message[3])
	}

	// Swift refused a batch: send all of ours as one `reset` batch, from what was last sent (`sent`,
	// `text`, `events`, the wire parents), so ops not yet sent are in it already. Commands Swift never
	// got (in a batch after `swiftSeq`, or not sent yet) go again at its end; Swift answers the rest.
	const resync = (swiftSeq: number) => {
		freeRemoved()
		pending = []
		const ops: Array<Op> = []
		for (const at of nodes.values()) {
			if (at === container) continue
			ops.push(["create", at.id, at.tag])
			if (at.tag === "#text") ops.push(["text", at.id, at.text])
			if (at.sent.size > 0) {
				const props = Object.fromEntries([...at.sent].map(([name, sent]) => [name, sent.value]))
				ops.push(["props", at.id, props])
			}
			if (at.events !== undefined) ops.push(["events", at.id, Object.keys(at.events.handlers).sort()])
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
				waiting.get(request)?.(false, "the node is not mounted")
				settled(request)
			}
		}
		validateOrReject(ops)
		for (const request of resent) sentIn.set(request, seq + 1)
		send({ v: WIRE_VERSION, seq: ++seq, ops, reset: true })
		requiresReset = false
	}

	const parse = (json: string): Json =>
		Option.getOrThrowWith(
			// SAFETY: what parses is JSON; `decodeInbound` checks its shape.
			decodeJson(json) as Option.Option<Json>,
			() => new WireError("inbound is not JSON"),
		)
	const receive = (json: string) => handle(decodeInbound(parse(json)))
	const receiveMany = (json: string) => {
		const messages = parse(json)
		if (!Array.isArray(messages)) throw new WireError("inbound list is not an array")
		for (const message of messages) {
			let inbound: Inbound
			try {
				inbound = decodeInbound(message)
			} catch {
				continue
			}
			handle(inbound)
		}
	}

	// ---------------------------------------------------------------------------
	// commands: a `command` op each, resolved by its `reply`
	// ---------------------------------------------------------------------------

	const command = (target: Tessera.HostNode, name: CommandName, args: Json) =>
		Effect.callback<Json, CommandFailed>((resume) => {
			const at = target as NativeNode
			let root: NativeNode = at
			while (root.parent && !removed.has(root)) root = root.parent
			if (nodes.get(at.id) !== at || root !== container) {
				resume(Effect.fail(new CommandFailed({ command: name, reason: "the node is not mounted" })))
				return
			}
			const request = nextRequest++
			const op: Op = ["command", request, at.id, name, args]
			commandOps.set(request, op)
			waiting.set(request, (ok, result) =>
				resume(
					ok
						? Effect.succeed(result)
						: Effect.fail(
								new CommandFailed({
									command: name,
									reason: typeof result === "string" ? result : JSON.stringify(result),
								}),
							),
				),
			)
			push(op)
			return Effect.sync(() => settled(request))
		})

	// A focus or scroll that fails is not the screen's error: it is logged and the command completes.
	const effect = (target: Tessera.HostNode, name: CommandName, args: Json) =>
		command(target, name, args).pipe(
			Effect.asVoid,
			Effect.catchTag("CommandFailed", (error) => Effect.logWarning(error.message)),
		)

	const commands: Tessera.Host["Service"] = {
		focusChecked: (node, focused) =>
			command(node, focused ? "focus" : "blur", null).pipe(
				Effect.timeout("2500 millis"),
				Effect.match({
					onFailure: (error): Tessera.Outcome<Tessera.FocusReceipt> =>
						error._tag === "TimeoutError" || error.reason === "timedOut"
							? { kind: "timedOut" }
							: { kind: "refused", reason: error.reason },
					onSuccess: (value): Tessera.Outcome<Tessera.FocusReceipt> => {
						if (
							!value ||
							typeof value !== "object" ||
							Array.isArray(value) ||
							!("focused" in value) ||
							value.focused !== focused
						)
							return { kind: "refused", reason: "invalid focus receipt" }
						return { kind: "applied", observed: { focused } }
					},
				}),
			),
		selectChecked: (node, range) => {
			if (!Tessera.validRange(range))
				return Effect.succeed({ kind: "refused" as const, reason: "invalid range" })
			return command(node, "select", { start: range.start, end: range.end }).pipe(
				Effect.timeout("2500 millis"),
				Effect.match({
					onFailure: (error): Tessera.Outcome<Tessera.SelectionReceipt> =>
						error._tag === "TimeoutError" || error.reason === "timedOut"
							? { kind: "timedOut" }
							: { kind: "refused", reason: error.reason },
					onSuccess: (value): Tessera.Outcome<Tessera.SelectionReceipt> => {
						const observation = Schema.decodeUnknownOption(
							Schema.Struct({
								focused: Schema.Literal(true),
								start: Schema.Int,
								end: Schema.Int,
							}),
						)(value)
						if (
							Option.isNone(observation) ||
							observation.value.start !== range.start ||
							observation.value.end !== range.end
						)
							return { kind: "refused", reason: "invalid selection receipt" }
						return { kind: "applied", observed: observation.value }
					},
				}),
			)
		},
		scrollToChecked: (node, to) => {
			if (options.supportsRevealRow === false)
				return Effect.succeed({ kind: "refused" as const, reason: "unsupported" })
			return command(node, "scrollTo", to).pipe(
				Effect.timeout("2500 millis"),
				Effect.match({
					onFailure: (e): Tessera.Outcome<Tessera.RowReceipt> =>
						e._tag === "TimeoutError" || e.reason === "timedOut"
							? { kind: "timedOut" }
							: { kind: "refused", reason: e.reason },
					onSuccess: (value): Tessera.Outcome<Tessera.RowReceipt> => {
						const decoded = Schema.decodeUnknownOption(
							Schema.Struct({
								key: Schema.String,
								placement: Schema.Literals(["nearest", "exact", "clamped"]),
								delta: Schema.Finite,
							}),
						)(value)
						if (
							Option.isNone(decoded) ||
							decoded.value.key !== to.key ||
							(to.center &&
								(decoded.value.placement === "nearest" ||
									(decoded.value.placement === "exact" &&
										Math.abs(decoded.value.delta) > 2)))
						)
							return { kind: "refused", reason: "invalid receipt" }
						return { kind: "applied", observed: decoded.value }
					},
				}),
			)
		},
		focus: (target) => effect(target, "focus", null),
		blur: (target) => effect(target, "blur", null),
		scrollTo: (target, to) => effect(target, "scrollTo", to),
		select: (target, range) => effect(target, "select", { start: range.start, end: range.end }),
		// A measure has no value to fall back on: a failure, or a reply that is not a rect, is a defect.
		measure: (target) =>
			command(target, "measure", null).pipe(
				Effect.flatMap((result) =>
					isRect(result)
						? Effect.succeed({
								x: result.x,
								y: result.y,
								width: result.width,
								height: result.height,
							})
						: Effect.fail(
								new CommandFailed({ command: "measure", reason: "the reply is not a rect" }),
							),
				),
				Effect.orDie,
			),
	}

	const layer = Layer.mergeAll(Renderer.layer(host), Layer.succeed(Tessera.Host, commands))
	return {
		host,
		container,
		fire,
		receive,
		receiveMany,
		nodes,
		pendingCommands: () => waiting.size,
		layer,
	}
}
