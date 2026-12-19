// @vitest-environment happy-dom
import { Renderer, UiSchema } from "@effect/ui"
import { Effect, Schema } from "effect"
import { describe, expect, it } from "vitest"
import { ui } from "../style/hazel/index.ts"
import { Legacy as UI } from "../index.ts"
import { primitives } from "./defaults.ts"
import { makeWebHost } from "@mapletechlabs/tessera/web/host"
import { makeRegistry } from "@mapletechlabs/tessera/web/primitives"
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

describe("web renderers", () => {
	it("keeps optional presentation hints out of the DOM and rejects unavailable system controls", async () => {
		const web = makeWebHost(makeRegistry(primitives))
		await Effect.gen(function* () {
			const { host } = yield* Renderer.Renderer
			expect(() =>
				host.createElement("ts:toggle", {
					annotations: { [UI.Presentation.key]: "system" },
				}),
			).toThrow(/ts:toggle/)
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
			).toThrow(/ts:toggle/)
		}).pipe(Effect.provide(web.layer()), Effect.scoped, Effect.runPromise)
	})
	it("keeps product registrations separate and rejects duplicates", () => {
		const full = makeRegistry(primitives)
		const minimal = makeRegistry([text])
		expect(full.isImplemented("button")).toBe(true)
		expect(minimal.isImplemented("button")).toBe(false)
		expect(() => minimal.create(document, "ts:button")).toThrow()
		expect(() => makeRegistry([text, text])).toThrow(/two web renderers/)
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
		const host = makeWebHost(makeRegistry([stack, text, button]))
		await Effect.gen(function* () {
			yield* Renderer.mount(Counter, {}, root)
			yield* Effect.sleep("30 millis")
			const label = root.querySelector("[data-ts=text]")
			expect(label?.textContent).toBe("0")
			root.querySelector("button")?.click()
			yield* Effect.sleep("30 millis")
			expect(label?.textContent).toBe("1")
		}).pipe(Effect.provide(host.layer()), Effect.scoped, Effect.runPromise)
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
		const host = makeWebHost(makeRegistry([stack, button]))
		await Effect.gen(function* () {
			yield* Renderer.mount(Styled, {}, root)
			yield* Effect.sleep("30 millis")
			const container = root.querySelector("[data-ts=stack]")
			expect(container?.getAttribute("data-ts-surface")).toBe("settings")
			expect(container?.getAttribute("data-ts-role")).toBe("settings.groupFoot")
			expect(container?.hasAttribute("data-ts-hover-group")).toBe(true)
			const btn = root.querySelector("[data-ts=button]")
			expect(btn?.getAttribute("data-ts-role")).toBe("primaryAction")
		}).pipe(Effect.provide(host.layer()), Effect.scoped, Effect.runPromise)
		root.remove()
	})
})

it("checks focus at the connected, enabled input and refuses a redirected focus", async () => {
	const web = makeWebHost(makeRegistry(primitives))
	const field = document.createElement("input"),
		other = document.createElement("button")
	await Effect.gen(function* () {
		const host = yield* UI.Host
		const focus = (state: boolean) => host.focusChecked!(field, state)
		expect((yield* focus(true)).kind).toBe("refused")
		document.body.append(field, other)
		try {
			field.disabled = true
			expect((yield* focus(true)).kind).toBe("refused")
			field.disabled = false
			expect(yield* focus(true)).toEqual({ kind: "applied", observed: { focused: true } })
			expect(document.activeElement).toBe(field)
			expect(yield* focus(false)).toEqual({ kind: "applied", observed: { focused: false } })
			field.addEventListener("focus", () => other.focus(), { once: true })
			expect((yield* focus(true)).kind).toBe("refused")
			expect(document.activeElement).toBe(other)
		} finally {
			field.remove()
			other.remove()
		}
	}).pipe(Effect.provide(web.layer()), Effect.scoped, Effect.runPromise)
})
