/** `Host` and `RemoteHost`: what they get to draw, and what they say back. */
import { Renderer, UiSchema } from "@effect/ui"
import { CommandRefusedError, screen, TesseraCommand } from "@mapletechlabs/tessera"
import { Host, type HostCommands, type HostElement, type HostShape, type RemoteBatch, RemoteHost } from "@mapletechlabs/tessera/host"
import { NativeHost, type NativeNode } from "@mapletechlabs/tessera/native/host"
import { createTheme, defineTokens, style } from "@mapletechlabs/tessera/style"
import { Context, Effect, Result, Schema, type Scope } from "effect"
import { describe, expect, it, vi } from "vitest"

const t = defineTokens({
	palette: { white: "#ffffff", black: "#000000", red: "#ff0000" },
	space: { 2: 8, 4: 16 },
	radius: { md: 6 },
	text: { body: { compact: { size: 16, lineHeight: 24 }, regular: { size: 14, lineHeight: 20 }, weight: 400 } },
}).extend((_, p) => ({
	color: { bg: { light: p.white, dark: p.black }, fg: { light: p.black, dark: p.white } },
}))

const [black, white, red] = [
	{ r: 0, g: 0, b: 0, a: 1 },
	{ r: 1, g: 1, b: 1, a: 1 },
	{ r: 1, g: 0, b: 0, a: 1 },
]

const drawn = <A>(shown: () => A, expected: unknown) => Effect.promise(() => vi.waitFor(() => expect(shown()).toEqual(expected)))

/** Elements made by hand, without a screen. */
interface Tree extends ReadonlyArray<string | Record<string, unknown> | Tree | undefined> {
	readonly 0: string
	readonly 1?: Record<string, unknown>
}

const build = (services: Context.Context<NativeHost>, tree: Tree): NativeNode => {
	const { host, container } = Context.get(services, NativeHost)
	const make = (tree: Tree): NativeNode => {
		const [tag, props = {}, ...children] = tree as readonly [string, Record<string, unknown>?, ...Array<Tree | string>]
		const node = host.createElement(`ts:${tag}`, {}) as NativeNode
		for (const [name, value] of Object.entries(props)) host.setProp(node, name, value)
		for (const child of children) {
			host.insertBefore(node, typeof child === "string" ? host.createText(child) : make(child), undefined)
		}
		return node
	}
	const node = make(tree)
	host.insertBefore(container, node, undefined)
	return node
}

const scoped = <A, E>(effect: Effect.Effect<A, E, Scope.Scope>) => effect.pipe(Effect.scoped, Effect.runPromise)

/** The first element of `tree`, and how to change it. */
const looking = (tree: Tree, check: (first: HostElement, host: HostShape) => void) =>
	scoped(
		Effect.gen(function* () {
			const host = yield* Host.make({ draw: () => {} })
			build(host.context, tree)
			yield* drawn(() => host.root.children.length, 1)
			check(host.root.children[0]!, host)
		}),
	)

describe("the style of an element", () => {
	const page = style({ background: t.color.bg, color: t.color.fg, padding: t.space[4], text: t.text.body })

	it("has numbers and colours for tokens, by the size and scheme of the screen", () =>
		looking(["box", { style: page }], (box, host) => {
			expect(box.style).toMatchObject({ background: white, color: black, paddingTop: 16, fontSize: 14, lineHeight: 20 })
			host.setViewport({ colorScheme: "dark", sizeClass: "compact" })
			expect(box.style).toMatchObject({ background: black, color: white, paddingTop: 16, fontSize: 16, lineHeight: 24 })
		}))

	it("passes on what is about text, and nothing else", () =>
		looking(["box", { style: page }, ["text", {}, "Hello"]], (box) => {
			const [text] = box.children
			expect(text!.style).toMatchObject({ color: black, fontSize: 14 })
			expect(text!.style.background).toBeUndefined()
			expect(text!.style.paddingTop).toBeUndefined()
		}))

	it("takes each token from the innermost theme that changes it", () => {
		const roomy = createTheme(t, { name: "roomy", space: { 4: 40 }, color: { bg: "#ff0000" } })
		const night = createTheme(t, { name: "night", colorScheme: "dark", space: { 4: 20 } })
		return looking(["box", { theme: roomy, style: page }, ["box", { theme: night, style: page }]], (outer) => {
			expect(outer.style).toMatchObject({ background: red, color: black, paddingTop: 40 })
			expect(outer.children[0]!.style).toMatchObject({ background: red, color: white, paddingTop: 20 })
		})
	})

	it("works out tokens inside of a pin and of columns", () =>
		looking(
			["box", { style: style({ pin: { top: t.space[2], start: 3 }, columns: { minWidth: t.space[4] }, layout: "grid" }) }],
			(box) => expect(box.style).toMatchObject({ pin: { top: 8, start: 3 }, columns: { minWidth: 16 } }),
		))

	it("follows what the host says of the pointer and the focus", () => {
		const button = style({ opacity: 1, hover: { opacity: 0.8 }, focusWithin: { opacity: 0.6 }, disabled: { opacity: 0.2 } })
		return looking(["box", { style: button }, ["input"]], (box) => {
			expect(box.style.opacity).toBe(1)
			box.setState("hover", true)
			expect(box.style.opacity).toBe(0.8)
			box.setState("hover", false)
			expect(box.style.opacity).toBe(1)
			box.children[0]!.setState("focus", true)
			expect(box.style.opacity).toBe(0.6)
			box.children[0]!.setState("focus", false)
			expect(box.style.opacity).toBe(1)
		})
	})

	it("follows the props that say how it looks", () =>
		looking(
			["box", { axis: "horizontal", gap: 6, padding: 3, style: page }, ["text", { strong: true, strike: true }, "a"], ["pressable", {}, "b"]],
			(box) => {
				expect(box.style).toMatchObject({ layout: "row", columnGap: 6, paddingTop: 3 })
				expect(box.children[0]!.style).toMatchObject({ fontWeight: 700, strike: true })
				expect(box.children[1]!.style.textAlign).toBe("center")
			},
		))
})

