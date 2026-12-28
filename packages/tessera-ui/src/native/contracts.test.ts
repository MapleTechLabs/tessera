import * as R from "@mapletechlabs/tessera/native/revisions"
import { Tree } from "@mapletechlabs/tessera/native/tree"
import { WIRE_VERSION as v, type Batch } from "@mapletechlabs/tessera/native/wire"
import { Duration, Effect, Exit, Fiber, Layer, Result, Schema } from "effect"
import { TestClock } from "effect/testing"
import { expect, it, vi } from "vitest"
import { Tessera } from "../vocabulary/index.ts"
import {
	conformanceGaps,
	link,
	linkExtensions,
	obligations,
	profileFrom,
} from "./capabilities.ts"
import {
	NativeHost,
	nativeHostLayer,
	nativeHostTestLayer,
	NativeTestHarness,
	NativeTransport,
} from "./host.ts"

it.each([false, true])("rejected transaction leaves its base usable (reset %s)", (reset) => {
	const t = new Tree()
	Effect.runSync(
		t.apply({
			v,
			seq: 1,
			ops: [
				["create", 1, "ts:button"],
				["insert", 0, 1, null],
			],
		}),
	)
	const before = t.outline()
	expect(
		Exit.isFailure(
			Effect.runSyncExit(
				t.apply({
					v,
					seq: 2,
					...(reset ? { reset: true } : {}),
					ops: [
						["props", 1, { label: "changed" }],
						["text", 891, "x"],
					],
				}),
			),
		),
	).toBe(true)
	expect(t.outline()).toEqual(before)
	expect(t.lastSeq).toBe(1)
	expect(Exit.isFailure(Effect.runSyncExit(t.apply({ v, seq: 2, ops: [["insert", 1, 1, null]] })))).toBe(
		true,
	)
	Effect.runSync(t.apply({ v, seq: 2, ops: [["props", 1, { label: "ok" }]] }))
})

it("checks observed event binding and payload without rejecting delayed input", async () => {
	await Effect.gen(function* () {
		const n = yield* NativeHost
		const list = n.host.createElement("ts:list", {})
		const dispatch = vi.fn(() => true)
		n.host.setEvents(list, { move: () => {} }, dispatch, {})
		n.host.insertBefore(n.container, list, undefined)
		yield* Effect.promise(() => Promise.resolve())
		n.host.setProp(list, "loading", true)
		yield* Effect.promise(() => Promise.resolve())
		const move = (seq: number, id: unknown) =>
			n.receive(JSON.stringify(["fire", list.id, "move", { id, before: null }, seq]))
		yield* move(1, 42)
		yield* move(3, "a")
		yield* move(1, "a")
		expect(dispatch).toHaveBeenCalledTimes(1)
		n.host.setEvents(list, {}, dispatch, {})
		n.host.setEvents(list, { move: () => {} }, dispatch, {})
		yield* Effect.promise(() => Promise.resolve())
		yield* move(1, "a")
		expect(dispatch).toHaveBeenCalledTimes(1)
	}).pipe(Effect.provide(nativeHostTestLayer({ applyToTree: false })), Effect.scoped, Effect.runPromise)
})

it("keeps a composed grapheme when clearing an obsolete prefix", () => {
	const a = R.edit(R.initial, "e").field
	const b = R.edit(a, "e\u0301").field
	expect(R.receive(b, { text: "", rev: 1, edit: 1 }).field.text).toBe(b.text)
	expect(R.decode({ text: "", rev: -1, edit: 0 })).toBeUndefined()
})

it("links every required member, including protected fields on a legacy host", async () => {
	for (const key of Object.keys(obligations) as Array<keyof typeof obligations>) {
		const profile = profileFrom(Object.keys(obligations).filter((k) => k !== key))
		const exit = Effect.runSyncExit(link(profile, [key]))
		expect(Exit.isFailure(exit)).toBe(true)
		if (Exit.isFailure(exit)) expect(String(exit.cause)).toContain(key)
	}
	const send = vi.fn()
	const layer = nativeHostLayer().pipe(Layer.provide(NativeTransport.make(send)))
	await Effect.gen(function* () {
		const n = yield* NativeHost
		const field = n.host.createElement("ts:textField", {})
		n.host.setProp(field, "secret", true)
		n.host.insertBefore(n.container, field, undefined)
		expect(() => n.host.commit?.()).toThrow("textField.secret")
		expect(send).not.toHaveBeenCalled()
		n.host.remove(field)
		const replacement = n.host.createElement("ts:button", {})
		n.host.insertBefore(n.container, replacement, undefined)
		n.host.commit?.()
		expect(send.mock.calls).toHaveLength(1)
		expect(send.mock.calls[0]?.[0]).toMatchObject({ reset: true })
		expect(JSON.stringify(send.mock.calls)).not.toContain("secret")
	}).pipe(Effect.provide(layer), Effect.scoped, Effect.runPromise)

	const installed = profileFrom(["textField.secret"])
	expect(conformanceGaps(["textField.secret"], installed, [])).toEqual([
		{ _tag: "DidNotRun", feature: "textField.secret", scenario: "protectedEntry" },
	])
	expect(
		conformanceGaps(["textField.secret"], installed, [
			{ scenario: "protectedEntry", outcome: "pending" },
		]),
	).toEqual([
		{ _tag: "DidNotPass", feature: "textField.secret", scenario: "protectedEntry", outcome: "pending" },
	])
})

