// @vitest-environment happy-dom
import { Renderer, UiSchema } from "@effect/ui"
import { WebHost } from "@mapletechlabs/tessera/web/host"
import { Effect, Schema } from "effect"
import { afterEach, beforeEach, expect, it } from "vitest"
import { ContextMenu, DatePicker, DialogPopup, Menu, MenuItem, MenuTrigger, Popover, PopoverTrigger, Select, kit } from "./index.ts"

const Msg = UiSchema.TaggedEnum({ Show: { open: Schema.String } })
const screen = kit.screen({ name: "Popups", props: Schema.Struct({}), model: Schema.Struct({ open: Schema.String }), message: Msg })
const show = (open: string) => () => Msg.Show({ open })
const change = (name: string) => ({ openChange: ({ open }: { open: boolean }) => Msg.Show({ open: open ? name : "" }) })
const Popups = screen.make({
	init: () => ({ open: "" }),
	update: { Show: ($, { open }) => $.evolve({ open }) },
	view: (h, m) =>
		h.box.children(
			Popover(
				{
					open: m.open === "Popover",
					trigger: PopoverTrigger({ label: "Popover", expanded: m.open === "Popover" }, { open: show("Popover") }),
					children: MenuItem({ label: "In Popover" }),
				},
				{ dismiss: show("") },
			),
			Menu(
				{
					open: m.open === "Menu",
					trigger: MenuTrigger({ label: "Menu", expanded: m.open === "Menu" }, { toggle: show("Menu") }),
					children: MenuItem({ label: "In Menu" }),
				},
				{ dismiss: show("") },
			),
			Select({ label: "Select", open: m.open === "Select", options: [{ value: "a", label: "In Select" }] }, change("Select")),
			DatePicker({ label: "DatePicker", open: m.open === "DatePicker" }, change("DatePicker")),
			ContextMenu(
				{ open: m.open === "ContextMenu", trigger: h.text("Area"), children: MenuItem({ label: "In ContextMenu" }) },
				change("ContextMenu"),
			),
			h.text(`open:${m.open};`),
		),
})
const Nested = screen.make({
	init: () => ({ open: "both" }),
	update: { Show: ($, { open }) => $.evolve({ open }) },
	view: (h, m) =>
		h.box.children(
			Popover(
				{
					open: m.open !== "",
					trigger: PopoverTrigger({ label: "Popover", expanded: m.open !== "" }, { open: show("popover") }),
					children: DialogPopup({ open: m.open === "both", children: MenuItem({ label: "In dialog" }) }, { dismiss: show("popover") }),
				},
				{ dismiss: show("") },
			),
			h.text(`open:${m.open};`),
		),
})

// happy-dom calls open popups invisible, because it does not work out the library's `display: var(...)`.
Element.prototype.checkVisibility = function () {
	return this.isConnected && this.closest("[hidden], details:not([open]), dialog:not([open])") === null
}

let root: HTMLElement
beforeEach(() => void (root = document.body.appendChild(document.createElement("main"))))
afterEach(() => root.remove())
const settle = () => new Promise((done) => setTimeout(done, 20))
const mounted = (view: typeof Popups, check: () => Promise<void>) =>
	Effect.gen(function* () {
		yield* Renderer.mount(view, {}, root)
		yield* Effect.promise(check)
	}).pipe(Effect.provide(WebHost.layer({ designSystem: kit })), Effect.scoped, Effect.runPromise)
const escape = (target: Element) =>
	target.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", code: "Escape", bubbles: true, cancelable: true }))
const button = (text: string) => [...root.querySelectorAll("button")].find((node) => node.textContent?.includes(text))!

const popups = ["Popover", "Menu", "Select", "DatePicker"]
const closeWithEscape = async (name: string) => {
		const trigger = root.querySelector<HTMLElement>(`button[aria-label=${name}]`) ?? button(name)
		trigger.focus()
		trigger.click()
		await settle()
		expect(root.textContent).toContain(`open:${name};`)
		const inside = [...root.querySelectorAll<HTMLElement>("button:not([aria-expanded])")].find((node) => node.textContent !== "Area")!
		inside.focus()
		escape(inside)
		await settle()
		return trigger
}

it.each(popups)("closes a %s", (name) =>
	mounted(Popups, async () => {
		await closeWithEscape(name)
		expect(root.textContent).toContain("open:;")
	}),
)

it.each(popups)("returns focus from a %s to its trigger", (name) =>
	mounted(Popups, async () => {
		const trigger = await closeWithEscape(name)
		expect(document.activeElement === trigger).toBe(true)
	}),
)

const openContextMenu = async () => {
	const area = button("Area")
	area.focus()
	area.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true }))
	await settle()
	expect(root.textContent).toContain("open:ContextMenu;")
	const item = button("In ContextMenu")
	item.focus()
	escape(item)
	await settle()
	return area
}

it("closes a ContextMenu", () =>
	mounted(Popups, async () => {
		await openContextMenu()
		expect(root.textContent).toContain("open:;")
	}))

it("returns focus from a ContextMenu to the area it opened on", () =>
	mounted(Popups, async () => {
		const area = await openContextMenu()
		expect(document.activeElement === area).toBe(true)
	}))

it("leaves the popover open when Escape was for a dialog inside it", () =>
	mounted(Nested, async () => {
		await settle()
		escape(button("In dialog"))
		await settle()
		expect(root.textContent).not.toContain("open:;")
	}))
