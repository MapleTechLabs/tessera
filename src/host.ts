/**
 * A host for another platform, made of one function that draws.
 *
 * `makeHost` is for one that runs in the same JavaScript: it gets the elements, with their final styles, each time
 * something changed. `makeRemoteHost` sends the same as JSON to one in any other language.
 */
import { type Renderer } from "@effect/ui"
import { Context, Effect, Layer, type Scope } from "effect"
import { type Around, type HostState, type HostStyle, styleOf } from "./host/style.ts"
import { nativeCapabilitiesLayer, NativeHost, type NativeNode, NativeTransport } from "./native/host.ts"
import type { Batch, CommandName, Json } from "./native/wire.ts"
import { DEFAULT_VIEWPORT, type ViewportState } from "./runtime.ts"
import type { InteractionKey } from "./style/style.ts"
import type { Definitions } from "./vocabulary/spec.ts"
import type * as Tessera from "./vocabulary/Tessera.ts"

export type { HostPin, HostState, HostStyle } from "./host/style.ts"
export { makeRemoteHost, type RemoteBatch, type RemoteElement, type RemoteHostOptions, type RemoteMessage } from "./host/remote.ts"

/** One element of the screen. It stays the same object for as long as the element is there, and always says what is so now. */
export interface HostElement {
	readonly id: number
	/** `box`, `text`, `pressable`, `image`, `input` or the name of an element of your own. The outermost is `root`. */
	readonly kind: string
	readonly props: Readonly<Record<string, Json>>
	/** All the words inside of it. */
	readonly text: string
	/** The elements in it. Words are no element: a `text` has them in its `text`. */
	readonly children: ReadonlyArray<HostElement>
	/** Words and elements in order, for a `text` with others inside, such as one bold word. */
	readonly content: ReadonlyArray<string | HostElement>
	readonly parent: HostElement | undefined
	readonly style: HostStyle
	/** The events the screen listens to here. */
	readonly events: ReadonlyArray<string>
	/** Tells the screen what someone did. False if it does not listen, or the element is disabled or gone. */
	readonly fire: (event: string, payload?: Json) => boolean
	/** Says that someone points at it, presses it or has the focus on it, for styles that depend on it. */
	readonly setState: (state: HostState, active: boolean) => void
}

/**
 * What the screen can ask of an element, for example with `TesseraCommand.focus`. One that is left out is refused as
 * unsupported, and what a function throws is the reason the screen gets.
 */
export interface HostCommands {
	readonly focus?: (element: HostElement) => void
	readonly blur?: (element: HostElement) => void
	readonly select?: (element: HostElement, range: Tessera.SelectionRange) => void
	/** Returns where the row ended up if the target has a `key`. */
	readonly scrollTo?: (element: HostElement, target: Json) => Tessera.RowReceipt | void
	readonly measure?: (element: HostElement) => Tessera.Rect
}

export interface HostOptions {
	/** Draws the screen. It runs after every change, once for all that changed at the same time. */
	readonly draw: (root: HostElement) => void
	/** Left out, it is a large light screen with motion. */
	readonly viewport?: Partial<ViewportState>
	readonly commands?: HostCommands
	/** `definitions` of `extendPrimitives`, for elements of your own. */
	readonly definitions?: Definitions
}

export interface Host {
	readonly root: HostElement
	/** What to give `Renderer.mount` as its container, and to provide it with. */
	readonly container: unknown
	readonly services: Context.Context<NativeHost | Renderer.Renderer | Tessera.Host>
	/** Changes the size class, the colour scheme or whether to move less, and draws again. */
	readonly setViewport: (viewport: Partial<ViewportState>) => void
}

/** A command that waits for its answer. */
export interface Asked {
	readonly request: number
	readonly id: number
	readonly name: CommandName
	readonly args: Json
}

/** What the screen expects to hear of a command that was done. */
export const receiptOf = ({ name, args }: Asked, result: Json | undefined): Json => {
	if (name === "focus" || name === "blur") return { focused: name === "focus" }
	if (name === "select") return { focused: true, ...(args as { readonly start: number; readonly end: number }) }
	return result ?? null
}

type Look = ReturnType<typeof styleOf> & { readonly version: number }

