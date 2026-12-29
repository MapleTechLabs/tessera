// @vitest-environment happy-dom
import { Renderer, UiSchema } from "effect/ui"
import { component, compose, extendPrimitives, screen } from "@mapletechlabs/tessera"
import { style } from "@mapletechlabs/tessera/style"
import { WebHost } from "@mapletechlabs/tessera/web/host"
import { Effect, Schema } from "effect"
import { expect, it } from "vitest"

const Caption = component({
	props: { value: Schema.String },
	view: (h, props) => h.text.strong().children(props.value),
})

const Editor = component({
	props: { value: Schema.String },
	events: { change: Schema.String, submit: Schema.String },
	view: (h, props, emit) =>
		h.input
			.label("Name")
			.placeholder("Name")
			.value(props.value)
			.on("change", ({ value }) => emit.change(value))
			.on("submit", ({ value }) => emit.submit(value)),
})

function contracts() {
	// @ts-expect-error The value is a string.
	Caption({ value: 3 })
	// @ts-expect-error The submit handler is missing.
	Editor({ value: "" }, { change: () => "edited" })
	// @ts-expect-error Change emits a string.
	Editor({ value: "" }, { change: (n: number) => n, submit: () => 1 })
}
void contracts

const Message = UiSchema.TaggedEnum({
	Changed: { value: Schema.String },
	Submitted: { value: Schema.String },
})
const Form = screen({
	name: "Form",
	props: Schema.Struct({}),
	model: Schema.Struct({ value: Schema.String, submitted: Schema.Boolean }),
	message: Message,
}).make({
	init: () => ({ value: "Ada", submitted: false }),
	update: {
		Changed: ($, { value }) => $.evolve({ value }),
		Submitted: ($, { value }) => $.evolve({ value, submitted: true }),
	},
	view: (h, model) =>
		h.box
			.axis("horizontal")
			.style(style({ gap: 6 }))
			.children(
				h.image.src("https://example.invalid/person.png").alt("Portrait").style(style({ width: 44, height: 44 })),
				Editor(
					{ value: model.value },
					{
						change: (value) => Message.Changed({ value }),
						submit: (value) => Message.Submitted({ value }),
					},
				),
				Caption({ value: model.submitted ? "Done" : model.value }),
			),
})

it("composes typed views and forwards edits and submissions on the default host", async () => {
	const root = document.createElement("main")
	document.body.append(root)
	try {
		await Effect.gen(function* () {
			yield* Renderer.mount(Form, {}, root)
			yield* Effect.sleep("30 millis")
			const box = root.querySelector<HTMLElement>("[data-ts=box]")!
			expect(getComputedStyle(box).flexDirection).toBe("row")
			expect(getComputedStyle(box).rowGap).toBe("6px")
			expect(box.querySelector("img")?.alt).toBe("Portrait")
			const input = box.querySelector("input")!
			expect(input.value).toBe("Ada")
			expect(input.getAttribute("aria-label")).toBe("Name")
			input.value = "Ana"
			input.dispatchEvent(new Event("input", { bubbles: true }))
			yield* Effect.sleep("30 millis")
			expect(box.textContent).toBe("Ana")
			input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }))
			yield* Effect.sleep("30 millis")
			expect(box.textContent).toBe("Done")
		}).pipe(Effect.provide(WebHost.layer()), Effect.scoped, Effect.runPromise)
	} finally {
		root.remove()
	}
})

it("marks a selected link as current and a selected button as pressed", async () => {
	const Nav = screen({ name: "Nav", props: Schema.Struct({}), model: Schema.Struct({}), message: Schema.Never }).make({
		init: () => ({}),
		update: {},
		view: (h) =>
			h.box.children(
				h.pressable.href("/usage").selected(true).children(h.text("Usage")),
				h.pressable.href("/billing").selected(false).children(h.text("Billing")),
				h.pressable.selected(true).children(h.text("Bold")),
			),
	})
	const root = document.createElement("main")
	await Effect.gen(function* () {
		yield* Renderer.mount(Nav, {}, root)
		const states = [...root.querySelectorAll("a, button")].map((node) => [
			node.getAttribute("aria-current"),
			node.getAttribute("aria-pressed"),
		])
		expect(states).toEqual([["true", null], [null, null], [null, "true"]])
	}).pipe(Effect.provide(WebHost.layer()), Effect.scoped, Effect.runPromise)
})

it("dismisses a modal from its backdrop unless it is persistent or the press began inside", async () => {
	const Closed = UiSchema.TaggedEnum({ Close: {} })
	const Modal = screen({
		name: "Modal",
		props: Schema.Struct({ persistent: Schema.Boolean }),
		model: Schema.Struct({ closed: Schema.Boolean }),
		message: Closed,
	}).make({
		init: () => ({ closed: false }),
		update: { Close: ($) => $.evolve({ closed: true }) },
		view: (h, { closed }) =>
			h.box.children(
				h.box
					.modal()
					.persistent(h.props.persistent)
					.on("dismiss", Closed.Close())
					.children(h.text(closed ? "closed" : "open")),
			),
	})
	const at = (type: string, x: number) => new MouseEvent(type, { bubbles: true, clientX: x, clientY: 50 })
	const attempt = (persistent: boolean, down: number, up: number) =>
		Effect.gen(function* () {
			const root = document.createElement("main")
			document.body.append(root)
			yield* Renderer.mount(Modal, { persistent }, root)
			const dialog = root.querySelector("dialog")!
			dialog.getBoundingClientRect = () => new DOMRect(100, 0, 100, 100)
			dialog.dispatchEvent(at("pointerdown", down))
			dialog.dispatchEvent(at("click", up))
			yield* Effect.sleep("20 millis")
			const text = root.textContent
			root.remove()
			return text
		}).pipe(Effect.provide(WebHost.layer()), Effect.scoped, Effect.runPromise)

	expect(await attempt(false, 10, 10)).toBe("closed")
	expect(await attempt(false, 150, 150)).toBe("open")
	expect(await attempt(false, 150, 10)).toBe("open")
	expect(await attempt(true, 10, 10)).toBe("open")
})

it("gives a composed view the same elements when the messages are named first", () => {
	expect(compose<never>()((h) => h)).toBe(compose((h) => h))
	const own = extendPrimitives({})
	expect(own.compose<never>()((h) => h)).toBe(own.compose((h) => h))
})