it("bubbles from the original node only through the observed binding", async () => {
	await Effect.gen(function* () {
		const n = yield* NativeHost
		const parent = n.host.createElement("ts:button", {})
		const child = n.host.createElement("ts:icon", {})
		const dispatch = vi.fn(() => true)
		n.host.setEvents(parent, { press: () => {} }, dispatch, {})
		n.host.insertBefore(parent, child, undefined)
		n.host.insertBefore(n.container, parent, undefined)
		yield* Effect.promise(() => Promise.resolve())
		const press = ["fire", child.id, "press", {}, 1]
		yield* n.receiveMany(JSON.stringify([["fire"], press]))
		expect(dispatch).toHaveBeenCalledTimes(1)
		n.host.insertBefore(n.container, child, undefined)
		n.host.insertBefore(parent, child, undefined)
		yield* Effect.promise(() => Promise.resolve())
		yield* n.receive(JSON.stringify(press))
		expect(dispatch).toHaveBeenCalledTimes(1)
	}).pipe(Effect.provide(nativeHostTestLayer({ applyToTree: false })), Effect.scoped, Effect.runPromise)
})

it.each([
	[false, "refused", "CommandRefusedError"],
	[true, { key: "other", placement: "exact", delta: 0 }, "InvalidReceiptError"],
	[true, { key: "m11", placement: "exact", delta: 35 }, "InvalidReceiptError"],
	[true, { key: "m11", placement: "exact", delta: 0.25 }, "Success"],
] as const)("checks the observed scroll receipt (%s, %j)", async (ok, result, expected) => {
	let replyHandler: ((batch: Batch) => void) | undefined
	const layer = nativeHostLayer().pipe(
		Layer.provide(NativeTransport.make((batch) => replyHandler?.(batch))),
	)
	await Effect.gen(function* () {
		const native = yield* NativeHost
		const host = yield* Tessera.Host
		replyHandler = (batch) => {
			for (const op of batch.ops)
				if (op[0] === "command")
					queueMicrotask(() =>
						Effect.runSync(native.receive(JSON.stringify(["reply", op[1], ok, result]))),
					)
		}
		const list = native.host.createElement("ts:list", {})
		native.host.insertBefore(native.container, list, undefined)
		const outcome = yield* Effect.result(host.revealRow(list, { key: "m11", center: true }))
		if (expected === "Success") {
			expect(Result.isSuccess(outcome)).toBe(true)
		} else {
			expect(Result.isFailure(outcome)).toBe(true)
			if (Result.isFailure(outcome)) expect(outcome.failure._tag).toBe(expected)
		}
		expect(yield* native.pendingCommands).toBe(0)
	}).pipe(Effect.provide(layer), Effect.scoped, Effect.runPromise)
})

it("links a native provider to the declared events on its platform and accumulates issues", () => {
	const chart = Tessera.extension({
		name: "Chart",
		platforms: ["ios"],
		props: Schema.Struct({}),
		events: { select: Schema.Struct({}) },
	})
	const check = (defs: readonly Tessera.AnyExtension[], installed: Record<string, readonly string[]>, platform: "ios" | "web" = "ios") =>
		Effect.runSyncExit(linkExtensions(platform, defs, installed))
	expect(Exit.isFailure(check([chart], {}))).toBe(true)
	expect(Exit.isFailure(check([chart], { Chart: [] }))).toBe(true)
	const unexpected = check([chart], { Chart: ["select", "renamed"] })
	expect(Exit.isFailure(unexpected)).toBe(true)
	if (Exit.isFailure(unexpected)) expect(String(unexpected.cause)).toContain("renamed")
	const dup = check([chart, chart], { Chart: ["select"] })
	expect(Exit.isFailure(dup)).toBe(true)
	if (Exit.isFailure(dup)) expect(String(dup.cause)).toContain("Duplicate")
	expect(Exit.isSuccess(check([chart], { Chart: ["select"] }))).toBe(true)
	expect(Exit.isSuccess(check([chart], {}, "web"))).toBe(true)
})

