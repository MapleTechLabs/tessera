// @vitest-environment happy-dom
import { Effect } from "effect"
import { expect, it, vi } from "vitest"
import { registerScroller, revealRow, tableViewport } from "@mapletechlabs/tessera/web/scroll"

it.each(["page", "parent", "list"])("measures a centered row against its %s viewport", async (mode) => {
	const parent = document.createElement("div")
	const table = document.createElement("div")
	const row = document.createElement("div")
	document.body.append(parent)
	parent.append(table)
	table.append(row)
	try {
		const page = document.scrollingElement ?? document.documentElement
		const viewport = mode === "page" ? page : parent
		parent.style.overflowY = mode === "parent" ? "auto" : "visible"
		table.style.overflowX = "auto"
		Object.defineProperties(viewport, {
			clientHeight: { value: 600, configurable: true },
			scrollHeight: { value: 2000, configurable: true },
		})
		Object.defineProperties(table, { clientHeight: { value: 2000 }, scrollHeight: { value: 2000 } })
		const top = mode === "page" ? 0 : 90
		const rect = vi
			.spyOn(viewport, "getBoundingClientRect")
			.mockReturnValue(new DOMRect(0, mode === "page" ? -100 : top, 300, 600))
		row.getBoundingClientRect = () => new DOMRect(0, top + 290, 300, 20)
		row.scrollIntoView = vi.fn()
		registerScroller(table, {
			rows: () => [row],
			viewport: () => (mode === "list" ? parent : tableViewport(table)),
			toEdge: () => {},
		})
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