/** The part both hosts share: elements over the nodes of `NativeHost`, and one call for all that changed at once. */
export const watchElements = (
	{ viewport: initial, definitions }: Pick<HostOptions, "viewport" | "definitions">,
	changed: (root: HostElement, asked: ReadonlyArray<Asked>, seq: number) => void,
) =>
	Effect.gen(function* () {
		let viewport: ViewportState = { ...DEFAULT_VIEWPORT, ...initial }
		let [seq, version, waiting, closed] = [0, 0, false, false]
		let asked: Array<Asked> = []

		const update = () => {
			version++
			if (waiting || closed) return
			waiting = true
			queueMicrotask(() => {
				waiting = false
				if (closed) return
				const now = asked
				asked = []
				changed(root, now, seq)
			})
		}

		const transport = NativeTransport.make((batch: Batch) => {
			seq = batch.seq
			for (const op of batch.ops) {
				if (op[0] === "command") asked.push({ request: op[1], id: op[2], name: op[3], args: op[4] })
			}
			update()
		})
		const services = yield* Layer.build(
			NativeHost.layer.pipe(
				Layer.provide(transport),
				Layer.provide(nativeCapabilitiesLayer(definitions ? { definitions } : {})),
				Layer.orDie,
			),
		)
		const native = Context.get(services, NativeHost)

		const outermost: Around = { text: {}, themes: [], scheme: viewport.colorScheme, groups: {} }
		const elements = new WeakMap<NativeNode, Element>()
		const elementOf = (node: NativeNode): Element => {
			let element = elements.get(node)
			if (!element) elements.set(node, (element = new Element(node)))
			return element
		}

		class Element implements HostElement {
			readonly id: number
			readonly kind: string
			private readonly active = new Set<HostState>()
			private known: Look | undefined

			constructor(private readonly node: NativeNode) {
				this.id = node.id
				this.kind = node.tag.replace(/^(ts:|#)/, "")
			}

			get props() {
				const props: Record<string, Json> = {}
				for (const [name, { value }] of this.node.sent) {
					if (name !== "style" && name !== "theme" && name !== "group" && name !== "$themes") props[name] = value
				}
				return props
			}

			get text(): string {
				const read = (node: NativeNode): string => node.text + node.children.map(read).join("")
				return read(this.node)
			}

			get children() {
				return this.node.children.filter(({ tag }) => tag !== "#text").map(elementOf)
			}

			get content(): ReadonlyArray<string | HostElement> {
				return this.node.children.map((child) => (child.tag === "#text" ? child.text : elementOf(child)))
			}

			get parent() {
				return this.node.parent && elementOf(this.node.parent)
			}

			get events() {
				return Object.keys(this.node.events?.handlers ?? {})
			}

			get style() {
				return this.look().style
			}

			fire(event: string, payload: Json = {}) {
				if (closed || native.nodes.get(this.id) !== this.node || !this.events.includes(event)) return false
				if (this.node.sent.get("disabled")?.value === true) return false
				return Effect.runSync(native.fire(this.id, event, payload))
			}

			setState(state: HostState, active: boolean) {
				if (this.active.has(state) === active) return
				if (active) this.active.add(state)
				else this.active.delete(state)
				update()
			}

			private holdsFocus(): boolean {
				return this.active.has("focus") || this.node.children.some((child) => elements.get(child)?.holdsFocus())
			}

			private look(): Look {
				if (this.known?.version !== version) {
					const states: Array<InteractionKey> = [...this.active]
					if (this.holdsFocus()) states.push("focusWithin")
					const around: Around = this.node.parent
						? elementOf(this.node.parent).look().within
						: { ...outermost, scheme: viewport.colorScheme }
					this.known = { ...styleOf(this.node, around, viewport, states), version }
				}
				return this.known
			}
		}

		const root: HostElement = elementOf(native.container)
		yield* Effect.addFinalizer(() => Effect.sync(() => (closed = true)))

		return {
			native,
			elementOf: (id: number): HostElement | undefined => {
				const node = native.nodes.get(id)
				return node && elementOf(node)
			},
			host: {
				root,
				container: native.container,
				services,
				setViewport: (next: Partial<ViewportState>) => {
					viewport = { ...viewport, ...next }
					update()
				},
			} satisfies Host,
		}
	})

/**
 * A host that draws with `draw`, for as long as the scope is open.
 *
 * ```ts
 * const host = yield* makeHost({ draw: (root) => paint(root) })
 * yield* Renderer.mount(Screen, {}, host.container).pipe(Effect.provide(host.services))
 * ```
 */
export const makeHost = ({ draw, commands = {}, ...options }: HostOptions): Effect.Effect<Host, never, Scope.Scope> =>
	Effect.gen(function* () {
		const { host, native, elementOf } = yield* watchElements(options, (root, asked) => {
			draw(root)
			for (const command of asked) {
				const [ok, result] = run(command)
				Effect.runFork(native.receive(JSON.stringify(["reply", command.request, ok, result])))
			}
		})
		const run = (command: Asked): readonly [ok: boolean, result: Json] => {
			const element = elementOf(command.id)
			const does = commands[command.name] as ((element: HostElement, args: Json) => Json | undefined) | undefined
			if (!element) return [false, "removed"]
			if (!does) return [false, "unsupported"]
			try {
				return [true, receiptOf(command, does(element, command.args))]
			} catch (error) {
				return [false, error instanceof Error ? error.message : String(error)]
			}
		}
		return host
	})
