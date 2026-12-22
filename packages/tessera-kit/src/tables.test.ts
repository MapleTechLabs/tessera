// @vitest-environment happy-dom
import { View } from "@effect/ui"
import { compileStyleAtoms, getTokenData } from "../../../src/style/internal.ts"
import { describe, expect, it } from "vitest"
import { kitTokens, TableCell, TableHead, TableRow } from "./index.ts"

const css = (view: Parameters<typeof View.toNode>[0]) => {
	const node = View.toNode(view)
	if (node._tag !== "Element") throw new Error(node._tag)
	return JSON.stringify(compileStyleAtoms(node.props.style as never, getTokenData(kitTokens).regularBreakpoint))
}

describe("table columns", () => {
	it("share the row equally whatever they hold, so header and rows line up", () => {
		for (const cell of [TableHead({ text: "Latency" }), TableCell({ text: "4ms" })])
			expect(css(cell)).toMatch(/\bwidth: 100%/)
	})

	it("align their content where asked", () => {
		for (const cell of [TableHead({ text: "Latency", align: "end" }), TableCell({ text: "4ms", align: "end" })])
			expect(css(cell)).toMatch(/justify-content: (flex-)?end/)
	})

	it("stretch a pressable cell over its row, and no further", () => {
		const cell = View.toNode(TableCell({ text: "Ada" }, { press: () => undefined }))
		const button = cell._tag === "Element" ? cell.children[0] : undefined
		if (button?._tag !== "Element") throw new Error("no button")
		expect(css(button.children.at(-1) as never)).toContain("inset: 0")
		for (const between of [button, cell]) expect(css(between as never)).not.toContain("transform: ")
		expect(css(TableRow({}))).toContain("transform: ")
	})
})
