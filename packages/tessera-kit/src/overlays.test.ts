// @vitest-environment happy-dom
import { View } from "@effect/ui"
import { compileStyleAtoms, getTokenData } from "../../../src/style/internal.ts"
import { describe, expect, it } from "vitest"
import { CommandDialog, DialogPopup, Drawer, kitTokens, Sheet } from "./index.ts"

const css = (view: Parameters<typeof View.toNode>[0]) => {
	const node = View.toNode(view)
	if (node._tag !== "Element") throw new Error(node._tag)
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

describe("modal panels", () => {
	it("replaces the browser's dialog padding, so footers reach the panel edge", () => {
		const panels = [
			DialogPopup({ open: true }),
			Sheet({ open: true, title: "Panel" }),
			Drawer({ open: true, title: "Panel" }),
			CommandDialog({ open: true }),
		]
		for (const panel of panels) expect(css(panel)).toMatch(/padding[a-z-]*: /)
	})
})
