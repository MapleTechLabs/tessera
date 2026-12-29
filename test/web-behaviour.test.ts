// @vitest-environment happy-dom
import { Renderer, UiSchema } from "@effect/ui"
import { extendPrimitives, screen } from "@mapletechlabs/tessera"
import { options } from "@mapletechlabs/tessera/options"
import { WebHost } from "@mapletechlabs/tessera/web/host"
import { layerKeepFocus } from "@mapletechlabs/tessera/web/keep-focus"
import { options as optionsWeb } from "@mapletechlabs/tessera/web/options"
import { WebPrimitives } from "@mapletechlabs/tessera/web/primitives"
import { makeStage } from "@mapletechlabs/tessera/web/takeover"
import { Effect, Layer, Schema } from "effect"
import { afterEach, describe, expect, it, onTestFinished, vi } from "vitest"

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

	it("looks in the whole page for the same control, and for no other", () =>
		Effect.gen(function* () {
			yield* Layer.build(layerKeepFocus())
			const act = '<button aria-label="Act"></button>'
			const main = document.createElement("main")
			document.body.append(main)
			const swap = (next: string) =>
				Effect.promise(async () => {
					main.innerHTML = act
					main.querySelector("button")!.focus()
					await settled()
					main.innerHTML = next
					await settled()
					return focused()
				})
			expect(yield* swap(`<button>Other</button>${act}`)).toBe("Act")
			expect(yield* swap("<button>Other</button>")).toBeUndefined()
		}).pipe(Effect.scoped, Effect.runPromise))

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

	/** Switches the control off while it has the focus, and says what has it a moment later and once it is on again. */
	const switchedOff = (name: string, others: string) =>
		Effect.gen(function* () {
			yield* Layer.build(layerKeepFocus())
			document.body.innerHTML = `<main><button>Before</button><div>${others}<button aria-label="${name}"></button></div></main>`
			document.querySelector<HTMLElement>("main > button")!.focus()
			const control = document.querySelector<HTMLButtonElement>(`[aria-label="${name}"]`)!
			control.focus()
			// happy-dom leaves the focus where it is. A browser takes it away a moment later.
			control.disabled = true
			yield* Effect.promise(settled)
			const atOnce = focused()
			yield* Effect.promise(() => new Promise((resolve) => setTimeout(resolve, 600)))
			const later = focused()
			control.disabled = false
			yield* Effect.promise(settled)
			return [atOnce, later, focused()]
		}).pipe(Effect.scoped, Effect.runPromise)

	it("goes to the same item's other control once one stays switched off", async () => {
		const others = '<button aria-label="Remove one: Eggs"></button><button aria-label="Remove one: Milk"></button>'
		expect(await switchedOff("Add one: Milk", others)).toEqual(["Add one: Milk", "Remove one: Milk", "Remove one: Milk"])
	})

	it("does not go from a button that is busy to the one beside it", async () => {
		expect(await switchedOff("Save", '<button aria-label="Cancel"></button>')).toEqual(["Save", "Save", "Save"])
	})

	it("goes from a field of several lines to what took its place", async () => {
		const note = '<textarea aria-label="Note"></textarea>'
		expect(await after(note, "Note", `${remove}${note}`)).toBe("Note")
	})

	it.each([
		["stays switched off", 600, false],
		["is on again", 20, true],
	])("leaves another page alone when a control of the last one %s", (_, wait, isOnAgain) =>
		Effect.gen(function* () {
			yield* Layer.build(layerKeepFocus())
			const path = document.location.pathname
			document.body.innerHTML = `<main>${remove}${add}</main>`
			const control = document.querySelector<HTMLButtonElement>('[aria-label="Add one: Milk"]')!
			control.focus()
			control.disabled = true
			yield* Effect.promise(settled)
			history.pushState(null, "", "/another")
			yield* Effect.addFinalizer(() => Effect.sync(() => history.pushState(null, "", path)))
			const focus = [...document.querySelectorAll("button")].map((button) => vi.spyOn(button, "focus"))
			if (isOnAgain) control.disabled = false
			yield* Effect.promise(() => new Promise((resolve) => setTimeout(resolve, wait)))
			expect(focus.map((spy) => spy.mock.calls.length)).toEqual([0, 0])
		}).pipe(Effect.scoped, Effect.runPromise),
	)

	it("comes back to a control that was switched off for a moment", () =>
		Effect.gen(function* () {
			yield* Layer.build(layerKeepFocus())
			document.body.innerHTML = `<main>${remove}${add}</main>`
			const control = document.querySelector<HTMLButtonElement>('[aria-label="Add one: Milk"]')!
			control.focus()
			control.disabled = true
			// As in a browser, where the focus is gone by then.
			const nowhere = vi.spyOn(document, "activeElement", "get").mockReturnValue(document.body)
			yield* Effect.promise(settled)
			const focus = vi.spyOn(control, "focus")
			control.disabled = false
			yield* Effect.promise(settled)
			nowhere.mockRestore()
			expect(focus).toHaveBeenCalledTimes(1)
			yield* Effect.promise(() => new Promise((resolve) => setTimeout(resolve, 600)))
			expect(focused()).toBe("Add one: Milk")
		}).pipe(Effect.scoped, Effect.runPromise))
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
			Effect.provide(WebHost.layer().pipe(Layer.provide(WebPrimitives.layerExtend([optionsWeb])))),
			Effect.scoped,
			Effect.runPromise,
		)
	})
})

