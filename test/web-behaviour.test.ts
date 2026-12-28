// @vitest-environment happy-dom
import { Renderer, UiSchema } from "@effect/ui"
import { extendPrimitives, screen } from "@mapletechlabs/tessera"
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
/** Of what has the focus. The body has it when nothing does, and its text is that of the whole page. */
const focused = () => {
	const node = document.activeElement
	return node === null || node === document.body ? undefined : (node.getAttribute("aria-label") ?? node.textContent)
}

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
			return focused()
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
			expect(focused()).toBe("Add one: Tea")
		}).pipe(Effect.scoped, Effect.runPromise))

	it("leaves the focus alone once a press on the background took it away", () =>
		Effect.gen(function* () {
			yield* Layer.build(layerKeepFocus())
			document.body.innerHTML = `<main><button>Before</button><div id="box">${add}</div></main>`
			const control = document.querySelector<HTMLElement>('[aria-label="Add one: Milk"]')!
			control.focus()
			control.blur()
			yield* Effect.promise(settled)
			document.getElementById("box")!.innerHTML = add
			yield* Effect.promise(settled)
			expect(focused()).toBeUndefined()
		}).pipe(Effect.scoped, Effect.runPromise))

	/** Chrome tells of the lost focus while the control is still in the page, for both of these. happy-dom tells of neither. */
	const lost = () => new FocusEvent("focusout", { bubbles: true, relatedTarget: null })
	it.each([
		["is about to go", (control: HTMLButtonElement) => void control.dispatchEvent(lost())],
		[
			"was switched off first",
			async (control: HTMLButtonElement) => {
				control.disabled = true
				vi.spyOn(document, "activeElement", "get").mockReturnValueOnce(document.body)
				control.dispatchEvent(lost())
				await settled()
			},
		],
	])("still follows a control that %s", (_, lose) =>
		Effect.gen(function* () {
			yield* Layer.build(layerKeepFocus())
			document.body.innerHTML = `<main><button>Before</button><div id="box">${add}</div></main>`
			const control = document.querySelector<HTMLButtonElement>('[aria-label="Add one: Milk"]')!
			control.focus()
			yield* Effect.promise(settled)
			const losing = lose(control)
			if (losing) yield* Effect.promise(() => losing)
			document.getElementById("box")!.innerHTML = add
			yield* Effect.promise(settled)
			expect(focused()).toBe("Add one: Milk")
		}).pipe(Effect.scoped, Effect.runPromise),
	)
})

describe("a heading", () => {
	it("is told by its role once its level changes, or is gone", async () => {
		const Message = UiSchema.TaggedEnum({ Pressed: {} })
		const Title = screen({ name: "Title", model: Schema.Struct({ at: Schema.Int }), message: Message }).make({
			init: () => ({ at: 0 }),
			update: { Pressed: ($) => $.evolve({ at: (at) => at + 1 }) },
			view: (h, { at }) =>
				h.box.children(
					h.pressable.on("press", () => Message.Pressed()).children(h.text("Next")),
					h.text.heading((["2", "3", undefined] as const)[at]).children("Title"),
				),
		})
		await Effect.gen(function* () {
			yield* Renderer.mount(Title, {}, document.body)
			const said = () => {
				const title = document.querySelector("h2")!
				return [title.getAttribute("role"), title.getAttribute("aria-level")]
			}
			const next = (expected: ReadonlyArray<string | null>) =>
				Effect.promise(() => {
					document.querySelector("button")!.click()
					return vi.waitFor(() => expect(said()).toEqual(expected))
				})
			yield* Effect.promise(() => vi.waitFor(() => expect(said()).toEqual(["heading", "2"])))
			yield* next(["heading", "3"])
			yield* next(["none", null])
		}).pipe(Effect.provide(WebHost.layer()), Effect.scoped, Effect.runPromise)
	})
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

	/** Types "mew" into the served field at `at`, and says what the app's fields hold after the swap. */
	const carried = async (served: string, at: number, drawn: string) => {
		document.body.innerHTML = `<div id="app">${served}</div>`
		const root = document.getElementById("app")!
		const field = root.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>("input, textarea")[at]!
		field.focus()
		field.value = "mew"
		const { container, reveal } = makeStage(root)
		container.innerHTML = drawn
		await Effect.runPromise(reveal)
		const own = [...container.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>("input, textarea")]
		return { values: own.map(({ value }) => value), focus: own.findIndex((one) => one === document.activeElement) }
	}

	it.each([
		["of several lines", '<textarea aria-label="Note"></textarea>', 0, '<textarea aria-label="Note"></textarea>', ["mew"], 0],
		["without a name, by its place", "<input><input>", 1, "<input><input>", ["", "mew"], 1],
		["of a name two have, by its place", '<input aria-label="A"><input aria-label="A">', 1, '<input aria-label="A"><input aria-label="A">', ["", "mew"], 1],
		["without a name, not into another one", "<input>", 0, "<input><input>", ["", ""], -1],
	])("keeps what was typed in a field %s", async (_, served, at, drawn, values, focus) => {
		expect(await carried(served, at, drawn)).toEqual({ values, focus })
	})

	it("draws into an empty one as it is", () => {
		document.body.innerHTML = '<div id="app"></div>'
		const served = document.getElementById("app")!
		expect(makeStage(served).container).toBe(served)
	})
})
