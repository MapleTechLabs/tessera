import { bindDisclosureKeys } from "./disclosure.ts"
import { definePrimitive, type Plain, type Primitive } from "./primitives/define.ts"
import type { primitives } from "../primitives.ts"
import * as Revisions from "../native/revisions.ts"
import { holdDropped } from "./dropped.ts"

const attribute = (node: HTMLElement, name: string, value: Plain) => {
	if (typeof value === "string") node.setAttribute(name, value)
	else node.removeAttribute(name)
}
const pixels = (value: Plain) => (typeof value === "number" ? Math.max(0, value) + "px" : "")
function send(primitive: Primitive, name: string, payload: Plain = {}) {
	const events = primitive.events
	const handler = events?.handlers[name]
	return events && handler !== undefined && events.dispatch(name, handler, payload)
}

const box = definePrimitive("box", ({ document, outer, self, props = {} }) => {
	const node = outer(props.modal ? "dialog" : props.disclosure ? "details" : "div")
	const dialog = node instanceof HTMLDialogElement ? node : undefined
	const summary = props.disclosure ? document.createElement("summary") : undefined
	const content = summary ? document.createElement("div") : node
	if (summary) {
		content.dataset.tsContent = ""
		node.append(summary, content)
		if (node instanceof HTMLDetailsElement) bindDisclosureKeys(node, summary)
	}
	const style = content.style
	let persistent = props.persistent === true
	let grid = false
	const show = () => {
		if (!dialog?.isConnected || dialog.hidden || dialog.open) return
		dialog.showModal()
	}
	const primitive = self(node, (key, value) => {
		switch (key) {
			case "role":
				attribute(node, "role", value)
				break
			case "sort":
				attribute(node, "aria-sort", value)
				break
			case "choices":
				node.toggleAttribute("data-choices", value === true)
				break
			case "axis":
				if (value === "horizontal") {
					content.dataset.axis = "horizontal"
					style.flexDirection = "row"
				} else {
					delete content.dataset.axis
					style.flexDirection = ""
				}
				break
			case "gap":
			case "padding":
			case "width":
			case "height":
				style[key] = pixels(value)
				break
			case "columns":
				grid = typeof value === "number" && value > 0
				style.gridTemplateColumns = grid ? `repeat(${value}, minmax(0, 1fr))` : ""
				if (grid) content.dataset.grid = ""
				else delete content.dataset.grid
				break
			case "label":
				attribute(node, "aria-label", value)
				break
			case "hint":
				attribute(node, "title", value)
				break
			case "align":
				style.alignItems = typeof value === "string" ? value : ""
				break
			case "grow":
				style.flex = value ? "1 1 0%" : ""
				break
			case "fill":
				style.backgroundColor = value ? "currentColor" : ""
				break
			case "scroll":
				style.overflowX = value === "horizontal" ? "auto" : ""
				style.overflowY = value === "vertical" ? "auto" : ""
				break
			case "disclosure":
				if (summary) summary.textContent = String(value ?? "")
				break
			case "persistent":
				persistent = value === true
				break
			case "hidden":
				node.hidden = value === true
				if (node.hidden) content.dataset.hidden = ""
				else delete content.dataset.hidden
				if (dialog?.open && node.hidden) dialog.close()
				if (dialog && !node.hidden) queueMicrotask(show)
				break
		}
	})
	if (dialog) {
		dialog.oncancel = (event) => {
			event.preventDefault()
			if (!persistent) send(primitive, "dismiss")
		}
		const onBackdrop = (event: MouseEvent) => {
			const { left, right, top, bottom } = dialog.getBoundingClientRect()
			const { clientX: x, clientY: y } = event
			return event.target === dialog && (x < left || x > right || y < top || y > bottom)
		}
		// Selecting text can end over the backdrop, so the press has to start there too.
		let pressed = false
		dialog.addEventListener("pointerdown", (event) => {
			pressed = onBackdrop(event)
		})
		dialog.addEventListener("click", (event) => {
			if (pressed && onBackdrop(event) && !persistent) send(primitive, "dismiss")
			pressed = false
		})
		queueMicrotask(show)
	} else {
		node.addEventListener("keydown", (event) => {
			if (event.key !== "Escape" || event.defaultPrevented || event.isComposing || persistent) return
			// A dialog opened from inside this box answers Escape itself.
			const inner = event.target instanceof Element && event.target.closest("dialog")
			if (inner && node.contains(inner)) return
			const trigger = node.querySelector<HTMLElement>("[aria-expanded=true]")
			if (!send(primitive, "dismiss")) return
			event.preventDefault()
			event.stopPropagation()
			trigger?.focus()
		})
	}
	let start = false,
		end = false
	content.onscroll = () => {
		const atStart = content.scrollTop <= 0
		const atEnd = content.scrollTop + content.clientHeight >= content.scrollHeight - 1
		if (atStart && !start) send(primitive, "reachStart")
		if (atEnd && !end) send(primitive, "reachEnd")
		start = atStart
		end = atEnd
	}
	return Object.assign(primitive, { content })
})

