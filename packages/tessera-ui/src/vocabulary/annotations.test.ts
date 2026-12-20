import { Context, Effect, Exit, Result, Schema } from "effect"
import { describe, expect, it } from "vitest"
import * as Apple from "../apple.ts"
import { NativeHost, nativeHostTestLayer, NativeTestHarness } from "../native/host.ts"
import * as UI from "./Tessera.ts"

const title = UI.annotation("probe.title", ["screen"], Schema.Literals(["large", "inline"]))

function contracts(h: UI.H<never>) {
	h.screen.annotate(title, "large").annotate(UI.Presentation, "adaptive").title("Title")
	// @ts-expect-error a title hint is only available on screens
	h.toggle.annotate(title, "inline")
	// @ts-expect-error the value is inferred from the annotation key alone
	h.screen.annotate(title, "unknown")
	// @ts-expect-error arbitrary keys cannot bypass the vocabulary
	h.screen.annotate("apple.title", "large")
	const toolbar = Context.make(Apple.ToolbarBackground, "visible")
	// @ts-expect-error equal schemas do not identify the same service
	Context.get(toolbar, Apple.DragIndicator)
	// @ts-expect-error the detent list must be nonempty
	h.sheet.annotate(Apple.Detents, [])
}
void contracts

describe("control presentation", () => {
	it("reserves dispatch keys and rejects lossy JSON values with typed errors", () => {
		expect(() => UI.annotation("tessera.presentation", ["button"], Schema.String)).toThrow(
			UI.ReservedAnnotationNameError,
		)
		const stops = UI.annotation("test.stops", ["sheet"], Schema.Array(Schema.Number))
		expect(Result.isFailure(stops.encodeForResult("sheet", [1, Infinity]))).toBe(true)
		expect(Result.isFailure(stops.encodeForResult("sheet", [NaN]))).toBe(true)
	})

	it("retains Effect key identity and writes validated, immutable data per control", () => {
		const context = Context.make(title, "large" as const)
		const base = new UI.HzBuilder<never, never, "screen">("ts:screen")
		const first = base.annotate(title, Context.get(context, title))
		const second = first.annotate(UI.Presentation, "adaptive").annotate(title, "inline")
		expect(base.elementProps).toEqual({})
		expect(first.elementProps.annotations).toEqual({ "probe.title": "large" })
		expect(second.elementProps.annotations).toEqual({
			"probe.title": "inline",
			"tessera.presentation": "adaptive",
		})
		expect(() => second.annotate(title, "huge" as never)).toThrow(UI.InvalidAnnotationValueError)
		expect(() => title.encodeFor("toggle" as never, "inline")).toThrow(UI.InvalidAnnotationTargetError)
	})

	it("chooses adaptive controls by capability and preserves explicit custom rendering", () => {
		const choose = (requested: string, supported: boolean) =>
			Effect.runSyncExit(
				UI.resolvePresentation("ts:screen", { [UI.Presentation.key]: requested }, supported),
			)
		expect(choose("custom", true)).toEqual(Exit.succeed("custom"))
		expect(choose("adaptive", true)).toEqual(Exit.succeed("system"))
		expect(choose("adaptive", false)).toEqual(Exit.succeed("custom"))
		expect(choose("system", true)).toEqual(Exit.succeed("system"))
		const denied = choose("system", false)
		expect(Exit.isFailure(denied)).toBe(true)
	})

	it("rejects missing native controls and allows independent optional hints", async () => {
		await Effect.gen(function* () {
			const { host } = yield* NativeHost
			const nav = host.createElement("ts:navigation", {})
			const sheet = host.createElement("ts:sheet", {})
			const required = { [UI.Presentation.key]: "system" }
			host.setProp(nav, UI.ANNOTATIONS_PROP, required)
			expect(nav.sent.get(UI.ANNOTATIONS_PROP)?.value).toEqual(required)
			expect(() => host.setProp(sheet, UI.ANNOTATIONS_PROP, required)).toThrow(
				UI.SystemPresentationUnavailableError,
			)
			host.setProp(sheet, UI.ANNOTATIONS_PROP, { "vendor.detent": "small" })
			host.setProp(sheet, UI.ANNOTATIONS_PROP, undefined)
			expect(sheet.sent.has(UI.ANNOTATIONS_PROP)).toBe(false)
		}).pipe(
			Effect.provide(nativeHostTestLayer({ systemControls: ["navigation"], applyToTree: false })),
			Effect.scoped,
			Effect.runPromise,
		)
	})

	it("resolves adaptive requests before sending and preserves unrelated hints", async () => {
		await Effect.gen(function* () {
			const { host } = yield* NativeHost
			const nav = host.createElement("ts:navigation", {})
			const toggle = host.createElement("ts:toggle", {})
			const adaptive = Object.freeze({ "tessera.presentation": "adaptive", "example.id": 1 })
			host.setProp(nav, UI.ANNOTATIONS_PROP, adaptive)
			host.setProp(toggle, UI.ANNOTATIONS_PROP, adaptive)
			expect(nav.sent.get(UI.ANNOTATIONS_PROP)?.value).toEqual({
				...adaptive,
				"tessera.presentation": "system",
			})
			expect(toggle.sent.get(UI.ANNOTATIONS_PROP)?.value).toEqual({
				...adaptive,
				"tessera.presentation": "custom",
			})
			host.setProp(nav, UI.ANNOTATIONS_PROP, { "example.id": 2 })
			expect(nav.sent.get(UI.ANNOTATIONS_PROP)?.value).toEqual({ "example.id": 2 })
		}).pipe(
			Effect.provide(nativeHostTestLayer({ systemControls: ["navigation"], applyToTree: false })),
			Effect.scoped,
			Effect.runPromise,
		)
	})

	it("rejects a required presentation before allocating its node or queuing a create", async () => {
		await Effect.gen(function* () {
			const { host, nodes } = yield* NativeHost
			const harness = yield* NativeTestHarness
			const props = { annotations: { "tessera.presentation": "system" } }
			expect(() => host.createElement("ts:toggle", props)).toThrow(
				UI.SystemPresentationUnavailableError,
			)
			yield* Effect.promise(() => Promise.resolve())
			expect(nodes.size).toBe(1)
			expect(yield* harness.peekBatches).toEqual([])
		}).pipe(
			Effect.provide(nativeHostTestLayer({ applyToTree: false })),
			Effect.scoped,
			Effect.runPromise,
		)
	})

	it("reaps an abandoned parent after a child fails without removing mounted siblings", async () => {
		await Effect.gen(function* () {
			const { host, container, nodes } = yield* NativeHost
			const sibling = host.createElement("ts:stack", {})
			host.insertBefore(container, sibling, undefined)
			const parent = host.createElement("ts:stack", {})
			const child = host.createElement("ts:text", {})
			host.insertBefore(parent, child, undefined)
			expect(() =>
				host.createElement("ts:toggle", {
					annotations: { "tessera.presentation": "system" },
				}),
			).toThrow(UI.SystemPresentationUnavailableError)
			yield* Effect.promise(() => Promise.resolve())
			expect([...nodes.keys()]).toEqual([container.id, sibling.id])
		}).pipe(
			Effect.provide(nativeHostTestLayer({ applyToTree: false })),
			Effect.scoped,
			Effect.runPromise,
		)
	})
})
