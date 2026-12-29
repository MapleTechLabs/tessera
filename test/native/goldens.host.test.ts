/// <reference types="vite/client" />
/**
 * C2 from the host's side: each golden's ops, played as the renderer's calls on the native host,
 * come out as that golden's batches; commands go through `ElementCommands` and resolve with typed receipts/errors.
 */
import type { Renderer } from "@effect/ui"
import { Tree } from "@mapletechlabs/tessera/native/tree"
import type { Batch, Json, Op } from "@mapletechlabs/tessera/native/wire"
import { Effect, Exit, Fiber, Result } from "effect"
import { describe, expect, it } from "vitest"
import { ElementCommands } from "@mapletechlabs/tessera"
import {
	NativeHost,
	type NativeHostShape,
	type NativeNode,
	NativeTestHarness,
} from "@mapletechlabs/tessera/native/host"
import { nativeHostTestLayer } from "./app.ts"

interface Golden {
	readonly steps: ReadonlyArray<{ readonly batch: Batch; readonly count: number }>
	readonly inbound?: ReadonlyArray<{ readonly message: Json }>
}
const files = import.meta.glob<Golden>("./__goldens__/*.json", { eager: true, import: "default" })
const golden = (file: string): Golden => files[`./__goldens__/${file}`]!

const dispatch: Renderer.Dispatch = () => true
const handlers = (names: ReadonlyArray<string>) => Object.fromEntries(names.map((name) => [name, name]))

/** Plays one golden op as the renderer would call the host. */
const play = (native: NativeHostShape, byId: Map<number, NativeNode>, op: Op) => {
	const { host } = native
	const at = (id: number) => (id === 0 ? native.container : byId.get(id)!)
	switch (op[0]) {
		case "create":
			if (op[2] !== "#text") byId.set(op[1], host.createElement(op[2], {}))
			return
		case "text":
			if (byId.has(op[1])) host.setText(at(op[1]), op[2])
			else byId.set(op[1], host.createText(op[2]))
			return
		case "props":
			for (const [name, value] of Object.entries(op[2]))
				host.setProp(at(op[1]), name, value === null ? undefined : value)
			return
		case "insert": {
			const before = op[3] === null ? undefined : at(op[3])
			host.insertBefore(at(op[1]), at(op[2]), before)
			return
		}
		case "remove":
			host.remove(at(op[1]))
			return
		case "events":
			host.setEvents(at(op[1]), handlers(op[2]), dispatch, {})
			return
		case "detach":
			host.insertBefore(host.createContainer!(), at(op[1]), undefined)
			return
		case "command":
			throw new Error("commands go through ElementCommands")
	}
}

const replayable = [
	"detach-reattach.json",
	"host-session.json",
	"structured-props.json",
	"text-revision.json",
	"utf8.json",
]

describe("the native host emits the goldens", () => {
	it.each(replayable)("%s", async (file) => {
		await Effect.gen(function* () {
			const native = yield* NativeHost
			const harness = yield* NativeTestHarness
			const byId = new Map<number, NativeNode>()
			const tree = new Tree()
			for (const step of golden(file).steps) {
				for (const op of step.batch.ops) play(native, byId, op)
				yield* native.flush
				const [batch] = yield* harness.takeBatches
				expect(batch).toEqual(step.batch)
				yield* tree.apply(batch!)
				expect(native.nodes.size).toBe(step.count)
			}
		}).pipe(Effect.provide(nativeHostTestLayer({ applyToTree: false })), Effect.scoped, Effect.runPromise)
	})

	it("drops a controlled value that goes back in revision, and an echo of the same pair", async () => {
		await Effect.gen(function* () {
			const native = yield* NativeHost
			const harness = yield* NativeTestHarness
			const field = native.host.createElement("ts:textField", {})
			const value = (text: string, rev: number, edit: number) =>
				native.host.setProp(field, "value", { text, rev, edit })
			value("hel", 3, 0)
			yield* native.flush
			value("he", 2, 0) // stale: an older field revision
			value("hel", 3, 0) // a repeat
			yield* native.flush
			value("", 1, 1) // a Model edit: `edit` moved on, so a lower `rev` is not stale
			value("x", 9, 0) // older Model edit
			yield* native.flush
			const sent = yield* harness.peekBatches
			expect(sent.map((batch) => batch.ops)).toEqual([
				[
					["create", 1, "ts:textField"],
					["props", 1, { value: { edit: 0, rev: 3, text: "hel" } }],
				],
				[["props", 1, { value: { edit: 1, rev: 1, text: "" } }]],
			])
		}).pipe(Effect.provide(nativeHostTestLayer({ applyToTree: false })), Effect.scoped, Effect.runPromise)
	})
})

