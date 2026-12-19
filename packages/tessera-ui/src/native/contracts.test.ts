import { Effect } from "effect"
import { Tessera } from "../vocabulary/index.ts"
import { profileFrom, obligations, link, conformanceGaps } from "./capabilities.ts"
import { expect, it, vi } from "vitest"
import { Tree } from "@mapletechlabs/tessera/native/tree"
import { makeNativeHost } from "./host.ts"
import * as R from "@mapletechlabs/tessera/native/revisions"
import { WIRE_VERSION as v } from "@mapletechlabs/tessera/native/wire"

it.each([false, true])("rejected transaction leaves its base usable (reset %s)", (reset) => {
	const t = new Tree()
	t.apply({
		v,
		seq: 1,
		ops: [
			["create", 1, "ts:button"],
			["insert", 0, 1, null],
		],
	})
	const before = t.outline()
	expect(() =>
		t.apply({
			v,
			seq: 2,
			...(reset ? { reset: true } : {}),
			ops: [
				["props", 1, { label: "changed" }],
				["text", 891, "x"],
			],
		}),
	).toThrow()
	expect(t.outline()).toEqual(before)
	expect(t.lastSeq).toBe(1)
	expect(() => t.apply({ v, seq: 2, ops: [["insert", 1, 1, null]] })).toThrow()
	t.apply({ v, seq: 2, ops: [["props", 1, { label: "ok" }]] })
})
it("checks observed event binding and payload without rejecting delayed input", async () => {
	const n = makeNativeHost(() => {})
	const list = n.host.createElement("ts:list", {})
	const dispatch = vi.fn(() => true)
	n.host.setEvents(list, { move: () => {} }, dispatch, {})
	n.host.insertBefore(n.container, list, undefined)
	await Promise.resolve()
	n.host.setProp(list, "loading", true)
	await Promise.resolve()
	const move = (seq: number, id: unknown) =>
		n.receive(JSON.stringify(["fire", list.id, "move", { id, before: null }, seq]))
	move(1, 42)
	move(3, "a")
	move(1, "a")
	expect(dispatch).toHaveBeenCalledTimes(1)
	n.host.setEvents(list, {}, dispatch, {})
	n.host.setEvents(list, { move: () => {} }, dispatch, {})
	await Promise.resolve()
	move(1, "a")
	expect(dispatch).toHaveBeenCalledTimes(1)
})
it("keeps a composed grapheme when clearing an obsolete prefix", () => {
	const a = R.edit(R.initial, "e").field
	const b = R.edit(a, "e\u0301").field
	expect(R.receive(b, { text: "", rev: 1, edit: 1 }).field.text).toBe(b.text)
	expect(R.decode({ text: "", rev: -1, edit: 0 })).toBeUndefined()
})

it("links every required member, including protected fields on a legacy host", () => {
	for (const key of Object.keys(obligations) as Array<keyof typeof obligations>) {
		const profile = profileFrom(Object.keys(obligations).filter((k) => k !== key))
		expect(() => link(profile, [key])).toThrow(key)
	}
	const send = vi.fn()
	const n = makeNativeHost(send)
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
	const installed = profileFrom(["textField.secret"])
	expect(conformanceGaps(["textField.secret"], installed, [])).toHaveLength(1)
	expect(
		conformanceGaps(["textField.secret"], installed, [
			{ scenario: "protectedEntry", outcome: "pending" },
		]),
	).toHaveLength(1)
})

it("bubbles from the original node only through the observed binding", async () => {
	const n = makeNativeHost(() => {})
	const parent = n.host.createElement("ts:button", {})
	const child = n.host.createElement("ts:icon", {})
	const dispatch = vi.fn(() => true)
	n.host.setEvents(parent, { press: () => {} }, dispatch, {})
	n.host.insertBefore(parent, child, undefined)
	n.host.insertBefore(n.container, parent, undefined)
	await Promise.resolve()
	const press = ["fire", child.id, "press", {}, 1]
	n.receiveMany(JSON.stringify([["fire"], press]))
	expect(dispatch).toHaveBeenCalledTimes(1)
	n.host.insertBefore(n.container, child, undefined)
	n.host.insertBefore(parent, child, undefined)
	await Promise.resolve()
	n.receive(JSON.stringify(press))
	expect(dispatch).toHaveBeenCalledTimes(1)
})

