// @vitest-environment happy-dom
import { Renderer, UiSchema, View } from "@effect/ui"
import { WebHost } from "@mapletechlabs/tessera/web/host"
import { Effect, Schema } from "effect"
import { compileStyleAtoms, getTokenData } from "../../src/style/internal.ts"
import { describe, expect, it } from "vitest"
import { CommandDialog, ContextMenu, DatePicker, DialogPopup, Drawer, Menu, MenuItem, MenuTrigger, Popover, PopoverTrigger, Select, kit, kitTokens, Sheet, Sidebar, SidebarTrigger } from "@mapletechlabs/tessera/kit"

const css = (view: Parameters<typeof View.toNode>[0]): string => {
	const node = View.toNode(view)
	if (node._tag !== "Element") throw new Error(node._tag)
	const [child] = node.children
	if (child?._tag === "Element" && child.props.modal) return css(child)
	return compileStyleAtoms(node.props.style as never, getTokenData(kitTokens).regularBreakpoint)
		.map((atom) => JSON.stringify(atom))
		.join("\n")
}

describe("edge panels", () => {
	it.each([
		["right", "inset-inline-end: "],
		["left", "inset-inline-start: "],
		["top", "inset-block-start: "],
		["bottom", "inset-block-end: "],
	] as const)("pins a %s Sheet and Drawer to that edge only", (side, pinned) => {
		const opposite = { right: "inset-inline-start: ", left: "inset-inline-end: ", top: "inset-block-end: ", bottom: "inset-block-start: " }[side]
		for (const panel of [Sheet({ open: true, title: "Panel", side }), Drawer({ open: true, title: "Panel", position: side })]) {
			expect(css(panel)).toContain(pinned)
			expect(css(panel)).not.toContain(opposite)
		}
	})
})

