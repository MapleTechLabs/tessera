// @vitest-environment happy-dom
import { Renderer, UiSchema, View } from "@effect/ui"
import { screen } from "@mapletechlabs/tessera"
import { WebHost } from "@mapletechlabs/tessera/web/host"
import { Effect, Schema } from "effect"
import { expect, it, vi } from "vitest"
import { Spec, UI } from "./index.ts"
import * as C from "./components/index.ts"
import { ui, UiPortableLayer, UiSheet } from "./style.ts"

it("accepts every public builder and populated geometry under the strict host", async () => {
	await Effect.gen(function* () {
		const { host } = yield* WebHost
		function check(node: View.Node<unknown, unknown>) {
			if (node._tag === "Text") return
			if (node._tag !== "Element") throw new Error(node._tag)
			const element = host.createElement(node.tag, node.props)
			for (const [key, value] of Object.entries(node.props)) host.setProp(element, key, value)
			node.children.forEach(check)
			return element
		}
		for (const key of Spec.tagKeys) {
			if (Spec.tags[key].group === "internal") continue
			check(View.toNode(UI.vocabulary.tags[key as UI.PublicKey]!))
		}
		for (const control of [
			C.Grid({ columns: "3", density: "cozy" }),
			C.Icon({ name: "grid" }),
			C.IconTile({ image: "icon.png" }),
			C.Avatar({ src: "portrait.png", size: "large" }),
			C.Badge({ icon: "grid", image: "badge.png" }),
			C.SplitView({ detailWidth: 357, detail: C.Text({ children: "Details" }) }),
			C.Chart({ series: [{ key: "a", label: "A", tone: "series1", values: [0, 3, 5] }] }),
		]) check(View.toNode(control))
		const image = check(View.toNode(C.Image({ src: "test.png", width: 137, height: 83 }))) as HTMLElement
		expect(image.style.getPropertyValue("--ts-dyn-w")).toBe("137px")
		expect(image.style.getPropertyValue("--ts-dyn-h")).toBe("83px")
	}).pipe(Effect.provide(WebHost.layer({ designSystem: ui })), Effect.scoped, Effect.runPromise)
})

const Msg = UiSchema.TaggedEnum({
	Unlock: {}, Dismiss: {}, Choose: { id: Schema.String }, Sort: { column: Schema.String },
})
const Example = screen({
	name: "AccessibleControls",
	message: Msg,
	props: Schema.Struct({}),
	model: Schema.Struct({ persistent: Schema.Boolean, open: Schema.Boolean, status: Schema.String }),
}).make({
	init: () => ({ persistent: true, open: true, status: "" }),
	update: {
		Unlock: ($) => $.evolve({ persistent: false }),
		Dismiss: ($) => $.evolve({ open: false }),
		Choose: ($, { id }) => $.evolve({ status: id }),
		Sort: ($, { column }) => $.evolve({ status: column }),
	},
	view: (h, m) => h.box.children(
		UiSheet.render(h, {
			key: "sheet",
			props: { open: m.open, persistent: m.persistent, title: "Confirm" },
			slots: { body: h.pressable.label("Unlock").on("press", Msg.Unlock()).children(h.text("Unlock")) },
			onEmit: { Dismissed: () => Msg.Dismiss() },
		}),
		C.Heading({ children: "Settings" }),
		C.SearchField({ label: "Search", keys: ["ctrl+meta+k"] }, { key: ({ chord }) => Msg.Choose({ id: chord }) }),
		C.TextField({ label: "Name", error: "Required", description: "Full name" }),
		C.Disclosure({ title: "More", open: false }),
		C.Toggle({ label: "All", indeterminate: true }),
		C.Menu({ label: "Actions", entries: [{ entries: [
			{ id: "a", label: "First" }, { id: "b", label: "Disabled", disabled: true }, { id: "c", label: "Last" },
		] }] }, { select: Msg.Choose }),
		C.Table({
			label: "Accounts", columns: [{ label: "Name", key: "name", sortable: true }],
			sort: { column: "name", direction: "ascending" },
			children: C.TableRow({ children: C.TableCell({ column: "Name", children: h.text("Ada") }) }),
		}, { sort: Msg.Sort }),
		h.text(m.status),
	),
})

it("honors live sheet persistence, menu focus and accessible form and table states", async () => {
	const root = document.createElement("main")
	document.body.append(root)
	const wait = (check: () => void) => Effect.promise(() => vi.waitFor(check))
	try {
		await Effect.gen(function* () {
			yield* Renderer.mount(Example, {}, root)
			yield* wait(() => expect(root.querySelector("dialog")?.open).toBe(true))
			const dialog = root.querySelector("dialog")!
			const cancel = () => dialog.dispatchEvent(new Event("cancel", { cancelable: true }))
			expect(cancel()).toBe(false)
			dialog.querySelector<HTMLButtonElement>('[aria-label="Unlock"]')!.click()
			yield* wait(() => expect(dialog.querySelector('[aria-label="Close"]')).toBeTruthy())
			expect(dialog.open).toBe(true)
			cancel()
			yield* wait(() => expect(dialog.open).toBe(false))
			expect(root.querySelector('[role=heading]')?.getAttribute("aria-level")).toBe("2")
			expect(root.querySelector("input[aria-invalid=true]")?.getAttribute("aria-description")).toBe("Full name. Required")
			expect(root.querySelector('[aria-expanded=false]')?.textContent).toContain("More")
			expect(root.querySelector('[aria-pressed=mixed]')?.getAttribute("aria-label")).toBe("All")
			const search = root.querySelector<HTMLInputElement>('[aria-label="Search"]')!
			const chord = new KeyboardEvent("keydown", {
				key: "k", ctrlKey: true, metaKey: true, bubbles: true, cancelable: true,
			})
			expect(search.dispatchEvent(chord)).toBe(false)
			yield* wait(() => expect(root.textContent?.endsWith("ctrl+meta+k")).toBe(true))
			const panel = root.querySelector("details")!
			const summary = panel.querySelector("summary")!
			const press = (key: string) => document.activeElement!.dispatchEvent(
				new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }),
			)
			summary.tabIndex = 0
			summary.focus()
			press("ArrowDown")
			expect(document.activeElement?.textContent).toBe("First")
			press("ArrowDown")
			expect(document.activeElement?.textContent).toBe("Last")
			press("Home")
			expect(document.activeElement?.textContent).toBe("First")
			press("End")
			expect(document.activeElement?.textContent).toBe("Last")
			const last = document.activeElement as HTMLButtonElement
			last.click()
			yield* wait(() => expect(root.textContent?.endsWith("c")).toBe(true))
			press("Escape")
			expect(panel.open).toBe(false)
			expect(document.activeElement).toBe(summary)
			const table = root.querySelector('[role=table]')!
			expect(table.querySelectorAll('[role=row]')).toHaveLength(2)
			expect(table.querySelector('[role=cell]')?.textContent).toBe("Ada")
			table.querySelector<HTMLButtonElement>('[role=columnheader][aria-sort=ascending] button')!.click()
			yield* wait(() => expect(root.textContent?.endsWith("name")).toBe(true))
		}).pipe(Effect.provide(WebHost.layer({ designSystem: ui })), Effect.provide(UiPortableLayer), Effect.scoped, Effect.runPromise)
	} finally {
		root.remove()
	}
})
