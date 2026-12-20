// @vitest-environment happy-dom
import { Renderer, UiSchema } from "@effect/ui"
import { WebHost, type WebHostLayerOutput, withWebHost } from "@mapletechlabs/tessera/web/host"
import {
	DuplicatePrimitiveError,
	makeRegistry,
	MissingWebRendererError,
	webPrimitivesLayer,
} from "@mapletechlabs/tessera/web/primitives"
import { Effect, Exit, Layer, Schema } from "effect"
import { Window } from "happy-dom"
import { describe, expect, it } from "vitest"
import { Legacy as UI } from "../index.ts"
import { ui } from "../style/hazel/index.ts"
import { primitives } from "./defaults.ts"
import { webIconsLayer } from "./icons.ts"
import { legacyWebHostLayer, withLegacyWebHost } from "./mount.ts"
import { primitive as icon } from "./primitives/content/icon.ts"
import { primitive as text } from "./primitives/content/text.ts"
import { primitive as button } from "./primitives/controls/button.ts"
import { primitive as stack } from "./primitives/layout/stack.ts"
import { tablerIcons } from "./tabler.ts"

const Message = UiSchema.TaggedEnum({ Add: {} })
const Counter = UI.subset(["stack", "text", "button"])({
	name: "Counter",
	props: Schema.Struct({}),
	model: Schema.Struct({ count: Schema.Int }),
	message: Message,
}).make({
	init: () => ({ count: 0 }),
	update: { Add: ($) => $.evolve({ count: (count) => count + 1 }) },
	view: (h, model) =>
		h.stack.density("compact").children(
			h.text.role("display").numeric().children(String(model.count)),
			h.button.label("Add").on("press", () => Message.Add()),
		),
})

const fullWebHost = WebHost.layer().pipe(Layer.provide(webPrimitivesLayer(primitives)))

