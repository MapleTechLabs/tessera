// @vitest-environment happy-dom
import { Renderer, UiSchema } from "@effect/ui"
import { count, defineElement, defineVocabulary, flag, text, type H } from "@mapletechlabs/tessera"
import { NativeHost, NativeTransport, nativeCapabilitiesLayer } from "@mapletechlabs/tessera/native/host"
import { WebHost } from "@mapletechlabs/tessera/web/host"
import { definePrimitive, webPrimitivesLayer } from "@mapletechlabs/tessera/web/primitives"
import { Effect, Layer, Schema } from "effect"
import { expect, it } from "vitest"

const App = defineVocabulary({
	panel: defineElement({ content: "elements", slots: ["header"] }),
	caption: defineElement({ content: "text" }),
	step: defineElement({
		props: { label: text, active: flag },
		events: { press: Schema.Struct({}), jump: Schema.Struct({ to: Schema.Int }) },
	}),
})

const Heading = App.composite({
	name: "Heading",
	props: Schema.Struct({ count: Schema.Int }),
	view: (h, props) => h.caption("Count ", String(props.count)),
})

function contracts(h: H<typeof App.definitions, "go">) {
	// @ts-expect-error No other library's elements are mixed into this vocabulary.
	h.button
	// @ts-expect-error No raw attributes.
	h.step.attr("class", "x")
	// @ts-expect-error The label must be a string.
	h.step.label(0)
	// @ts-expect-error The payload is inferred from the event schema.
	h.step.on("jump", ({ missing }) => "go")
	// @ts-expect-error Only caption accepts text.
	h.panel("loose text")
	// @ts-expect-error A leaf cannot take children.
	h.step.children(h.caption("oops"))
	// @ts-expect-error The composite has typed props.
	h.custom(Heading, { count: "one" })
}
void contracts

const Message = UiSchema.TaggedEnum({ Add: {}, Jump: { to: Schema.Int } })
const Counter = App.component({
	name: "Counter",
	props: Schema.Struct({}),
	model: Schema.Struct({ count: Schema.Int }),
	message: Message,
}).make({
	init: () => ({ count: 0 }),
	update: {
		Add: ($) => $.evolve({ count: (count) => count + 1 }),
		Jump: ($, { to }) => $.evolve({ count: to }),
	},
	view: (h, model) =>
		h.panel.header(h.custom(Heading, model)).children(
			h.step
				.label("Add")
				.active(model.count > 0)
				.on("press", () => Message.Add())
				.on("jump", ({ to }) => Message.Jump({ to })),
		),
})

it("renders an app's own vocabulary and composite on the web", async () => {
	const hostLayer = WebHost.layer().pipe(
		Layer.provide(
			webPrimitivesLayer([
				definePrimitive("panel", ({ outer, self }) => self(outer("section"), () => {})),
				definePrimitive("caption", ({ outer, self }) => self(outer("h2"), () => {})),
				definePrimitive("step", ({ outer, self }) => {
					const button = outer("button")
					return self(button, (key, value) => {
						if (key === "label") button.textContent = String(value)
						if (key === "active") button.toggleAttribute("data-active", value === true)
					})
				}),
			]),
		),
	)
	const root = document.createElement("main")
	document.body.append(root)
	try {
		await Effect.gen(function* () {
			yield* Renderer.mount(Counter, {}, root)
			yield* Effect.sleep("30 millis")
			const label = root.querySelector("[data-ts-slot=header] h2")
			expect(label?.textContent).toBe("Count 0")
			const button = root.querySelector("button")!
			expect(button.textContent).toBe("Add")
			button.click()
			yield* Effect.sleep("30 millis")
			expect(label?.textContent).toBe("Count 1")
			expect(button.hasAttribute("data-active")).toBe(true)
		}).pipe(Effect.provide(hostLayer), Effect.scoped, Effect.runPromise)
	} finally {
		root.remove()
	}
})

it("uses the same screen and event schemas on the native wire", async () => {
	const layer = NativeHost.layer.pipe(
		Layer.provide(NativeTransport.make(() => {})),
		Layer.provide(nativeCapabilitiesLayer({ definitions: App.definitions })),
	)
	await Effect.gen(function* () {
		const native = yield* NativeHost
		const find = (tag: string) => [...native.nodes.values()].find((node) => node.tag === tag)!
		yield* Renderer.mount(Counter, {}, native.container)
		yield* Effect.sleep("10 millis")
		const step = find(App.tag.step)
		expect(step.sent.has("active")).toBe(false)
		expect(find("ts:slot").sent.get("name")?.value).toBe("header")
		expect(yield* native.fire(step.id, "jump", { to: 7 })).toBe(true)
		yield* Effect.sleep("10 millis")
		expect(step.sent.get("active")?.value).toBe(true)
		expect(
			find(App.tag.caption)
				.children.map((node) => node.text)
				.join(""),
		).toBe("Count 7")
	}).pipe(Effect.provide(layer), Effect.scoped, Effect.runPromise)
})

it("reports names that would overwrite the helper or a builder method", () => {
	expect(() => defineVocabulary({ el: defineElement({}) })).toThrow(/Reserved element name/)
	expect(() => defineVocabulary({ photo: defineElement({ props: { key: text } }) })).toThrow(/photo.key/)
	expect(() =>
		defineVocabulary({ photo: defineElement({ props: { title: text }, slots: ["title"] }) }),
	).toThrow(/photo.title/)
})

it("keeps callable builders' name setters and text rules local to each vocabulary", () => {
	const other = defineVocabulary({
		panel: defineElement({ content: "text", props: { name: text, length: count } }),
	})
	const panel = other.vocabulary.tags.panel as unknown as H<typeof other.definitions, never>["panel"]
	expect(panel.name("title").children("Hello").elementProps).toEqual({ name: "title" })
	expect(panel.length(2).elementProps).toEqual({ length: 2 })
	const container = App.vocabulary.tags.panel as unknown as H<typeof App.definitions, never>["panel"]
	// @ts-expect-error Verify the runtime guard for untyped callers.
	expect(() => container("Hello")).toThrow(/ts:caption/)
})