it.each([
	[false, "refused", "refused"],
	[true, { key: "other", placement: "exact", delta: 0 }, "refused"],
	[true, { key: "m11", placement: "exact", delta: 35 }, "refused"],
	[true, { key: "m11", placement: "exact", delta: 0.25 }, "applied"],
] as const)("checks the observed scroll receipt (%s, %j)", async (ok, result, expected) => {
	const native = makeNativeHost((batch) => {
		for (const op of batch.ops)
			if (op[0] === "command")
				queueMicrotask(() => native.receive(JSON.stringify(["reply", op[1], ok, result])))
	})
	const list = native.host.createElement("ts:list", {})
	native.host.insertBefore(native.container, list, undefined)
	const outcome = await Effect.runPromise(
		Tessera.Host.use((h) => h.scrollToChecked!(list, { key: "m11", center: true })).pipe(
			Effect.provide(native.layer),
		),
	)
	expect(outcome.kind).toBe(expected)
	expect(native.pendingCommands()).toBe(0)
})

it("links a native provider to the declared events on its platform", async () => {
	const { linkExtensions } = await import("./capabilities.ts")
	const { Schema } = await import("effect")
	const chart = Tessera.extension({
		name: "Chart",
		platforms: ["ios"],
		props: Schema.Struct({}),
		events: { select: Schema.Struct({}) },
	})
	expect(() => linkExtensions("ios", [chart], {})).toThrow("Chart")
	expect(() => linkExtensions("ios", [chart], { Chart: [] })).toThrow("select")
	expect(() => linkExtensions("ios", [chart], { Chart: ["select", "renamed"] })).toThrow("renamed")
	expect(() => linkExtensions("ios", [chart, chart], { Chart: ["select"] })).toThrow("Duplicate")
	expect(() => linkExtensions("ios", [chart], { Chart: ["select"] })).not.toThrow()
	expect(() => linkExtensions("web", [chart], {})).not.toThrow()
})

it.each([
	[{ focused: false, start: 1, end: 3 }, "refused"],
	[{ focused: true, start: 3, end: 3 }, "refused"],
	[{ focused: true, start: 1, end: 3 }, "applied"],
] as const)("requires the focused editor to confirm its selection %j", async (result, expected) => {
	const native = makeNativeHost((batch) => {
		for (const op of batch.ops)
			if (op[0] === "command")
				queueMicrotask(() => native.receive(JSON.stringify(["reply", op[1], true, result])))
	})
	const field = native.host.createElement("ts:searchField", {})
	native.host.insertBefore(native.container, field, undefined)
	const outcome = await Effect.runPromise(
		Tessera.Host.use((h) => h.selectChecked!(field, { start: 1, end: 3 })).pipe(
			Effect.provide(native.layer),
		),
	)
	expect(outcome.kind).toBe(expected)
	expect(native.pendingCommands()).toBe(0)
})

it("never reparents the root into a detached tree", () => {
	const tree = new Tree()
	expect(() =>
		tree.apply({
			v,
			seq: 1,
			ops: [
				["create", 1, "ts:stack"],
				["insert", 1, 0, null],
			],
		}),
	).toThrow()
	expect(tree.lastSeq).toBe(0)
	expect(tree.has(1)).toBe(false)
})

it("refuses duplicate probe credit within one host profile", () => {
	const installed = profileFrom(["textField.secret"])
	const proof = { scenario: "protectedEntry", outcome: "passed" } as const
	expect(conformanceGaps(["textField.secret"], installed, [proof])).toEqual([])
	expect(conformanceGaps(["textField.secret"], installed, [proof, proof])).toEqual([
		"protectedEntry ran more than once",
	])
})

