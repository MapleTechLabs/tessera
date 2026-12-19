/**
 * The web host: wraps `BrowserHost`'s host so `ts:*` tags get the DOM their primitive builds
 * (`primitives.ts`) while every other tag, and `Html.Host` with the document services, pass through.
 */
import { Renderer, type View } from "@effect/ui"
import { BrowserHost, HtmlScheduler } from "@effect/ui/html"
import { Context, Effect, Layer, Scheduler } from "effect"
import { Tessera } from "../vocabulary/index.ts"
import type { Plain } from "./primitives/define.ts"
import { measureNode } from "./focus/measure.ts"
import { afterRemoved } from "./motion.ts"
import { scrollTo, revealRow } from "./primitives/list/scroll.ts"
import type { Primitive, Registry } from "./primitives.ts"

type Handlers = Readonly<Record<string, View.Handler<unknown, any>>>

/** Semantic events to the DOM events that raise them. Extension events come through `send`. */
const domEvent = new Map([["press", "click"]])

/** Tags whose renderer raises `press` itself, with its own payload (`chart`'s `{index}`). */
const ownPress = new Set(["ts:chart"])

/**
 * The target of the click being delivered, per document: a window capture listener runs before Effect
 * UI's container listener, which hands the host no target (`press-inner-controls`).
 */
const clickTargets = new WeakMap<Document, { target: EventTarget | null }>()
const watchClicks = (document: Document) => {
	if (clickTargets.has(document)) return
	const current = { target: null as EventTarget | null }
	clickTargets.set(document, current)
	const win = document.defaultView
	win?.addEventListener("click", (event) => (current.target = event.target), { capture: true })
	win?.addEventListener("click", () => (current.target = null))
}

const INTERACTIVE =
	'a[href], button, input, select, textarea, [role="button"], [role="menuitem"], [role="checkbox"], [role="switch"]'

/**
 * A click from an inner control: one the renderer marked `data-ts-inner` (a statTile's definition
 * label), or an interactive control the view placed in one of the primitive's slots (`item`'s actions).
 */
