// @vitest-environment happy-dom
import { Renderer, UiSchema } from "@effect/ui"
import { screen, type Builders } from "@mapletechlabs/tessera"
import { NativeHost, NativeTestHarness } from "@mapletechlabs/tessera/native/host"
import { WebHost } from "@mapletechlabs/tessera/web/host"
import { kit, TableBody, TableCell, TableRow } from "@mapletechlabs/tessera/kit"
import { Effect, Schema, type Scope } from "effect"
import { beforeEach, describe, expect, it } from "vitest"
import { keepUnchanged, ServiceTable } from "../docs/examples/LazyRows.ts"

const Row = Schema.Struct({ id: Schema.String, name: Schema.String })
type Row = typeof Row.Type
const Msg = UiSchema.TaggedEnum({
	Press: { id: Schema.String, name: Schema.String },
	SetRows: { rows: Schema.Array(Row) },
})
type Msg = typeof Msg.Type

const parts = {
	props: Schema.Struct({}),
	model: Schema.Struct({ rows: Schema.Array(Row), pressed: Schema.String }),
	message: Msg,
}
const a: Row = { id: "a", name: "Ada" }
const b: Row = { id: "b", name: "Bea" }
const c: Row = { id: "c", name: "Cy" }
/** The rows named by the `Press` messages the screen got. */
let received: string[] = []
const init = () => ({ rows: [a, b, c], pressed: "" })
const update = {
	Press: ($: { evolve: Function }, { id, name }: { id: string; name: string }) => {
		received.push(`${id}:${name}`)
		return $.evolve({ pressed: `${id}:${name}` })
	},
	SetRows: ($: { evolve: Function }, { rows }: { rows: ReadonlyArray<Row> }) => $.evolve({ rows }),
} as never

/** Ids of the rows whose view function ran since the last `take`. */
let ran: string[] = []
const take = () => ran.splice(0)
beforeEach(() => {
	ran = []
	received = []
})

const press = (row: Row) => Msg.Press({ id: row.id, name: row.name })
const tableRow = (_h: unknown, row: Row, pressed: boolean) => {
	ran.push(row.id)
	return TableRow({
		key: row.id,
		selected: pressed,
		children: TableCell({ text: row.name }, { press: () => press(row) }),
	})
}
/** A list of an app's own, whose rows are its children. */
const List = kit.component({ props: {}, children: "elements", view: (h, props) => h.box.children(props.children) })
const item = (h: Builders<Msg>, row: Row, pressed: boolean) => {
	ran.push(row.id)
	return h.pressable.key(row.id).selected(pressed).on("press", press(row)).children(h.text(row.name))
}
const box = (h: Builders<Msg>, row: Row, pressed: boolean) => {
	ran.push(row.id)
	return h.box
		.key(row.id)
		.children(h.pressable.selected(pressed).on("press", press(row)).children(h.text(row.name)))
}

const screens = {
	"kit table": kit.screen({ name: "LazyTable", ...parts }).make({
		init,
		update,
		view: (h, m) =>
			TableBody({ children: m.rows.map((row) => h.lazy(tableRow, row, m.pressed.startsWith(`${row.id}:`))) }),
	}),
	List: screen({ name: "LazyList", ...parts }).make({
		init,
		update,
		view: (h, m) => List({ children: m.rows.map((row) => h.lazy(item, row, m.pressed.startsWith(`${row.id}:`))) }),
	}),
	"box children": screen({ name: "LazyBox", ...parts }).make({
		init,
		update,
		view: (h, m) => h.box.children(m.rows.map((row) => h.lazy(box, row, m.pressed.startsWith(`${row.id}:`)))),
	}),
}

interface Shown {
	readonly names: () => string[]
	readonly press: (name: string) => Effect.Effect<unknown>
	readonly send: (message: Msg) => void
}
const settle = Effect.sleep("25 millis")
/** The three screens have different types; the tests only send messages and read the model. */
const mount = (component: any, container: unknown) =>
	Renderer.mount(component, {} as never, container) as Effect.Effect<any, unknown, Scope.Scope>

const onWeb = (component: any, check: (shown: Shown) => Effect.Effect<void>) =>
	Effect.gen(function* () {
		const root = document.createElement("main")
		document.body.append(root)
		yield* Effect.addFinalizer(() => Effect.sync(() => root.remove()))
		const app = yield* mount(component, root)
		const buttons = () => [...root.querySelectorAll("button")]
		yield* settle
		yield* check({
			names: () => buttons().map((node) => node.textContent!),
			press: (name) => Effect.sync(() => buttons().find((node) => node.textContent === name)!.click()),
			send: (message) => app.send(message),
		})
	}).pipe(Effect.provide(WebHost.layer()), Effect.scoped, Effect.runPromise)

