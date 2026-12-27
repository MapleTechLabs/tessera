/**
 * The web host: wraps `BrowserHost`'s host so `ts:*` tags get the DOM their primitive builds
 * (`primitives.ts`) while every other tag, and `Html.Host` with the document services, pass through.
 *
 * Scoped via `WebHost.layer`: acquires & releases `window` click listeners cleanly, binds
 * `WebExtensions` to `document`, reads `WebPrimitives` from `Context`, and implements the
 * unified `Tessera.Host` service with typed `HostCommandError`s.
 */
import { Renderer, type View } from "@effect/ui"
import { BrowserHost, HtmlScheduler } from "@effect/ui/html"
import { Context, Effect, Function as Fn, Layer, Result, Scheduler, type Scope } from "effect"
import * as Tessera from "../vocabulary/Tessera.ts"
import type { AnyDesignSystem } from "../style/designSystem.ts"
import { StyleContractError } from "../style/errors.ts"
import { isStyle } from "../style/style.ts"
import { isTheme } from "../style/theme.ts"
import { acquireDocumentStyleSheet, type WebStyleSheet } from "../style/web.ts"
import { bindWebExtensions, WebExtensions } from "./extensions.ts"
import { measureNode } from "./focus/measure.ts"
import { afterRemoved } from "./motion.ts"
import { watchNear } from "./near.ts"
import type { Plain } from "./primitives/define.ts"
import { type Primitive, type Registry, WebPrimitives } from "./primitives.ts"
import { revealRow, scrollTo } from "./scroll.ts"

type Handlers = Readonly<Record<string, View.Handler<unknown, any>>>

/** Semantic events to the DOM events that raise them. Extension events come through `send`. */
const domEvent = new Map([["press", "click"]])

interface ClickTracker {
	target: EventTarget | null
}

/**
 * Acquires window click listeners for the duration of the host's `Scope`, ensuring zero listener
 * leaks when hosts unmount or tests finish.
 */
const acquireClickTracker = (document: Document): Effect.Effect<ClickTracker, never, Scope.Scope> =>
	Effect.acquireRelease(
		Effect.sync(() => {
			const tracker: ClickTracker = { target: null }
			const win = document.defaultView
			const onCapture = (event: Event) => {
				tracker.target = event.target
			}
			const onBubble = () => {
				tracker.target = null
			}
			win?.addEventListener("click", onCapture, { capture: true })
			win?.addEventListener("click", onBubble)
			return { tracker, win, onCapture, onBubble }
		}),
		({ win, onCapture, onBubble }) =>
			Effect.sync(() => {
				win?.removeEventListener("click", onCapture, { capture: true })
				win?.removeEventListener("click", onBubble)
			}),
	).pipe(Effect.map(({ tracker }) => tracker))

const INTERACTIVE =
	'a[href], button, input, select, textarea, [role="button"], [role="menuitem"], [role="checkbox"], [role="switch"]'

/**
 * A click from an inner control: one the renderer marked `data-ts-inner` (a statTile's definition
 * label), or an interactive control the view placed in one of the primitive's slots (`item`'s actions).
 */
const fromInnerControl = (primitive: Primitive, tracker: ClickTracker) => {
	const target = tracker.target
	if (!(target instanceof Element)) return false
	const inner = target.closest("[data-ts-inner]")
	if (inner !== null && inner.parentElement?.closest("[data-ts]") === primitive.outer) return true
	let slot = target.closest(INTERACTIVE)?.closest("[data-ts-slot]") ?? null
	while (slot !== null) {
		const owner = slot.parentElement?.closest('[data-ts]:not([data-ts="slot"])') ?? null
		if (owner === primitive.outer) return true
		slot = owner?.closest("[data-ts-slot]") ?? null
	}
	return false
}

/** The link a primitive draws as its own box (`item`'s control, `link`), if it draws one now. */
const ownLink = (primitive: Primitive) =>
	primitive.outer.matches("a[href]") ? primitive.outer : primitive.outer.querySelector(":scope > a[href]")

const isPlain = (payload: unknown) => {
	// SAFETY: a `click` payload from BrowserHost (`button` and the four modifiers, `html/internal/payload.ts`).
	const click = payload as {
		button?: number
		meta?: boolean
		ctrl?: boolean
		shift?: boolean
		alt?: boolean
	}
	return (click.button ?? 0) === 0 && !click.meta && !click.ctrl && !click.shift && !click.alt
}

