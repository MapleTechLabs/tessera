// @vitest-environment happy-dom
import { afterEach, expect, it, vi } from "vitest"
import { afterRemoved, onRemoved, playThen, stop } from "@mapletechlabs/tessera/web/motion"

afterEach(() => {
	vi.unstubAllGlobals()
})

it("only the current exit can release a panel and a loop cannot hold it open", async () => {
	const panel = document.createElement("div")
	class Effect {
		target = panel
		constructor(readonly endTime: number) {}
		getComputedTiming() {
			return { endTime: this.endTime }
		}
	}
	vi.stubGlobal("KeyframeEffect", Effect)
	const pending: (() => void)[] = []
	Object.defineProperty(panel, "getAnimations", {
		value: () => [
			{ effect: new Effect(Infinity), finished: new Promise(() => {}) },
			{ effect: new Effect(160), finished: new Promise<void>((resolve) => pending.push(resolve)) },
		],
	})
	const done = vi.fn()
	playThen(panel, "exit", done)
	stop(panel, "exit")
	playThen(panel, "exit", done)
	const [stale, current] = pending
	if (!stale || !current) throw Error("Expected both exit animations")
	stale()
	await new Promise((resolve) => setTimeout(resolve, 0))
	expect(done).not.toHaveBeenCalled()
	expect(panel.dataset.motion).toBe("exit")
	current()
	await new Promise((resolve) => setTimeout(resolve, 0))
	expect(done).toHaveBeenCalledOnce()
	expect(panel.dataset.motion).toBeUndefined()
})

it("releases synchronously without a motion", () => {
	const done = vi.fn()
	playThen(document.createElement("div"), "exit", done)
	expect(done).toHaveBeenCalledOnce()
})

it("runs a custom element's exit hook when its parent is removed", () => {
	const parent = document.createElement("section")
	const child = document.createElement("div")
	parent.append(child)
	const linger = vi.fn()
	onRemoved(child, linger)
	afterRemoved(parent)
	expect(linger).toHaveBeenCalledOnce()
})
