// @vitest-environment happy-dom
import { Renderer, UiSchema, View } from "@effect/ui"
import { WebHost } from "@mapletechlabs/tessera/web/host"
import { Effect, Schema } from "effect"
import { BASE_RESET_CSS, compileStyleAtoms, getTokenData } from "../../src/style/internal.ts"
import { describe, expect, it } from "vitest"
import { Button, kit, kitTokens, Menu, TableCell, TableHead, TableRow } from "@mapletechlabs/tessera/kit"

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

	it("keep other controls in a pressable row above its hit area", async () => {
		const Row = kit
			.screen({ name: "Row", props: Schema.Struct({}), model: Schema.Struct({}), message: UiSchema.TaggedEnum({ Press: {} }) })
			.make({
				init: () => ({}),
				update: { Press: () => ({}) },
				view: () =>
					TableRow({
						interactive: true,
						children: [
							TableCell({ children: Button({ label: "Before" }) }),
							TableCell({ text: "Ada", label: "Open" }, { press: () => ({ _tag: "Press" as const }) }),
							TableCell({ children: Button({ label: "After" }) }),
							TableCell({ children: Menu({ label: "More" }) }),
						],
					}),
			})
		const root = document.createElement("main")
		document.body.append(root)
		try {
			await Effect.gen(function* () {
				yield* Renderer.mount(Row, {}, root)
				// happy-dom skips :where() rules, so match the base rule's selector directly.
				const raised = /:where\((\[role="row"\][^)]*)\) \{\s*z-index: 1;/.exec(BASE_RESET_CSS)![1]!
				const buttons = [...root.querySelectorAll("button")]
				expect(buttons.map((button) => button.matches(raised))).toEqual([true, true, true])
				const details = root.querySelector("details")!
				expect(details.matches(raised)).toBe(true)
				// An open menu can spill over the next cell, so it goes above the controls there.
				const open = /:where\((\[role="row"\][^)]*)\) \{\s*z-index: 2;/.exec(BASE_RESET_CSS)![1]!
				expect(details.matches(open)).toBe(false)
				details.open = true
				expect(details.matches(open)).toBe(true)
				expect(buttons.map((button) => getComputedStyle(button).zIndex)).toEqual(["", "auto", ""])
			}).pipe(Effect.provide(WebHost.layer({ designSystem: kit })), Effect.scoped, Effect.runPromise)
		} finally {
			root.remove()
		}
	})
})
