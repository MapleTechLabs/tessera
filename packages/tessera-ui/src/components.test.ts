// @vitest-environment happy-dom
import { Renderer, UiSchema, View } from "@effect/ui"
import { primitives } from "@mapletechlabs/tessera"
import { NativeHost, NativeTestHarness } from "@mapletechlabs/tessera/native/host"
import { WebHost } from "@mapletechlabs/tessera/web/host"
import { Effect, Schema } from "effect"
import { readFileSync } from "node:fs"
import { resolve } from "node:path"
import { expect, it } from "vitest"
import { UI, Spec, Stack, TextField, Toggle, Slider, Text } from "./index.ts"
import * as controls from "./components/index.ts"

function contracts() {
	// @ts-expect-error checked is a boolean
	Toggle({ checked: "yes" })
	// @ts-expect-error slider changes carry a number
	Slider({}, { change: ({ value }: { value: string }) => value })
	// @ts-expect-error no "submit" event
	Toggle({}, { submit: () => 1 })
	// @ts-expect-error stack children are elements
	Stack({ children: "raw text" })
}
void contracts

const allowed = new Set(Object.keys(primitives).map((key) => "ts:" + key))
function check(node: View.Node<unknown, unknown>) {
	if (node._tag === "Text") return
	if (node._tag !== "Element") throw new Error(node._tag)
	expect(allowed.has(node.tag), node.tag).toBe(true)
	for (const child of node.children) check(child)
}

it("expands every public builder and function into the shared vocabulary", () => {
	const h = UI.vocabulary.tags
	const keys = Spec.tagKeys.filter((k) => Spec.tags[k].group !== "internal")
	expect(Object.keys(controls)).toHaveLength(keys.length)
	for (const key of keys) {
		const builder = h[key as UI.PublicKey]!
		check(View.toNode(builder))
		const name = key.charAt(0).toUpperCase() + key.slice(1)
		const control = controls[name as keyof typeof controls]
		if (!("key" in control)) continue // Button.test.ts exercises its required arguments.
		const render: (props: {}) => View.Content<unknown> = control
		check(View.toNode(render({})))
	}
})

const Message = UiSchema.TaggedEnum({
	Toggle: { checked: Schema.Boolean },
	Edit: TextField.ChangePayload.fields,
	Choose: { id: Schema.String },
})
const Settings = UI.component({
	name: "Settings",
	props: Schema.Struct({}),
	model: Schema.Struct({ checked: Schema.Boolean, field: TextField.State, picked: Schema.String }),
	message: Message,
}).make({
	init: () => ({ checked: false, field: TextField.empty, picked: "" }),
	update: {
		Toggle: ($, { checked }) => $.evolve({ checked }),
		Edit: ($, payload) => $.evolve({ field: (s) => TextField.changed(s, payload) }),
		Choose: ($, { id }) => $.evolve({ picked: id }),
	},
	view: (h, m) =>
		h.frame
			.key("settings")
			.footer(h.text("Footer"))
			.children(
				Stack({
					children: [
						Toggle(
							{ label: "Email", checked: m.checked },
							{ change: ({ checked }) => Message.Toggle({ checked }) },
						),
						TextField(
							{ label: "Password", value: m.field, secret: true },
							{ change: (e) => Message.Edit(e) },
						),
						Text({ children: "Revision " + m.field.rev }),
					],
				}),
				h.section
					.title("Actions")
					.action(h.text("Reset"), Message.Choose({ id: "reset" }), "Reset")
					.children(
						h.menu
							.label("More")
							.entries([{ entries: [{ id: "save", label: "Save" }] }])
							.on("select", (e) => Message.Choose(e)),
					),
				h.text(m.picked),
			),
})
const pause = Effect.sleep("20 millis")

it("keeps slots, actions, controlled inputs and event payloads on the plain web host", async () => {
	const root = document.createElement("main")
	document.body.append(root)
	try {
		await Effect.gen(function* () {
			yield* Renderer.mount(Settings, {}, root)
			yield* pause
			expect(root.querySelector("[data-ts-key=settings]")?.textContent).toContain("Footer")
			const button = root.querySelector<HTMLButtonElement>("[aria-label=Email]")!
			button.click()
			yield* pause
			expect(button.getAttribute("aria-pressed")).toBe("true")
			const input = root.querySelector("input")!
			expect(input.type).toBe("password")
			input.value = "draft"
			input.dispatchEvent(new Event("input", { bubbles: true }))
			yield* pause
			expect(root.textContent).toContain("Revision 1")
			expect(root.textContent).not.toContain("draft")
			const menu = root.querySelector("details")!
			expect(menu.querySelector("summary")?.textContent).toBe("More")
			menu.open = true
			menu.querySelector("button")!.click()
			yield* pause
			expect(root.textContent).toContain("save")
			root.querySelector<HTMLButtonElement>("[aria-label=Reset]")!.click()
			yield* pause
			expect(root.textContent).toContain("reset")
		}).pipe(Effect.provide(WebHost.layer()), Effect.scoped, Effect.runPromise)
	} finally {
		root.remove()
	}
})