const pressDispatch =
	(
		primitive: Primitive,
		tracker: ClickTracker,
		dispatch: Parameters<Renderer.Host<Node>["setEvents"]>[2],
	) =>
	(...[event, handler, payload, onMessage]: Parameters<Renderer.Dispatch>) => {
		if (event !== "click") return dispatch(event, handler, payload)
		if (fromInnerControl(primitive, tracker)) return false
		if (ownLink(primitive) === null) return dispatch(event, handler, {})
		if (!isPlain(payload)) return false
		return dispatch(
			event,
			handler,
			{},
			onMessage === undefined
				? undefined
				: (options) => onMessage({ ...options, preventDefault: true }),
		)
	}

export interface WebHostOptions {
	readonly document?: Document | undefined
	/**
	 * When set, strictly enforces that every rendered `ts:*` element's styles and themes belong to
	 * this `DesignSystem`, and rejects raw numeric primitive props (`box.padding/gap/width/height`,
	 * `text.size`, `image.width/height`). Catches `as any` bypasses at runtime in dev/test builds.
	 */
	readonly designSystem?: AnyDesignSystem | undefined
	/** Optional observer invoked whenever a `designSystem` violation occurs before the host throws. */
	readonly onStyleViolation?: ((error: StyleContractError) => void) | undefined
}

export interface WebHostShape {
	readonly document: Document
	readonly host: Renderer.Host<Node>
	readonly registry: Registry
	readonly styleSheet: WebStyleSheet
}

const targetElement = (node: Tessera.HostNode): HTMLElement => {
	const element = node as HTMLElement
	return element.querySelector<HTMLElement>("[data-ts-focus]") ?? element
}

const makeCommands = ({ primitiveOf }: Registry): Tessera.Host["Service"] => ({
	setFocus: Effect.fn("tessera.web.setFocus")(function* (node, focused) {
		const command = focused ? "focus" : "blur"
		const element = targetElement(node)
		if (
			!element.isConnected ||
			(focused && (element.matches(":disabled") || element.closest("[inert]")))
		) {
			return yield* Effect.fail(
				new Tessera.CommandRefusedError({ command, reason: "focus unavailable" }),
			)
		}
		try {
			if (focused) element.focus()
			else element.blur()
		} catch (error) {
			return yield* Effect.fail(
				new Tessera.CommandRefusedError({ command, reason: String(error) }),
			)
		}
		if (!element.isConnected || (element.ownerDocument.activeElement === element) !== focused) {
			return yield* Effect.fail(
				new Tessera.CommandRefusedError({ command, reason: "focus unavailable" }),
			)
		}
		return { focused }
	}),

	select: Effect.fn("tessera.web.select")(function* (node, range) {
		if (!Tessera.validRange(range)) {
			return yield* Effect.fail(
				new Tessera.CommandRefusedError({ command: "select", reason: "invalid range" }),
			)
		}
		const element = targetElement(node)
		if (!element.isConnected) {
			return yield* Effect.fail(
				new Tessera.CommandRefusedError({ command: "select", reason: "selection unavailable" }),
			)
		}
		const primitive = primitiveOf(node as Node)
		try {
			if (primitive?.select) {
				if (!primitive.readSelection) {
					return yield* Effect.fail(
						new Tessera.CommandRefusedError({
							command: "select",
							reason: "selection readback unavailable",
						}),
					)
				}
				primitive.select(range.start, range.end)
				const observed = primitive.readSelection()
				if (
					!element.isConnected ||
					!element.contains(element.ownerDocument.activeElement) ||
					!observed ||
					observed.start !== range.start ||
					observed.end !== range.end
				) {
					return yield* Effect.fail(
						new Tessera.CommandRefusedError({ command: "select", reason: "selection unavailable" }),
					)
				}
				return { ...observed, focused: true as const }
			}
			if (
				!(element instanceof HTMLInputElement || element instanceof HTMLTextAreaElement) ||
				element.disabled
			) {
				return yield* Effect.fail(
					new Tessera.CommandRefusedError({ command: "select", reason: "selection unavailable" }),
				)
			}
			element.focus()
			if (element.ownerDocument.activeElement !== element) {
				return yield* Effect.fail(
					new Tessera.CommandRefusedError({ command: "select", reason: "selection unavailable" }),
				)
			}
			element.setSelectionRange(range.start, range.end)
			if (element.selectionStart !== range.start || element.selectionEnd !== range.end) {
				return yield* Effect.fail(
					new Tessera.CommandRefusedError({ command: "select", reason: "selection unavailable" }),
				)
			}
			return { focused: true as const, start: element.selectionStart, end: element.selectionEnd }
		} catch (error) {
			return yield* Effect.fail(
				new Tessera.CommandRefusedError({ command: "select", reason: String(error) }),
			)
		}
	}),

	scrollTo: Effect.fn("tessera.web.scrollTo")((node, to) => scrollTo(node, to)),
	revealRow: Effect.fn("tessera.web.revealRow")((node, to) => revealRow(node, to)),
	measure: Effect.fn("tessera.web.measure")(function* (node) {
		if (!(node instanceof Node) || !node.isConnected) {
			return yield* Effect.fail(
				new Tessera.CommandRefusedError({ command: "measure", reason: "unmounted" }),
			)
		}
		return measureNode(node)
	}),
})