describe("an element", () => {
	it("has its words and elements in order", () =>
		looking(["text", {}, "One ", ["text", { strong: true }, "bold"], " word"], (text) => {
			expect(text.text).toBe("One bold word")
			expect(text.content).toEqual(["One ", text.children[0], " word"])
			expect(text.children[0]!.parent).toBe(text)
		}))
})

const Msg = UiSchema.TaggedEnum({ Add: {}, Heard: { answer: Schema.String } })
const field = Renderer.ref("field")

/** Counts two presses, and asks for the focus on its field at the first. */
const Counter = screen({
	name: "Counter",
	props: Schema.Struct({}),
	model: Schema.Struct({ count: Schema.Number, answer: Schema.String }),
	message: Msg,
}).make({
	init: () => ({ count: 0, answer: "none" }),
	update: {
		Add: ($) => {
			const next = $.evolve({ count: $.model.count + 1 })
			if ($.model.count > 0) return next
			return next.run(
				TesseraCommand.focus(field, (result) =>
					Msg.Heard({ answer: Result.isSuccess(result) ? "focused" : result.failure.message }),
				),
			)
		},
		Heard: ($, { answer }) => $.evolve({ answer }),
	},
	view: (h, { count, answer }) =>
		h.box.children(
			h.pressable.label("Add").disabled(count === 2).on("press", Msg.Add()).children(h.text(`${count} ${answer}`)),
			count < 2 ? h.input.ref(field).label("Name") : null,
		),
})

describe("Host", () => {
	const counting = (
		commands: HostCommands | undefined,
		drive: (root: HostElement, draw: ReturnType<typeof vi.fn>) => Effect.Effect<void>,
	) =>
		scoped(
			Effect.gen(function* () {
				const draw = vi.fn()
				const host = yield* Host.make({ draw, ...(commands && { commands }) })
				yield* Renderer.mount(Counter, {}, host.container).pipe(Effect.provide(host.context))
				yield* drawn(() => host.root.text, "0 none")
				yield* drive(host.root, draw)
			}),
		)

	it("draws once for all that changed at the same time", () =>
		counting({ focus: () => Effect.void }, (root, draw) =>
			Effect.gen(function* () {
				draw.mockClear()
				const box = root.children[0]!
				box.setState("hover", true)
				box.setState("focus", true)
				yield* drawn(() => draw.mock.calls.length, 1)
				expect(draw).toHaveBeenCalledWith(root)
			}),
		))

	it("tells the screen what someone did, unless the element is disabled, deaf or gone", () =>
		counting({ focus: () => Effect.void }, (root) =>
			Effect.gen(function* () {
				const [button, input] = root.children[0]!.children as [HostElement, HostElement]
				expect(button).toMatchObject({ kind: "pressable", events: ["press"], props: { label: "Add" } })
				expect(button.fire("dismiss")).toBe(false)
				expect(button.fire("press")).toBe(true)
				yield* drawn(() => root.text, "1 focused")
				expect(button.fire("press")).toBe(true)
				yield* drawn(() => root.text, "2 focused")
				expect(root.children[0]!.children).toEqual([button])
				expect(button.fire("press")).toBe(false)
				expect(input.fire("change", { value: "a" })).toBe(false)
			}),
		))

	it("does commands after it has drawn, with the element they are for", () => {
		const order: Array<string> = []
		return counting({ focus: ({ kind, props }) => Effect.sync(() => void order.push(`${kind} ${String(props.label)}`)) }, (root, draw) =>
			Effect.gen(function* () {
				draw.mockImplementation((at: HostElement) => order.push(at.text))
				root.children[0]!.children[0]!.fire("press")
				yield* drawn(() => root.text, "1 focused")
				expect(order.slice(0, 2)).toEqual(["1 none", "input Name"])
			}),
		)
	})

	it.each([
		["one it does not have", undefined, "unsupported"],
		["why one was refused", { focus: () => Effect.fail(new CommandRefusedError({ command: "focus", reason: "no keyboard" })) }, "no keyboard"],
		["a bug in one", { focus: () => Effect.die("no such field") }, "no such field"],
	])("has the screen hear of %s", (_, commands, reason) =>
		counting(commands, (root) =>
			Effect.gen(function* () {
				root.children[0]!.children[0]!.fire("press")
				yield* Effect.promise(() => vi.waitFor(() => expect(root.text).not.toMatch(/none|^0/)))
				expect(root.text).toContain(reason)
			}),
		))

	it("comes as a layer, with all a screen needs", () =>
		scoped(
			Effect.gen(function* () {
				const host = yield* Host
				yield* Renderer.mount(Counter, {}, host.container)
				yield* drawn(() => host.root.text, "0 none")
			}).pipe(Effect.provide(Host.layer({ draw: () => {} }))),
		))

	it("draws no more once its scope is closed", async () => {
		const draw = vi.fn()
		const host = await scoped(Host.make({ draw }))
		draw.mockClear()
		host.setViewport({ colorScheme: "dark" })
		await Promise.resolve()
		expect(draw).not.toHaveBeenCalled()
	})
})

