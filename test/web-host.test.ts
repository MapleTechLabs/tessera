// @vitest-environment happy-dom
import { ElementCommands } from "@mapletechlabs/tessera"
import { primitivesWeb } from "@mapletechlabs/tessera/web/defaults"
import { WebHost } from "@mapletechlabs/tessera/web/host"
import { definePrimitive, makeRegistry, MissingWebRendererError } from "@mapletechlabs/tessera/web/primitives"
import { Effect, Exit } from "effect"
import { expect, it } from "vitest"

const chip = definePrimitive("chip", ({ outer, self }) => self(outer("span"), () => {}))

it("keeps registries apart and refuses two renderers of one element", () => {
	const full = Effect.runSync(makeRegistry([...primitivesWeb, chip]))
	const small = Effect.runSync(makeRegistry([chip]))
	expect(full.isImplemented("box")).toBe(true)
	expect(small.isImplemented("box")).toBe(false)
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
