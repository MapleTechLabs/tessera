/**
 * The native host under a real mount: kept-alive children cross as `detach`, removed subtrees leave
 * the host, inbound messages coalesce into one batch, and extensions cross with typed props.
 */
import { Renderer, UiSchema } from "@effect/ui"
import type { Tree } from "@mapletechlabs/tessera/native/tree"
import type { Batch, Op } from "@mapletechlabs/tessera/native/wire"
import { Effect, Schema, type Scope } from "effect"
import { describe, expect, it } from "vitest"
import { extension, type ElementCommands } from "@mapletechlabs/tessera"
import {
	NativeHost,
	type NativeHostShape,
	type NativeNode,
	NativeTestHarness,
} from "@mapletechlabs/tessera/native/host"
import { App, nativeHostTestLayer } from "./app.ts"
import { Rows, RowsMessage } from "./Rows.ts"

const settle = () => new Promise((resolve) => setTimeout(resolve, 10))

interface Session {
	readonly native: NativeHostShape
	readonly tree: Tree
	readonly batches: () => ReadonlyArray<Batch>
}

/** Mounts a root on a native host, applying every batch to the reference tree as Swift would. */
const session = <A>(
	mount: (
		native: NativeHostShape,
	) => Effect.Effect<A, never, Renderer.Renderer | ElementCommands | Scope.Scope>,
	act: (s: Session & { readonly root: A }) => Promise<void>,
	options?: Parameters<typeof nativeHostTestLayer>[0],
) =>
	Effect.gen(function* () {
		const native = yield* NativeHost
		const harness = yield* NativeTestHarness
		const root = yield* mount(native)
		yield* Effect.promise(settle)
		yield* Effect.promise(() =>
			act({
				native,
				tree: harness.tree,
				root,
				batches: () => Effect.runSync(harness.takeBatches),
			}),
		)
	}).pipe(Effect.provide(nativeHostTestLayer(options)), Effect.scoped, Effect.runPromise)

const ops = (batches: ReadonlyArray<Batch>): ReadonlyArray<Op> => batches.flatMap((batch) => batch.ops)
const find = (native: NativeHostShape, tag: string, title?: string): NativeNode =>
	[...native.nodes.values()].find(
		(node) =>
			node.tag === tag &&
			(title === undefined || node.sent.get("title")?.json === JSON.stringify(title)),
	)!

const Panel = App.component({
	name: "Panel",
	props: Schema.Struct({ label: Schema.String }),
	model: Schema.Struct({}),
	message: Schema.Never,
}).make({
	init: () => ({}),
	update: {},
	view: (h) => h.section.title(h.props.label).children(h.item.title(`${h.props.label} row`)),
})

const TabsMessage = UiSchema.TaggedEnum({ Switched: { tab: Schema.String } })
const Tabs = App.component({
	name: "Tabs",
	props: Schema.Struct({}),
	model: Schema.Struct({ tab: Schema.String }),
	message: TabsMessage,
}).make({
	init: () => ({ tab: "a" }),
	update: { Switched: ($, { tab }) => $.evolve({ tab }) },
	view: (h, model) =>
		h.screen
			.title("Tabs")
			.children(
				model.tab === "a"
					? h.keepAlive((s) => Panel(s, { key: "a", props: { label: "A" } }))
					: h.keepAlive((s) => Panel(s, { key: "b", props: { label: "B" } })),
			),
})

describe("native host under a mount", () => {
	it("detaches a kept-alive child and moves it back without creating it again", async () => {
		await session(
			(native) => Renderer.mount(Tabs, {}, native.container),
			async ({ native, tree, root, batches }) => {
				const send = root.send
				batches()
				const a = find(native, "ts:section", "A")
				send(TabsMessage.Switched({ tab: "b" }))
				await settle()
				const away = ops(batches())
				expect(away).toContainEqual(["detach", a.id])
				expect(tree.detached.has(a.id)).toBe(true)
				expect(away.some((op) => op[0] === "create" && op[2] === "#container")).toBe(false)

				send(TabsMessage.Switched({ tab: "a" }))
				await settle()
				const back = ops(batches())
				const b = find(native, "ts:section", "B")
				expect(back).toEqual([
					["insert", find(native, "ts:screen").id, a.id, b.id],
					["detach", b.id],
				])
				expect(tree.detached.has(a.id)).toBe(false)
				expect(tree.outline().some((line) => line.includes('"A row"'))).toBe(true)
			},
		)
	})

	it("frees a removed row's subtree in the host and in the tree", async () => {
		await session(
			(native) => Renderer.mount(Rows, {}, native.container),
			async ({ native, tree, root }) => {
				const send = root.send
				const before = native.nodes.size
				const row = find(native, "ts:item", "A")
				const subtree = [row, ...row.children, ...row.children.flatMap((child) => child.children)]
				send(RowsMessage.Removed({ id: "a" }))
				await settle()
				for (const node of subtree) {
					expect(native.nodes.has(node.id)).toBe(false)
					expect(node.live).toBe(false)
					expect(tree.has(node.id)).toBe(false)
				}
				expect(native.nodes.size).toBe(before - subtree.length)
				expect(native.nodes.size).toBe(tree.count)
				expect(Effect.runSync(native.fire(row.id, "press"))).toBe(false)
			},
		)
	})

	it("renders many inbound messages of one turn as one batch", async () => {
		await session(
			(native) => Renderer.mount(Rows, {}, native.container),
			async ({ native, batches }) => {
				batches()
				const ids = ["A", "B", "C"].map((title) => find(native, "ts:item", title).id)
				Effect.runSync(native.receiveMany(JSON.stringify(ids.map((id) => ["fire", id, "press", {}, 1]))))
				await settle()
				const step = batches()
				expect(step).toHaveLength(1)
				expect(step[0]!.ops).toContainEqual([
					"props",
					ids[2],
					expect.objectContaining({ selected: true }),
				])
			},
		)
	})
})

const Stamp = extension({
	name: "Stamp",
	props: Schema.Struct({ count: Schema.NumberFromString }),
	events: { Counted: Schema.Struct({ count: Schema.NumberFromString }) },
	platforms: ["ios"],
})
const StampsMessage = UiSchema.TaggedEnum({ Counted: { count: Schema.Number } })
const Stamps = App.component({
	name: "Stamps",
	props: Schema.Struct({}),
	model: Schema.Struct({ count: Schema.Number }),
	message: StampsMessage,
}).make({
	init: () => ({ count: 2 }),
	update: { Counted: ($, { count }) => $.evolve({ count }) },
	view: (h, model) =>
		h.screen.children(
			h
				.extension(Stamp, { count: model.count })
				.on("Counted", ({ count }) => StampsMessage.Counted({ count })),
		),
})

describe("extensions over the native wire", () => {
	it("encode their props and decode their events with the extension's Schemas", async () => {
		await session(
			(native) => Renderer.mount(Stamps, {}, native.container),
			async ({ native, tree, batches }) => {
				const ext = find(native, "ts:ext")
				expect(tree.outline().find((line) => line.includes("ts:ext"))).toContain('args={count:"2"}')
				batches()
				expect(Effect.runSync(native.fire(ext.id, "Counted", { count: "5" }))).toBe(true)
				await settle()
				expect(ops(batches())).toEqual([["props", ext.id, { args: { count: "5" } }]])
				expect(Effect.runSync(native.fire(ext.id, "Counted", { count: 5 }))).toBe(false)
			},
			{ extensions: [Stamp] },
		)
	})
})
