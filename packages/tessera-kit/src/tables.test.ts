// @vitest-environment happy-dom
import { View } from "@effect/ui"
import { compileStyleAtoms, getTokenData } from "../../../src/style/internal.ts"
import { describe, expect, it } from "vitest"
import { kitTokens, TableCell, TableHead } from "./index.ts"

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
})
