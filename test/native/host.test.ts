import { Renderer } from "@effect/ui"
import { Tree } from "@mapletechlabs/tessera/native/tree"
import { type Batch, WIRE_VERSION } from "@mapletechlabs/tessera/native/wire"
import { Effect, Fiber } from "effect"
import { readFileSync } from "node:fs"
import { resolve } from "node:path"
import { describe, expect, it } from "vitest"
import { ElementCommands } from "@mapletechlabs/tessera"
import { NativeHost, NativeTestHarness } from "@mapletechlabs/tessera/native/host"
import { nativeHostTestLayer } from "./app.ts"
import { ActivityChart, ChannelList, MeshBackground } from "./ChannelList.ts"
import { Rows, RowsMessage } from "./Rows.ts"

const settle = () => new Promise((resolve) => setTimeout(resolve, 10))

/** Mounts `Rows` on the native host, runs `act`, and returns the batches of each step. */
const record = (
	act: (step: (message: typeof RowsMessage.Type) => Promise<ReadonlyArray<Batch>>) => Promise<void>,
) =>
	Effect.gen(function* () {
		const native = yield* NativeHost
		const harness = yield* NativeTestHarness
		const root = yield* Renderer.mount(Rows, {}, native.container)
		yield* Effect.promise(settle)
		const mount = yield* harness.takeBatches
		const steps: Array<ReadonlyArray<Batch>> = [mount]
		yield* Effect.promise(() =>
			act(async (message) => {
				root.send(message)
				await settle()
				const step = Effect.runSync(harness.takeBatches)
				steps.push(step)
				return step
			}),
		)
		return { steps, native }
	}).pipe(Effect.provide(nativeHostTestLayer({ applyToTree: false })), Effect.scoped, Effect.runPromise)

const golden = JSON.parse(
	readFileSync(resolve(import.meta.dirname, "__goldens__/host-session.json"), "utf8"),
) as {
	readonly steps: ReadonlyArray<{ readonly batch: Batch }>
}

describe("native host wire", () => {
	it("sends the host-session golden: mount, prop change, keyed reorder, removal", async () => {
		const { steps } = await record(async (step) => {
			await step(RowsMessage.PressedRow({ id: "b" }))
			await step(RowsMessage.Reversed())
			await step(RowsMessage.Removed({ id: "a" }))
		})
		const [, press = [], reorder = [], removal = []] = steps
		for (const step of steps) {
			expect(step).toHaveLength(1)
			expect(step[0]?.v).toBe(WIRE_VERSION)
		}
		expect(steps.flat().map((batch) => batch.seq)).toEqual([1, 2, 3, 4])
		expect(steps.map((step) => step[0])).toEqual(golden.steps.map((step) => step.batch))

		expect(press[0]?.ops.every((op) => op[0] === "props")).toBe(true)
		expect(new Set(reorder[0]?.ops.map((op) => op[0]))).toEqual(new Set(["insert"]))
		expect(removal[0]?.ops.map((op) => op[0])).toEqual(["remove"])
	})

	it("answers resync with a reset batch that rebuilds the same tree", async () => {
		const swift = new Tree()
		const { before, reset, measured } = await Effect.gen(function* () {
			const native = yield* NativeHost
			const harness = yield* NativeTestHarness
			const host = yield* ElementCommands
			const root = yield* Renderer.mount(Rows, {}, native.container)
			yield* Effect.promise(settle)
			root.send(RowsMessage.PressedRow({ id: "b" }))
			yield* Effect.promise(settle)
			root.send(RowsMessage.Reversed())
			yield* Effect.promise(settle)
			for (const batch of yield* harness.takeBatches) yield* swift.apply(batch)
			const before = swift.outline()
			const target = [...native.nodes.values()].find(
				(node) => node.tag !== "#root" && node.tag !== "#text",
			)
			const pending = yield* Effect.forkChild(host.measure(target!))
			yield* Effect.promise(settle)
			const refused = yield* harness.takeBatches
			expect(refused.flatMap((batch) => batch.ops).map((op) => op[0])).toEqual(["command"])
			yield* native.receive(JSON.stringify(["resync", swift.lastSeq]))
			const reset = yield* harness.takeBatches
			const command = reset[0]?.ops.find((op) => op[0] === "command")
			yield* native.receive(
				JSON.stringify(["reply", command?.[1], true, { x: 1, y: 2, width: 3, height: 4 }]),
			)
			const measured = yield* Fiber.join(pending)
			return { before, reset, measured }
		}).pipe(Effect.provide(nativeHostTestLayer({ applyToTree: false })), Effect.scoped, Effect.runPromise)

		expect(reset).toHaveLength(1)
		const [batch] = reset
		expect(batch?.reset).toBe(true)
		expect(batch?.seq).toBe(swift.lastSeq + 2)
		const fresh = new Tree()
		Effect.runSync(fresh.apply(batch!))
		expect(fresh.outline()).toEqual(before)
		Effect.runSync(swift.apply(batch!))
		expect(swift.outline()).toEqual(before)
		expect(measured).toEqual({ x: 1, y: 2, width: 3, height: 4 })
	})

	it("dedupes props by value and sends JSON for array and object props", async () => {
		const batches = await Effect.gen(function* () {
			const native = yield* NativeHost
			const harness = yield* NativeTestHarness
			const sections = [
				{ title: "Team", channels: [{ id: "c1", title: "general", symbol: "number", unread: 1 }] },
			]
			yield* Renderer.mount(ChannelList, { sections, tickMs: 0 }, native.container)
			yield* Effect.promise(settle)
			const ext = [...native.nodes.values()].filter((node) => node.tag === "ts:ext")
			expect(ext.map((node) => node.sent.get("ext")?.value ?? null)).toEqual([
				"MeshBackground",
				"ActivityChart",
			])
			expect(yield* native.fire(ext[0]!.id, "Tapped", {})).toBe(true)
			const row = [...native.nodes.values()].find((node) => node.tag === "ts:item")!
			expect(yield* native.fire(row.id, "press")).toBe(true)
			yield* Effect.promise(settle)
			return yield* harness.peekBatches
		}).pipe(
			Effect.provide(
				nativeHostTestLayer({ extensions: [ActivityChart, MeshBackground], applyToTree: false }),
			),
			Effect.scoped,
			Effect.runPromise,
		)
		const props = batches.flatMap((batch) => batch.ops).filter((op) => op[0] === "props")
		expect(props).toContainEqual([
			"props",
			expect.any(Number),
			{ ext: "MeshBackground", args: { colors: ["brand.500", "brand.300"], speed: 0.4 } },
		])
		expect(batches).toHaveLength(2)
		const row = batches[0]!.ops.find((op) => op[0] === "create" && op[2] === "ts:item")![1]
		expect(batches[1]!.ops).toEqual([
			["props", row, { badge: null, emphasized: null, selected: true, href: null }],
		])
	})
})
