// @vitest-environment happy-dom
import { Renderer, UiSchema } from "@effect/ui"
import { compose, nearRow, nearRows, screen } from "@mapletechlabs/tessera"
import { NativeHost, NativeTestHarness } from "@mapletechlabs/tessera/native/host"
import { style } from "@mapletechlabs/tessera/style"
import { WebHost } from "@mapletechlabs/tessera/web/host"
import { Effect, Schema } from "effect"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

const Message = UiSchema.TaggedEnum({ SetCount: { count: Schema.Int }, Pressed: { row: Schema.Int } })
const pressed: number[] = []
let made: number[] = []
let items: ReadonlyArray<{ readonly index: number }> = []
const row = ({ index }: { readonly index: number }) => {
	made.push(index)
	return compose<typeof Message.Type>()((h) =>
		h.pressable.key(`row${index}`).on("press", Message.Pressed({ row: index })).children(h.text(`Row ${index}`)),
	)
}
const numbers = (from: number, to: number) => Array.from({ length: to - from }, (_, index) => from + index)

const List = screen({
	name: "List",
	props: Schema.Struct({ count: Schema.Int, start: Schema.UndefinedOr(Schema.Int), size: Schema.UndefinedOr(Schema.Int) }),
	model: Schema.Struct({ count: Schema.Int }),
	message: Message,
}).make({
	init: ({ props }) => ({ count: props.count }),
	update: {
		SetCount: (_, { count }) => ({ count }),
		Pressed: ({ model }, { row }) => {
			pressed.push(row)
			return model
		},
	},
	view: (h, { count }) =>
		nearRows(h, {
			key: "list",
			rows: items.slice(0, count).map((item) => nearRow(row, item)),
			style: style({ layout: "column" }),
			blank: style({ height: 40 }),
			label: "Rows",
			start: h.props.start,
			size: h.props.size,
		}),
})
const settle = Effect.sleep("25 millis")

beforeEach(() => {
	made = []
	items = numbers(0, 1025).map((index) => ({ index }))
	pressed.length = 0
})
afterEach(() => vi.unstubAllGlobals())

describe("nearRows on a phone", () => {
	beforeEach(() => vi.stubGlobal("__tessera", {}))

	const onPhone = (count: number, start: number | undefined, check: (phone: Phone) => Effect.Effect<void>, size?: number) =>
		Effect.gen(function* () {
			const native = yield* NativeHost
			const harness = yield* NativeTestHarness
			const app = yield* Renderer.mount(List, { count, start, size }, native.container)
			yield* settle
			const list = () => native.container.children[0]!
			const texts = (node: ReturnType<typeof list>): string => node.text + node.children.map(texts).join("")
			yield* check({
				rows: () => list().children.map(texts),
				near: (first, last) =>
					harness.peekBatches.pipe(
						Effect.flatMap((sent) => native.receive(JSON.stringify(["fire", list().id, "near", { first, last }, sent.at(-1)!.seq]))),
						Effect.orDie,
						Effect.andThen(settle),
					),
				setCount: (to) => Effect.andThen(Effect.sync(() => app.send(Message.SetCount({ count: to }))), settle),
			})
		}).pipe(Effect.provide(NativeHost.layerTest()), Effect.scoped, Effect.runPromise)
	interface Phone {
		readonly rows: () => string[]
		readonly near: (first: number, last: number) => Effect.Effect<void>
		readonly setCount: (count: number) => Effect.Effect<void>
	}

	it("makes the first rows, and others once someone is near them", () =>
		onPhone(100, undefined, (phone) =>
			Effect.gen(function* () {
				expect(phone.rows()).toHaveLength(100)
				expect(made).toEqual(numbers(0, 12))
				yield* phone.near(30, 40)
				expect(made).toEqual([...numbers(0, 12), ...numbers(24, 48)])
				expect(phone.rows()[24]).toBe("Row 24")
				expect(phone.rows()[23]).toBe("")
				// Those that are there stay, and are not made again.
				yield* phone.near(0, 47)
				expect(made).toHaveLength(48)
			}),
		))

	it("starts with none further down a page", () =>
		onPhone(5, 0, (phone) =>
			Effect.gen(function* () {
				expect(made).toEqual([])
				yield* phone.near(0, 4)
				expect(phone.rows()).toEqual(numbers(0, 5).map((index) => `Row ${index}`))
			}),
		))

	it("makes one at a time where the size makes no sense", () =>
		onPhone(
			5,
			0,
			(phone) =>
				Effect.gen(function* () {
					yield* phone.near(1, 2)
					expect(phone.rows()).toEqual(["", "Row 1", "Row 2", "", ""])
				}),
			-1,
		))

	it("keeps what was near when the list gets shorter and longer", () =>
		onPhone(1025, undefined, (phone) =>
			Effect.gen(function* () {
				yield* phone.near(600, 620)
				expect(phone.rows()[610]).toBe("Row 610")
				yield* phone.setCount(20)
				expect(phone.rows()).toHaveLength(20)
				yield* phone.setCount(700)
				expect(phone.rows()[610]).toBe("Row 610")
				expect(phone.rows()[300]).toBe("")
			}),
		))
})

describe("nearRows in a browser", () => {
	/** Says of every element that it is far from the screen. */
	class Far {
		constructor(private readonly tell: (entries: ReadonlyArray<object>) => void) {}
		observe(target: Element) {
			queueMicrotask(() => this.tell([{ target, isIntersecting: false }]))
		}
		unobserve() {}
		disconnect() {}
	}
	beforeEach(() => vi.stubGlobal("IntersectionObserver", Far))

	const onWeb = (count: number, check: (root: HTMLElement) => Effect.Effect<void>) =>
		Effect.gen(function* () {
			const root = document.createElement("main")
			document.body.append(root)
			yield* Effect.addFinalizer(() => Effect.sync(() => root.remove()))
			yield* Renderer.mount(List, { count, start: undefined, size: undefined }, root)
			yield* check(root)
		}).pipe(Effect.provide(WebHost.layer()), Effect.scoped, Effect.runPromise)

	it("makes the rest while the browser is idle, and they answer", () =>
		onWeb(50, (root) =>
			Effect.gen(function* () {
				const buttons = () => [...root.querySelectorAll("button")]
				expect(made).toEqual(numbers(0, 12))
				yield* Effect.promise(() => vi.waitFor(() => expect(buttons()).toHaveLength(50), 3000))
				expect(buttons().map((button) => button.textContent)).toEqual(numbers(0, 50).map((index) => `Row ${index}`))
				expect(made).toHaveLength(50)
				buttons()[49]!.click()
				yield* settle
				expect(pressed).toEqual([49])
			}),
		))

	it("makes every row where nothing says what is near, as on a server", () => {
		vi.stubGlobal("IntersectionObserver", undefined)
		Reflect.deleteProperty(globalThis, "IntersectionObserver")
		return onWeb(50, () => Effect.sync(() => expect(made).toHaveLength(50)))
	})
})
