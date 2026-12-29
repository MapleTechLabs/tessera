// @vitest-environment happy-dom
import { ElementCommands, screen } from "@mapletechlabs/tessera"
import { takeFiles } from "@mapletechlabs/tessera/web/files"
import { primitivesWeb } from "../src/web/defaults.ts"
import { WebHost } from "@mapletechlabs/tessera/web/host"
import { definePrimitive, makeRegistry, MissingWebRendererError } from "@mapletechlabs/tessera/web/primitives"
import { Effect, Exit, Schema } from "effect"
import { Renderer, UiSchema } from "effect/ui"
import { expect, it } from "vitest"

const chip = definePrimitive("chip", ({ outer, self }) => self(outer("span"), () => {}))

it("keeps registries apart and refuses two renderers of one element", () => {
	const full = Effect.runSync(makeRegistry([...primitivesWeb, chip]))
	const small = Effect.runSync(makeRegistry([chip]))
	expect(full.create(document, "ts:box")).toBeDefined()
	expect(() => small.create(document, "ts:box")).toThrow(MissingWebRendererError)
	expect(small.create(document, "div")).toBeUndefined()
	const twice = Effect.runSyncExit(makeRegistry([chip, chip]))
	expect(Exit.isFailure(twice) && String(twice.cause)).toContain("two web renderers")

	const node = small.create(document, "ts:chip")!.outer
	expect(full.primitiveOf(node)).toBeUndefined()
	expect(small.primitiveOf(node)).toBeDefined()
	small.release(node)
	expect(small.primitiveOf(node)).toBeUndefined()
})

it("focuses only what is in the page and enabled, and says when the focus went elsewhere", async () => {
	const field = document.createElement("input")
	const other = document.createElement("button")
	await Effect.gen(function* () {
		const host = yield* ElementCommands
		const focus = Effect.map(Effect.result(host.setFocus(field, true)), (result) => result._tag)
		expect(yield* focus).toBe("Failure")
		document.body.append(field, other)
		field.disabled = true
		expect(yield* focus).toBe("Failure")
		field.disabled = false
		expect(yield* host.setFocus(field, true)).toEqual({ focused: true })
		expect(document.activeElement).toBe(field)
		expect(yield* host.setFocus(field, false)).toEqual({ focused: false })
		field.addEventListener("focus", () => other.focus(), { once: true })
		expect(yield* focus).toBe("Failure")
		expect(document.activeElement).toBe(other)
	}).pipe(
		Effect.ensuring(Effect.sync(() => [field, other].forEach((node) => node.remove()))),
		Effect.provide(WebHost.layer()),
		Effect.scoped,
		Effect.runPromise,
	)
})

const Message = UiSchema.TaggedEnum({ Picked: { count: Schema.Int } })
const Upload = screen({ name: "Upload", model: Schema.Struct({ count: Schema.Int }), message: Message }).make({
	init: () => ({ count: 0 }),
	update: { Picked: ($, { count }) => $.evolve({ count }) },
	view: (h, model) =>
		h.box.children(
			h.input.kind("file").label("Photo").on("files", ({ count }) => Message.Picked({ count })),
			h.text(`${model.count}`),
		),
})

it("says how many files were picked, and gives them out once", async () => {
	const root = document.createElement("main")
	document.body.append(root)
	try {
		await Effect.gen(function* () {
			yield* Renderer.mount(Upload, {}, root)
			yield* Effect.sleep("20 millis")
			const input = root.querySelector("input")!
			const photo = new File(["x"], "photo.png")
			Object.defineProperty(input, "files", { value: [photo] })
			input.dispatchEvent(new Event("input", { bubbles: true }))
			yield* Effect.sleep("20 millis")
			expect(root.textContent).toContain("1")
			expect(takeFiles()).toEqual([photo])
			expect(takeFiles()).toEqual([])
		}).pipe(Effect.provide(WebHost.layer()), Effect.scoped, Effect.runPromise)
	} finally {
		root.remove()
	}
})