describe("options that change around their rows", () => {
	const list = extendPrimitives({ options })
	const Message = UiSchema.TaggedEnum({ Swapped: {} })
	const menuOf = (rows: ReadonlyArray<string>) =>
		list.component({ name: "Menu", model: Schema.Struct({ field: Schema.Int }), message: Message }).make({
			init: () => ({ field: 0 }),
			update: { Swapped: ($) => $.evolve({ field: (field) => field + 1 }) },
			view: (h, { field }) =>
				h.box.children(
					h.pressable.key("swap").on("press", () => Message.Swapped()).children(h.text("Swap")),
					h.input.key(`field-${field}`).label("Search"),
					h.options
						.label("Results")
						.beside(true)
						.children(rows.map((name) => h.pressable.key(name).selected(true).children(h.text(name)))),
				),
		})
	const mounted = (rows: ReadonlyArray<string>, check: () => Promise<void>) =>
		Effect.gen(function* () {
			yield* Renderer.mount(menuOf(rows), {}, document.body)
			yield* Effect.promise(settled)
			yield* Effect.promise(check)
		}).pipe(
			Effect.provide(WebHost.layer().pipe(Layer.provide(WebPrimitives.layerExtend([optionsWeb])))),
			Effect.scoped,
			Effect.runPromise,
		)

	it("are a note from the start where there are none", () =>
		mounted([], async () => {
			expect(document.querySelector('[data-ts="options"]')!.getAttribute("role")).toBe("status")
			expect(document.querySelector("input")!.getAttribute("aria-expanded")).toBe("false")
		}))

	it("are tied to a field that takes the place of the first", () =>
		mounted(["One"], async () => {
			const first = document.querySelector("input")!
			const row = document.querySelector("[role=option]")!
			document.querySelector("button")!.click()
			await vi.waitFor(() => expect(first.isConnected).toBe(false))
			await settled()
			const field = document.querySelector("input")!
			expect(field.getAttribute("role")).toBe("combobox")
			expect(field.getAttribute("aria-activedescendant")).toBe(row.id)
		}))

	it("are tied to the field beside them once they are said to be beside it", async () => {
		const Menu = list.component({ name: "Menu", model: Schema.Struct({ beside: Schema.Boolean }), message: Message }).make({
			init: () => ({ beside: false }),
			update: { Swapped: ($) => $.evolve({ beside: (beside) => !beside }) },
			view: (h, { beside }) =>
				h.box.children(
					h.pressable.on("press", () => Message.Swapped()).children(h.text("Swap")),
					h.input.label("Search"),
					h.options.label("Results").beside(beside).children(h.pressable.selected(true).children(h.text("One"))),
				),
		})
		await Effect.gen(function* () {
			yield* Renderer.mount(Menu, {}, document.body)
			yield* Effect.promise(settled)
			const field = document.querySelector("input")!
			const said = () => [field.hasAttribute("aria-controls"), field.hasAttribute("aria-activedescendant")]
			expect(said()).toEqual([false, false])
			const next = (expected: ReadonlyArray<boolean>) =>
				Effect.promise(() => {
					document.querySelector("button")!.click()
					return vi.waitFor(() => expect(said()).toEqual(expected))
				})
			const row = document.querySelector('[data-ts="options"] button')!
			const attributes = () => row.getAttributeNames().map((name) => `${name}=${row.getAttribute(name)}`).sort()
			const unbound = attributes()
			yield* next([true, true])
			expect(row.getAttribute("role")).toBe("option")
			yield* next([false, false])
			expect(attributes(), "a row without a field is a button again, which Tab reaches").toEqual(unbound)
		}).pipe(
			Effect.provide(WebHost.layer().pipe(Layer.provide(WebPrimitives.layerExtend([optionsWeb])))),
			Effect.scoped,
			Effect.runPromise,
		)
	})

	it("leave the focus in the field when one is pressed", () =>
		mounted(["One"], async () => {
			const press = new MouseEvent("mousedown", { bubbles: true, cancelable: true })
			document.querySelector("[role=option]")!.dispatchEvent(press)
			expect(press.defaultPrevented).toBe(true)
			const beside = new MouseEvent("mousedown", { bubbles: true, cancelable: true })
			document.querySelector("[role=listbox]")!.dispatchEvent(beside)
			expect(beside.defaultPrevented).toBe(false)
		}))
})