describe("web renderers", () => {
	it("keeps optional presentation hints out of the DOM and rejects unavailable system controls", async () => {
		await Effect.gen(function* () {
			const { host } = yield* Renderer.Renderer
			expect(() =>
				host.createElement("ts:toggle", {
					annotations: { [UI.Presentation.key]: "system" },
				}),
			).toThrow(UI.SystemPresentationUnavailableError)
			const node = host.createElement("ts:toggle", {})
			host.setProp(node, "label", "Dark mode")
			host.setProp(node, UI.ANNOTATIONS_PROP, {
				[UI.Presentation.key]: "adaptive",
				"apple.symbol": "moon.fill",
			})
			expect((node as Element).textContent).toContain("Dark mode")
			expect((node as Element).outerHTML).not.toMatch(/annotations|apple\.symbol|moon\.fill/)
			expect(() =>
				host.setProp(node, UI.ANNOTATIONS_PROP, { [UI.Presentation.key]: "system" }),
			).toThrow(UI.SystemPresentationUnavailableError)
		}).pipe(Effect.provide(fullWebHost), Effect.scoped, Effect.runPromise)
	})

	it("keeps product registrations separate and rejects duplicates in the Effect error channel", () => {
		const full = Effect.runSync(makeRegistry(primitives))
		const minimal = Effect.runSync(makeRegistry([text]))
		expect(full.isImplemented("button")).toBe(true)
		expect(minimal.isImplemented("button")).toBe(false)
		expect(() => minimal.create(document, "ts:button")).toThrow(MissingWebRendererError)
		const dup = Effect.runSyncExit(makeRegistry([text, text]))
		expect(Exit.isFailure(dup)).toBe(true)
		if (Exit.isFailure(dup)) expect(String(dup.cause)).toContain("two web renderers")
		expect(DuplicatePrimitiveError).toBeDefined()
		expect(minimal.create(document, "div")).toBeUndefined()
		const node = minimal.create(document, "ts:text")!.outer
		expect(full.primitiveOf(node)).toBeUndefined()
		expect(minimal.primitiveOf(node)).toBeDefined()
		minimal.release(node)
		expect(minimal.primitiveOf(node)).toBeUndefined()
	})

	it("mounts a subset, dispatches a semantic press and updates the DOM", async () => {
		const root = document.createElement("main")
		document.body.append(root)
		const hostLayer = WebHost.layer().pipe(Layer.provide(webPrimitivesLayer([stack, text, button])))
		await Effect.gen(function* () {
			yield* Renderer.mount(Counter, {}, root)
			yield* Effect.sleep("30 millis")
			const label = root.querySelector("[data-ts=text]")
			expect(label?.textContent).toBe("0")
			root.querySelector("button")?.click()
			yield* Effect.sleep("30 millis")
			expect(label?.textContent).toBe("1")
		}).pipe(Effect.provide(hostLayer), Effect.scoped, Effect.runPromise)
		root.remove()
	})

	it("stamps universal styleSurface, styleRole, and hoverGroup attributes on mounted elements", async () => {
		const primary = ui.styles("button", "primaryAction", { root: { paddingX: "2" } })
		const Styled = UI.subset(["stack", "button"])({
			name: "Styled",
			props: Schema.Struct({}),
			model: Schema.Struct({}),
			message: Message,
		}).make({
			init: () => ({}),
			update: { Add: (m) => m },
			view: (h) =>
				h.stack
					.styleSurface("settings")
					.styleRole("settings.groupFoot")
					.hoverGroup()
					.children(h.button.label("Save").styles(primary)),
		})
		const root = document.createElement("main")
		document.body.append(root)
		const hostLayer = WebHost.layer().pipe(Layer.provide(webPrimitivesLayer([stack, button])))
		await Effect.gen(function* () {
			yield* Renderer.mount(Styled, {}, root)
			yield* Effect.sleep("30 millis")
			const container = root.querySelector("[data-ts=stack]")
			expect(container?.getAttribute("data-ts-surface")).toBe("settings")
			expect(container?.getAttribute("data-ts-role")).toBe("settings.groupFoot")
			expect(container?.hasAttribute("data-ts-hover-group")).toBe(true)
			const btn = root.querySelector("[data-ts=button]")
			expect(btn?.getAttribute("data-ts-role")).toBe("primaryAction")
		}).pipe(Effect.provide(hostLayer), Effect.scoped, Effect.runPromise)
		root.remove()
	})

	it("supports Function.dual withLegacyWebHost and keeps legacyWebHostLayer error-free", async () => {
		// Compile-time assertions: no DuplicatePrimitiveError in E.
		const _legacyLayer: Layer.Layer<WebHostLayerOutput, never, never> = legacyWebHostLayer()
		void _legacyLayer

		const rootA = document.createElement("main")
		const rootB = document.createElement("main")
		document.body.append(rootA, rootB)

		const dataFirst: Layer.Layer<never, never, never> = withLegacyWebHost(
			Renderer.mount(Counter, {}, rootA),
		)
		const dataLast: Layer.Layer<never, never, never> = Renderer.mount(Counter, {}, rootB).pipe(
			withLegacyWebHost(),
		)

		await Effect.gen(function* () {
			yield* Layer.build(dataFirst)
			yield* Layer.build(dataLast)
			yield* Effect.sleep("30 millis")
			rootA.querySelector("button")?.click()
			rootB.querySelector("button")?.click()
			yield* Effect.sleep("30 millis")
			expect(rootA.querySelector("[data-ts=text]")?.textContent).toBe("1")
			expect(rootB.querySelector("[data-ts=text]")?.textContent).toBe("1")
		}).pipe(Effect.scoped, Effect.runPromise)

		rootA.remove()
		rootB.remove()
	})

	it("composes custom primitive subsets and tablerIcons via WebHost.layer and withWebHost", async () => {
		const IconButtonApp = UI.subset(["stack", "text", "button", "icon"])({
			name: "IconButtonApp",
			props: Schema.Struct({}),
			model: Schema.Struct({ count: Schema.Int }),
			message: Message,
		}).make({
			init: () => ({ count: 0 }),
			update: { Add: ($) => $.evolve({ count: (count) => count + 1 }) },
			view: (h, model) =>
				h.stack.children(
					h.icon.name("check"),
					h.text.children(String(model.count)),
					h.button.label("Add").icon("plus").on("press", () => Message.Add()),
				),
		})

		const subset = [stack, text, button, icon] as const
		const win = new Window()
		const customDoc = win.document as unknown as Document
		const rootA = customDoc.createElement("main")
		const rootB = customDoc.createElement("main")
		customDoc.body.append(rootA, rootB)

		// Pattern 1: WebHost.layer({ document }).pipe(Layer.provide(subset), Layer.provide(icons))
		const hostLayer = WebHost.layer({ document: customDoc }).pipe(
			Layer.provide(webPrimitivesLayer(subset)),
			Layer.provide(webIconsLayer(tablerIcons)),
		)
		await Effect.gen(function* () {
			yield* Renderer.mount(IconButtonApp, {}, rootA)
			yield* Effect.sleep("30 millis")
			expect(rootA.querySelector("[data-ts=icon] svg > path")).not.toBeNull()
			expect(rootA.querySelector("[data-ts=button] svg > path")).not.toBeNull()
			;(rootA.querySelector("button") as HTMLButtonElement | null)?.click()
			yield* Effect.sleep("30 millis")
			expect(rootA.querySelector("[data-ts=text]")?.textContent).toBe("1")
		}).pipe(Effect.provide(hostLayer), Effect.scoped, Effect.runPromise)

		// Pattern 2: withWebHost(mount, { document }).pipe(Layer.provide(subset), Layer.provide(icons))
		const mountedLayer = withWebHost(Renderer.mount(IconButtonApp, {}, rootB), {
			document: customDoc,
		}).pipe(Layer.provide(webPrimitivesLayer(subset)), Layer.provide(webIconsLayer(tablerIcons)))

		await Effect.gen(function* () {
			yield* Layer.build(mountedLayer)
			yield* Effect.sleep("30 millis")
			expect(rootB.querySelector("[data-ts=icon] svg > path")).not.toBeNull()
			expect(rootB.querySelector("[data-ts=button] svg > path")).not.toBeNull()
			;(rootB.querySelector("button") as HTMLButtonElement | null)?.click()
			yield* Effect.sleep("30 millis")
			expect(rootB.querySelector("[data-ts=text]")?.textContent).toBe("1")
		}).pipe(Effect.scoped, Effect.runPromise)

		await win.happyDOM.close()
	})
})

it("checks focus at the connected, enabled input and fails with CommandRefusedError when redirected", async () => {
	const field = document.createElement("input"),
		other = document.createElement("button")
	await Effect.gen(function* () {
		const host = yield* UI.Host
		const focus = (state: boolean) => Effect.result(host.setFocus(field, state))
		expect((yield* focus(true))._tag).toBe("Failure")
		document.body.append(field, other)
		try {
			field.disabled = true
			expect((yield* focus(true))._tag).toBe("Failure")
			field.disabled = false
			expect(yield* host.setFocus(field, true)).toEqual({ focused: true })
			expect(document.activeElement).toBe(field)
			expect(yield* host.setFocus(field, false)).toEqual({ focused: false })
			field.addEventListener("focus", () => other.focus(), { once: true })
			const redirected = yield* focus(true)
			expect(redirected._tag).toBe("Failure")
			expect(document.activeElement).toBe(other)
		} finally {
			field.remove()
			other.remove()
		}
	}).pipe(Effect.provide(fullWebHost), Effect.scoped, Effect.runPromise)
})
