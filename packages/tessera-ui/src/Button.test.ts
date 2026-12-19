// @vitest-environment happy-dom
import { resolve } from "node:path"
import { readFileSync } from "node:fs"
import { Renderer, UiSchema } from "@effect/ui"
import { screen } from "@mapletechlabs/tessera"
import { makeNativeHost } from "@mapletechlabs/tessera/native/host"
import type { Batch } from "@mapletechlabs/tessera/native/wire"
import { makeWebHost } from "@mapletechlabs/tessera/web/host"
import { Effect, Schema } from "effect"
import { expect, it } from "vitest"
import { Button } from "./index.ts"

const Message = UiSchema.TaggedEnum({ Save: {} })
const Save = screen({
	name: "Save",
	props: Schema.Struct({}),
	model: Schema.Struct({ saved: Schema.Boolean }),
	message: Message,
}).make({
	init: () => ({ saved: false }),
	update: { Save: ($) => $.evolve({ saved: true }) },
	view: (_, { saved }) =>
		Button({ label: saved ? "Saved" : "Save", disabled: saved }, { press: () => Message.Save() }),
})

it("runs the shared Button on a plain web host", async () => {
	const root = document.createElement("main")
	document.body.append(root)
	try {
		await Effect.gen(function* () {
			yield* Renderer.mount(Save, {}, root)
			yield* Effect.sleep("30 millis")
			const button = root.querySelector("button")!
			expect(button.type).toBe("button")
			expect(button.textContent).toBe("Save")
			expect(button.disabled).toBe(false)
			button.click()
			yield* Effect.sleep("30 millis")
			expect(button.textContent).toBe("Saved")
			expect(button.disabled).toBe(true)
		}).pipe(Effect.provide(makeWebHost().layer()), Effect.scoped, Effect.runPromise)
	} finally {
		root.remove()
	}
})

it("runs the same Button through the native host without a button renderer", async () => {
	const fixture = JSON.parse(
		readFileSync(
			resolve(import.meta.dirname, "../../../Tests/TesseraTests/Fixtures/button.json"),
			"utf8",
		),
	)
	const batches: Batch[] = []
	const native = makeNativeHost((batch) => batches.push(batch))
	await Effect.gen(function* () {
		yield* Renderer.mount(Save, {}, native.container)
		yield* Effect.sleep("10 millis")
		const button = native.container.children[0]!
		expect(button.tag).toBe("ts:pressable")
		expect(batches).toEqual([fixture.initial])
		native.receive(JSON.stringify(fixture.press))
		yield* Effect.sleep("10 millis")
		expect(button.sent.get("disabled")?.value).toBe(true)
		expect(batches).toEqual([fixture.initial, fixture.updated])
	}).pipe(Effect.provide(native.layer), Effect.scoped, Effect.runPromise)
})
