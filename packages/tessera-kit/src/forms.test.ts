// @vitest-environment happy-dom
import { Renderer, UiSchema, View } from "@effect/ui"
import { WebHost } from "@mapletechlabs/tessera/web/host"
import { Effect, Schema } from "effect"
import { afterEach, describe, expect, it, vi } from "vitest"
import { Calendar, kit, NumberField } from "./index.ts"

const label = (view: Parameters<typeof View.toNode>[0]) => {
	const node = View.toNode(view)
	return node._tag === "Element" ? node.props.label : undefined
}

describe("Calendar", () => {
	afterEach(() => void vi.useRealTimers())

	it("opens on the value, then today, then the current month", () => {
		vi.useFakeTimers({ now: new Date(2027, 2, 9) })
		expect(label(Calendar({ month: "2025-05", value: "2026-01-02" }))).toBe("May 2025")
		expect(label(Calendar({ value: "2026-01-02", today: "2027-03-09" }))).toBe("January 2026")
		expect(label(Calendar({ today: "2027-02-28" }))).toBe("February 2027")
		expect(label(Calendar())).toBe("March 2027")
	})
})

describe("NumberField", () => {
	it("keeps partial drafts out of the model and restores its value on blur", async () => {
		const Msg = UiSchema.TaggedEnum({ Set: { value: Schema.Finite } })
		const Seats = kit
			.screen({
				name: "Seats",
				props: Schema.Struct({}),
				model: Schema.Struct({ seats: Schema.Finite }),
				message: Msg,
			})
			.make({
				init: () => ({ seats: 12 }),
				update: { Set: ($, { value }) => $.evolve({ seats: value }) },
				view: (h, m) =>
					h.box.children(
						NumberField({ label: "Seats", value: m.seats, min: 10, max: 20 }, { change: Msg.Set }),
						h.text(`seats ${m.seats}`),
					),
			})
		const root = document.createElement("main")
		document.body.append(root)
		const type = (value: string) => {
			const input = root.querySelector("input")!
			input.value = value
			input.dispatchEvent(new InputEvent("input", { bubbles: true }))
		}
		try {
			await Effect.gen(function* () {
				yield* Renderer.mount(Seats, {}, root)
				const input = root.querySelector("input")!
				const settle = Effect.sleep("20 millis")
				for (const [draft, shown, model] of [
					["", "", 12],
					["1", "1", 12],
					["15", "15", 15],
					["99", "20", 20],
				] as const) {
					type(draft)
					yield* settle
					expect([draft, input.value]).toEqual([draft, shown])
					expect(root.textContent).toContain(`seats ${model}`)
				}
				type("")
				input.dispatchEvent(new FocusEvent("blur"))
				yield* settle
				expect(input.value).toBe("20")
			}).pipe(Effect.provide(WebHost.layer({ designSystem: kit })), Effect.scoped, Effect.runPromise)
		} finally {
			root.remove()
		}
	})
})