const STRICT_FORBIDDEN_PROPS: Readonly<Record<string, ReadonlySet<string>>> = {
	"ts:box": new Set(["padding", "gap", "width", "height"]),
	"ts:text": new Set(["size"]),
	"ts:image": new Set(["width", "height"]),
}

const checkStrictProp = (
	designSystem: AnyDesignSystem | undefined,
	onViolation: ((error: StyleContractError) => void) | undefined,
	tag: string,
	name: string,
	value: unknown,
): void => {
	if (!designSystem || value === undefined || value === null || value === false) return
	const fail = (err: StyleContractError): never => {
		onViolation?.(err)
		throw err
	}
	if (name === Tessera.STYLE_PROP) {
		try {
			designSystem.assertStyle(value, `${tag}.style`)
		} catch (e) {
			if (e instanceof StyleContractError) fail(e)
			throw e
		}
		return
	}
	if (name === Tessera.THEME_PROP) {
		try {
			designSystem.assertTheme(value, `${tag}.theme`)
		} catch (e) {
			if (e instanceof StyleContractError) fail(e)
			throw e
		}
		return
	}
	if (STRICT_FORBIDDEN_PROPS[tag]?.has(name)) {
		fail(
			new StyleContractError({
				reason: `[${designSystem.name}] ${tag}.${name}: raw numeric primitive prop is forbidden under strict design system enforcement; use ${designSystem.name}.style() / ${designSystem.name}.layout() with tokens instead`,
			}),
		)
	}
}

const wrapRendererHost = (
	inner: Renderer.Host<Node>,
	document: Document,
	registry: Registry,
	tracker: ClickTracker,
	styleSheet: WebStyleSheet,
	designSystem?: AnyDesignSystem,
	onStyleViolation?: (error: StyleContractError) => void,
): Renderer.Host<Node> => {
	const { create, release } = registry
	const primitives = new WeakMap<Node, Primitive>()
	const owners = new WeakMap<Node, Node>()
	const contentOf = (node: Node) => primitives.get(node)?.content ?? node

	return {
		...inner,
		createElement: (tag, props) => {
			if (tag.startsWith("ts:")) {
				if (designSystem) {
					for (const [k, v] of Object.entries(props)) {
						checkStrictProp(designSystem, onStyleViolation, tag, k, v)
					}
				}
				if (props[Tessera.ANNOTATIONS_PROP]) {
					Result.getOrThrow(
						Tessera.resolvePresentationResult(tag, props[Tessera.ANNOTATIONS_PROP], false),
					)
				}
			}
			const primitive = tag.startsWith("ts:") ? create(document, tag, props) : undefined
			if (primitive === undefined) return inner.createElement(tag, props)
			primitives.set(primitive.outer, primitive)
			if (primitive.content !== primitive.outer) owners.set(primitive.content, primitive.outer)
			return primitive.outer
		},
		setAttr: (node, name, value, previous) => {
			if (!primitives.has(node)) inner.setAttr(node, name, value, previous)
		},
		normalizeAttrs: (node, attrs) =>
			primitives.has(node) || inner.normalizeAttrs === undefined
				? attrs
				: inner.normalizeAttrs(node, attrs),
		setProp: (node, name, value) => {
			const primitive = primitives.get(node)
			if (primitive === undefined) inner.setProp(node, name, value)
			else if (name === Tessera.ANNOTATIONS_PROP) {
				Result.getOrThrow(Tessera.resolvePresentationResult(primitive.tag, value, false))
			} else if (name === Tessera.KEY_PROP) {
				if (!(node instanceof Element)) return
				if (typeof value === "string") node.setAttribute("data-ts-key", value)
				else node.removeAttribute("data-ts-key")
			} else if (name === Tessera.STYLE_PROP) {
				checkStrictProp(designSystem, onStyleViolation, primitive.tag, name, value)
				if (!(node instanceof HTMLElement)) return
				styleSheet.applyStyle(node, isStyle(value) ? value : undefined)
			} else if (name === Tessera.THEME_PROP) {
				checkStrictProp(designSystem, onStyleViolation, primitive.tag, name, value)
				if (!(node instanceof HTMLElement)) return
				styleSheet.applyTheme(node, isTheme(value) ? value : undefined)
			} else if (name === Tessera.GROUP_PROP) {
				if (!(node instanceof Element)) return
				if (value === true) node.setAttribute("data-ts-group", "")
				else if (typeof value === "string") node.setAttribute("data-ts-group", value)
				else node.removeAttribute("data-ts-group")
			} else {
				checkStrictProp(designSystem, onStyleViolation, primitive.tag, name, value)
				primitive.set(name, value as Plain)
			}
		},
		insertBefore: (parent, node, ref) => inner.insertBefore(contentOf(parent), node, ref),
		remove: (node) => {
			release(node)
			inner.remove(node)
			afterRemoved(node)
		},
		parentOf: (node) => {
			const parent = inner.parentOf(node)
			return parent === undefined ? undefined : (owners.get(parent) ?? parent)
		},
		setEvents: (node, handlers: Handlers, dispatch, options) => {
			const primitive = primitives.get(node)
			if (primitive === undefined) return inner.setEvents(node, handlers, dispatch, options)
			primitive.events = { handlers, dispatch }
			if (handlers.near !== undefined)
				watchNear(primitive.content, (rows) => {
					const near = primitive.events?.handlers.near
					if (near !== undefined) primitive.events?.dispatch("near", near, rows)
					return near !== undefined
				})
			const mapped: Record<string, View.Handler<unknown, any>> = {}
			for (const [name, handler] of Object.entries(handlers)) {
				const dom = primitive.handlesPress ? undefined : domEvent.get(name)
				if (dom !== undefined) mapped[dom] = handler
			}
			const press: Record<string, View.EventOptions> =
				mapped.click === undefined ? {} : { click: { preventDefault: true } }
			inner.setEvents(node, mapped, pressDispatch(primitive, tracker, dispatch), press)
		},
		elements: [Tessera.name, ...(inner.elements === "any" ? [] : inner.elements)],
	}
}

