// @vitest-environment happy-dom
import { Renderer, UiSchema } from "@effect/ui"
import { WebHost } from "@mapletechlabs/tessera/web/host"
import { Effect, Schema } from "effect"
import { afterEach, beforeEach, expect, it } from "vitest"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow, kit } from "./index.ts"

const Msg = UiSchema.TaggedEnum({ Open: {}, Sort: {} })
const Seats = kit
	.screen({ name: "Seats", props: Schema.Struct({}), model: Schema.Struct({ open: Schema.Boolean }), message: Msg })
	.make({
		init: () => ({ open: false }),
		update: { Open: ($) => $.evolve({ open: true }), Sort: () => ({ open: false }) },
		view: (h, m) =>
			h.box.children(
				Table({
					label: "Seats",
					children: [
						TableHeader({
							children: TableRow({
								head: true,
								children: [TableHead({ text: "Name", sort: "desc" }, { sort: () => Msg.Sort() }), TableHead({ text: "Plan" })],
							}),
						}),
						TableBody({
							children: [
								TableRow({ children: [TableCell({ text: "Grace" }), TableCell({ text: "Pro" })] }),
								TableRow({ label: "Ada", children: [TableCell({ text: "Ada" }), TableCell({ text: "Free" })] }, { press: () => Msg.Open() }),
							],
						}),
					],
				}),
				h.text(m.open ? "opened" : "closed"),
			),
	})

let root: HTMLElement
beforeEach(() => void (root = document.body.appendChild(document.createElement("main"))))
afterEach(() => root.remove())
const mounted = (check: () => void | Promise<void>) =>
	Effect.gen(function* () {
		yield* Renderer.mount(Seats, {}, root)
		yield* Effect.promise(async () => check())
	}).pipe(Effect.provide(WebHost.layer({ designSystem: kit })), Effect.scoped, Effect.runPromise)
const rows = () => [...root.querySelectorAll<HTMLElement>('[role="row"], tr')]
const cells = (row: HTMLElement) =>
	[...row.querySelectorAll<HTMLElement>('[role="cell"], [role="gridcell"], [role="rowheader"], td')]

it("gives each column of a plain row its own cell", () => mounted(() => expect(cells(rows()[1]!)).toHaveLength(2)))

it("gives each column of a pressable row its own cell", () => mounted(() => expect(cells(rows()[2]!)).toHaveLength(2)))

it("keeps cells out of buttons, which hide the roles inside them", () =>
	mounted(() => {
		expect(rows()).toHaveLength(3)
		expect(rows().flatMap(cells).filter((cell) => cell.closest('button, [role="button"]'))).toEqual([])
	}))

it("still reports a press on the row", () =>
	mounted(async () => {
		const row = rows()[2]!
		;(row.querySelector<HTMLElement>("button") ?? row).click()
		await new Promise((done) => setTimeout(done, 20))
		expect(root.textContent).toContain("opened")
	}))

it("announces the columns and how they are sorted", () =>
	mounted(() => {
		const heads = [...root.querySelectorAll('[role="columnheader"], th')]
		expect(heads.map((head) => head.getAttribute("aria-sort"))).toEqual(["descending", null])
	}))