it.each([
	[{ focused: false, start: 1, end: 3 }, "InvalidReceiptError"],
	[{ focused: true, start: 3, end: 3 }, "InvalidReceiptError"],
	[{ focused: true, start: 1, end: 3 }, "Success"],
] as const)("requires the focused editor to confirm its selection %j", async (result, expected) => {
	let replyHandler: ((batch: Batch) => void) | undefined
	const layer = nativeHostLayer().pipe(
		Layer.provide(NativeTransport.make((batch) => replyHandler?.(batch))),
	)
	await Effect.gen(function* () {
		const native = yield* NativeHost
		const host = yield* Tessera.Host
		replyHandler = (batch) => {
			for (const op of batch.ops)
				if (op[0] === "command")
					queueMicrotask(() =>
						Effect.runSync(native.receive(JSON.stringify(["reply", op[1], true, result]))),
					)
		}
		const field = native.host.createElement("ts:searchField", {})
		native.host.insertBefore(native.container, field, undefined)
		const outcome = yield* Effect.result(host.select(field, { start: 1, end: 3 }))
		if (expected === "Success") {
			expect(Result.isSuccess(outcome)).toBe(true)
		} else {
			expect(Result.isFailure(outcome)).toBe(true)
			if (Result.isFailure(outcome)) expect(outcome.failure._tag).toBe(expected)
		}
		expect(yield* native.pendingCommands).toBe(0)
	}).pipe(Effect.provide(layer), Effect.scoped, Effect.runPromise)
})

it("never reparents the root into a detached tree", () => {
	const tree = new Tree()
	expect(
		Exit.isFailure(
			Effect.runSyncExit(
				tree.apply({
					v,
					seq: 1,
					ops: [
						["create", 1, "ts:stack"],
						["insert", 1, 0, null],
					],
				}),
			),
		),
	).toBe(true)
	expect(tree.lastSeq).toBe(0)
	expect(tree.has(1)).toBe(false)
})

it("refuses duplicate probe credit within one host profile with typed ConformanceGap", () => {
	const installed = profileFrom(["textField.secret"])
	const proof = { scenario: "protectedEntry", outcome: "passed" } as const
	expect(conformanceGaps(["textField.secret"], installed, [proof])).toEqual([])
	expect(conformanceGaps(["textField.secret"], installed, [proof, proof])).toEqual([
		{ _tag: "RanMultipleTimes", feature: "textField.secret", scenario: "protectedEntry", count: 2 },
	])
})

it.each([
	[true, { focused: true }, "Success"],
	[false, { focused: false }, "Success"],
	[true, null, "InvalidReceiptError"],
	[true, { focused: false }, "InvalidReceiptError"],
	[false, { focused: true }, "InvalidReceiptError"],
] as const)("checks focus against responder readback (%s, %j)", async (desired, receipt, expected) => {
	let replyHandler: ((batch: Batch) => void) | undefined
	const layer = nativeHostLayer().pipe(
		Layer.provide(NativeTransport.make((batch) => replyHandler?.(batch))),
	)
	await Effect.gen(function* () {
		const native = yield* NativeHost
		const host = yield* Tessera.Host
		replyHandler = (batch) => {
			for (const op of batch.ops)
				if (op[0] === "command") {
					expect(op[3]).toBe(desired ? "focus" : "blur")
					queueMicrotask(() =>
						Effect.runSync(native.receive(JSON.stringify(["reply", op[1], true, receipt]))),
					)
				}
		}
		const field = native.host.createElement("ts:textField", {})
		native.host.insertBefore(native.container, field, undefined)
		const outcome = yield* Effect.result(host.setFocus(field, desired))
		if (expected === "Success") {
			expect(Result.isSuccess(outcome)).toBe(true)
		} else {
			expect(Result.isFailure(outcome)).toBe(true)
			if (Result.isFailure(outcome)) expect(outcome.failure._tag).toBe(expected)
		}
		expect(yield* native.pendingCommands).toBe(0)
	}).pipe(Effect.provide(layer), Effect.scoped, Effect.runPromise)
})