const onNative = (component: any, check: (shown: Shown) => Effect.Effect<void>) =>
	Effect.gen(function* () {
		const native = yield* NativeHost
		const harness = yield* NativeTestHarness
		const app = yield* mount(component, native.container)
		type Node = (typeof native)["container"]
		const textOf = (node: Node): string => node.text + node.children.map(textOf).join("")
		const pressables = (node: Node): Node[] =>
			node.tag === "ts:pressable" ? [node] : node.children.flatMap(pressables)
		yield* settle
		yield* check({
			names: () => pressables(native.container).map(textOf),
			press: (name) =>
				Effect.gen(function* () {
					const node = pressables(native.container).find((node) => textOf(node) === name)!
					const seq = (yield* harness.peekBatches).at(-1)!.seq
					yield* native.receive(JSON.stringify(["fire", node.id, "press", {}, seq]))
				}).pipe(Effect.orDie),
			send: (message) => app.send(message),
		})
	}).pipe(Effect.provide(NativeHost.layerTest()), Effect.scoped, Effect.runPromise)

for (const [host, show] of [["web", onWeb], ["native", onNative]] as const)
	describe.each(Object.entries(screens))(`h.lazy rows in %s on ${host}`, (_name, component) => {
		it("run only the row that changed, and show it", () =>
			show(component, (shown) =>
				Effect.gen(function* () {
					expect(shown.names()).toEqual(["Ada", "Bea", "Cy"])
					expect(take()).toEqual(["a", "b", "c"])
					shown.send(Msg.SetRows({ rows: [a, { ...b, name: "Bo" }, c] }))
					yield* settle
					expect(shown.names()).toEqual(["Ada", "Bo", "Cy"])
					expect(take()).toEqual(["b"])
				}),
			))

		it("send the message of the row as it is now", () =>
			show(component, (shown) =>
				Effect.gen(function* () {
					yield* shown.press("Bea")
					yield* settle
					expect(received).toEqual(["b:Bea"])
					shown.send(Msg.SetRows({ rows: [a, { ...b, name: "Bo" }, c] }))
					yield* settle
					yield* shown.press("Bo")
					yield* settle
					expect(received).toEqual(["b:Bea", "b:Bo"])
					// A row that was skipped in between still answers.
					yield* shown.press("Cy")
					yield* settle
					expect(received).toEqual(["b:Bea", "b:Bo", "c:Cy"])
				}),
			))

		it("can be appended, removed and reordered", () =>
			show(component, (shown) =>
				Effect.gen(function* () {
					take()
					const d: Row = { id: "d", name: "Di" }
					const to = (rows: Row[]) => Effect.andThen(Effect.sync(() => shown.send(Msg.SetRows({ rows }))), settle)
					yield* to([a, b, c, d])
					expect(shown.names()).toEqual(["Ada", "Bea", "Cy", "Di"])
					expect(take()).toEqual(["d"])
					yield* to([d, c, a, b])
					expect(shown.names()).toEqual(["Di", "Cy", "Ada", "Bea"])
					yield* to([d, a, b])
					expect(shown.names()).toEqual(["Di", "Ada", "Bea"])
					expect(take()).toEqual([])
					yield* shown.press("Ada")
					yield* settle
					expect(received).toEqual(["a:Ada"])
				}),
			))
	})

it("keeps the objects of unchanged rows in the documented refetch", async () => {
	const before = [{ id: "a", name: "API", latency: 4 }, { id: "b", name: "Web", latency: 8 }]
	const after = keepUnchanged(before, [{ ...before[1]!, latency: 9 }, { ...before[0]! }])
	expect(after[1]).toBe(before[0])
	expect(after[0]).toEqual({ id: "b", name: "Web", latency: 9 })

	const root = document.createElement("main")
	document.body.append(root)
	try {
		await Effect.gen(function* () {
			yield* Renderer.mount(ServiceTable, { services: before }, root)
			yield* settle
			root.querySelectorAll("button")[1]!.click()
			yield* settle
			expect([...root.querySelectorAll("button")].map((node) => node.getAttribute("aria-pressed"))).toEqual(["false", "true"])
		}).pipe(Effect.provide(WebHost.layer({ designSystem: kit })), Effect.scoped, Effect.runPromise)
	} finally {
		root.remove()
	}
})
