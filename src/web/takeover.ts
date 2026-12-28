/**
 * A server sends a page as plain HTML (`markup.ts`) and the app draws its own copy. The copy is drawn out of sight and
 * swapped in once it is complete, so the page never blinks and nothing has to match node by node.
 */
import { Duration, Effect, Schedule } from "effect"

const until = (holds: () => boolean, every: Duration.Input = "16 millis") =>
	Effect.repeat(Effect.sync(holds), { until: (held: boolean) => held, schedule: Schedule.spaced(every) })

export interface TakeoverOptions {
	/** The served page's own `<style>`, which goes with it. */
	readonly style?: HTMLElement | null | undefined
	/** Whether the copy shows what the served page does. Left out, it does as soon as there is anything in it. */
	readonly isDrawn?: ((container: HTMLElement) => boolean) | undefined
	/** The served page can be read meanwhile, which beats blanks in its place. After this, blanks will do. */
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

/** Whether anything is drawn in it, be it only words. A renderer's comments do not count. */
const isFilled = (container: HTMLElement) => container.childElementCount > 0 || (container.textContent ?? "").trim() !== ""

/** A script may not fill in a file field. */
const FIELDS = 'input:not([type="file"]), textarea'
type Field = HTMLInputElement | HTMLTextAreaElement

/** The app's own copy of a served field: by its place among those of its name, as a name may stand for several. */
const copyOf = (from: Field, served: HTMLElement, drawn: HTMLElement): Field | undefined => {
	const name = from.getAttribute("aria-label")
	const alike = (page: HTMLElement) =>
		[...page.querySelectorAll<Field>(FIELDS)].filter((field) => field.getAttribute("aria-label") === name)
	const [theirs, own] = [alike(served), alike(drawn)]
	// Without a name there is only the place, which says nothing where the pages differ.
	return name === null && own.length !== theirs.length ? undefined : own[theirs.indexOf(from)]
}

/** What a field holds that nobody touched: a browser puts a slider without a value in the middle. */
const untouched = (field: Field): string => {
	if (!(field instanceof HTMLInputElement) || field.hasAttribute("value")) return field.defaultValue
	const fresh = field.ownerDocument.createElement("input")
	for (const { name, value } of field.attributes) if (name !== "type") fresh.setAttribute(name, value)
	// Last, as this is what picks the value, from the smallest and the largest.
	fresh.type = field.type
	return fresh.value
}

/** What someone typed into the served page before the app was ready stays typed, and so does the place of the cursor. */
const carryInput = (served: HTMLElement, drawn: HTMLElement) => {
	const active = served.ownerDocument.activeElement
	for (const from of served.querySelectorAll<Field>(FIELDS)) {
		const to = copyOf(from, served, drawn)
		if (to === undefined) continue
		const isTyped = from.value !== untouched(from) && from.value !== to.value
		if (isTyped) to.value = from.value
		if (from === active) {
			to.focus()
			// Null for a kind without a cursor, such as a number.
			const { selectionStart, selectionEnd, selectionDirection } = from
			if (selectionStart !== null && to.selectionStart !== null)
				to.setSelectionRange(selectionStart, selectionEnd, selectionDirection ?? undefined)
		}
		if (isTyped) to.dispatchEvent(new Event("input", { bubbles: true }))
	}
}

/** `served` is the element the server filled. An empty one is drawn into as it is. */
export const makeStage = (served: HTMLElement, options: TakeoverOptions = {}): Stage => {
	if (!isFilled(served)) return { container: served, reveal: Effect.void }
	const {
		style,
		isDrawn = isFilled,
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
			yield* Effect.timeoutOption(
				until(() => isDrawn(container)),
				Duration.fromInputUnsafe(drawnWithin),
			)
			// An app that failed or is still on its way has nothing to show, and must not take the page away.
			yield* until(() => isFilled(container), "100 millis")
			yield* Effect.timeoutOption(decoded(container, blank), Duration.fromInputUnsafe(decodedWithin))
			yield* before
			// The app may have given it styles of its own.
			for (const name of ["visibility", "position", "inset"]) container.style.removeProperty(name)
			if (!container.getAttribute("style")) container.removeAttribute("style")
			carryInput(served, container)
			served.remove()
			// Only now, as two elements may not share an id. What the app set itself stays.
			for (const { name, value } of served.attributes)
				if (!container.hasAttribute(name)) container.setAttribute(name, value)
			style?.remove()
		}),
	}
}