it.each([
	[true, { focused: true }, "applied"],
	[false, { focused: false }, "applied"],
	[true, null, "refused"],
	[true, { focused: false }, "refused"],
	[false, { focused: true }, "refused"],
] as const)("checks focus against responder readback (%s, %j)", async (desired, receipt, expected) => {
	const native = makeNativeHost((batch) => {
		for (const op of batch.ops)
			if (op[0] === "command") {
				expect(op[3]).toBe(desired ? "focus" : "blur")
				queueMicrotask(() => native.receive(JSON.stringify(["reply", op[1], true, receipt])))
			}
	})
	const field = native.host.createElement("ts:textField", {})
	native.host.insertBefore(native.container, field, undefined)
	const result = await Effect.runPromise(
		Tessera.Host.use((h) => h.focusChecked!(field, desired)).pipe(Effect.provide(native.layer)),
	)
	expect(result.kind).toBe(expected)
	expect(native.pendingCommands()).toBe(0)
})

it("a second failed reset settles the queued command and still requires a full recovery", async () => {
	const send = vi.fn()
	const n = makeNativeHost(send)
	const button = n.host.createElement("ts:button", {})
	n.host.insertBefore(n.container, button, undefined)
	n.host.commit?.()
	const field = n.host.createElement("ts:textField", {})
	n.host.insertBefore(n.container, field, undefined)
	n.host.setProp(field, "secret", true)
	expect(() => n.host.commit?.()).toThrow("textField.secret")
	const run = Effect.runFork(
		Tessera.Host.use((h) => h.measure(button)).pipe(Effect.provide(n.layer), Effect.exit),
	)
	expect(n.pendingCommands()).toBe(1)
	expect(() => n.host.commit?.()).toThrow("textField.secret")
	expect(n.pendingCommands()).toBe(0)
	expect(send).toHaveBeenCalledTimes(1)
	n.host.remove(field)
	n.host.setProp(button, "label", "Recovered")
	n.host.commit?.()
	expect(send.mock.calls[1]?.[0]).toMatchObject({ reset: true })
	expect(JSON.stringify(send.mock.calls)).not.toContain("secret")
	const { Fiber, Exit } = await import("effect")
	expect(Exit.isFailure(await Effect.runPromise(Fiber.join(run)))).toBe(true)
})

it.each([true, false])(
	"rejects abandoned extension subtrees without retaining their nodes (args first %s)",
	async (first) => {
		const { Schema } = await import("effect")
		const chart = Tessera.extension({
			name: "Chart",
			platforms: ["ios"],
			props: Schema.Struct({ count: Schema.Number }),
			events: {},
		})
		const send = vi.fn()
		const n = makeNativeHost(send, { extensions: [chart] })
		const outer = n.host.createElement("ts:stack", {})
		const child = n.host.createElement("ts:ext", {})
		n.host.insertBefore(outer, child, undefined)
		const args = () => n.host.setProp(child, "args", { count: "bad-prop" })
		const name = () => n.host.setProp(child, "ext", "Chart")
		if (first) args()
		else name()
		expect(first ? name : args).toThrow("invalid props")
		n.host.commit?.()
		expect(n.nodes.size).toBe(1)
		expect(JSON.stringify(send.mock.calls)).not.toContain("bad-prop")
	},
)

it("requires a slider binding for top-level menu entries only", () => {
	const n = makeNativeHost(vi.fn(), { profile: profileFrom([]) })
	const menu = n.host.createElement("ts:contextMenu", {})
	const range = { id: "volume", label: "Volume", range: { min: 0, max: 1, value: 0.5 } }
	n.host.insertBefore(n.container, menu, undefined)
	n.host.setProp(menu, "entries", [{ entries: [{ id: "sound", label: "Sound", entries: [range] }] }])
	expect(() => n.host.commit?.()).not.toThrow()
	n.host.setProp(menu, "entries", [{ entries: [range] }])
	expect(() => n.host.commit?.()).toThrow("contextMenu.change")
})
