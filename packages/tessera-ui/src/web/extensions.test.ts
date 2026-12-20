// @vitest-environment happy-dom
import { Renderer, UiSchema } from "@effect/ui"
import {
	bindWebExtensions,
	DuplicateWebExtensionError,
	makeWebExtensions,
	MissingWebExtensionsError,
	webExtension,
	webExtensionsLayer,
} from "@mapletechlabs/tessera/web/extensions"
import { WebHost } from "@mapletechlabs/tessera/web/host"
import { makeRegistry, webPrimitivesLayer } from "@mapletechlabs/tessera/web/primitives"
import { Effect, Exit, Layer, Schema } from "effect"
import { expect, it } from "vitest"
import { Legacy as UI } from "../index.ts"
import { primitives } from "./defaults.ts"

const first = UI.extension({ name: "First", props: Schema.Struct({ count: Schema.Int }), platforms: ["web"] })
const second = UI.extension({
	name: "Second",
	props: Schema.Struct({ city: Schema.String }),
	platforms: ["web"],
})
const other = UI.extension({ name: "Native", props: Schema.Struct({}), platforms: ["ios"] })
const Message = UiSchema.TaggedEnum({ Next: {} })
const Swap = UI.component({
	name: "Swap",
	props: Schema.Struct({}),
	model: Schema.Struct({ step: Schema.Int }),
	message: Message,
}).make({
	init: () => ({ step: 0 }),
	update: { Next: ($) => $.evolve({ step: (n) => n + 1 }) },
	view: (h, { step }) => {
		if (step < 2) return h.extension(first, { count: step })
		if (step === 2) return h.extension(second, { city: "Rome" })
		return h.extension(other, {}).fallback(h.text.children("Unavailable"))
	},
})

it("updates the same extension, replaces a different one and restores the fallback in place", async () => {
	const log: string[] = []
	const hostLayer = WebHost.layer().pipe(
		Layer.provide(webPrimitivesLayer(primitives)),
		Layer.provide(
			webExtensionsLayer([
				webExtension(first, (el, { count }) =>
					Effect.gen(function* () {
						el.append("Count")
						log.push("first " + count)
						yield* Effect.addFinalizer(() => Effect.sync(() => log.push("dispose first")))
						return {
							update: ({ count }) => log.push("update " + count),
						}
					}),
				),
				webExtension(second, (el, { city }) => {
					el.append(city)
					log.push("second " + city)
					return { dispose: () => log.push("dispose second") }
				}),
			]),
		),
	)
	const root = document.createElement("main")
	await Effect.gen(function* () {
		const app = yield* Renderer.mount(Swap, {}, root)
		const settle = Effect.sleep("30 millis")
		yield* settle
		const outer = root.firstElementChild
		const surface = root.querySelector<HTMLElement>("[data-ts-part=surface]")
		expect(surface?.textContent).toBe("Count")
		app.send(Message.Next())
		yield* settle
		app.send(Message.Next())
		yield* settle
		expect(root.firstElementChild).toBe(outer)
		expect(surface?.textContent).toBe("Rome")
		app.send(Message.Next())
		yield* settle
		expect(surface?.hidden).toBe(true)
		expect(surface?.childNodes.length).toBe(0)
		expect(outer?.hasAttribute("data-drawn")).toBe(false)
		const fallback = root.querySelector<HTMLElement>("[data-ts-part=content]")
		expect(fallback?.hidden).toBe(false)
		expect(fallback?.textContent).toBe("Unavailable")
	}).pipe(Effect.provide(hostLayer), Effect.scoped, Effect.runPromise)
	expect(log).toEqual(["first 0", "update 1", "dispose first", "second Rome", "dispose second"])
})

