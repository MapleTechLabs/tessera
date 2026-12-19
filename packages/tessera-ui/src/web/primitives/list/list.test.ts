// @vitest-environment happy-dom
import { expect, it, vi } from "vitest"
import { primitive } from "./list.ts"

it("defers overlay clearance changes out of resize delivery and remeasures the current bar", () => {
	const view = document.defaultView!
	const frames: FrameRequestCallback[] = []
	let notify: (() => void) | undefined
	const resize = view.ResizeObserver
	class Observer {
		constructor(callback: ResizeObserverCallback) {
			notify = () => callback([], this)
		}
		observe() {}
		unobserve() {}
		disconnect() {}
	}
	view.ResizeObserver = Observer
	const frame = vi
		.spyOn(view, "requestAnimationFrame")
		.mockImplementation((callback) => frames.push(callback))
	try {
		const list = primitive.create({
			document,
			tag: "ts:list",
			outer: (tag) => document.createElement(tag),
			self: () => {
				throw new Error("unexpected self")
			},
		})
		document.body.append(list.outer)
		const slot = document.createElement("div")
		slot.dataset.tsSlot = "overlay"
		slot.append(document.createElement("button"))
		list.content.append(slot)
		let height = 24
		slot.getBoundingClientRect = () => new DOMRect(0, 0, 300, height)
		const room = () => list.outer.style.getPropertyValue("--ts-list-overlay")
		expect(notify).toBeDefined()
		const previous = room()
		notify!()
		notify!()
		expect(room()).toBe(previous)
		expect(frames).toHaveLength(1)
		height = 48
		frames.shift()!(0)
		expect(room()).toBe("calc(48px + var(--ts-space-2))")
		notify!()
		list.dispose?.()
		slot.replaceChildren()
		for (const deliver of frames) deliver(1)
		expect(room()).toBe("calc(48px + var(--ts-space-2))")
	} finally {
		frame.mockRestore()
		view.ResizeObserver = resize
		document.body.replaceChildren()
	}
})
