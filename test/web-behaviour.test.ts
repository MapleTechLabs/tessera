// @vitest-environment happy-dom
import { Renderer, UiSchema } from "@effect/ui"
import { extendPrimitives } from "@mapletechlabs/tessera"
import { options } from "@mapletechlabs/tessera/options"
import { WebHost } from "@mapletechlabs/tessera/web/host"
import { layerKeepFocus } from "@mapletechlabs/tessera/web/keep-focus"
import { options as optionsWeb } from "@mapletechlabs/tessera/web/options"
import { extendWebPrimitives } from "@mapletechlabs/tessera/web/primitives"
import { makeStage } from "@mapletechlabs/tessera/web/takeover"
import { Effect, Layer, Schema } from "effect"
import { afterEach, describe, expect, it, vi } from "vitest"

/** happy-dom tells of a change a moment later than a browser. */
const settled = () => new Promise((resolve) => setTimeout(resolve, 20))
const nameOf = (node: Element | null) => node?.getAttribute("aria-label") ?? node?.textContent

afterEach(() => void (document.body.innerHTML = ""))

describe("layerKeepFocus", () => {
	/** A press on `pressed` swaps the inside of the box for `next`. What has the focus then, by its name. */
	const after = (inside: string, pressed: string, next: string) =>
		Effect.gen(function* () {
			yield* Layer.build(layerKeepFocus())
			document.body.innerHTML = `<main><button>Before</button><div id="box"><span>${inside}</span></div></main>`
			document.querySelector<HTMLElement>("main > button")!.focus()
			const box = document.getElementById("box")!
			box.querySelector<HTMLElement>(`[aria-label="${pressed}"]`)!.focus()
			box.innerHTML = next
			yield* Effect.promise(settled)
			return nameOf(document.activeElement)
		}).pipe(Effect.scoped, Effect.runPromise)
	const add = '<button aria-label="Add one: Milk"></button>'
	const remove = '<button aria-label="Remove one: Milk"></button>'

	it.each([
		["the control of the same name", add, "Add one: Milk", remove + add, "Add one: Milk"],
		["what does the same", '<button aria-label="Add to list"></button>', "Add to list", remove + add, "Add one: Milk"],
		["what is left", remove + add, "Remove one: Milk", add, "Add one: Milk"],
		["where the focus was, when nothing is left", '<button aria-label="Dismiss"></button>', "Dismiss", "", "Before"],
	])("goes to %s", async (_, inside, pressed, next, expected) => {
		expect(await after(inside, pressed, next)).toBe(expected)
	})

	it("goes to the item beside one that left the list, not to the first", () =>
		Effect.gen(function* () {
			yield* Layer.build(layerKeepFocus())
			const rows = ["Eggs", "Milk", "Tea"].map((name) => `<div><button aria-label="Add one: ${name}"></button></div>`)
			document.body.innerHTML = `<main><div>${rows.join("")}</div></main>`
			const milk = document.querySelector<HTMLElement>('[aria-label="Add one: Milk"]')!
			milk.focus()
			milk.parentElement!.remove()
			yield* Effect.promise(settled)
			expect(nameOf(document.activeElement)).toBe("Add one: Tea")
		}).pipe(Effect.scoped, Effect.runPromise))
})

describe("options", () => {
	it("ties the rows to the field, and reports the row under a pointer that moved", async () => {
		const list = extendPrimitives({ options })
		const Message = UiSchema.TaggedEnum({ Pointed: { index: Schema.Int } })
		const Menu = list
			.component({ name: "Menu", model: Schema.Struct({ at: Schema.Int }), message: Message })
			.make({
				init: () => ({ at: 0 }),
				update: { Pointed: ($, { index }) => $.evolve({ at: index }) },
				view: (h, { at }) =>
					h.box.children(
						h.input.label("Search"),
						h.options
							.label("Results")
							.beside(true)
							.on("point", ({ index }) => Message.Pointed({ index }))
							.children(["One", "Two"].map((name, index) => h.pressable.key(name).selected(index === at).children(h.text(name)))),
					),
			})
		await Effect.gen(function* () {
			yield* Renderer.mount(Menu, {}, document.body)
			yield* Effect.promise(settled)
			const field = document.querySelector("input")!
			const [first, second] = [...document.querySelectorAll("[role=option]")]
			expect(field.getAttribute("role")).toBe("combobox")
			expect(field.getAttribute("aria-activedescendant")).toBe(first!.id)
			second!.dispatchEvent(new PointerEvent("pointermove", { clientX: 5, clientY: 5, bubbles: true }))
			yield* Effect.promise(() =>
				vi.waitFor(() => expect(field.getAttribute("aria-activedescendant")).toBe(second!.id)),
			)
			expect(second!.getAttribute("aria-selected")).toBe("true")
		}).pipe(
			Effect.provide(WebHost.layer().pipe(Layer.provide(extendWebPrimitives([optionsWeb])))),
			Effect.scoped,
			Effect.runPromise,
		)
	})
})

describe("makeStage", () => {
	it("keeps the served page until the app's is drawn, and what was typed in it", async () => {
		document.body.innerHTML = '<style id="s"></style><div id="app" class="root"><input aria-label="Search"></div>'
		const served = document.getElementById("app")!
		const field = served.querySelector("input")!
		field.focus()
		field.value = "mew"
		const style = document.getElementById("s")
		const { container, reveal } = makeStage(served, { style, isDrawn: (own) => own.querySelector("h1") !== null })
		expect(container).not.toBe(served)
		const revealed = Effect.runPromise(reveal)
		await settled()
		expect(served.isConnected).toBe(true)
		expect(container.style.visibility).toBe("hidden")

		const typed = vi.fn()
		container.innerHTML = '<h1>Page</h1><input aria-label="Search">'
		const own = container.querySelector("input")!
		own.addEventListener("input", typed)
		await revealed
		expect(served.isConnected).toBe(false)
		expect(style?.isConnected).toBe(false)
		expect(container.getAttribute("style")).toBeNull()
		expect(container.className).toBe("root")
		expect([own.value, document.activeElement === own, typed.mock.calls.length]).toEqual(["mew", true, 1])
	})

	it("draws into an empty one as it is", () => {
		document.body.innerHTML = '<div id="app"></div>'
		const served = document.getElementById("app")!
		expect(makeStage(served).container).toBe(served)
	})
})