describe("makeStage", () => {
	it("keeps the served page until the app's is drawn, and what was typed in it", async () => {
		document.body.innerHTML = '<style id="s"></style><div id="app" class="root" data-theme="dark"><input aria-label="Search"></div>'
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

		expect(document.getElementById("app"), "no two elements have the same id meanwhile").toBe(served)
		expect(container.id).toBe("")

		const typed = vi.fn()
		container.dataset.theme = "light"
		container.innerHTML = '<h1>Page</h1><input aria-label="Search">'
		const own = container.querySelector("input")!
		own.addEventListener("input", typed)
		await revealed
		expect(served.isConnected).toBe(false)
		expect(style?.isConnected).toBe(false)
		expect(container.getAttribute("style")).toBeNull()
		expect(container.className).toBe("root")
		expect(document.getElementById("app")).toBe(container)
		expect(container.dataset.theme, "the app has the last word").toBe("light")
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

	it("keeps what was typed in every field, and the cursor in the last", async () => {
		const field = (name: string, value = "") => `<input aria-label="${name}" value="${value}">`
		const page = field("One") + field("Two") + field("Three", "old") + field("Four", "same") + '<input type="number" aria-label="Five">'
		document.body.innerHTML = `<div id="app">${page}</div>`
		const served = document.getElementById("app")!
		const [one, two, three] = [...served.querySelectorAll("input")]
		one!.value = "first"
		three!.value = ""
		two!.focus()
		two!.value = "abcdef"
		two!.setSelectionRange(1, 3, "backward")
		const { container, reveal } = makeStage(served)
		container.innerHTML = page.replace("same", "newer")
		const heard: Array<string> = []
		container.addEventListener("input", ({ target }) => {
			const { value, selectionStart, selectionEnd } = target as HTMLInputElement
			heard.push(`${value} ${target === document.activeElement ? `${selectionStart}-${selectionEnd}` : ""}`.trim())
		})
		await Effect.runPromise(reveal)
		const own = [...container.querySelectorAll("input")]
		expect(own.map(({ value }) => value)).toEqual(["first", "abcdef", "", "newer", ""])
		expect(document.activeElement).toBe(own[1])
		expect(heard, "the app hears of a field that was emptied, and of none that nobody touched").toEqual(["first", "abcdef 1-3", ""])
	})

	it("keeps the served page for as long as the app has drawn nothing at all", async () => {
		document.body.innerHTML = '<div id="app"><h1>Page</h1></div>'
		const served = document.getElementById("app")!
		const { container, reveal } = makeStage(served, { isDrawn: () => false, drawnWithin: "10 millis" })
		const revealed = Effect.runPromise(reveal)
		await new Promise((resolve) => setTimeout(resolve, 80))
		expect([served.isConnected, container.style.visibility]).toEqual([true, "hidden"])
		container.innerHTML = "<p>Loading</p>"
		await revealed
		expect(served.isConnected).toBe(false)
	})

	it("is not held up by a file someone chose", async () => {
		document.body.innerHTML = '<div id="app"><input type="file" aria-label="Scan"></div>'
		const served = document.getElementById("app")!
		const field = served.querySelector("input")!
		Object.defineProperty(field, "value", { value: "C:\\fakepath\\scan.png" })
		field.focus()
		const { container, reveal } = makeStage(served)
		container.innerHTML = '<input type="file" aria-label="Scan">'
		await Effect.runPromise(reveal)
		expect(served.isConnected).toBe(false)
	})

	it("takes a slider for touched only once someone moved it", async () => {
		const slider = (value = "") => `<input type="range" aria-label="Size"${value}>`
		const taken = async (move: (field: HTMLInputElement) => void) => {
			document.body.innerHTML = `<div id="app">${slider()}</div>`
			const served = document.getElementById("app")!
			move(served.querySelector("input")!)
			const { container, reveal } = makeStage(served)
			container.innerHTML = slider(' value="75"')
			await Effect.runPromise(reveal)
			return container.querySelector("input")!.value
		}
		// happy-dom leaves one without a value empty, where a browser puts it in the middle.
		const value = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!
		vi.spyOn(HTMLInputElement.prototype, "value", "get").mockImplementation(function (this: HTMLInputElement) {
			return value.get!.call(this) || "50"
		})
		onTestFinished(() => void vi.restoreAllMocks())
		expect(await taken(() => {})).toBe("75")
		expect(await taken((field) => (field.value = "20"))).toBe("20")
	})

	it("knows a page of nothing but words", async () => {
		document.body.innerHTML = '<div id="app">Served</div>'
		const served = document.getElementById("app")!
		const { container, reveal } = makeStage(served)
		expect(container).not.toBe(served)
		container.append(document.createComment("nothing yet"))
		const revealed = Effect.runPromise(reveal)
		await new Promise((resolve) => setTimeout(resolve, 60))
		expect(served.isConnected).toBe(true)
		container.append("Drawn")
		await revealed
		expect(document.body.textContent).toBe("Drawn")
	})

	it("leaves the styles alone that the app gave its element", async () => {
		document.body.innerHTML = '<div id="app"><p>Page</p></div>'
		const { container, reveal } = makeStage(document.getElementById("app")!)
		container.style.backgroundColor = "red"
		container.innerHTML = "<p>Page</p>"
		await Effect.runPromise(reveal)
		expect(container.getAttribute("style")?.trim()).toBe("background-color: red;")
	})

	it("draws into an empty one as it is", () => {
		document.body.innerHTML = '<div id="app"></div>'
		const served = document.getElementById("app")!
		expect(makeStage(served).container).toBe(served)
	})
})
