// @vitest-environment happy-dom
import { Renderer, UiSchema } from "@effect/ui"
import { WebHost } from "@mapletechlabs/tessera/web/host"
import {
	DuplicatePrimitiveError,
	makeRegistry,
	MissingWebRendererError,
	webPrimitivesLayer,
} from "@mapletechlabs/tessera/web/primitives"
import { Effect, Exit, Layer, Schema } from "effect"
import { describe, expect, it } from "vitest"
import { Legacy as UI } from "../index.ts"
import { hazelThemes, hazelTokens } from "../style/hazel/index.ts"
import { style } from "@mapletechlabs/tessera/style"
import { primitives } from "./defaults.ts"
import { primitive as text } from "./primitives/content/text.ts"
import { primitive as button } from "./primitives/controls/button.ts"
import { primitive as stack } from "./primitives/layout/stack.ts"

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

	it("applies universal style, theme, and group attributes and injects atomic CSS on mounted elements", async () => {
		const primary = style({ paddingX: hazelTokens.space[2], press: { scale: 0.98 } })
		const containerStyle = style({ layout: "column", gap: hazelTokens.space[2] })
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
					.theme(hazelThemes.dense)
					.style(containerStyle)
					.group("row")
					.children(h.button.label("Save").style(primary)),
		})
		const root = document.createElement("main")
		document.body.append(root)
		const hostLayer = WebHost.layer().pipe(Layer.provide(webPrimitivesLayer([stack, button])))
		await Effect.gen(function* () {
			yield* Renderer.mount(Styled, {}, root)
			yield* Effect.sleep("30 millis")
			const container = root.querySelector("[data-ts=stack]")
			expect(container?.getAttribute("data-ts-theme")).toBe(hazelThemes.dense.id)
			expect(container?.getAttribute("data-ts-group")).toBe("row")
			expect(container?.classList.length).toBeGreaterThan(0)
			const btn = root.querySelector("[data-ts=button]")
			expect(btn?.classList.length).toBeGreaterThan(0)
			// Buckets are installed inside Scope
			expect(document.head.querySelectorAll("style[data-ts-bucket]").length).toBe(12)
		}).pipe(Effect.provide(hostLayer), Effect.scoped, Effect.runPromise)
		// Cleaned up when Scope closes
		expect(document.head.querySelectorAll("style[data-ts-bucket]").length).toBe(0)
		root.remove()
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