const text = definePrimitive("text", ({ outer, self, props = {} }) => {
	// Search engines and screen readers look for the real tags. The tag stays, so a later change is told by the role.
	const tag = typeof props.heading === "string" ? `h${props.heading}` : "span"
	const node = outer(tag)
	return self(node, (key, value) => {
		if (key === "heading") {
			attribute(node, "role", value ? "heading" : tag === "span" ? null : "none")
			attribute(node, "aria-level", value)
		}
		if (key === "strong") node.style.fontWeight = value === true ? "bold" : ""
		if (key === "italic") node.style.fontStyle = value ? "italic" : ""
		if (key === "strike") node.style.textDecoration = value ? "line-through" : ""
		if (key === "size") node.style.fontSize = pixels(value)
		if (key === "mono") node.style.fontFamily = value ? "monospace" : ""
		if (key === "truncate") {
			node.style.textOverflow = value ? "ellipsis" : ""
			node.style.whiteSpace = value ? "nowrap" : ""
			node.style.overflow = value ? "hidden" : ""
		}
	})
})

const pressable = definePrimitive("pressable", ({ outer, self, props = {} }) => {
	const node = outer(props.href ? "a" : "button")
	if (node instanceof HTMLButtonElement) node.type = "button"
	let disabled = false
	let href: Plain = null
	let selected: Plain = null
	let mixed = false
	const primitive = self(node, (key, value) => {
		if (key === "href") href = value
		if (key === "disabled") {
			disabled = value === true
			if (node instanceof HTMLButtonElement) node.disabled = disabled
			else attribute(node, "aria-disabled", disabled ? "true" : null)
			if (disabled) node.dataset.disabled = ""
			else delete node.dataset.disabled
		}
		if (node instanceof HTMLAnchorElement) attribute(node, "href", disabled ? null : href)
		if (key === "label") attribute(node, "aria-label", value)
		if (key === "expanded") attribute(node, "aria-expanded", typeof value === "boolean" ? String(value) : null)
		if (key === "selected" || key === "mixed") {
			if (key === "selected") selected = value
			else mixed = value === true
			if (node instanceof HTMLAnchorElement) attribute(node, "aria-current", selected === true ? "true" : null)
			else attribute(node, "aria-pressed", mixed ? "mixed" : typeof selected === "boolean" ? String(selected) : null)
			node.toggleAttribute("data-selected", selected === true)
		}
	})
	node.onpointerenter = () => {
		if (!disabled) send(primitive, "hover", { active: true })
	}
	node.onpointerleave = () => {
		if (!disabled) send(primitive, "hover", { active: false })
	}
	node.oncontextmenu = (event) => {
		if (!disabled && send(primitive, "longPress")) event.preventDefault()
	}
	node.addEventListener(
		"click",
		(event) => {
			if (disabled) {
				event.preventDefault()
				event.stopPropagation()
			}
		},
		true,
	)
	return primitive
})

const image = definePrimitive("image", ({ outer, self, props = {} }) => {
	const node = outer(props.template ? "span" : "img")
	if (node instanceof HTMLImageElement) node.alt = ""
	else {
		node.style.backgroundColor = "currentColor"
		node.style.maskSize = "contain"
		node.style.maskRepeat = "no-repeat"
	}
	return self(node, (key, value) => {
		if (node instanceof HTMLImageElement) {
			if (key === "src") attribute(node, key, value)
			if (key === "alt") node.alt = typeof value === "string" ? value : ""
		} else {
			if (key === "src")
				node.style.maskImage = typeof value === "string" ? "url(" + JSON.stringify(value) + ")" : ""
			if (key === "alt") attribute(node, "aria-label", value)
		}
		if (key === "width" || key === "height") node.style[key] = pixels(value)
	})
})