it("honors CommandTimeout via Context.Reference and TestClock without wall-clock sleeps", async () => {
	await Effect.gen(function* () {
		const native = yield* NativeHost
		const host = yield* Tessera.Host
		const field = native.host.createElement("ts:textField", {})
		native.host.insertBefore(native.container, field, undefined)
		const fiber = yield* Effect.forkChild(
			Effect.result(host.setFocus(field, true)).pipe(
				Effect.provideService(Tessera.CommandTimeout, Duration.millis(100)),
			),
		)
		yield* Effect.yieldNow
		yield* TestClock.adjust("100 millis")
		const outcome = yield* Fiber.join(fiber)
		// Swift gives up as soon as its caller does. It knows the default.
		yield* Effect.forkChild(Effect.result(host.setFocus(field, true)))
		yield* Effect.yieldNow
		yield* TestClock.adjust("100 millis")
		const sent = (yield* (yield* NativeTestHarness).takeBatches).flatMap(({ ops }) => ops.filter((op) => op[0] === "command"))
		expect(sent.map((op) => op.slice(3))).toEqual([["focus", null, 100], ["focus", null]])
		yield* TestClock.adjust("3 seconds")
		expect(Result.isFailure(outcome)).toBe(true)
		if (Result.isFailure(outcome)) {
			expect(outcome.failure._tag).toBe("CommandTimedOutError")
			if (outcome.failure._tag === "CommandTimedOutError") {
				expect(outcome.failure.timeoutMs).toBe(100)
			}
		}
		expect(yield* native.pendingCommands).toBe(0)
	}).pipe(
		Effect.provide(nativeHostTestLayer({ applyToTree: false })),
		Effect.provide(TestClock.layer()),
		Effect.scoped,
		Effect.runPromise,
	)
})

it("a second failed reset settles the queued command and still requires a full recovery", async () => {
	const send = vi.fn()
	const layer = nativeHostLayer().pipe(Layer.provide(NativeTransport.make(send)))
	await Effect.gen(function* () {
		const n = yield* NativeHost
		const host = yield* Tessera.Host
		const button = n.host.createElement("ts:button", {})
		n.host.insertBefore(n.container, button, undefined)
		n.host.commit?.()
		const field = n.host.createElement("ts:textField", {})
		n.host.insertBefore(n.container, field, undefined)
		n.host.setProp(field, "secret", true)
		expect(() => n.host.commit?.()).toThrow("textField.secret")
		const run = yield* Effect.forkChild(Effect.exit(host.measure(button)))
		yield* Effect.yieldNow
		expect(yield* n.pendingCommands).toBe(1)
		expect(() => n.host.commit?.()).toThrow("textField.secret")
		expect(yield* n.pendingCommands).toBe(0)
		expect(send).toHaveBeenCalledTimes(1)
		n.host.remove(field)
		n.host.setProp(button, "label", "Recovered")
		n.host.commit?.()
		expect(send.mock.calls[1]?.[0]).toMatchObject({ reset: true })
		expect(JSON.stringify(send.mock.calls)).not.toContain("secret")
		expect(Exit.isFailure(yield* Fiber.join(run))).toBe(true)
	}).pipe(Effect.provide(layer), Effect.scoped, Effect.runPromise)
})

it.each([true, false])(
	"rejects abandoned extension subtrees without retaining their nodes (args first %s)",
	async (first) => {
		const chart = Tessera.extension({
			name: "Chart",
			platforms: ["ios"],
			props: Schema.Struct({ count: Schema.Number }),
			events: {},
		})
		await Effect.gen(function* () {
			const n = yield* NativeHost
			const harness = yield* NativeTestHarness
			const outer = n.host.createElement("ts:stack", {})
			const child = n.host.createElement("ts:ext", {})
			n.host.insertBefore(outer, child, undefined)
			const args = () => n.host.setProp(child, "args", { count: "bad-prop" })
			const name = () => n.host.setProp(child, "ext", "Chart")
			if (first) args()
			else name()
			expect(first ? name : args).toThrow("invalid props")
			yield* n.flush
			expect(n.nodes.size).toBe(1)
			expect(JSON.stringify(yield* harness.peekBatches)).not.toContain("bad-prop")
		}).pipe(
			Effect.provide(nativeHostTestLayer({ extensions: [chart], applyToTree: false })),
			Effect.scoped,
			Effect.runPromise,
		)
	},
)

it("requires a slider binding for top-level menu entries only", async () => {
	await Effect.gen(function* () {
		const n = yield* NativeHost
		const menu = n.host.createElement("ts:contextMenu", {})
		const range = { id: "volume", label: "Volume", range: { min: 0, max: 1, value: 0.5 } }
		n.host.insertBefore(n.container, menu, undefined)
		n.host.setProp(menu, "entries", [{ entries: [{ id: "sound", label: "Sound", entries: [range] }] }])
		expect(() => n.host.commit?.()).not.toThrow()
		n.host.setProp(menu, "entries", [{ entries: [range] }])
		expect(() => n.host.commit?.()).toThrow("contextMenu.change")
	}).pipe(
		Effect.provide(nativeHostTestLayer({ profile: profileFrom([]), applyToTree: false })),
		Effect.scoped,
		Effect.runPromise,
	)
})