describe("RemoteHost", () => {
	it("sends what changed, and takes what someone did", () =>
		scoped(
			Effect.gen(function* () {
				const batches: Array<RemoteBatch> = []
				const host = yield* RemoteHost.make({ send: (json) => void batches.push(JSON.parse(json)) })
				const say = (...message: ReadonlyArray<unknown>) => host.receive(JSON.stringify(message))
				const last = () => batches.at(-1)!
				yield* Renderer.mount(Counter, {}, host.container).pipe(Effect.provide(host.context))
				yield* drawn(() => last()?.elements.map(({ kind }) => kind), ["root", "box", "pressable", "text", "input"])
				const [root, box, button, text, input] = last().elements.map(({ id }) => id) as [number, number, number, number, number]
				expect(root).toBe(0)
				expect(last()).toMatchObject({ v: 1, removed: [] })
				expect(last().elements[1]).toMatchObject({ children: [button, input], style: { layout: "column" } })
				expect(last().elements[3]).toMatchObject({ text: "0 none" })

				// Only the text changed, and the screen asks for the focus.
				yield* say("fire", button, "press", {}, last().seq)
				yield* drawn(() => last().commands?.map(({ id, name }) => [id, name]), [[input, "focus"]])
				expect(last().elements.map(({ id }) => id)).toEqual([text])

				// Whoever starts now gets it all, and what was asked but not answered.
				const [asked] = last().commands!
				yield* say("start")
				expect(last()).toMatchObject({ reset: true, commands: [asked] })
				expect(last().elements).toHaveLength(5)
				yield* say("reply", asked!.request, true)
				yield* drawn(() => last().elements, [expect.objectContaining({ id: text, text: "1 focused" })])
				yield* say("start")
				expect(last().commands).toBeUndefined()

				yield* say("fire", button, "press", {}, last().seq)
				yield* drawn(() => last().removed, [input])
				expect(last().elements.map(({ id }) => id).sort()).toEqual([box, button, text].sort())

				// Disabled by now.
				const count = batches.length
				yield* say("fire", button, "press", {}, last().seq)
				yield* Effect.sleep("20 millis")
				expect(batches).toHaveLength(count)
			}),
		))

	it("sends styles again as the screen or a state changes", () =>
		scoped(
			Effect.gen(function* () {
				const batches: Array<RemoteBatch> = []
				const host = yield* RemoteHost.make({ send: (json) => void batches.push(JSON.parse(json)) })
				const { id } = build(host.context, ["box", { style: style({ color: t.color.fg, hover: { opacity: 0.5 } }) }])
				const now = () => batches.at(-1)?.elements.find((element) => element.id === id)?.style
				yield* drawn(() => now()?.color, black)
				yield* host.receive(JSON.stringify(["viewport", { colorScheme: "dark" }]))
				yield* drawn(() => now()?.color, white)
				yield* host.receive(JSON.stringify(["state", id, "hover", true]))
				yield* drawn(() => now()?.opacity, 0.5)
			}),
		))

	it.each(["{", "[]", '["fire", 1]', '["state", 1, "asleep", true]'])("says so when it cannot read %s", (message) =>
		scoped(
			Effect.gen(function* () {
				const host = yield* RemoteHost.make({ send: () => {} })
				expect(yield* Effect.flip(host.receive(message))).toMatchObject({ _tag: "WireError" })
			}),
		))
})