export type WebHostLayerOutput =
	| WebHost
	| Renderer.Renderer
	| Tessera.Host
	| Layer.Success<ReturnType<typeof BrowserHost.layer>>

export class WebHost extends Context.Service<WebHost, WebHostShape>()("@mapletechlabs/tessera/WebHost") {
	/**
	 * Scoped web host layer. Override `WebPrimitives` or `WebExtensions` via `Layer.provide(...)`.
	 * Automatically releases `window` click listeners and document bindings when the Scope closes.
	 */
	static layer = (options?: WebHostOptions): Layer.Layer<WebHostLayerOutput> =>
		Layer.effectContext(
			Effect.gen(function* () {
				const document = options?.document ?? globalThis.document
				const registry = yield* WebPrimitives
				const extensions = yield* WebExtensions
				yield* bindWebExtensions(document, extensions)
				const tracker = yield* acquireClickTracker(document)
				const styleSheet = yield* Effect.acquireRelease(
					Effect.sync(() => acquireDocumentStyleSheet(document)),
					(sheet) => Effect.sync(() => sheet.dispose()),
				)
				const context = yield* Layer.build(BrowserHost.layer({ document }))
				const inner = Context.get(context, Renderer.Renderer).host as Renderer.Host<Node>
				const host = wrapRendererHost(
					inner,
					document,
					registry,
					tracker,
					styleSheet,
					options?.designSystem,
					options?.onStyleViolation,
				)
				const commands = makeCommands(registry)
				return context.pipe(
					Context.add(WebHost, { document, host, registry, styleSheet }),
					Context.add(Renderer.Renderer, { host }),
					Context.add(Tessera.Host, commands),
					Context.add(Scheduler.Scheduler, HtmlScheduler.make()),
				)
			}),
		)
}

/** Keep the web host alive for the lifetime of the mount, composable with `Layer.provide`. */
export const withWebHost: {
	(
		options?: WebHostOptions,
	): <A, E, R>(
		mounting: Effect.Effect<A, E, R>,
	) => Layer.Layer<never, E, Exclude<R, WebHostLayerOutput | Scope.Scope>>
	<A, E, R>(
		mounting: Effect.Effect<A, E, R>,
		options?: WebHostOptions,
	): Layer.Layer<never, E, Exclude<R, WebHostLayerOutput | Scope.Scope>>
} = Fn.dual(
	(args) => Effect.isEffect(args[0]),
	<A, E, R>(mounting: Effect.Effect<A, E, R>, options?: WebHostOptions) =>
		Layer.effectDiscard(mounting).pipe(Layer.provide(WebHost.layer(options))),
)
