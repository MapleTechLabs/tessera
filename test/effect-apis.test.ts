// @vitest-environment happy-dom
import {
	CommandRefusedError,
	Host,
	type HostShape,
	MissingRefError,
	resolvePresentationResult,
	TesseraCommand,
	Viewport,
} from "@mapletechlabs/tessera"
import { emitCss, generateCss } from "@mapletechlabs/tessera/css"
import { NativeHost, NativeTransport } from "@mapletechlabs/tessera/native/host"
import { compileLinkedTheme, linkSheetsResult, StyleProgram } from "@mapletechlabs/tessera/style"
import {
	iconNames,
	Legacy,
	TextField,
	UI,
	type IconName,
	type TabTint,
} from "@mapletechlabs/tessera/ui"
import * as Apple from "@mapletechlabs/tessera/ui/apple"
import { hazelSystem } from "@mapletechlabs/tessera/ui/hazel"
import { nativeHostLayer } from "@mapletechlabs/tessera/ui/native/host"
import { primitives as legacyPrimitives } from "@mapletechlabs/tessera/ui/web/defaults"
import { webIconsLayer } from "@mapletechlabs/tessera/ui/web/icons"
import { legacyWebHostLayer, withLegacyWebHost } from "@mapletechlabs/tessera/ui/web/mount"
import { tablerIcons } from "@mapletechlabs/tessera/ui/web/tabler"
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
			const layer = NativeHost.layer.pipe(Layer.provide(NativeTransport.make(() => {})))
			const ctx = yield* Layer.buildWithScope(layer, scope)
			const native = ctx.mapUnsafe.get(NativeHost.key) as NativeHost["Service"]
			const host = ctx.mapUnsafe.get(Host.key) as Host["Service"]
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

	it("exposes root ./ui* exports, TextField helpers, custom Host, and StyleProgram cleanly", async () => {
		// Verify TextField dual component + namespace/helpers export from @mapletechlabs/tessera/ui
		const initial: TextField.State = TextField.empty
		expect(TextField.isEmpty(initial)).toBe(true)
		const typed: TextField.ChangePayload = { value: "hello", rev: 1, edit: 0 }
		expect(TextField.current(initial, typed)).toBe(true)
		const afterType = TextField.changed(initial, typed)
		expect(afterType).toEqual({ text: "hello", rev: 1, edit: 0 })
		expect(TextField.isEmpty(afterType)).toBe(false)
		const cleared = TextField.clear(afterType)
		expect(cleared).toEqual({ text: "", rev: 1, edit: 1 })
		expect(TextField.clear(cleared)).toBe(cleared)
		expect(TextField.ChangeFields).toBeDefined()
		expect(TextField({ label: "Query", value: afterType })).toBeDefined()

		// Verify ./ui* subpath exports resolve
		const sampleIcon: IconName = iconNames[0]!
		const sampleTint: TabTint = "blue"
		expect(sampleIcon).toBeTruthy()
		expect(sampleTint).toBe("blue")
		expect(UI.component).toBeTypeOf("function")
		expect(Legacy.component).toBeTypeOf("function")
		expect(TesseraCommand.focus).toBeTypeOf("function")
		expect(Apple.NavigationTitle).toBeDefined()
		expect(legacyPrimitives.length).toBeGreaterThan(10)
		expect(Object.keys(tablerIcons).length).toBeGreaterThan(10)
		expect(webIconsLayer).toBeTypeOf("function")
		expect(legacyWebHostLayer).toBeTypeOf("function")
		expect(withLegacyWebHost).toBeTypeOf("function")
		expect(nativeHostLayer).toBeTypeOf("function")

		// Verify custom Host + errors + presentation helper
		const customHost: HostShape = {
			setFocus: (_node, focused) => Effect.succeed({ focused }),
			select: () => Effect.fail(new CommandRefusedError({ command: "select", reason: "unsupported" })),
			scrollTo: () => Effect.void,
			revealRow: () => Effect.fail(new MissingRefError({ ref: "row" })),
			measure: () => Effect.succeed({ x: 0, y: 0, width: 100, height: 24 }),
		}
		const measured = await Effect.flatMap(Host, (host) => host.measure({})).pipe(
			Effect.provide(Layer.succeed(Host, customHost)),
			Effect.runPromise,
		)
		expect(measured).toEqual({ x: 0, y: 0, width: 100, height: 24 })
		expect(resolvePresentationResult("ts:button", undefined, false)).toEqual(Result.succeed(undefined))

		// Verify StyleProgram + linkSheetsResult + compileLinkedTheme + generateCss / emitCss
		const linked = Result.getOrThrow(linkSheetsResult(hazelSystem))
		const compiled = compileLinkedTheme(linked)
		expect(compiled.resolve({ target: "button" })).toBeDefined()
		const cssDirect = await Effect.runPromise(generateCss(linked))
		const cssViaService = await emitCss().pipe(
			Effect.provide(StyleProgram.layer(linked)),
			Effect.runPromise,
		)
		expect(cssDirect).toBe(cssViaService)
		expect(cssDirect.length).toBeGreaterThan(100)
	})
})
