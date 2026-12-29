// @vitest-environment happy-dom
import { ElementCommands, screen } from "@mapletechlabs/tessera"
import { WebHost } from "@mapletechlabs/tessera/web/host"
import { Effect, Schema } from "effect"
import { Renderer, UiSchema } from "effect/ui"
import { expect, it, vi } from "vitest"
import { revealRow } from "../src/web/scroll.ts"

it.each(["page", "parent", "own"])("measures a centered row against its %s viewport", async (mode) => {
	const parent = document.createElement("div")
	const table = document.createElement("div")
	const row = document.createElement("div")
	document.body.append(parent)
	parent.append(table)
	table.append(row)
	row.dataset.tsKey = "0"
	try {
		const page = document.scrollingElement ?? document.documentElement
		const viewport = mode === "page" ? page : mode === "own" ? table : parent
		parent.style.overflowY = mode === "parent" ? "auto" : "visible"
		table.style.overflowX = "auto"
		table.style.overflowY = mode === "own" ? "auto" : "visible"
		const sized = (node: Element, clientHeight: number) =>
			Object.defineProperties(node, {
				clientHeight: { value: clientHeight, configurable: true },
				scrollHeight: { value: 2000, configurable: true },
			})
		sized(table, 2000)
		sized(viewport, 600)
		const top = mode === "page" ? 0 : 90
		const rect = vi
			.spyOn(viewport, "getBoundingClientRect")
			.mockReturnValue(new DOMRect(0, mode === "page" ? -100 : top, 300, 600))
		row.getBoundingClientRect = () => new DOMRect(0, top + 290, 300, 20)
		row.scrollIntoView = vi.fn()
		try {
			expect(await Effect.runPromise(revealRow(table, { key: "0", center: true }))).toMatchObject({
				key: "0",
				placement: "exact",
				delta: 0,
			})
		} finally {
			rect.mockRestore()
			Reflect.deleteProperty(viewport, "clientHeight")
			Reflect.deleteProperty(viewport, "scrollHeight")
		}
	} finally {
		parent.remove()
	}
})

const List = screen({
	name: "List",
	model: Schema.Struct({}),
	message: UiSchema.TaggedEnum({}),
}).make({
	init: () => ({}),
	update: {},
	view: (h) => h.box.scroll("vertical").children(["a", "b"].map((key) => h.box.key(key).children(h.text(key)))),
})

it("finds a row of a mounted list by its key", async () => {
	const root = document.createElement("main")
	document.body.append(root)
	try {
		await Effect.gen(function* () {
			yield* Renderer.mount(List, {}, root)
			yield* Effect.sleep("20 millis")
			const host = yield* ElementCommands
			const list = root.firstElementChild!
			const row = [...list.querySelectorAll<HTMLElement>("[data-ts=box]")].find((each) => each.textContent === "b")!
			row.scrollIntoView = vi.fn()
			yield* host.scrollTo(list, { key: "b" })
			expect(row.scrollIntoView).toHaveBeenCalledOnce()
			expect(yield* Effect.flip(host.scrollTo(list, { key: "c" }))).toMatchObject({ reason: "missing" })
			expect(yield* Effect.flip(host.revealRow(list, { key: "c" }))).toMatchObject({ reason: "missing" })
		}).pipe(Effect.provide(WebHost.layer()), Effect.scoped, Effect.runPromise)
	} finally {
		root.remove()
	}
})
