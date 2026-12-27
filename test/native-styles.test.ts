/** Styles on the native wire: each is sent once, and elements name it by its number. */
import { NativeHost, NativeTestHarness } from "@mapletechlabs/tessera/native/host"
import type { Op } from "@mapletechlabs/tessera/native/wire"
import { composeStyles, dynamic, style } from "@mapletechlabs/tessera/style"
import { Effect } from "effect"
import { describe, expect, it } from "vitest"

const card = style({ padding: 8, hover: { opacity: 0.5 } })
const width = dynamic((points: number) => ({ width: points }))

const run = (drive: (native: NativeHost["Service"], harness: NativeTestHarness["Service"]) => Effect.Effect<void, unknown>) =>
	Effect.gen(function* () {
		yield* drive(yield* NativeHost, yield* NativeTestHarness)
	}).pipe(Effect.provide(NativeHost.testLayer()), Effect.scoped, Effect.runPromise)

const stylesIn = (ops: ReadonlyArray<Op>) => ops.filter((op) => op[0] === "style")
const wornIn = (ops: ReadonlyArray<Op>) => ops.flatMap((op) => (op[0] === "props" && "style" in op[2] ? [op[2]["style"]] : []))

describe("styles on the wire", () => {
	it("sends one style once, whichever element and batch it is for", () =>
		run((native, harness) =>
			Effect.gen(function* () {
				const add = (look: unknown) => {
					const made = native.host.createElement("ts:box", {})
					native.host.setProp(made, "style", look)
					native.host.insertBefore(native.container, made, undefined)
					return made
				}
				add(card)
				add(style({ padding: 8, hover: { opacity: 0.5 } }))
				const last = add(composeStyles(card, width(10)))
				yield* harness.flush
				const [first] = yield* harness.takeBatches
				expect(stylesIn(first!.ops)).toHaveLength(1)
				expect(wornIn(first!.ops)).toEqual([1, 1, { s: 1, d: { width: 10 } }])

				native.host.setProp(last, "style", card)
				yield* harness.flush
				const [second] = yield* harness.takeBatches
				expect(second!.ops).toEqual([["props", 3, { style: 1 }]])
				expect(harness.tree.shown()[2]!.props["style"]).toEqual(harness.tree.shown()[0]!.props["style"])
			}),
		))

	it("sends all of them again with a reset", () =>
		run((native, harness) =>
			Effect.gen(function* () {
				const made = native.host.createElement("ts:box", {})
				native.host.setProp(made, "style", card)
				native.host.insertBefore(native.container, made, undefined)
				yield* harness.flush
				yield* harness.takeBatches
				yield* native.receive(JSON.stringify(["resync", 0]))
				const [again] = yield* harness.takeBatches
				expect(again!.reset).toBe(true)
				expect(stylesIn(again!.ops)).toHaveLength(1)
			}),
		))

	it("takes one written out whole, as Swift does", () =>
		run((_native, harness) =>
			Effect.gen(function* () {
				const whole = { e: [{ c: {}, d: { width: 10 } }] }
				yield* harness.tree.apply({
					v: 3,
					seq: 1,
					ops: [
						["create", 1, "ts:box"],
						["props", 1, { style: whole }],
						["insert", 0, 1, null],
					],
				})
				expect(harness.tree.shown()[0]!.props["style"]).toEqual(whole)
			}),
		))
})
