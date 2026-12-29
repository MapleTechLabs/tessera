// @vitest-environment happy-dom
import { ElementCommands, Viewport } from "@mapletechlabs/tessera"
import { NativeHost, NativeTransport } from "@mapletechlabs/tessera/native/host"
import { WebHost } from "@mapletechlabs/tessera/web/host"
import { play } from "@mapletechlabs/tessera/web/motion"
import { Effect, Exit, Fiber, Layer, Result, Scope, Stream } from "effect"
import { describe, expect, it, vi } from "vitest"

describe("Effect-native core Tessera APIs", () => {
	it("cleans up WebHost window click listeners when its Scope closes", async () => {
		const addSpy = vi.spyOn(window, "addEventListener")
		const removeSpy = vi.spyOn(window, "removeEventListener")
		try {
			await Effect.gen(function* () {
				const scope = yield* Scope.make()
				yield* Layer.buildWithScope(WebHost.layer(), scope)
				const addedClicks = addSpy.mock.calls.filter(([type]) => type === "click").length
				expect(addedClicks).toBeGreaterThanOrEqual(2)
				yield* Scope.close(scope, Exit.void)
				const removedClicks = removeSpy.mock.calls.filter(([type]) => type === "click").length
				expect(removedClicks).toBeGreaterThanOrEqual(2)
			}).pipe(Effect.runPromise)
		} finally {
			addSpy.mockRestore()
			removeSpy.mockRestore()
		}
	})

	it("interrupts Motion.play fibers cleanly and removes data-motion", async () => {
		const panel = document.createElement("div")
		class FakeKeyframeEffect {
			target = panel
			getComputedTiming() {
				return { endTime: 200 }
			}
		}
		vi.stubGlobal("KeyframeEffect", FakeKeyframeEffect)
		Object.defineProperty(panel, "getAnimations", {
			value: () => [{ effect: new FakeKeyframeEffect(), finished: new Promise(() => {}) }],
		})
		try {
			await Effect.gen(function* () {
				const fiber = yield* Effect.forkChild(play(panel, "enter"))
				yield* Effect.yieldNow
				expect(panel.dataset.motion).toBe("enter")
				yield* Fiber.interrupt(fiber)
				expect(panel.dataset.motion).toBeUndefined()
			}).pipe(Effect.runPromise)
		} finally {
			vi.unstubAllGlobals()
		}
	})

	it("fails in-flight native commands cleanly when NativeHost Scope closes", async () => {
		await Effect.gen(function* () {
			const scope = yield* Scope.make()
			const layer = NativeHost.layer.pipe(Layer.provide(NativeTransport.layer(() => {})))
			const ctx = yield* Layer.buildWithScope(layer, scope)
			const native = ctx.mapUnsafe.get(NativeHost.key) as NativeHost["Service"]
			const host = ctx.mapUnsafe.get(ElementCommands.key) as ElementCommands["Service"]
			const field = native.host.createElement("ts:input", {})
			native.host.insertBefore(native.container, field, undefined)
			const fiber = yield* Effect.forkChild(Effect.result(host.setFocus(field, true)))
			yield* Effect.yieldNow
			expect(yield* native.pendingCommands).toBe(1)
			yield* Scope.close(scope, Exit.void)
			const outcome = yield* Fiber.join(fiber)
			expect(Result.isFailure(outcome)).toBe(true)
			if (Result.isFailure(outcome)) {
				expect(outcome.failure._tag).toBe("CommandRefusedError")
				if (outcome.failure._tag === "CommandRefusedError") {
					expect(outcome.failure.reason).toBe("host closed")
				}
			}
		}).pipe(Effect.runPromise)
	})

	it("provides reactive Viewport service backed by SubscriptionRef", async () => {
		const seenViewport = await Effect.gen(function* () {
			const vp = yield* Viewport
			const fiber = yield* Effect.forkChild(Stream.runCollect(Stream.take(vp.changes, 2)))
			yield* Effect.yieldNow
			yield* vp.update((s) => ({ ...s, colorScheme: "dark", sizeClass: "compact" }))
			return yield* Fiber.join(fiber)
		}).pipe(Effect.provide(Viewport.layer({ colorScheme: "light", sizeClass: "regular" })), Effect.runPromise)

		expect(seenViewport).toHaveLength(2)
		expect(seenViewport[0]?.colorScheme).toBe("light")
		expect(seenViewport[1]?.colorScheme).toBe("dark")
		expect(seenViewport[1]?.sizeClass).toBe("compact")
	})
})
