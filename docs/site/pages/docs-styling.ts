/**
 * Main Docs — Styling Guide (`styling.html`).
 */
import { renderPage, type TocItem } from "../layout.ts"
import { cls, dynAttrs, uiStyles, uiThemes } from "../theme-data.ts"
import { apiTable, callout, codeTabs, demoCard, inlineCode, section } from "../ui.ts"

const toc: TocItem[] = [
	{ id: "tokens", label: "defineTokens + .extend()" },
	{ id: "themes", label: "createTheme & Scoped Sub-Themes" },
	{ id: "authoring", label: "style, variants, dynamic & createStyles" },
	{ id: "attaching", label: "Attaching .style(), .theme() & .group()" },
	{ id: "cascade", label: "12-Bucket Deterministic Precedence" },
	{ id: "materials", label: "Frosted Glass Materials" },
]

export const buildDocsStyling = (): string => {
	const tokensSection = section(
		"tokens",
		"defineTokens + .extend()",
		"Define raw scales once in <code class=\"ic\">defineTokens(...)</code>, then derive light/dark semantic colors, Oklab mixes, alpha washes, shadows, and glass materials via chained <code class=\"ic\">.extend((t, p) => ...)</code>. Palette keys stay private to <code class=\"ic\">.extend()</code>; views only reference semantic <code class=\"ic\">TokenRef</code>s.",
		codeTabs([
			{
				label: "tokens.ts",
				lang: "ts",
				code: `import { alpha, defineTokens, mix } from "@mapletechlabs/tessera/style"

export const tokens = defineTokens({
  palette: {
    white: "#ffffff",
    zinc950: "oklch(14.1% 0.005 285.823)",
    brand600: "#6938ef",
    ink1: "oklch(0.185 0 0)",
    ink2: "oklch(0.212 0 0)",
  },
  space: { 0: 0, 1: 4, 2: 8, 3: 12, 4: 16 },
  radius: { sm: 4, lg: 8, xl: 12, full: 9999 },
  duration: { fast: 150, normal: 200 },
  easing: { out: [0.23, 1, 0.32, 1] },
  weight: { regular: 400, strong: 500, semibold: 600 },
  text: {
    body: {
      compact: { size: 16, lineHeight: 24 },
      regular: { size: 14, lineHeight: 20 },
    },
    label: { size: 14, lineHeight: 20 },
  },
})
  .extend((_, p) => ({
    color: {
      bg: { light: p.white, dark: p.ink1 },
      surface: { light: p.white, dark: p.ink2 },
      fg: { light: p.zinc950, dark: "#fafafa" },
      primary: p.brand600,
    },
  }))
  .extend((t) => ({
    color: {
      // Perceptual Oklab mixing & alpha expressions recompute transitively in themes
      "fg-muted": mix(t.color.fg, t.color.bg, 0.44),
      "primary-subtle": alpha(t.color.primary, 0.15),
    },
    material: {
      floating: { kind: "glass", variant: "regular", fallback: t.color.surface },
    },
  }))`,
			},
		]) +
			apiTable(
				["Helper", "Purpose", "Example"],
				[
					[inlineCode("alpha(color, 0.15)"), "Applies translucent alpha in sRGB across CSS & SwiftUI", inlineCode("alpha(t.color.fg, 0.09)")],
					[inlineCode("mix(a, b, t, space?)"), "Blends two colors in Oklab (default) or sRGB", inlineCode("mix(t.color.fg, t.color.bg, 0.28)")],
					[inlineCode("offset(space, px)"), "Adds/subtracts logical px from a space token", inlineCode("offset(t.space[2], -1)")],
					[inlineCode("neg(space)"), "Negates a space token for negative margins/offsets", inlineCode("neg(t.space[2])")],
				],
			),
	)

	const scopedThemesPreview = `<div class="two-col">
	<div data-ts="box" data-ts-theme="${uiThemes.light.id}" class="${cls(uiStyles.card)}">
		<span data-ts="text" class="${cls(uiStyles.text({ role: "overline", tone: "muted" }))}">Pinned Light Subtree</span>
		<span data-ts="text" class="${cls(uiStyles.text({ role: "body" }))}">Always resolves light surface tokens — even when the page is in Dark mode.</span>
		<div class="row">
			<button type="button" data-ts="pressable" class="${cls(uiStyles.button({ variant: "primary", size: "small" }))}">Deploy</button>
			<button type="button" data-ts="pressable" class="${cls(uiStyles.button({ variant: "outline", size: "small" }))}">Inspect</button>
		</div>
	</div>
	<div data-ts="box" data-ts-theme="${uiThemes.dark.id}" class="${cls(uiStyles.card)}">
		<span data-ts="text" class="${cls(uiStyles.text({ role: "overline", tone: "muted" }))}">Pinned Dark Subtree</span>
		<span data-ts="text" class="${cls(uiStyles.text({ role: "body" }))}">Always resolves dark surface tokens — even when the page is in Light mode.</span>
		<div class="row">
			<button type="button" data-ts="pressable" class="${cls(uiStyles.button({ variant: "primary", size: "small" }))}">Deploy</button>
			<button type="button" data-ts="pressable" class="${cls(uiStyles.button({ variant: "outline", size: "small" }))}">Inspect</button>
		</div>
	</div>
</div>`

	const themesSection = section(
		"themes",
		"createTheme & Scoped Sub-Themes",
		"<code class=\"ic\">createTheme(base, overrides)</code> creates sparse delta themes that can be nested freely on any subtree via <code class=\"ic\">.theme(...)</code>. Derived tokens (such as <code class=\"ic\">primary-subtle</code> or glass <code class=\"ic\">material</code> fallbacks) recompute transitively with zero boilerplate.",
		demoCard({
			title: "Scoped Sub-Theme Isolation",
			subtitle: "Pinning uiThemes.light and uiThemes.dark side-by-side; flip the global Dark/Light button above to see them hold steady",
			badge: ".theme(...)",
			preview: scopedThemesPreview,
			tabs: [
				{
					label: "TypeScript",
					lang: "ts",
					code: `import { alpha, createTheme } from "@mapletechlabs/tessera/style"
import { ui, uiStyles, uiThemes, uiTokens } from "@mapletechlabs/tessera/ui/style"

// Sparse delta theme: only overridden keys emit CSS vars or WireTheme entries
const dense = createTheme(uiTokens, {
  name: "dense",
  space: { 1: 3, 2: 5, 3: 8, 4: 12 },
  duration: { fast: 75, normal: 120 },
})

// Brand delta theme created through the strict DesignSystem handle
const rose = ui.createTheme({
  name: "rose",
  color: {
    primary: "#E11D48",
    "primary-subtle": alpha("#E11D48", 0.15),
    "primary-subtle-fg": { light: "#BE123C", dark: "#FDA4AF" },
    ring: { light: "#E11D48", dark: "#FB7185" },
  },
  radius: { sm: 6, md: 9, lg: 12, xl: 18 },
})

// Scope any subtree — nested themes inherit outer overrides before falling back to root
h.box.theme(rose).children(
  h.box.theme(uiThemes.light).style(uiStyles.card).children(/* always light */),
  h.box.theme(uiThemes.dark).style(uiStyles.card).children(/* always dark */),
  h.box.theme(dense).style(uiStyles.card).children(/* tighter spacing & motion */),
)`,
				},
			],
		}),
	)

	const authoringPreview = `<div data-ts="box" class="${cls(uiStyles.stack({ density: "cozy" }))}" style="max-width:480px">
	<div class="row">
		<button type="button" data-ts="pressable" class="${cls(uiStyles.button({ variant: "primary", size: "small" }))}">Primary</button>
		<button type="button" data-ts="pressable" class="${cls(uiStyles.button({ variant: "outline", size: "small" }))}">Outline</button>
		<button type="button" data-ts="pressable" class="${cls(uiStyles.button({ variant: "danger", size: "small" }))}">Danger</button>
		<button type="button" data-ts="pressable" disabled class="${cls(uiStyles.button({ variant: "primary", size: "small" }))}">Disabled</button>
	</div>
	<div data-ts="box" class="${cls(uiStyles.stack({ density: "snug" }))}">
		<div class="row" style="justify-content:space-between">
			<span data-ts="text" class="${cls(uiStyles.text({ role: "label" }))}">Dynamic width (<span id="style-prog-lbl">64%</span>)</span>
			<input type="range" min="0" max="100" value="64" data-progress-slider="" data-progress-fill="style-prog-fill" data-progress-label="style-prog-lbl" aria-label="Dynamic progress percentage">
		</div>
		<div data-ts="box" class="${cls(uiStyles.progressTrack)}">
			<div id="style-prog-fill" data-ts="box" ${dynAttrs(uiStyles.progressFill(64))}></div>
		</div>
	</div>
</div>`

	const authoringSection = section(
		"authoring",
		"style, variants, dynamic & createStyles",
		"Five clean primitives cover every styling need with zero global registry and WeakMap-interned composition.",
		apiTable(
			["API", "Returns", "Behavior"],
			[
				[inlineCode("style(def)"), inlineCode("Style"), "Always returns a frozen, normalized style value. It is worked out on first use; in development also as it is defined, so a mistake shows where it was made."],
				[inlineCode("variants(def)"), inlineCode("(props?) => Style"), "Memoized callable supporting `base`, `variants`, `defaultVariants`, `compoundVariants`, and `VariantProps<typeof fn>`."],
				[inlineCode("dynamic(fn)"), inlineCode("(...args) => Style"), "Runtime-computed values applied via inline CSS vars (`--ts-dyn-*`, zero CSS rule leaks) on Web and directly on SwiftUI."],
				[inlineCode("createStyles(map)"), "Co-located sheet", "Groups plain style objects, `variants(...)`, and `dynamic(...)` in one object."],
				[inlineCode("composeStyles(...xs)"), inlineCode("Style"), "Left-to-right merge (ignoring falsy entries), interned via WeakMap trie for `===` referential stability."],
			],
		) +
			demoCard({
				title: "Co-located Variants + Dynamic Progress",
				subtitle: "Drag the slider to update the dynamic CSS variable in real time without emitting new stylesheet rules",
				badge: "createStyles",
				preview: authoringPreview,
				tabs: [
					{
						label: "TypeScript",
						lang: "ts",
						code: `import { composeStyles, createStyles, dynamic, style, variants, type VariantProps } from "@mapletechlabs/tessera/style"
import { uiTokens as t } from "@mapletechlabs/tessera/ui/style"

const s = createStyles({
  button: variants({
    base: {
      layout: "inline-row",
      align: "center",
      gap: t.space[2],
      paddingX: t.space[3],
      radius: t.radius.lg,
      transition: { property: ["colors", "transform"], duration: t.duration.fast, easing: t.easing.out },
      press: { scale: 0.98 },
      disabled: { opacity: 0.5 },
    },
    variants: {
      variant: {
        primary: { background: t.color.primary, color: t.color["primary-fg"], hover: { background: t.color["primary-hover"] } },
        outline: { background: "transparent", color: t.color.fg, borderWidth: "hairline", borderColor: t.color.border },
        danger: { background: t.color.danger, color: t.color["danger-fg"] },
      },
      size: {
        small: { height: 32, text: t.text.label },
        regular: { height: 36, text: t.text.label },
      },
    },
    defaultVariants: { variant: "primary", size: "regular" },
  }),
  progressFill: dynamic((pct: number) => ({
    width: \`\${Math.max(0, Math.min(100, pct))}%\`,
    height: "full",
    radius: t.radius.full,
    background: t.color.primary,
  })),
})

type ButtonVariants = VariantProps<typeof s.button>
const custom = composeStyles(s.button({ variant: "primary" }), style({ radius: t.radius.full }))`,
					},
				],
			}),
	)

	const groupPreview = `<div data-ts="box" data-choice-group="" class="${cls(uiStyles.stack({ density: "compact" }))}" style="max-width:460px">
	<button type="button" data-ts="pressable" data-ts-group="option" data-choice-option="a" data-selected="" class="${cls(uiStyles.choiceOption)}" style="width:100%;text-align:left">
		<span data-ts="box" class="${cls(uiStyles.choiceMark)}"></span>
		<span data-ts="box" class="${cls(uiStyles.stack({ density: "none" }))}">
			<span data-ts="text" class="${cls(uiStyles.text({ role: "label", strong: true }))}">Named group("option")</span>
			<span data-ts="text" class="${cls(uiStyles.text({ role: "caption", tone: "muted" }))}">Hover or click — parent state drives the child radio dot automatically.</span>
		</span>
	</button>
	<button type="button" data-ts="pressable" data-ts-group="option" data-choice-option="b" class="${cls(uiStyles.choiceOption)}" style="width:100%;text-align:left">
		<span data-ts="box" class="${cls(uiStyles.choiceMark)}"></span>
		<span data-ts="box" class="${cls(uiStyles.stack({ density: "none" }))}">
			<span data-ts="text" class="${cls(uiStyles.text({ role: "label", strong: true }))}">Zero extra JS state</span>
			<span data-ts="text" class="${cls(uiStyles.text({ role: "caption", tone: "muted" }))}">CSS descendant selectors on Web; @Environment(\\.tesseraGroups) on SwiftUI.</span>
		</span>
	</button>
</div>`

	const attachingSection = section(
		"attaching",
		"Attaching .style(), .theme() & .group()",
		"Every primitive builder accepts <code class=\"ic\">.style(...)</code> (with conditional falsy entries ignored), <code class=\"ic\">.theme(...)</code>, and <code class=\"ic\">.group(name?)</code>. Any <code class=\"ic\">component(...)</code> automatically forwards caller-supplied <code class=\"ic\">style</code>, <code class=\"ic\">theme</code>, and <code class=\"ic\">group</code> props onto its root element.",
		demoCard({
			title: "Parent-to-Child Group State Propagation",
			subtitle: "Click or hover either card to watch the child choiceMark respond via groups.option",
			badge: '.group("option")',
			preview: groupPreview,
			tabs: [
				{
					label: "TypeScript",
					lang: "ts",
					code: `const choiceStyles = createStyles({
  option: {
    layout: "row",
    align: "center",
    gap: t.space[2],
    paddingX: t.space[3],
    paddingY: t.space[2],
    radius: t.radius.md,
    hover: { background: t.color.wash },
    selected: { background: t.color["primary-subtle"] },
  },
  mark: {
    size: 16,
    radius: t.radius.full,
    borderWidth: "hairline",
    borderColor: t.color.border,
    groups: {
      option: {
        hover: { background: t.color["control-hover-fill"] },
        selected: { background: t.color.primary, borderColor: t.color.primary },
      },
    },
  },
})

// Mark the interactive parent with .group("option")
h.pressable
  .group("option")
  .selected(isSelected)
  .style(choiceStyles.option, props.style)
  .children(
    h.box.style(choiceStyles.mark),
    h.text("Named group option"),
  )`,
				},
			],
		}),
	)

	const cascadeSection = section(
		"cascade",
		"12-Bucket Deterministic Precedence",
		"Both runtime <code class=\"ic\">WebHost.layer()</code> and static <code class=\"ic\">@mapletechlabs/tessera/css</code> emit rules into 12 fixed, ordered cascade buckets. SwiftUI and Rune resolve the exact same tier order — so declaration order in your app never causes flaky specificity wars.",
		apiTable(
			["Bucket", "CSS Layer", "Tier / Scope", "What Lives Here"],
			[
				["0", inlineCode("ts.reset"), "Host defaults", "Box/pressable baseline, non-inheritance var resets, `@supports` glass toggle"],
				["1", inlineCode("ts.tokens"), "Variables", "`:root`, `.dark`, `@media regular`, `[data-ts-theme]`, `@keyframes`, reduced motion"],
				["2", inlineCode("ts.base"), "Tier 0", "Static base declarations (shorthands already expanded to canonical longhands)"],
				["3", inlineCode("ts.dynamic"), "Post-base", "Dynamic inline CSS-variable atoms (beats static base, beaten by tiers 1..8)"],
				["4", inlineCode("ts.env"), "Tier 1", "`compact`, `regular`, `light`, `dark`, `reducedMotion` (plus cross-nested blocks)"],
				["5", inlineCode("ts.group"), "Tier 2", "`groupHover`, `groupPress`, `groupFocusWithin`, `groupSelected`, `groups[name].*`"],
				["6", inlineCode("ts.hover"), "Tier 3", "`hover` (wrapped in `@media (hover: hover)` on Web + disabled inert guard)"],
				["7", inlineCode("ts.focus"), "Tier 4", "`focus`, `focusWithin`, `focusVisible`"],
				["8", inlineCode("ts.press"), "Tier 5", "`press` (`:active` on Web, `configuration.isPressed` on SwiftUI)"],
				["9", inlineCode("ts.selected"), "Tier 6", "`selected` (`[data-selected]`, `[aria-pressed=\"true\"]`, `[aria-selected=\"true\"]`)"],
				["10", inlineCode("ts.selectedInteraction"), "Tier 7", "Nested interactions inside `selected` (`selected.hover`, `selected.press`, etc.)"],
				["11", inlineCode("ts.disabled"), "Tier 8", "`disabled` (`:disabled`, `[aria-disabled=\"true\"]`, `[data-disabled]`) — always wins & suppresses interactions"],
			],
		) +
			callout(
				"accent",
				"Shorthand expansion & explicit null clearing",
				`Inside one object, specific edges (<code class="ic">paddingStart</code>) beat axes (<code class="ic">paddingX</code>), which beat all-edge (<code class="ic">padding</code>). Across composed styles, shorthands expand to canonical longhands first so a later <code class="ic">paddingX</code> cleanly overrides an earlier <code class="ic">paddingStart</code>. Pass <code class="ic">null</code> to explicitly clear an inherited property (e.g. <code class="ic">material: null</code> reveals the cascaded solid <code class="ic">background</code>).`,
			),
	)

	const glassPreview = `<div class="glass-stage">
	<div data-ts="box" class="${cls(uiStyles.menuPanel)}" style="width:270px">
		<span data-ts="text" class="${cls(uiStyles.text({ role: "overline", tone: "muted" }))}" style="padding:4px 10px">t.material.floating</span>
		<button type="button" data-ts="pressable" class="${cls(uiStyles.listItem({ dense: true }))}">
			<span>Pin to sidebar</span><span data-ts="text" class="${cls(uiStyles.text({ role: "kbd", tone: "muted" }))}">⌘P</span>
		</button>
		<button type="button" data-ts="pressable" data-selected="" class="${cls(uiStyles.listItem({ dense: true }))}">
			<span>Mark as unread</span><span data-ts="text" class="${cls(uiStyles.text({ role: "kbd", tone: "muted" }))}">⌘U</span>
		</button>
		<div data-ts="box" class="${cls(uiStyles.divider)}"></div>
		<button type="button" data-ts="pressable" class="${cls(uiStyles.listItem({ dense: true, destructive: true }))}">
			<span>Archive channel</span><span data-ts="text" class="${cls(uiStyles.text({ role: "kbd", tone: "danger" }))}">⌫</span>
		</button>
	</div>
</div>`

	const materialsSection = section(
		"materials",
		"Frosted Glass Materials",
		"Materials declare translucent backdrop paint (<code class=\"ic\">regular</code>, <code class=\"ic\">clear</code>, or <code class=\"ic\">tinted</code>) paired with a required opaque <code class=\"ic\">fallback</code> token for Reduce Transparency and Forced Colors.",
		demoCard({
			title: "Live Translucent Floating Material",
			subtitle: "Uses uiStyles.menuPanel with t.material.floating — adapts automatically to Light/Dark & brand themes",
			badge: "material: glass",
			preview: glassPreview,
			stageClass: "showcase-stage-plain",
			tabs: [
				{
					label: "TypeScript",
					lang: "ts",
					code: `import { createStyles, createTheme } from "@mapletechlabs/tessera/style"
import { uiTokens as t } from "@mapletechlabs/tessera/ui/style"

const overlays = createStyles({
  menuPanel: {
    layout: "column",
    gap: t.space["0.5"],
    padding: t.space["1.5"],
    material: t.material.floating,
    radius: t.radius.xl,
    borderWidth: "hairline",
    borderColor: t.color["overlay-border"],
    shadow: t.shadow.md,
  },
  // Clear material on a composed override to fall back to solid background:
  solidPanel: { material: null, background: t.color.overlay },
})

const clearGlass = createTheme(t, {
  name: "clearGlass",
  material: {
    floating: { kind: "glass", variant: "clear", fallback: t.color.surface },
  },
})`,
				},
				{
					label: "Host Contract",
					lang: "swift",
					code: `// SwiftUI (Sources/Tessera & @mapletechlabs/tessera/swift):
// Renders .regularMaterial / .ultraThinMaterial / tinted glass with automatic
// Reduce Transparency fallback to the themed fallback Color.
let mat = TesseraUiTokens.material("floating", theme: .dense)
// mat?.variant == .regular
// mat?.fallback == ThemedColor(light: ..., dark: ...)`,
				},
			],
		}),
	)

	return renderPage({
		path: "styling.html",
		title: "Styling Guide",
		eyebrow: "Main Docs · Core Guides",
		description:
			"Author typed tokens, sparse delta themes, Tamagui-style variants, dynamic runtime styles, group states, and frosted glass materials with deterministic 12-bucket precedence across Web and SwiftUI.",
		section: "docs",
		toc,
		content:
			tokensSection +
			themesSection +
			authoringSection +
			attachingSection +
			cascadeSection +
			materialsSection,
	})
}
