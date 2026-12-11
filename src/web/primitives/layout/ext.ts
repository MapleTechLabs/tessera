import { dispose, mountExtension } from "../../extensions.ts"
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
		if (ext === undefined) delete node.dataset.ext
		else node.dataset.ext = ext
		const drawn = ext !== undefined && args !== undefined && mountExtension(surface, ext, args, send)
		if (!drawn) dispose(surface)
		node.toggleAttribute("data-drawn", drawn)
		surface.hidden = !drawn
		content.hidden = drawn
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
			dispose(surface)
		},
		events: undefined,
	}
	return primitive
})