const input = definePrimitive("input", ({ outer, self, props = {} }) => {
	const node = outer(props.kind === "multiline" ? "textarea" : "input") as
		| HTMLInputElement
		| HTMLTextAreaElement
	node.dataset.tsFocus = ""
	const setType = (value: unknown) => {
		if (node instanceof HTMLInputElement)
			node.type = value === "dateTime" ? "datetime-local" : typeof value === "string" ? value : "text"
	}
	setType(props.kind)
	let state: Revisions.Field | undefined
	let controlled: string | undefined
	function apply(step: ReturnType<typeof Revisions.edit>) {
		state = step.field
		if (node.value !== state.text) node.value = state.text
		if (step.change) send(primitive, "edit", { ...step.change })
	}
	const primitive = self(node, (key, value) => {
		if (key === "kind") setType(value)
		if (key === "state") {
			const incoming = Revisions.decode(value)
			if (incoming) apply(Revisions.receive(state ?? Revisions.initial, incoming))
			else state = undefined
		}
		if (key === "hint") attribute(node, "aria-description", value)
		if (key === "invalid") attribute(node, "aria-invalid", value ? "true" : null)
		if (key === "required") node.required = value === true
		if (key === "mono") node.style.fontFamily = value ? "monospace" : ""
		if (key === "submitLabel") attribute(node, "enterkeyhint", value)
		if (key === "autofocus" && value)
			queueMicrotask(() => {
				if (node.isConnected) node.focus()
			})
		if (key === "value" && node.type !== "file") {
			const next = typeof value === "string" ? value : ""
			controlled = typeof value === "string" ? value : undefined
			if (node.value !== next) node.value = next
		}
		if (key === "placeholder" || key === "min" || key === "max" || key === "accept" || key === "autocomplete")
			attribute(node, key, value)
		if (key === "maxLength" || key === "step")
			attribute(node, key, typeof value === "number" ? String(value) : null)
		if (key === "multiple") node.toggleAttribute("multiple", value === true)
		if (key === "label") attribute(node, "aria-label", value)
		if (key === "disabled") {
			node.disabled = value === true
			if (node.disabled) node.dataset.disabled = ""
			else delete node.dataset.disabled
		}
		if (key === "readOnly") node.readOnly = value === true
	})
	const files = (list?: FileList | null) => {
		if (!list?.length || node.disabled || node.readOnly || !primitive.events?.handlers.files) return false
		holdDropped(list)
		return send(primitive, "files", { count: list.length })
	}
	node.onpaste = (e) => {
		if (files(e.clipboardData?.files)) e.preventDefault()
	}
	node.ondragover = (e) => {
		if (primitive.events?.handlers.files) e.preventDefault()
	}
	node.ondrop = (e) => {
		if (files(e.dataTransfer?.files)) e.preventDefault()
	}
	node.onfocus = () => {
		send(primitive, "focus")
	}
	node.onblur = () => {
		// The model may have refused a partial number, so stop showing the draft it never saw.
		if (node.type === "number" && controlled !== undefined && primitive.events?.handlers.change)
			node.value = controlled
		send(primitive, "blur")
	}
	const cursor = () => {
		if (primitive.events?.handlers.cursor && node.type !== "password")
			send(primitive, "cursor", {
				before: node.value.slice(0, node.selectionStart ?? node.value.length),
			})
	}
	node.onselect = cursor
	node.onclick = cursor
	node.oninput = (event) => {
		if (node.disabled || node.readOnly) return
		if (node instanceof HTMLInputElement && node.type === "file") {
			files(node.files)
			node.value = ""
			return
		}
		if (state) {
			const kind = event instanceof InputEvent ? event.inputType : ""
			apply(Revisions.edit(state, node.value, kind ? kind.startsWith("insert") : undefined))
		} else send(primitive, "change", { value: node.value })
		cursor()
	}
	node.onkeydown = (event) => {
		if (node.disabled || event.isComposing) return
		const chord = [
			event.ctrlKey && "ctrl",
			event.altKey && "alt",
			event.shiftKey && "shift",
			event.metaKey && "meta",
			event.key,
		]
			.filter(Boolean)
			.join("+")
		if (
			send(primitive, "key", { chord }) ||
			(event.key === "Enter" &&
				node.type !== "textarea" &&
				(state
					? send(primitive, "commit", { ...Revisions.current(state) })
					: send(primitive, "submit", { value: node.value })))
		)
			event.preventDefault()
	}
	return primitive
})
const renderers = { box, text, pressable, image, input } satisfies {
	[K in keyof typeof primitives]: { readonly key: K }
}
export const primitivesWeb = Object.values(renderers)
