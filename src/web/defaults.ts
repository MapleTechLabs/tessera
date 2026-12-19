import { definePrimitive, type Plain } from "./primitives/define.ts"
import type { primitives } from "../primitives.ts"

const attribute = (node: HTMLElement, name: string, value: Plain) => {
	if (typeof value === "string") node.setAttribute(name, value)
	else node.removeAttribute(name)
}

const box = definePrimitive("box", ({ outer, self }) => {
	const node = outer("div")
	node.style.display = "flex"
	node.style.flexDirection = "column"
	return self(node, (key, value) => {
		if (key === "axis") node.style.flexDirection = value === "horizontal" ? "row" : "column"
		if (key === "gap" || key === "padding")
			node.style[key] = typeof value === "number" ? `${Math.max(0, value)}px` : ""
	})
})

const text = definePrimitive("text", ({ outer, self }) => {
	const node = outer("span")
	return self(node, (key, value) => {
		if (key === "strong") node.style.fontWeight = value === true ? "bold" : ""
	})
})

const pressable = definePrimitive("pressable", ({ outer, self }) => {
	const node = outer("button") as HTMLButtonElement
	node.type = "button"
	return self(node, (key, value) => {
		if (key === "disabled") node.disabled = value === true
		if (key === "label") attribute(node, "aria-label", value)
	})
})

const image = definePrimitive("image", ({ outer, self }) => {
	const node = outer("img") as HTMLImageElement
	node.alt = ""
	return self(node, (key, value) => {
		if (key === "src") attribute(node, key, value)
		if (key === "alt") node.alt = typeof value === "string" ? value : ""
		if (key === "width" || key === "height")
			attribute(node, key, typeof value === "number" && value > 0 ? String(value) : null)
	})
})

const input = definePrimitive("input", ({ outer, self }) => {
	const node = outer("input") as HTMLInputElement
	const primitive = self(node, (key, value) => {
		if (key === "value") {
			const next = typeof value === "string" ? value : ""
			if (node.value !== next) node.value = next
		}
		if (key === "placeholder") attribute(node, key, value)
		if (key === "label") attribute(node, "aria-label", value)
		if (key === "disabled") node.disabled = value === true
	})
	const send = (name: "change" | "submit") => {
		const events = primitive.events
		const handler = events?.handlers[name]
		if (!node.disabled && events && handler !== undefined)
			return events.dispatch(name, handler, { value: node.value })
	}
	node.oninput = () => {
		send("change")
	}
	node.onkeydown = (event) => {
		if (event.key === "Enter" && !event.isComposing && send("submit")) event.preventDefault()
	}
	return primitive
})

const renderers = { box, text, pressable, image, input } satisfies {
	[K in keyof typeof primitives]: { readonly key: K }
}
export const primitivesWeb = Object.values(renderers)
