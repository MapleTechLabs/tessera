// @vitest-environment happy-dom
/**
 * End-to-end test of idiomatic `@effect/ui` host component mapping:
 * - Extensible primitives via `extendPrimitives({ ... })` (5 core primitives + any custom/native tags)
 * - Shared component contracts via `HostComponent.Service` (props, events, AND typed slots!)
 * - Shared host-independent logic via `@effect/ui`'s `Component.define(...).logic(...)`
 * - Host swapping purely via Effect `Layer` across Web (portable 5-primitive & custom DOM) and Native/SwiftUI!
 */
import { Component, Renderer, UiSchema } from "@effect/ui"
import { defineElement, extendPrimitives, flag, HostComponent, screen, text } from "@mapletechlabs/tessera"
import { NativeHost, NativeTestHarness } from "@mapletechlabs/tessera/native/host"
import { defineTokens, style, StyleInputSchema } from "@mapletechlabs/tessera/style"
import { WebHost } from "@mapletechlabs/tessera/web/host"
import { definePrimitive, extendWebPrimitives, send } from "@mapletechlabs/tessera/web/primitives"
import { Effect, Layer, Schema } from "effect"
import { describe, expect, it } from "vitest"

const tokens = defineTokens({
	space: { 2: 8, 4: 16 },
	radius: { md: 8 },
	color: { surface: "#ffffff", accent: "#6938ef", fg: "#18181b" },
})

const accentStyle = style({ paddingX: tokens.space[2], radius: tokens.radius.md })

// 1. Host-agnostic component contracts (pure @effect/ui Feature.Service style + slots + optional fallback)
class Toggle extends HostComponent.Service<Toggle>()("Toggle", {
	props: Schema.Struct({
		label: Schema.String,
		checked: Schema.Boolean,
		style: Schema.optional(StyleInputSchema),
	}),
	events: UiSchema.TaggedEnum({
		Changed: { checked: Schema.Boolean },
	}),
}) {}

class Card extends HostComponent.Service<Card>()("Card", {
	props: Schema.Struct({
		title: Schema.String,
	}),
	slots: ["body"] as const,
}) {}

// 2. Shared host-independent state machine using `@effect/ui`'s `Component.define(...).logic(...)`!
const ToggleMsg = UiSchema.TaggedEnum({ Toggled: { checked: Schema.Boolean } })
const ToggleLogic = Component.define({
	name: "Toggle",
	props: Toggle.props,
	model: Schema.Struct({}),
	message: ToggleMsg,
	events: Toggle.events,
}).logic({
	init: () => ({}),
	update: {
		Toggled: ($, { checked }) => $.emit(Toggle.events.Changed({ checked })),
	},
})

// 3a. Portable 5-primitive implementations (work on ANY host with zero native code!)
const PortableToggle = screen(ToggleLogic).make({
	view: (h) =>
		h.pressable
			.style(h.props.style)
			.selected(h.props.checked)
			.label(h.props.label)
			.on("press", ToggleMsg.Toggled({ checked: !h.props.checked }))
			.children(h.text(h.props.label)),
})

const PortableCard = screen({
	name: "PortableCard",
	props: Card.props,
	model: Schema.Struct({}),
	message: Schema.Never,
	slots: Card.slots,
}).make({
	init: () => ({}),
	update: {},
	view: (h) =>
		h.box.style(style({ padding: tokens.space[4] })).children(
			h.text.strong().children(h.props.title),
			h.box.children(h.slots.body),
		),
})

const PortableControlsLayer = HostComponent.layer(Toggle.toLayer(PortableToggle), Card.toLayer(PortableCard))

// 3b. Extended vocabulary with custom native elements (e.g. SwiftUI.Toggle + native GroupBox/Card!)
const NativeElements = extendPrimitives({
	nativeToggle: defineElement({
		props: { label: text, checked: flag },
		events: { change: Schema.Struct({ checked: Schema.Boolean }) },
	}),
	nativeCard: defineElement({
		content: "elements",
		props: { title: text },
	}),
})

const NativeToggle = NativeElements.component(ToggleLogic).make({
	view: (h) =>
		h.nativeToggle
			.style(h.props.style)
			.label(h.props.label)
			.checked(h.props.checked)
			.on("change", ({ checked }) => ToggleMsg.Toggled({ checked })),
})

const NativeCard = NativeElements.component({
	name: "NativeCard",
	props: Card.props,
	model: Schema.Struct({}),
	message: Schema.Never,
	slots: Card.slots,
}).make({
	init: () => ({}),
	update: {},
	view: (h) => h.nativeCard.title(h.props.title).children(h.slots.body),
})

const NativeControlsLayer = HostComponent.layer(Toggle.toLayer(NativeToggle), Card.toLayer(NativeCard))

