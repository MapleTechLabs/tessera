// @vitest-environment happy-dom
import { Renderer, UiSchema, View } from "@effect/ui"
import { WebHost } from "@mapletechlabs/tessera/web/host"
import { Effect, Schema } from "effect"
import { afterEach, describe, expect, it, vi } from "vitest"
import { Calendar, kit, NumberField } from "@mapletechlabs/tessera/kit"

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

	it("steps fractional values without binary drift", async () => {
		const Msg = UiSchema.TaggedEnum({ Set: { value: Schema.Finite } })
		const Opacity = kit
			.screen({
				name: "Opacity",
				props: Schema.Struct({}),
				model: Schema.Struct({ opacity: Schema.Finite }),
				message: Msg,
			})
			.make({
				init: () => ({ opacity: 0.1 }),
				update: { Set: ($, { value }) => $.evolve({ opacity: value }) },
				view: (_, m) => NumberField({ value: m.opacity, step: 0.1, max: 1 }, { change: Msg.Set }),
			})
		const root = document.createElement("main")
		document.body.append(root)
		try {
			await Effect.gen(function* () {
				yield* Renderer.mount(Opacity, {}, root)
				for (const [button, shown] of [["Increment", "0.2"], ["Increment", "0.3"], ["Decrement", "0.2"]] as const) {
					root.querySelector<HTMLButtonElement>(`[aria-label="${button}"]`)!.click()
					yield* Effect.sleep("20 millis")
					expect(root.querySelector("input")!.value).toBe(shown)
				}
			}).pipe(Effect.provide(WebHost.layer({ designSystem: kit })), Effect.scoped, Effect.runPromise)
		} finally {
			root.remove()
		}
	})

	it.each([
		[1_000_000_000_000_000, 1, "1000000000000001"],
		[1_000_000_000_000_004, 1, "1000000000000005"],
		[1_000_000_000_000_001, 1000, "1000000000001001"],
		[1_000_000_000_000_000, 0.5, "1000000000000000.5"],
		[100_000_000_000_000.5, 1000, "100000000001000.5"],
		[2e-7, 1e-7, "3e-7"],
	])("steps %d by exactly %d", async (value, step, shown) => {
		const Msg = UiSchema.TaggedEnum({ Set: { value: Schema.Finite } })
		const Large = kit
			.screen({ name: "Large", props: Schema.Struct({}), model: Schema.Struct({ value: Schema.Finite }), message: Msg })
			.make({
				init: () => ({ value }),
				update: { Set: ($, next) => $.evolve({ value: next.value }) },
				view: (_, m) => NumberField({ value: m.value, step }, { change: Msg.Set }),
			})
		const root = document.createElement("main")
		document.body.append(root)
		try {
			await Effect.gen(function* () {
				yield* Renderer.mount(Large, {}, root)
				root.querySelector<HTMLButtonElement>('[aria-label="Increment"]')!.click()
				yield* Effect.sleep("20 millis")
				expect(root.querySelector("input")!.value).toBe(shown)
			}).pipe(Effect.provide(WebHost.layer({ designSystem: kit })), Effect.scoped, Effect.runPromise)
		} finally {
			root.remove()
		}
	})
})
