// @vitest-environment happy-dom
import { Renderer, UiSchema } from "@effect/ui"
import { WebHost } from "@mapletechlabs/tessera/web/host"
import { Effect, Schema } from "effect"
import { expect, it } from "vitest"
import { NumberField, kit } from "./index.ts"

it.each([
	["0.2 + 0.1", 0.2, 0.1, "Increment", "0.3"],
	["0.3 - 0.1", 0.3, 0.1, "Decrement", "0.2"],
	["1e15 + 1", 1e15, 1, "Increment", "1000000000000001"],
	["1000000000000001 + 1000", 1_000_000_000_000_001, 1000, "Increment", "1000000000001001"],
	["100000000000000.5 + 1000", 100_000_000_000_000.5, 1000, "Increment", "100000000001000.5"],
	["2e-7 + 1e-7", 2e-7, 1e-7, "Increment", "3e-7"],
])("steps %s exactly", async (_, value, step, button, shown) => {
	const Msg = UiSchema.TaggedEnum({ Set: { value: Schema.Finite } })
	const Field = kit
		.screen({ name: "Field", props: Schema.Struct({}), model: Schema.Struct({ value: Schema.Finite }), message: Msg })
		.make({
			init: () => ({ value }),
			update: { Set: ($, next) => $.evolve({ value: next.value }) },
			view: (_, m) => NumberField({ value: m.value, step }, { change: Msg.Set }),
		})
	const root = document.body.appendChild(document.createElement("main"))
	try {
		await Effect.gen(function* () {
			yield* Renderer.mount(Field, {}, root)
			root.querySelector<HTMLButtonElement>(`[aria-label="${button}"]`)!.click()
			yield* Effect.sleep("20 millis")
			expect(root.querySelector("input")!.value).toBe(shown)
		}).pipe(Effect.provide(WebHost.layer({ designSystem: kit })), Effect.scoped, Effect.runPromise)
	} finally {
		root.remove()
	}
})
