import * as UI from "../../packages/tessera-ui/src/vocabulary/Tessera"
import { commandNames, type Slot } from "./styles"

export const sections = [
	{ id: "appearance", label: "Appearance", icon: "paintbrush" },
	{ id: "messages", label: "Messages", icon: "messages" },
	{ id: "keyboard", label: "Keyboard", icon: "keyboard" },
] as const
export const preferences = [
	{ id: "dark", label: "Dark mode" },
	{ id: "reduce", label: "Reduce motion" },
] as const
export const bindings = [
	["Open commands", "⌘ K"],
	["Navigate results", "↑ ↓"],
	["Complete query", "Tab"],
	["Choose or send", "Return"],
	["Dismiss", "Esc"],
] as const

const region = (name: NonNullable<Slot["region"]>, title?: string) =>
	({ kind: "region", name, title }) as const

// The native container owns these controls. Embedded content still uses the shared styles.
export function shell(policy: {
	screen: (screen: UI.Hz<never, never, "screen">) => UI.Hz<never, never, "screen">
	toggle: (toggle: UI.Hz<never, never, "toggle">, id: string) => UI.Hz<never, never, "toggle">
	palette: (palette: UI.Hz<never, never, "commandPalette">) => UI.Hz<never, never, "commandPalette">
}) {
	// The static linker only reads builders. Effect erases tag-specific methods on Vocabulary.tags.
	const h = UI.vocabulary.tags as unknown as UI.TesseraTags<never>
	// This particular sample can switch only the whole shell. Fail before bundling an impossible pair.
	let request: { mode: "custom" | "system"; control: string } | undefined
	function link(control: string, props: Readonly<Record<string, unknown>>) {
		const hints = props[UI.ANNOTATIONS_PROP]
		const mode = hints && typeof hints === "object" ? Reflect.get(hints, UI.Presentation.key) : undefined
		if (mode === "custom" || mode === "system") {
			if (request && request.mode !== mode) {
				throw Error(
					`The demo shell cannot combine ${request.mode} ${request.control} and ${mode} ${control}`,
				)
			}
			request ??= { mode, control }
		}
		return props
	}
	const tabs = h.tabBar.tabs(sections).annotate(UI.Presentation, "adaptive")
	const switches = preferences.map(({ id, label }) =>
		link(
			"toggle " + id,
			policy.toggle(h.toggle.key(id).label(label).annotate(UI.Presentation, "adaptive"), id)
				.elementProps,
		),
	)
	const pages = {
		appearance: [
			region("themes", "Workspace colors"),
			{ kind: "switches", items: switches },
			region("composer", "Message preview"),
		],
		messages: [region("thread", "Local preview"), region("composer")],
		keyboard: [
			{
				kind: "values",
				title: "Hardware keyboard",
				rows: bindings.map(([label, value]) => ({ label, value })),
			},
		],
	}
	const bar = link("tabBar", tabs.elementProps)
	const screens = sections.map(({ id }, index) => ({
		...link("screen " + id, policy.screen(h.screen.key(id).title(commandNames[index])).elementProps),
		sections: pages[id],
	}))
	const palette = link(
		"commandPalette",
		policy.palette(h.commandPalette.title("Commands").placeholder("Search commands")).elementProps,
	)
	return { bar, screens, palette, mode: request?.mode ?? "adaptive" }
}