it("runs the same settings view and toggle interaction through the SwiftUI fixture", async () => {
	const path = resolve(import.meta.dirname, "../../../Tests/TesseraTests/Fixtures/settings.json")
	await Effect.gen(function* () {
		const native = yield* NativeHost
		const harness = yield* NativeTestHarness
		yield* Renderer.mount(Settings, {}, native.container)
		yield* pause
		const initialBatches = yield* harness.peekBatches
		const toggle = initialBatches[0]!.ops.find((op) => op[0] === "props" && op[2].label === "Email")!
		const press = ["fire", toggle[1], "press", {}, initialBatches[0]!.seq]
		yield* native.receive(JSON.stringify(press))
		yield* pause
		const batches = yield* harness.peekBatches
		const fixture = { initial: batches[0], press, updated: batches[1] }
		expect(fixture).toEqual(JSON.parse(readFileSync(path, "utf8")))
		expect(batches[1]!.ops).toContainEqual(["props", toggle[1], { selected: true }])
	}).pipe(Effect.provide(NativeHost.testLayer()), Effect.scoped, Effect.runPromise)
})

const Actions = UiSchema.TaggedEnum({
	Volume: { value: Schema.Finite },
	Move: { id: Schema.String, before: Schema.NullOr(Schema.String) },
	Mention: { userId: Schema.String },
	Close: {},
	Open: {},
})
const Panel = UI.component({
	name: "Panel",
	props: Schema.Struct({}),
	message: Actions,
	model: Schema.Struct({ open: Schema.Boolean, status: Schema.String }),
}).make({
	init: () => ({ open: false, status: "" }),
	update: {
		Volume: ($, { value }) => $.evolve({ status: "Volume " + value }),
		Move: ($, { id, before }) => $.evolve({ status: id + " before " + before }),
		Mention: ($, { userId }) => $.evolve({ status: "User " + userId }),
		Close: ($) => $.evolve({ open: false }),
		Open: ($) => $.evolve({ open: true }),
	},
	view: (h, m) =>
		h.stack(
			h.slider
				.min(0)
				.max(10)
				.value(1)
				.on("change", (e) => Actions.Volume(e)),
			h.list
				.reorderable()
				.on("move", (e) => Actions.Move(e))
				.children(h.item.key("a").title("Alpha"), h.item.key("b").title("Bravo")),
			h.message
				.row({ time: "12:00", body: [[0, ["Hi ", [1, "Ada", "ada"]]]] })
				.on("pressMention", ({ userId }) => Actions.Mention({ userId })),
			h.button.label("Open").on("press", Actions.Open()),
			h.dialog
				.open(m.open)
				.title("Details")
				.on("dismiss", Actions.Close())
				.children(h.text("Dialog body")),
			h.text(m.status),
		),
})
it("routes slider, reorder, message and modal actions without product renderers", async () => {
	const root = document.createElement("main")
	document.body.append(root)
	const click = (label: string) => {
		const button = [...root.querySelectorAll("button")].find(
			(b) => b.textContent === label || b.getAttribute("aria-label") === label,
		)
		expect(button, label).toBeDefined()
		button!.click()
	}
	try {
		await Effect.gen(function* () {
			yield* Renderer.mount(Panel, {}, root)
			yield* pause
			const range = root.querySelector("input")!
			expect(range.type).toBe("range")
			range.value = "7"
			range.dispatchEvent(new Event("input", { bubbles: true }))
			yield* pause
			expect(root.textContent).toContain("Volume 7")
			click("Move b up")
			yield* pause
			expect(root.textContent).toContain("b before a")
			click("Ada")
			yield* pause
			expect(root.textContent).toContain("User ada")
			const dialog = root.querySelector("dialog")!
			expect(dialog.open).toBe(false)
			click("Open")
			yield* pause
			expect(dialog.open).toBe(true)
			expect(dialog.textContent).toContain("Dialog body")
			click("Close")
			yield* pause
			expect(dialog.open).toBe(false)
		}).pipe(Effect.provide(WebHost.layer()), Effect.scoped, Effect.runPromise)
	} finally {
		root.remove()
	}
})