describe("mobile Sidebar", () => {
	it("opens against the start edge at the desktop sidebar's width", () => {
		const open = css(Sidebar({ mobileOpen: true }))
		expect(open).toContain("inset-inline-start: ")
		expect(open).not.toContain("inset-inline-end: ")
		const width = /\bwidth: [^;"]+/
		expect(open).toMatch(width)
		expect(open.match(width)?.[0]).toBe(css(Sidebar({})).match(width)?.[0])
	})

	it("becomes a dialog when it opens over the inline sidebar", async () => {
		const Msg = UiSchema.TaggedEnum({ Toggle: { open: Schema.Boolean } })
		const Shell = kit
			.screen({
				name: "Shell",
				props: Schema.Struct({}),
				model: Schema.Struct({ open: Schema.Boolean }),
				message: Msg,
			})
			.make({
				init: () => ({ open: false }),
				update: { Toggle: ($, { open }) => $.evolve({ open }) },
				view: (h, m) =>
					h.box.children(
						SidebarTrigger({}, { toggle: () => Msg.Toggle({ open: true }) }),
						Sidebar(
							{ key: "nav", mobileOpen: m.open, children: h.text("Links") },
							{ dismiss: () => Msg.Toggle({ open: false }) },
						),
					),
			})
		const root = document.createElement("main")
		document.body.append(root)
		try {
			await Effect.gen(function* () {
				yield* Renderer.mount(Shell, {}, root)
				const settle = Effect.sleep("20 millis")
				expect(root.querySelector("dialog")).toBeNull()
				root.querySelector("button")!.click()
				yield* settle
				const dialog = root.querySelector("dialog")!
				expect(dialog.open).toBe(true)
				dialog.dispatchEvent(new Event("cancel", { cancelable: true }))
				yield* settle
				expect(root.querySelector("dialog")).toBeNull()
				expect(root.textContent).toContain("Links")
			}).pipe(Effect.provide(WebHost.layer({ designSystem: kit })), Effect.scoped, Effect.runPromise)
		} finally {
			root.remove()
		}
	})
})

describe("modal panels", () => {
	it("replaces the browser's dialog padding and border, so content reaches the panel edge", () => {
		const panels = [
			DialogPopup({ open: true }),
			Sheet({ open: true, title: "Panel" }),
			Drawer({ open: true, title: "Panel" }),
			CommandDialog({ open: true }),
			Sidebar({ mobileOpen: true }),
		]
		for (const panel of panels) {
			expect(css(panel)).toMatch(/padding[a-z-]*: /)
			expect(css(panel)).toContain("border-width: ")
		}
	})
})

describe("popups", () => {
	const Msg = UiSchema.TaggedEnum({ Show: { open: Schema.String } })
	const Popups = kit
		.screen({ name: "Popups", props: Schema.Struct({}), model: Schema.Struct({ open: Schema.String }), message: Msg })
		.make({
			init: () => ({ open: "" }),
			update: { Show: ($, { open }) => $.evolve({ open }) },
			view: (h, m) => {
				const show = (name: string) => () => Msg.Show({ open: name })
				const openChange = (name: string) => ({ openChange: ({ open }: { open: boolean }) => Msg.Show({ open: open ? name : "" }) })
				return DialogPopup(
					{
						open: true,
						children: [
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
							Select(
								{ label: "Select", open: m.open === "Select", options: [{ value: "a", label: "In Select" }] },
								openChange("Select"),
							),
							DatePicker({ label: "DatePicker", open: m.open === "DatePicker" }, openChange("DatePicker")),
							ContextMenu(
								{ open: m.open === "ContextMenu", trigger: h.text("Area"), children: MenuItem({ label: "In ContextMenu" }) },
								openChange("ContextMenu"),
							),
							h.text(`open:${m.open};`),
						],
					},
					{ dismiss: show("dialog closed") },
				)
			},
		})

	it.each(["Popover", "Menu", "Select", "DatePicker"])("Escape closes a %s, not the dialog around it", async (name) => {
		const root = document.createElement("main")
		document.body.append(root)
		const escape = (target: Element) => {
			const event = new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true })
			target.dispatchEvent(event)
			return event.defaultPrevented
		}
		try {
			await Effect.gen(function* () {
				yield* Renderer.mount(Popups, {}, root)
				const settle = Effect.sleep("20 millis")
				const trigger = root.querySelector<HTMLElement>(`button[aria-label=${name}]`)!
				expect(escape(trigger)).toBe(false)
				trigger.click()
				yield* settle
				expect(root.textContent).toContain(`open:${name};`)
				const items = [...root.querySelectorAll<HTMLElement>("button:not([aria-expanded])")]
				items.at(-1)!.focus()
				expect(escape(items.at(-1)!)).toBe(true)
				yield* settle
				expect(root.textContent).toContain("open:;")
				expect(document.activeElement).toBe(trigger)
			}).pipe(Effect.provide(WebHost.layer({ designSystem: kit })), Effect.scoped, Effect.runPromise)
		} finally {
			root.remove()
		}
	})

	it("Escape returns focus from a ContextMenu to the area it opened on", async () => {
		const root = document.createElement("main")
		document.body.append(root)
		try {
			await Effect.gen(function* () {
				yield* Renderer.mount(Popups, {}, root)
				const settle = Effect.sleep("20 millis")
				const area = [...root.querySelectorAll("button")].find((button) => button.textContent === "Area")!
				area.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true }))
				yield* settle
				expect(root.textContent).toContain("open:ContextMenu;")
				const item = [...root.querySelectorAll("button")].find((button) => button.textContent?.includes("In ContextMenu"))!
				item.focus()
				item.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }))
				yield* settle
				expect(root.textContent).toContain("open:;")
				expect(document.activeElement).toBe(area)
			}).pipe(Effect.provide(WebHost.layer({ designSystem: kit })), Effect.scoped, Effect.runPromise)
		} finally {
			root.remove()
		}
	})

	it.each([true, false])("leaves Escape to a dialog inside the popover (persistent: %s)", async (persistent) => {
		const Nested = kit
			.screen({ name: "Nested", props: Schema.Struct({}), model: Schema.Struct({ open: Schema.String }), message: Msg })
			.make({
				init: () => ({ open: "both" }),
				update: { Show: ($, { open }) => $.evolve({ open }) },
				view: (h, m) =>
					h.box.children(
						Popover(
							{
								open: m.open !== "",
								trigger: PopoverTrigger({ label: "Popover", expanded: m.open !== "" }, { open: () => Msg.Show({ open: "popover" }) }),
								children: DialogPopup(
									{ open: m.open === "both", persistent, children: MenuItem({ label: "In dialog" }) },
									{ dismiss: () => Msg.Show({ open: "popover" }) },
								),
							},
							{ dismiss: () => Msg.Show({ open: "" }) },
						),
						h.text(`open:${m.open};`),
					),
			})
		const root = document.createElement("main")
		document.body.append(root)
		try {
			await Effect.gen(function* () {
				yield* Renderer.mount(Nested, {}, root)
				const settle = Effect.sleep("20 millis")
				yield* settle
				const dialog = root.querySelector("dialog")!
				const event = new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true })
				dialog.querySelector("button")!.dispatchEvent(event)
				yield* settle
				// The browser turns an unhandled Escape into the dialog's own cancel event.
				expect(event.defaultPrevented).toBe(false)
				expect(root.textContent).toContain("open:both;")
				dialog.dispatchEvent(new Event("cancel", { cancelable: true }))
				yield* settle
				expect(root.textContent).toContain(persistent ? "open:both;" : "open:popover;")
			}).pipe(Effect.provide(WebHost.layer({ designSystem: kit })), Effect.scoped, Effect.runPromise)
		} finally {
			root.remove()
		}
	})
})
