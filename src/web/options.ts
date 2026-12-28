/** `options` in a browser: a listbox whose field keeps the focus while a highlight moves through the rows. */
import { definePrimitive, send } from "./primitives/define.ts"

const ROWS = '[data-ts="pressable"]'
/** What a row has only while a field speaks for it. */
const BOUND = ["id", "role", "tabindex", "aria-selected"]

let lists = 0

/** Tells a screen reader which row is highlighted, and keeps that row in view. */
export const options = definePrimitive("options", ({ outer, self }) => {
	const node = outer("div")
	node.setAttribute("role", "listbox")
	// A browser stops at a list that scrolls, where there is nothing to do: the arrows work from the field.
	node.tabIndex = -1
	const id = `ts-options-${++lists}`
	const rows = () => [...node.querySelectorAll<HTMLElement>(ROWS)]

	let pointed: Element | null = null
	let shown: Element | undefined
	let field: Element | null | undefined
	let beside = false
	/** What the field stands in too. */
	let around: Element | null = null
	/** Of each row a field speaks for, what it had of `BOUND` before. */
	let before = new Map<HTMLElement, ReadonlyArray<string | null>>()
	const unbind = () => {
		for (const [row, had] of before)
			BOUND.forEach((name, at) => {
				const value = had[at] ?? null
				if (value === null) row.removeAttribute(name)
				else row.setAttribute(name, value)
			})
		before = new Map()
	}
	const letGo = () => {
		field?.setAttribute("aria-expanded", "false")
		field?.removeAttribute("aria-controls")
		field?.removeAttribute("aria-activedescendant")
	}
	const sync = () => {
		const now = beside ? node.parentElement : node.closest("dialog")
		if (now !== around) watch((around = now))
		const next = around?.querySelector("input")
		if (next !== field) letGo()
		field = next
		const all = rows()
		// Without a row there is a note in its place, which is only read out by itself.
		node.setAttribute("role", all.length === 0 ? "status" : "listbox")
		// Then each is a button of its own again, which Tab has to reach.
		if (!field) return unbind()
		node.id = id
		before = new Map(all.map((row) => [row, before.get(row) ?? BOUND.map((name) => row.getAttribute(name))]))
		all.forEach((row, index) => {
			row.id = `${id}-${index}`
			row.tabIndex = -1
			row.setAttribute("role", "option")
			row.setAttribute("aria-selected", String(row.hasAttribute("data-selected")))
		})
		field.setAttribute("role", "combobox")
		field.setAttribute("aria-autocomplete", "list")
		field.setAttribute("aria-expanded", String(all.length > 0))
		field.setAttribute("aria-controls", id)
		const active = all.find((row) => row.hasAttribute("data-selected"))
		if (active === undefined) field.removeAttribute("aria-activedescendant")
		else field.setAttribute("aria-activedescendant", active.id)
		// A row under the pointer is in view already, and moving it would put another one there.
		if (active !== undefined && active !== shown && active !== pointed) {
			// The first row brings its group's title along.
			if (active === all[0]) node.scrollTop = 0
			else active.scrollIntoView({ block: "nearest" })
		}
		shown = active
	}
	const changes = new MutationObserver(sync)
	const watch = (around: Element | null) => {
		changes.disconnect()
		changes.observe(node, { childList: true, subtree: true, attributeFilter: ["data-selected"] })
		// The field can be replaced while the rows stay.
		if (around) changes.observe(around, { childList: true, subtree: true })
	}
	watch(null)
	// A list that starts without rows changes nothing the observer would see.
	queueMicrotask(sync)

	const primitive = self(node, (key, value) => {
		if (key === "label") {
			if (typeof value === "string") node.setAttribute("aria-label", value)
			else node.removeAttribute("aria-label")
		}
		if (key === "beside") {
			beside = value === true
			sync()
		}
	})
	let at = { x: -1, y: -1 }
	node.addEventListener("pointermove", ({ clientX: x, clientY: y, target }) => {
		// Rows scrolling under a pointer at rest send this too, and must not take the highlight.
		if (x === at.x && y === at.y) return
		at = { x, y }
		pointed = target instanceof Element ? target.closest(ROWS) : null
		const index = rows().findIndex((row) => row === pointed)
		if (index >= 0 && !pointed?.hasAttribute("data-selected")) send(primitive, "point", { index })
	})
	// A press on a row would take the focus from the field.
	node.addEventListener("mousedown", (event) => {
		if (event.target instanceof Element && event.target.closest(ROWS)) event.preventDefault()
	})
	node.addEventListener("pointerleave", () => {
		pointed = null
	})
	const dispose = () => {
		changes.disconnect()
		letGo()
	}
	// The same object: the host gives it the handlers `send` looks for.
	return Object.assign(primitive, { dispose })
})
