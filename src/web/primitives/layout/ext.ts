import { webExtensionsFor } from "../../extensions.ts"
import { definePrimitive, part, type Plain, type Primitive } from "../define.ts"

export const primitive = definePrimitive("ext", ({ document, tag, outer }) => {
	const node = outer("div")
	const surface = part(document, "div", "surface")
	const content = part(document, "div", "content")
	surface.hidden = true
	node.append(surface, content)
	let ext: string | undefined
	let args: Plain | undefined
	let pending = false
	let disposed = false
	const send = (event: string, payload: Plain) => {
		const events = primitive.events
		const handler = events?.handlers[event]
		return handler !== undefined && events !== undefined && events.dispatch(event, handler, payload)
	}
	const draw = () => {
		pending = false
		if (disposed) return
		const extensions = webExtensionsFor(surface.ownerDocument)
		if (ext === undefined) delete node.dataset.ext
		else node.dataset.ext = ext
		const instance =
			ext !== undefined && args !== undefined ? extensions.mount(surface, ext, args, send) : undefined
		const drawn = instance !== undefined
		if (!drawn) extensions.dispose(surface)
		node.toggleAttribute("data-drawn", drawn)
		surface.hidden = !drawn
		if (drawn && instance.content !== undefined) {
			if (content.parentNode !== instance.content) instance.content.append(content)
			content.hidden = false
		} else {
			if (content.parentNode !== node) node.append(content)
			const hasElementChildren = Array.from(content.children).some(
				(child) => child.getAttribute("data-ts-slot") !== "fallback",
			)
			content.hidden = drawn && !hasElementChildren
		}
		for (const child of Array.from(content.children)) {
			if (child.getAttribute("data-ts-slot") === "fallback") (child as HTMLElement).hidden = drawn
		}
	}
	const primitive: Primitive = {
		tag,
		outer: node,
		content,
		set: (name, value) => {
			if (name === "args") args = value
			else if (name === "ext") ext = typeof value === "string" ? value : undefined
			else return
			// Effect UI patches one prop at a time. Never give the new renderer the old one's args.
			if (!pending && !disposed) {
				pending = true
				queueMicrotask(draw)
			}
		},
		dispose: () => {
			disposed = true
			primitive.events = undefined
			webExtensionsFor(surface.ownerDocument).dispose(surface)
		},
		events: undefined,
	}
	return primitive
})