// 4. Write the screen ONCE in pure `@effect/ui` style — zero platform checks!
const SettingsMsg = UiSchema.TaggedEnum({ SetDark: { checked: Schema.Boolean } })
const Settings = screen({
	name: "Settings",
	props: Schema.Struct({}),
	model: Schema.Struct({ dark: Schema.Boolean }),
	message: SettingsMsg,
}).make({
	init: () => ({ dark: false }),
	update: {
		SetDark: ($, { checked }) => $.evolve({ dark: checked }),
	},
	view: (h, model) =>
		Card.render(h, {
			key: "prefs",
			props: { title: "Preferences" },
			slots: {
				body: h.box.children(
					Toggle.render(h, {
						key: "dark",
						props: { label: "Dark mode", checked: model.dark, style: accentStyle },
						onEmit: { Changed: ({ checked }) => SettingsMsg.SetDark({ checked }) },
					}),
					h.text(model.dark ? "ON" : "OFF"),
				),
			},
		}),
})

describe("Idiomatic @effect/ui HostComponent mapping & extensible primitives", () => {
	it("runs the screen with portable 5-primitive implementations on WebHost (including slots & style)", async () => {
		const root = document.createElement("main")
		document.body.append(root)
		try {
			await Effect.gen(function* () {
				yield* Renderer.mount(Settings, {}, root)
				yield* Effect.sleep("25 millis")
				expect(root.textContent).toContain("Preferences")
				expect(root.textContent).toContain("OFF")
				const btn = root.querySelector<HTMLButtonElement>("[data-ts=pressable]")!
				expect(btn.classList.length).toBeGreaterThan(0)
				btn.click()
				yield* Effect.sleep("25 millis")
				expect(root.textContent).toContain("ON")
			}).pipe(
				Effect.provide(WebHost.layer()),
				Effect.provide(PortableControlsLayer),
				Effect.scoped,
				Effect.runPromise,
			)
		} finally {
			root.remove()
		}
	})

	it("swaps Toggle to a native HTML <input type='checkbox'> on Web purely via Layer", async () => {
		const webNativeToggle = definePrimitive("nativeToggle", ({ outer, self }) => {
			const wrap = outer("label")
			const input = document.createElement("input")
			input.type = "checkbox"
			input.setAttribute("role", "switch")
			const span = document.createElement("span")
			wrap.append(input, span)
			const prim = self(wrap, (key, value) => {
				if (key === "label") span.textContent = String(value ?? "")
				if (key === "checked") input.checked = Boolean(value)
			})
			input.addEventListener("change", () => send(prim, "change", { checked: input.checked }))
			return prim
		})
		const webNativeCard = definePrimitive("nativeCard", ({ tag, outer }) => {
			const fieldset = outer("fieldset")
			const legend = document.createElement("legend")
			const body = document.createElement("div")
			fieldset.append(legend, body)
			return {
				tag,
				outer: fieldset,
				content: body,
				events: undefined,
				set: (key, value) => {
					if (key === "title") legend.textContent = String(value ?? "")
				},
			}
		})

		const root = document.createElement("main")
		document.body.append(root)
		try {
			await Effect.gen(function* () {
				yield* Renderer.mount(Settings, {}, root)
				yield* Effect.sleep("25 millis")
				expect(root.querySelector("legend")?.textContent).toBe("Preferences")
				const checkbox = root.querySelector<HTMLInputElement>('input[role="switch"]')!
				expect(checkbox.checked).toBe(false)
				checkbox.checked = true
				checkbox.dispatchEvent(new Event("change", { bubbles: true }))
				yield* Effect.sleep("25 millis")
				expect(root.textContent).toContain("ON")
			}).pipe(
				Effect.provide(
					WebHost.layer().pipe(Layer.provide(extendWebPrimitives([webNativeToggle, webNativeCard]))),
				),
				Effect.provide(NativeControlsLayer),
				Effect.scoped,
				Effect.runPromise,
			)
		} finally {
			root.remove()
		}
	})

	it("swaps the EXACT same screen to native SwiftUI tags on NativeHost purely via Layer", async () => {
		await Effect.gen(function* () {
			const native = yield* NativeHost
			const harness = yield* NativeTestHarness
			yield* Renderer.mount(Settings, {}, native.container)
			yield* Effect.sleep("25 millis")

			const batches = yield* harness.peekBatches
			const ops = batches[0]!.ops
			const createCard = ops.find((op) => op[0] === "create" && op[2] === "ts:nativeCard")
			const createToggle = ops.find((op) => op[0] === "create" && op[2] === "ts:nativeToggle")
			expect(createCard).toBeDefined()
			expect(createToggle).toBeDefined()

			// Simulate SwiftUI Toggle firing `change` with `{ checked: true }` back over wire v2!
			const toggleId = createToggle![1]
			yield* native.receive(JSON.stringify(["fire", toggleId, "change", { checked: true }, batches[0]!.seq]))
			yield* Effect.sleep("25 millis")

			const after = yield* harness.peekBatches
			const updated = after.at(-1)!.ops
			expect(updated).toContainEqual(["props", toggleId, { checked: true }])
			expect(updated.some((op) => op[0] === "text" && op[2] === "ON")).toBe(true)
		}).pipe(
			Effect.provide(NativeHost.testLayer({ definitions: NativeElements.definitions })),
			Effect.provide(NativeControlsLayer),
			Effect.scoped,
			Effect.runPromise,
		)
	})
})