const fromInnerControl = (primitive: Primitive) => {
	const target = clickTargets.get(primitive.outer.ownerDocument)?.target
	if (!(target instanceof Element)) return false
	const inner = target.closest("[data-ts-inner]")
	if (inner !== null && inner.parentElement?.closest("[data-ts]") === primitive.outer) return true
	// Walk out through nested slots (a menu's trigger inside an item's actions) to one of ours.
	let slot = target.closest(INTERACTIVE)?.closest("[data-ts-slot]") ?? null
	while (slot !== null) {
		// A slot is itself `data-ts="slot"`; its owner is the nearest primitive above it.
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

/**
 * A press on a link the view handles is the view's: a plain click raises `press` and cancels the
 * browser's navigation, read before the press's flush can swap the link for a button; a modified click
 * (new tab, download) raises nothing and is left to the browser.
 */
const pressDispatch =
	(primitive: Primitive, dispatch: Parameters<Renderer.Host<Node>["setEvents"]>[2]) =>
	(...[event, handler, payload, onMessage]: Parameters<Renderer.Dispatch>) => {
		if (event !== "click") return dispatch(event, handler, payload)
		if (fromInnerControl(primitive)) return false
		// `press` carries no payload (`spec.ts`), never the DOM click's.
		if (ownLink(primitive) === null) return dispatch(event, handler, {})
		if (!isPlain(payload)) return false
		// The runtime fills `onMessage`'s options from the `ts:*` element's own, which hold no
		// `click`: a link that sends cancels the browser's navigation here.
		return dispatch(
			event,
			handler,
			{},
			onMessage === undefined
				? undefined
				: (options) => onMessage({ ...options, preventDefault: true }),
		)
	}

export const makeWebHost = ({ create, primitiveOf, release }: Registry) => {
	const wrapHost = (inner: Renderer.Host<Node>, document: Document): Renderer.Host<Node> => {
		const primitives = new WeakMap<Node, Primitive>()
		// A primitive's content parent, back to its outer node: what `parentOf` reports.
		const owners = new WeakMap<Node, Node>()
		const contentOf = (node: Node) => primitives.get(node)?.content ?? node
		watchClicks(document)

		return {
			...inner,
			createElement: (tag, props) => {
				if (tag.startsWith("ts:") && props[Tessera.ANNOTATIONS_PROP]) {
					Tessera.resolvePresentation(tag, props[Tessera.ANNOTATIONS_PROP], false)
				}
				const primitive = tag.startsWith("ts:") ? create(document, tag) : undefined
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
					Tessera.resolvePresentation(primitive.tag, value, false)
				} else if (name === Tessera.KEY_PROP) {
					// Keys are used for rows, anchors and `scrollTo({key})`.
					if (!(node instanceof Element)) return
					if (typeof value === "string") node.setAttribute("data-ts-key", value)
					else node.removeAttribute("data-ts-key")
				} else if (name === Tessera.SURFACE_PROP) {
					if (!(node instanceof Element)) return
					if (typeof value === "string") node.setAttribute("data-ts-surface", value)
					else node.removeAttribute("data-ts-surface")
				} else if (name === Tessera.ROLE_PROP) {
					if (!(node instanceof Element)) return
					if (typeof value === "string") node.setAttribute("data-ts-role", value)
					else node.removeAttribute("data-ts-role")
				} else if (name === Tessera.HOVER_GROUP_PROP) {
					if (!(node instanceof Element)) return
					if (value === true) node.setAttribute("data-ts-hover-group", "")
					else node.removeAttribute("data-ts-hover-group")
				}
				// SAFETY: `ts:*` props are plain data: `spec.ts` types every prop with a JSON schema.
				else primitive.set(name, value as Plain)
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
				const mapped: Record<string, View.Handler<unknown, any>> = {}
				for (const [name, handler] of Object.entries(handlers)) {
					const dom = ownPress.has(primitive.tag) ? undefined : domEvent.get(name)
					if (dom !== undefined) mapped[dom] = handler
				}
				const press: Record<string, View.EventOptions> =
					mapped.click === undefined ? {} : { click: { preventDefault: true } }
				inner.setEvents(node, mapped, pressDispatch(primitive, dispatch), press)
			},
			elements: [Tessera.name, ...(inner.elements === "any" ? [] : inner.elements)],
		}
	}

	/** The element a command acts on: a control's `data-ts-focus` part (its input), else the node. */
	const target = (node: Tessera.HostNode): HTMLElement => {
		const element = node as HTMLElement
		return element.querySelector<HTMLElement>("[data-ts-focus]") ?? element
	}
	const commands: Tessera.Host["Service"] = {
		focus: (node) => Effect.sync(() => target(node).focus()),
		blur: (node) => Effect.sync(() => target(node).blur()),
		focusChecked: (node, focused) =>
			Effect.sync((): Tessera.Outcome<Tessera.FocusReceipt> => {
				const refused = { kind: "refused", reason: "focus unavailable" } as const
				const element = target(node)
				if (
					!element.isConnected ||
					(focused && (element.matches(":disabled") || element.closest("[inert]")))
				)
					return refused
				try {
					if (focused) element.focus()
					else element.blur()
					if (!element.isConnected || (element.ownerDocument.activeElement === element) !== focused)
						return refused
					return { kind: "applied", observed: { focused } }
				} catch {
					return refused
				}
			}),
		selectChecked: (node, range) =>
			Effect.sync((): Tessera.Outcome<Tessera.SelectionReceipt> => {
				const refused = { kind: "refused", reason: "selection unavailable" } as const
				if (!Tessera.validRange(range)) return refused
				const element = target(node)
				if (!element.isConnected) return refused
				const primitive = primitiveOf(node as Node)
				try {
					if (primitive?.select) {
						if (!primitive.readSelection) return refused
						primitive.select(range.start, range.end)
						const observed = primitive.readSelection()
						if (
							!element.isConnected ||
							!element.contains(element.ownerDocument.activeElement) ||
							!observed ||
							observed.start !== range.start ||
							observed.end !== range.end
						)
							return refused
						return { kind: "applied", observed: { ...observed, focused: true } }
					}
					if (
						!(element instanceof HTMLInputElement || element instanceof HTMLTextAreaElement) ||
						element.disabled
					)
						return refused
					element.focus()
					if (element.ownerDocument.activeElement !== element) return refused
					element.setSelectionRange(range.start, range.end)
					if (element.selectionStart !== range.start || element.selectionEnd !== range.end)
						return refused
					return {
						kind: "applied",
						observed: { focused: true, start: element.selectionStart, end: element.selectionEnd },
					}
				} catch {
					return refused
				}
			}),
		scrollToChecked: (node, to) => Effect.promise(() => revealRow(node, to)),
		scrollTo: (node, to) => Effect.sync(() => scrollTo(node, to)),
		measure: (node) => Effect.sync(() => measureNode(node as Node)),
		// A2: focuses the field and selects `start..end` (clamped by the browser); a primitive that is
		// not a native field (the composer's editor) maps the offsets itself.
		select: (node, range) =>
			Effect.sync(() => {
				const own = primitiveOf(node as Node)?.select
				if (own !== undefined) return own(range.start, range.end)
				const field = target(node)
				if (!(field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement)) return
				field.focus()
				field.setSelectionRange(range.start, range.end)
			}),
	}

	/**
	 * `BrowserHost.layer()` with its `Renderer` wrapped, plus `Tessera.Host` and the scheduler
	 * `BrowserHost.mount` would have given (a `hazel` root mounts with `Renderer.mount`).
	 */
	const layer = (options?: {
		readonly document?: Document | undefined
	}): Layer.Layer<Renderer.Renderer | Tessera.Host | Layer.Success<ReturnType<typeof BrowserHost.layer>>> =>
		Layer.effectContext(
			Effect.gen(function* () {
				const document = options?.document ?? globalThis.document
				const context = yield* Layer.build(BrowserHost.layer({ document }))
				const inner = Context.get(context, Renderer.Renderer).host as Renderer.Host<Node>
				return context.pipe(
					Context.add(Renderer.Renderer, { host: wrapHost(inner, document) }),
					Context.add(Tessera.Host, commands),
					Context.add(Scheduler.Scheduler, HtmlScheduler.make()),
				)
			}),
		)

	return { wrapHost, layer }
}
