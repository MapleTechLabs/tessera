/**
 * A server sends a page as plain HTML (`markup.ts`) and the app draws its own copy. The copy is drawn out of sight and
 * swapped in once it is complete, so the page never blinks and nothing has to match node by node.
 */
import { Duration, Effect, Schedule } from "effect"

const LOOK_EVERY = Schedule.spaced("16 millis")

export interface TakeoverOptions {
	/** The served page's own `<style>`, which goes with it. */
	readonly style?: HTMLElement | null | undefined
	/** Whether the copy shows what the served page does. Left out, it does as soon as there is anything in it. */
	readonly isDrawn?: ((container: HTMLElement) => boolean) | undefined
	/** The served page can be read meanwhile, which beats blanks in its place. */
	readonly drawnWithin?: Duration.Input | undefined
	/** Pictures in these are not waited for, such as those of a placeholder. */
	readonly blank?: string | undefined
	readonly decodedWithin?: Duration.Input | undefined
	/** Runs right before the swap, for what has to end in the served page first. */
	readonly before?: Effect.Effect<void> | undefined
}

export interface Stage {
	/** Where the app draws itself. */
	readonly container: HTMLElement
	/** Shows it, once there is something to show. Run it beside the mount. */
	readonly reveal: Effect.Effect<void>
}

const isInView = (image: HTMLImageElement) => {
	const { top, bottom } = image.getBoundingClientRect()
	return bottom > 0 && top < (image.ownerDocument.defaultView?.innerHeight ?? 0)
}

const decoded = (container: HTMLElement, blank: string | undefined) =>
	Effect.forEach(
		[...container.querySelectorAll("img")].filter(
			(image) => (blank === undefined || image.closest(blank) === null) && isInView(image),
		),
		// A picture that will not decode is no reason to wait.
		(image) => Effect.ignore(Effect.tryPromise(() => image.decode())),
		{ concurrency: "unbounded", discard: true },
	)

/** A script may not fill in a file field. */
const FIELDS = 'input:not([type="file"]), textarea'
type Field = HTMLInputElement | HTMLTextAreaElement
const isField = (node: Element): node is Field => node.matches(FIELDS)

/** Text typed into the served page before the app was ready stays typed. */
const carryInput = (served: HTMLElement, drawn: HTMLElement) => {
	const from = served.ownerDocument.activeElement
	if (from === null || !served.contains(from) || !isField(from)) return
	const name = from.getAttribute("aria-label")
	const alike = (page: HTMLElement) =>
		[...page.querySelectorAll<Field>(FIELDS)].filter((field) => field.getAttribute("aria-label") === name)
	const [theirs, own] = [alike(served), alike(drawn)]
	// By its place among those of its name. Where the pages differ in those, a name is still worth following.
	const to = own.length === theirs.length ? own[theirs.indexOf(from)] : name === null ? undefined : own[0]
	if (to === undefined) return
	to.value = from.value
	to.focus()
	if (from.value !== "") to.dispatchEvent(new Event("input", { bubbles: true }))
}

/** `served` is the element the server filled. An empty one is drawn into as it is. */
export const makeStage = (served: HTMLElement, options: TakeoverOptions = {}): Stage => {
	if (served.childElementCount === 0) return { container: served, reveal: Effect.void }
	const {
		style,
		isDrawn = (container) => container.childElementCount > 0,
		drawnWithin = "10 seconds",
		blank,
		decodedWithin = "1 second",
		before = Effect.void,
	} = options
	const container = served.ownerDocument.createElement("div")
	container.className = served.className
	container.style.cssText = "visibility: hidden; position: absolute; inset: 0;"
	served.after(container)
	return {
		container,
		reveal: Effect.gen(function* () {
			// After the app's own rules, so the served page keeps its look until it goes.
			if (style) served.ownerDocument.head.append(style)
			yield* Effect.sync(() => isDrawn(container)).pipe(
				Effect.repeat({ until: (drawn: boolean) => drawn, schedule: LOOK_EVERY }),
				Effect.timeoutOption(Duration.fromInputUnsafe(drawnWithin)),
			)
			yield* Effect.timeoutOption(decoded(container, blank), Duration.fromInputUnsafe(decodedWithin))
			yield* before
			container.removeAttribute("style")
			carryInput(served, container)
			served.remove()
			style?.remove()
		}),
	}
}