it("replaces equal props under a new name and cancels draws when released", async () => {
	const log: string[] = []
	const bindings = ["Alpha", "Beta"].map((name) => {
		const definition = UI.extension({ name, props: Schema.Struct({}), platforms: ["web"] })
		return webExtension(definition, () => {
			log.push(name)
			return { dispose: () => log.push("dispose " + name) }
		})
	})
	await Effect.gen(function* () {
		const extRegistry = yield* makeWebExtensions(bindings)
		yield* bindWebExtensions(document, extRegistry)
		const registry = yield* makeRegistry(primitives)
		const node = registry.create(document, "ts:ext")!
		node.set("args", {})
		node.set("ext", "Alpha")
		yield* Effect.promise(() => Promise.resolve())
		node.set("ext", "Beta")
		yield* Effect.promise(() => Promise.resolve())
		node.set("ext", "Alpha")
		registry.release(node.outer)
		yield* Effect.promise(() => Promise.resolve())
	}).pipe(Effect.scoped, Effect.runPromise)
	expect(log).toEqual(["Alpha", "dispose Alpha", "Beta", "dispose Beta"])
})

it("rejects duplicate and missing web extensions in the Layer error channel", async () => {
	const dup = await Effect.runPromiseExit(
		Effect.void.pipe(
			Effect.provide(
				webExtensionsLayer([
					webExtension(first, () => {}),
					webExtension(first, () => {}),
				]),
			),
		),
	)
	expect(Exit.isFailure(dup)).toBe(true)
	if (Exit.isFailure(dup)) {
		expect(String(dup.cause)).toContain("DuplicateWebExtensionError")
	}
	expect(DuplicateWebExtensionError).toBeDefined()

	const missing = await Effect.runPromiseExit(
		Effect.void.pipe(
			Effect.provide(
				webExtensionsLayer([webExtension(first, () => {})], {
					declared: [first, second, other],
				}),
			),
		),
	)
	expect(Exit.isFailure(missing)).toBe(true)
	if (Exit.isFailure(missing)) {
		expect(String(missing.cause)).toContain("Second")
	}
	expect(MissingWebExtensionsError).toBeDefined()
})

it("mounts element children into a container extension's content host and preserves dynamic updates", async () => {
	const FrameExt = UI.extension({
		name: "ContainerFrame",
		props: Schema.Struct({ title: Schema.String }),
		events: { Ping: Schema.Struct({}) },
		content: "elements",
		platforms: ["web"],
	})
	const Msg = UiSchema.TaggedEnum({ Add: {} })
	const Screen = UI.core({
		name: "ContainerScreen",
		props: Schema.Struct({}),
		model: Schema.Struct({ count: Schema.Int }),
		message: Msg,
	}).make({
		init: () => ({ count: 1 }),
		update: { Add: ($) => $.evolve({ count: (n) => n + 1 }) },
		view: (h, { count }) =>
			h
				.extension(FrameExt, { title: `Items: ${count}` })
				.on("Ping", () => Msg.Add())
				.children(
					...Array.from({ length: count }, (_, index) =>
						h.text.key(`item-${index}`).children(`Row ${index}`),
					),
				)
				.fallback(h.text.children("Fallback")),
	})

	const hostLayer = WebHost.layer().pipe(
		Layer.provide(webPrimitivesLayer(primitives)),
		Layer.provide(
			webExtensionsLayer([
				webExtension(FrameExt, (el, { title }, send) => {
					const header = el.ownerDocument.createElement("header")
					header.textContent = title
					header.addEventListener("click", () => send("Ping", {}))
					const body = el.ownerDocument.createElement("section")
					el.append(header, body)
					return {
						content: body,
						update: ({ title }) => {
							header.textContent = title
						},
					}
				}),
			]),
		),
	)

	const root = document.createElement("main")
	await Effect.gen(function* () {
		yield* Renderer.mount(Screen, {}, root)
		const settle = Effect.sleep("30 millis")
		yield* settle
		const header = root.querySelector("header")
		const body = root.querySelector("section")
		expect(header?.textContent).toBe("Items: 1")
		expect(body?.textContent).toContain("Row 0")
		const fallback = root.querySelector<HTMLElement>('[data-ts-slot="fallback"]')
		expect(fallback?.hidden).toBe(true)
		header?.click()
		yield* settle
		expect(header?.textContent).toBe("Items: 2")
		expect(body?.textContent).toContain("Row 0")
		expect(body?.textContent).toContain("Row 1")
	}).pipe(Effect.provide(hostLayer), Effect.scoped, Effect.runPromise)
})
