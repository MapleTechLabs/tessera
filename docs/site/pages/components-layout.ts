/**
 * Components Reference — Layout & Surfaces (`components/layout.html`).
 * Covers: Card / Frame, Stack, Divider, and Frosted Glass Materials.
 */
import { renderPage, type TocItem } from "../layout.ts"
import { cls, uiStyles } from "../theme-data.ts"
import { apiTable, demoCard, inlineCode, section } from "../ui.ts"

const toc: TocItem[] = [
	{ id: "frame", label: "Card & Frame Surfaces" },
	{ id: "stack", label: "Stack" },
	{ id: "divider", label: "Divider" },
	{ id: "materials", label: "Frosted Glass Materials" },
]

export const buildComponentsLayout = (): string => {
	const surfaces = [
		["card", "Elevated surface with hairline border & shadow.xs"],
		["inset", "Recessed muted background for grouped controls"],
		["muted", "Muted surface with hairline border"],
		["overlay", "Popover/dialog surface with shadow.md"],
		["danger", "Destructive subtle wash with danger border & ink"],
		["hint", "Soft wash surface for helper blocks"],
		["tile", "Compact bordered tile card"],
		["row", "Horizontal surface bar with space-between layout"],
	] as const

	const framePreview = `<div class="two-col">
	${surfaces
		.map(
			([surface, desc]) => `<div data-ts="box" class="${cls(uiStyles.frame({ surface }))}">
		<div class="row" style="justify-content:space-between;width:100%">
			<span data-ts="text" class="${cls(uiStyles.text({ role: "label", strong: true }))}">${surface}</span>
			<code class="ic" style="font-size:11px">surface: "${surface}"</code>
		</div>
		${surface === "row" ? "" : `<span data-ts="text" class="${cls(uiStyles.text({ role: "caption", tone: "muted" }))}">${desc}</span>`}
	</div>`,
		)
		.join("\n")}
</div>`

	const frameSection = section(
		"frame",
		"Card & Frame Surfaces",
		"<code class=\"ic\">Frame</code> (powered by <code class=\"ic\">uiStyles.frame({ surface })</code>) provides 10 semantic surface presets, while <code class=\"ic\">uiStyles.card</code> is the ergonomic shorthand for standard card containers.",
		demoCard({
			title: "Frame Surface Variants",
			subtitle: "Switch between Light/Dark and Brand presets in the header to inspect surface layering",
			badge: "uiStyles.frame",
			preview: framePreview,
			tabs: [
				{
					label: "Tessera UI Control & Style",
					lang: "ts",
					code: `import { Frame } from "@mapletechlabs/tessera-ui"
import { uiStyles } from "@mapletechlabs/tessera/ui/style"

Frame({
  surface: "card",
  children: h.text("Elevated card content"),
})

Frame({
  surface: "danger",
  children: h.text("Irreversible workspace deletion"),
})

// Or use the card style directly on h.box
h.box.style(uiStyles.card).children(/* ... */)`,
				},
			],
		}) +
			apiTable(
				["Prop", "Type", "Default"],
				[
					[inlineCode("surface"), "`\"none\" | \"flush\" | \"card\" | \"inset\" | \"muted\" | \"overlay\" | \"danger\" | \"hint\" | \"tile\" | \"row\"`", inlineCode("none")],
					[inlineCode("children / footer"), "`NoTextInput`", "Frame body and optional footer elements."],
				],
			),
	)

	const stackPreview = `<div class="two-col">
	<div data-ts="box" class="${cls(uiStyles.frame({ surface: "inset" }))}">
		<span data-ts="text" class="${cls(uiStyles.text({ role: "overline", tone: "muted" }))}">axis: "vertical" · density: "compact"</span>
		<div data-ts="box" class="${cls(uiStyles.stack({ axis: "vertical", density: "compact" }))}">
			<div data-ts="box" class="${cls(uiStyles.frame({ surface: "tile" }))}">Item 1</div>
			<div data-ts="box" class="${cls(uiStyles.frame({ surface: "tile" }))}">Item 2</div>
			<div data-ts="box" class="${cls(uiStyles.frame({ surface: "tile" }))}">Item 3</div>
		</div>
	</div>
	<div data-ts="box" class="${cls(uiStyles.frame({ surface: "inset" }))}">
		<span data-ts="text" class="${cls(uiStyles.text({ role: "overline", tone: "muted" }))}">axis: "reflow" (column → row at 768px)</span>
		<div data-ts="box" class="${cls(uiStyles.stack({ axis: "reflow", density: "cozy" }))}">
			<div data-ts="box" class="${cls(uiStyles.frame({ surface: "tile" }))}" style="flex:1">Leading</div>
			<div data-ts="box" class="${cls(uiStyles.frame({ surface: "tile" }))}" style="flex:1">Center</div>
			<div data-ts="box" class="${cls(uiStyles.frame({ surface: "tile" }))}" style="flex:1">Trailing</div>
		</div>
	</div>
</div>`

	const stackSection = section(
		"stack",
		"Stack",
		"Flex container supporting <code class=\"ic\">vertical</code>, <code class=\"ic\">horizontal</code>, and responsive <code class=\"ic\">reflow</code> axes plus 8 semantic density gaps that scale automatically inside <code class=\"ic\">uiThemes.dense</code>.",
		demoCard({
			title: "Vertical & Responsive Reflow Stacks",
			subtitle: "Toggle Dense in the top bar to watch Stack gaps scale via scoped space tokens",
			badge: "uiStyles.stack",
			preview: stackPreview,
			tabs: [
				{
					label: "Tessera UI Control",
					lang: "ts",
					code: `import { Stack } from "@mapletechlabs/tessera-ui"
import { uiStyles } from "@mapletechlabs/tessera/ui/style"

Stack({
  axis: "reflow",     // column on compact, row on regular (>= 768px / iPad)
  density: "cozy",    // t.space[3] (12px normal, 8px in uiThemes.dense)
  align: "center",
  children: [/* ... */],
})

h.box.style(uiStyles.stack({ axis: "horizontal", justify: "between", density: "compact" }))`,
				},
			],
		}) +
			apiTable(
				["Variant", "Values"],
				[
					[inlineCode("axis"), "`vertical` | `horizontal` | `reflow` (column on compact, row on regular)"],
					[inlineCode("density"), "`none (0) | tight (2) | snug (6) | compact (8) | cozy (12) | regular (16) | loose (20) | relaxed (24)`"],
					[inlineCode("align"), "`start | center | end | stretch`"],
					[inlineCode("justify"), "`start | center | end | between`"],
					[inlineCode("inset"), "`none | page (space[4]) | bar (space[3])`"],
				],
			),
	)

	const dividerPreview = `<div data-ts="box" class="${cls(uiStyles.card)}">
	<span data-ts="text" class="${cls(uiStyles.text({ role: "body" }))}">Hairline separator between sibling sections</span>
	<div data-ts="box" class="${cls(uiStyles.divider)}"></div>
	<span data-ts="text" class="${cls(uiStyles.text({ role: "body" }))}">Labeled divider with centered caption</span>
	<div data-ts="box" class="${cls(uiStyles.dividerRow)}">
		<div data-ts="box" class="${cls(uiStyles.dividerLine)}"></div>
		<span data-ts="text" class="${cls(uiStyles.text({ role: "caption", tone: "muted" }))}">Or continue with</span>
		<div data-ts="box" class="${cls(uiStyles.dividerLine)}"></div>
	</div>
</div>`

	const dividerSection = section(
		"divider",
		"Divider",
		"Uses <code class=\"ic\">borderWidth: \"hairline\"</code> (1px crisp physical hairline) with <code class=\"ic\">t.color.separator</code>, optionally split around a centered text label.",
		demoCard({
			title: "Hairline & Labeled Dividers",
			badge: "hairline",
			preview: dividerPreview,
			tabs: [
				{
					label: "Tessera UI Control",
					lang: "ts",
					code: `import { Divider } from "@mapletechlabs/tessera-ui"

Divider({})
Divider({ label: "Or continue with" })`,
				},
			],
		}) +
			apiTable(
				["Prop", "Type", "Notes"],
				[
					[inlineCode("label"), "`string` (optional)", "When provided, splits the hairline around a centered muted caption."],
				],
			),
	)

	const materialsPreview = `<div class="glass-stage">
	<div data-ts="box" class="${cls(uiStyles.toast)}" style="max-width:340px">
		<div data-ts="box" class="${cls(uiStyles.stack({ density: "none" }))}" style="flex:1">
			<span data-ts="text" class="${cls(uiStyles.text({ role: "label", strong: true }))}">uiStyles.toast</span>
			<span data-ts="text" class="${cls(uiStyles.text({ role: "caption", tone: "muted" }))}">Translucent t.material.floating backdrop</span>
		</div>
		<button type="button" data-ts="pressable" class="${cls(uiStyles.button({ variant: "quiet", size: "xsmall" }))}">Undo</button>
	</div>
	<div data-ts="box" class="${cls(uiStyles.menuPanel)}" style="width:240px">
		<span data-ts="text" class="${cls(uiStyles.text({ role: "overline", tone: "muted" }))}" style="padding:4px 10px">Floating Material</span>
		<button type="button" data-ts="pressable" class="${cls(uiStyles.listItem({ dense: true }))}"><span>Inspector</span><span data-ts="text" class="${cls(uiStyles.text({ role: "kbd", tone: "muted" }))}">⌘I</span></button>
		<button type="button" data-ts="pressable" class="${cls(uiStyles.listItem({ dense: true }))}"><span>Command Palette</span><span data-ts="text" class="${cls(uiStyles.text({ role: "kbd", tone: "muted" }))}">⌘K</span></button>
	</div>
</div>`

	const materialsSection = section(
		"materials",
		"Frosted Glass Materials",
		"Both <code class=\"ic\">uiStyles.toast</code> and <code class=\"ic\">uiStyles.menuPanel</code> use <code class=\"ic\">uiTokens.material.floating</code>, automatically degrading to opaque <code class=\"ic\">t.color.overlay</code> when Reduce Transparency or Forced Colors is active.",
		demoCard({
			title: "Floating Toast & Menu Glass Surfaces",
			badge: "t.material.floating",
			preview: materialsPreview,
			stageClass: "showcase-stage-plain",
			tabs: [
				{
					label: "TypeScript",
					lang: "ts",
					code: `import { uiStyles, uiTokens as t } from "@mapletechlabs/tessera/ui/style"

// Built-in glass material tokens:
// t.material.floating -> { kind: "glass", variant: "regular", fallback: t.color.overlay }
// t.material.elevated -> { kind: "glass", variant: "regular", fallback: t.color.surface }
h.box.style(uiStyles.toast).children(/* ... */)`,
				},
			],
		}),
	)

	return renderPage({
		path: "components/layout.html",
		title: "Layout & Surfaces",
		eyebrow: "Components Reference · Tessera UI Controls",
		description:
			"Cards, semantic Frame surfaces, responsive Stack containers, hairline Dividers, and frosted glass material overlays.",
		section: "components",
		toc,
		content: frameSection + stackSection + dividerSection + materialsSection,
	})
}
