import { Renderer, UiSchema } from "@effect/ui"
import { Effect, Schema } from "effect"
import { makeNativeHost } from "../../../packages/tessera-ui/src/native/host"
import { type Content, Tessera as UI } from "../../../packages/tessera-ui/src/vocabulary"
import * as Apple from "../../../packages/tessera-ui/src/apple"

declare const __native: { post: (encoded: string) => void }
// Inject the pinned Hazel helpers, so the fixture uses their actual layout and controls.
interface Settings {
	SettingsPage<M>(
		h: UI.H<M>,
		page: { id: string; title: string; subtitle: string },
		...rows: UI.NoTextInput<M>[]
	): UI.Hz<M, never, "stack">
	SettingsRow<M>(
		h: UI.H<M>,
		label: { title: string; description?: string },
		...items: UI.NoTextInput<M>[]
	): UI.Hz<M, never, "stack">
}
export function mount(tabs: readonly Content.Tab[], { SettingsPage, SettingsRow }: Settings) {
	const Message = UiSchema.TaggedEnum({
		PickedTab: { id: Schema.String },
		Popped: { depth: Schema.Finite },
		Changed: { checked: Schema.Boolean },
		Open: {},
		Swap: {},
	})
	const Shell = UI.component({
		name: "HazelPresentationProbe",
		props: Schema.Struct({}),
		model: Schema.Struct({
			tab: Schema.String,
			detail: Schema.Boolean,
			dark: Schema.Boolean,
			native: Schema.Boolean,
		}),
		message: Message,
	}).make({
		init: () => ({ tab: "home", detail: false, dark: false, native: true }),
		update: {
			PickedTab: ($, { id }) => $.evolve({ tab: id, detail: false }),
			Popped: ($, { depth }) => $.evolve({ detail: $.model.detail && depth === 0 }),
			Changed: ($, { checked }) => $.evolve({ dark: checked }),
			Swap: ($) => $.evolve({ native: !$.model.native }),
			Open: ($) => $.evolve({ detail: true }),
		},
		view: (h, model) => {
			const root = h.screen
				.key("root")
				.title(tabs.find((t) => t.id === model.tab)!.label)
				.annotate(Apple.NavigationTitle, "large")
				.annotate(Apple.ToolbarBackground, "automatic")
				.children(h.item.title("Appearance").on("press", Message.Open()))

			const appearance = () => {
				const dark = h.toggle
					.key("dark-mode")
					.label("Dark mode")
					.checked(model.dark)
					.annotate(UI.Presentation, model.native ? "system" : "custom")
					.on("change", ({ checked }) => Message.Changed({ checked }))
				const swap = h.button
					.key("swap")
					.label(model.native ? "Use Hazel switch" : "Use system switch")
					.variant("outline")
					.on("press", Message.Swap())
				const page = SettingsPage(
					h,
					{
						id: "my-settings-appearance",
						title: "Appearance",
						subtitle: "Change how your dashboard looks and feels.",
					},
					SettingsRow(h, { title: "Display" }, dark),
					h.divider,
					SettingsRow(
						h,
						{
							title: "Switch style",
							description: "Change the control while keeping its current value.",
						},
						swap,
					),
				)
				return h.screen
					.key("appearance")
					.title("Appearance")
					.back()
					.annotate(Apple.NavigationTitle, "inline")
					.children(page)
			}
			const stack = h.navigation
				.key(model.tab)
				.pushedTabBar("hidden")
				.annotate(UI.Presentation, "system")
				.on("pop", ({ depth }) => Message.Popped({ depth }))
				.children(root, model.detail && appearance())
			return h.tabBar
				.tabs(tabs)
				.selected(model.tab)
				.annotate(UI.Presentation, "adaptive")
				.on("change", ({ id }) => Message.PickedTab({ id }))
				.children(stack)
		},
	})

	const native = makeNativeHost((batch) => __native.post(JSON.stringify(batch)), {
		systemControls: ["tabBar", "navigation", "screen", "toggle"],
	})
	Object.assign(globalThis, { __hazel: { receive: native.receive, receiveMany: native.receiveMany } })
	Renderer.mount(Shell, {}, native.container).pipe(
		Effect.provide(native.layer),
		Effect.andThen(Effect.never),
		Effect.scoped,
		Effect.runFork,
	)
}
