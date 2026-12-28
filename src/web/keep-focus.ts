/** A press can replace the control it was made on: a plus becomes a count. The focus then goes to what took its place. */
import { Effect, Layer } from "effect"

const CONTROLS = 'a[href], button:not(:disabled), input:not(:disabled), textarea:not(:disabled), [tabindex="0"]'
/** How long a control may be switched off, as while it saves, before the focus goes on without it. */
const PATIENCE = 500
/** Past these it is another page, and no longer the control's place. */
const WIDEST = "main, footer, header, body"

interface Held {
	readonly control: HTMLElement
	readonly name: string
	/** Those that do the same for the next item and the one before it, for one that leaves a list. */
	readonly beside: ReadonlyArray<HTMLElement>
	/** The nearest first. */
	readonly around: ReadonlyArray<Element>
	readonly visible: boolean
	/** The page it was on. */
	readonly page: string
}

const nameOf = (control: Element): string => control.getAttribute("aria-label") ?? control.textContent ?? ""
const verbOf = (name: string) => name.split(" ")[0]
/** "Add one" of "Add one: Milk", or the whole name of a control that is not one of many. */
const kindOf = (name: string) => name.split(": ")[0]
/** "Milk" of "Add one: Milk". */
const itemOf = (name: string) => name.split(": ")[1]

export interface KeepFocusOptions {
	readonly document?: Document | undefined
	/** A selector of the app's own for what holds a whole page, besides `main`, `header`, `footer` and `body`. */
	readonly pages?: string | undefined
}

const keep = ({ document = globalThis.document, pages }: KeepFocusOptions) => {
	const widest = pages === undefined ? WIDEST : `${WIDEST}, ${pages}`

	const hold = (control: HTMLElement): Held => {
		const name = nameOf(control)
		const alike = [...(control.closest(widest) ?? document).querySelectorAll<HTMLElement>("button")].filter(
			(other) => kindOf(nameOf(other)) === kindOf(name),
		)
		const at = alike.indexOf(control)
		const around: Element[] = []
		for (let place = control.parentElement; place && !place.matches(widest); place = place.parentElement)
			around.push(place)
		const page = control.closest(widest)
		if (page) around.push(page)
		return {
			control,
			name,
			beside: [alike[at + 1], alike[at - 1]].filter((other) => other !== undefined),
			around,
			visible: control.matches(":focus-visible"),
			page: document.location.pathname,
		}
	}

	const nearest = (controls: ReadonlyArray<HTMLElement>, name: string) =>
		controls.find((control) => verbOf(nameOf(control)) === verbOf(name)) ?? controls[0]

	const controlsIn = (place: Element) =>
		[...place.querySelectorAll<HTMLElement>(CONTROLS)].filter((control) => control.checkVisibility())

	/** The nearest other control of the same item. Beside "Save" there may be a "Cancel", which nobody asked for. */
	const partner = ({ name, around }: Held) => {
		const item = itemOf(name)
		if (item === undefined) return undefined
		for (const place of around) {
			const found = controlsIn(place).find((control) => itemOf(nameOf(control)) === item)
			if (found) return found
		}
		return undefined
	}

	/** The one of the same name, else that of the item beside it, else one that does the same: "Add one" for "Add to list". */
	const successor = ({ name, around, beside }: Held) => {
		const place = around.find((place) => place.isConnected)
		if (place === undefined) return undefined
		const controls = controlsIn(place)
		return (
			controls.find((control) => nameOf(control) === name) ??
			beside.find((control) => controls.includes(control)) ??
			// Nothing but the page is left around it, where any other control is far from its place.
			(place.matches(widest) ? undefined : nearest(controls, name))
		)
	}

	let held: Held | undefined
	/** What had the focus before, for a message or a menu that is gone altogether. */
	let before: Held | undefined
	const listen = ({ target }: FocusEvent) => {
		if (!(target instanceof HTMLElement) || target === document.body) return
		if (held !== undefined && held.control !== target) before = held
		// A link is gone because it was followed, and the router has a place for the focus.
		held = target.matches("button, input, textarea") ? hold(target) : undefined
	}
	/** The focus can also go nowhere, to the background. A control that is gone or switched off lost it to a render instead. */
	const leave = ({ target, relatedTarget }: FocusEvent) => {
		if (relatedTarget !== null || held === undefined || held.control !== target) return
		const left = held
		queueMicrotask(() => {
			if (held !== left || !left.control.isConnected || left.control.matches(":disabled")) return
			// Another window has the focus, and gives it back to the control.
			if (document.activeElement === left.control) return
			before = left
			held = undefined
		})
	}
	const give = ({ visible }: Held, next: HTMLElement | undefined) => {
		// `focusVisible` is newer than the DOM types.
		const options: FocusOptions & { readonly focusVisible: boolean } = { preventScroll: true, focusVisible: visible }
		next?.focus(options)
	}
	/** The one that is switched off, and the wait for it to be on again. */
	let off: { readonly lost: Held; readonly wait: ReturnType<typeof setTimeout> } | undefined
	const settle = () => {
		clearTimeout(off?.wait)
		off = undefined
	}
	const changes = new MutationObserver(() => {
		if (off !== undefined && off.lost !== held) settle()
		if (held === undefined) return
		const lost = held
		// A browser takes the focus from a control that is switched off, but only a moment later.
		const isIdle = () => document.activeElement === document.body || document.activeElement === lost.control
		if (!isIdle()) return
		// Another page has a title for the focus, which whoever opened it gives it.
		const isLeft = () => lost.page !== document.location.pathname
		if (lost.control.isConnected) {
			if (!lost.control.matches(":disabled")) {
				if (off === undefined) return
				settle()
				if (!isLeft()) give(lost, lost.control)
			} else if (off === undefined) {
				const wait = setTimeout(() => {
					if (held === lost && lost.control.isConnected && isIdle() && !isLeft()) give(lost, partner(lost))
				}, PATIENCE)
				off = { lost, wait }
			}
			return
		}
		settle()
		held = undefined
		if (isLeft()) return
		give(lost, successor(lost) ?? (before?.control.isConnected ? before.control : undefined))
	})
	document.addEventListener("focusin", listen)
	document.addEventListener("focusout", leave)
	changes.observe(document.body, { childList: true, subtree: true, attributeFilter: ["disabled"] })
	return () => {
		settle()
		document.removeEventListener("focusin", listen)
		document.removeEventListener("focusout", leave)
		changes.disconnect()
	}
}

/** Provide it beside `WebHost.layer`. It ends with its scope. */
export const layerKeepFocus = (options: KeepFocusOptions = {}): Layer.Layer<never> =>
	Layer.effectDiscard(Effect.acquireRelease(Effect.sync(() => keep(options)), (stop) => Effect.sync(stop)))