describe("Host commands", () => {
	const tick = Effect.promise(() => new Promise((resolve) => setTimeout(resolve, 0)))

	it("sends the commands golden and resolves typed receipts and errors on its replies", async () => {
		const commands = golden("commands.json")
		await Effect.gen(function* () {
			const native = yield* NativeHost
			const harness = yield* NativeTestHarness
			const host = yield* ElementCommands
			const byId = new Map<number, NativeNode>()
			const [mount] = commands.steps
			for (const op of mount!.batch.ops) play(native, byId, op)
			yield* native.flush
			const field = byId.get(1)!
			const list = byId.get(2)!
			expect(yield* harness.peekBatches).toEqual([commands.steps[0]!.batch])

			const fiber = yield* Effect.forkChild(
				Effect.all(
					[
						Effect.result(host.setFocus(field, true)),
						Effect.result(host.scrollTo(list, { key: "m42" })),
						Effect.result(host.measure(field)),
						Effect.result(host.select(field, { start: 0, end: 3 })),
					],
					{ concurrency: "unbounded" },
				),
			)
			yield* tick
			const batches = yield* harness.peekBatches
			expect(batches[1]).toEqual(commands.steps[1]!.batch)
			expect(yield* native.pendingCommands).toBe(4)
			for (const { message } of commands.inbound ?? [])
				yield* native.receive(JSON.stringify(message))
			const [focusRes, scrollRes, measureRes, selectRes] = yield* Fiber.join(fiber)
			// Golden reply for focus is `null`, which fails strict focus receipt validation with InvalidReceiptError
			expect(Result.isFailure(focusRes)).toBe(true)
			expect(Result.isSuccess(scrollRes)).toBe(true)
			expect(measureRes).toEqual(Result.succeed({ x: 16, y: 120.5, width: 370, height: 44 }))
			// Golden reply for select is `ok: false`, which fails with CommandRefusedError
			expect(Result.isFailure(selectRes)).toBe(true)
			if (Result.isFailure(selectRes)) expect(selectRes.failure._tag).toBe("CommandRefusedError")
			expect(yield* native.pendingCommands).toBe(0)
		}).pipe(Effect.provide(nativeHostTestLayer({ applyToTree: false })), Effect.scoped, Effect.runPromise)
	})

	it("fails a measure on a removed node without sending it, and drops a late reply", async () => {
		await Effect.gen(function* () {
			const native = yield* NativeHost
			const harness = yield* NativeTestHarness
			const host = yield* ElementCommands
			const byId = new Map<number, NativeNode>()
			const [mount] = golden("commands.json").steps
			for (const op of mount!.batch.ops) play(native, byId, op)
			yield* native.flush
			const field = byId.get(1)!
			const list = byId.get(2)!

			native.host.remove(field)
			yield* native.flush
			const removed = yield* Effect.result(host.measure(field))
			expect(Result.isFailure(removed)).toBe(true)
			if (Result.isFailure(removed)) expect(removed.failure._tag).toBe("CommandRefusedError")

			const fiber = yield* Effect.forkChild(host.measure(list))
			yield* tick
			const batches = yield* harness.peekBatches
			const request = batches.at(-1)!.ops[0]!
			expect(request).toEqual(["command", 1, list.id, "measure", null])
			yield* Fiber.interrupt(fiber)
			expect(yield* native.pendingCommands).toBe(0)
			yield* native.receive(JSON.stringify(["reply", 1, true, { x: 0, y: 0, width: 1, height: 1 }]))
		}).pipe(Effect.provide(nativeHostTestLayer({ applyToTree: false })), Effect.scoped, Effect.runPromise)
	})

	it("fails with InvalidReceiptError on a measure reply that is not a rect", async () => {
		await Effect.gen(function* () {
			const native = yield* NativeHost
			const host = yield* ElementCommands
			const byId = new Map<number, NativeNode>()
			const [mount] = golden("commands.json").steps
			for (const op of mount!.batch.ops) play(native, byId, op)
			yield* native.flush
			const list = byId.get(2)!

			const fiber = yield* Effect.forkChild(host.measure(list))
			yield* tick
			yield* native.receive(JSON.stringify(["reply", 1, true, { x: 1 }]))
			const exit = yield* Fiber.await(fiber)
			expect(Exit.isFailure(exit)).toBe(true)
			expect(Exit.hasDies(exit)).toBe(false)
			if (Exit.isFailure(exit)) expect(String(exit.cause)).toContain("InvalidReceiptError")
		}).pipe(Effect.provide(nativeHostTestLayer({ applyToTree: false })), Effect.scoped, Effect.runPromise)
	})
})
