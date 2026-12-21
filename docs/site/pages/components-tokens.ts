/**
 * Components Reference — Design Tokens & Themes (`components/tokens.html`).
 * Live searchable semantic color tokens, spacing scale, radius scale, shadows, motion & ui.createTheme.
 */
import { renderPage, type TocItem } from "../layout.ts"
import { brandPresets, cls, uiStyles, uiThemes, tokenData } from "../theme-data.ts"
import { apiTable, codeTabs, demoCard, inlineCode, section } from "../ui.ts"

const toc: TocItem[] = [
	{ id: "brand-themes", label: "Theme Studio (ui.createTheme)" },
	{ id: "colors", label: "Semantic Color Tokens" },
	{ id: "space-radius", label: "Spacing & Radius Scales" },
	{ id: "ds-scales", label: "Tessera UI Named Scales & Layouts" },
	{ id: "shadows-motion", label: "Shadows & Motion Tokens" },
]

export const buildComponentsTokens = (): string => {
	const brandCards = brandPresets
		.map(
			(p, i) => `<button type="button" data-ts="pressable" data-brand-btn="${p.theme ? p.theme.id : ""}" ${i === 0 ? 'data-selected=""' : ""} class="${cls(uiStyles.button({ variant: "chip", size: "regular" }))}">
		<span class="dot" style="background:${p.swatch}"></span>
		<span>${p.label}</span>
		<span style="opacity:0.65;font-size:11.5px">${p.radiusLabel} radius</span>
	</button>`,
		)
		.join("\n")

	const studioPreview = `<div data-ts="box" class="${cls(uiStyles.stack({ density: "cozy" }))}">
	<div class="row">${brandCards}</div>
	<div class="two-col">
		<div data-ts="box" data-ts-theme="${uiThemes.light.id}" class="${cls(uiStyles.card)}">
			<span data-ts="text" class="${cls(uiStyles.text({ role: "overline", tone: "muted" }))}">Light Resolution</span>
			<div class="row">
				<button type="button" data-ts="pressable" class="${cls(uiStyles.button({ variant: "primary", size: "small" }))}">Primary</button>
				<button type="button" data-ts="pressable" class="${cls(uiStyles.button({ variant: "secondary", size: "small" }))}">Secondary</button>
				<span data-ts="box" class="${cls(uiStyles.badge({ tone: "accent", pill: true }))}">Accent</span>
			</div>
		</div>
		<div data-ts="box" data-ts-theme="${uiThemes.dark.id}" class="${cls(uiStyles.card)}">
			<span data-ts="text" class="${cls(uiStyles.text({ role: "overline", tone: "muted" }))}">Dark Resolution</span>
			<div class="row">
				<button type="button" data-ts="pressable" class="${cls(uiStyles.button({ variant: "primary", size: "small" }))}">Primary</button>
				<button type="button" data-ts="pressable" class="${cls(uiStyles.button({ variant: "secondary", size: "small" }))}">Secondary</button>
				<span data-ts="box" class="${cls(uiStyles.badge({ tone: "accent", pill: true }))}">Accent</span>
			</div>
		</div>
	</div>
</div>`

	const brandSection = section(
		"brand-themes",
		"Theme Studio (ui.createTheme)",
		"<code class=\"ic\">ui.createTheme({ name, color, radius, space, colorScheme })</code> defines sparse delta themes that recompute derived tokens transitively across Web CSS, SwiftUI, and JSON v4.",
		demoCard({
			title: "Interactive Brand Theme Presets",
			subtitle: "Select any preset to swap --ts-color-* and --ts-radius-* across the entire docs site",
			badge: "ui.createTheme",
			preview: studioPreview,
			tabs: [
				{
					label: "TypeScript",
					lang: "ts",
					code: `import { alpha } from "@mapletechlabs/tessera/style"
import { ui } from "@mapletechlabs/tessera/ui/style"

export const roseTheme = ui.createTheme({
  name: "rose",
  color: {
    primary: "#E11D48",
    "primary-subtle": alpha("#E11D48", 0.15),
    "primary-subtle-fg": { light: "#BE123C", dark: "#FDA4AF" },
    "accent-fg": { light: "#BE123C", dark: "#FDA4AF" },
    ring: { light: "#E11D48", dark: "#FB7185" },
    "focus-ring": { light: "#E11D48", dark: "#FB7185" },
  },
  radius: { sm: 6, md: 9, lg: 12, xl: 18 },
})

// Optional colorScheme pins light or dark regardless of system appearance:
export const emeraldDark = ui.createTheme({
  name: "emerald-dark",
  colorScheme: "dark",
  color: { primary: "#059669" },
})`,
				},
			],
		}),
	)

	const colorNames = Object.keys(tokenData.color)
	const swatchesHtml = colorNames
		.map(
			(name) =>
				`<div class="swatch" data-token-name="${name}"><span class="chip" style="background:var(--ts-color-${name})"></span><code>${name}</code></div>`,
		)
		.join("\n")

	const colorsSection = section(
		"colors",
		`Semantic Color Tokens (${colorNames.length})`,
		"All color tokens resolve dynamically to CSS custom properties (<code class=\"ic\">--ts-color-&lt;name&gt;</code>) on Web and <code class=\"ic\">ThemedColor</code> sRGB pairs on SwiftUI. Filter live below:",
		`<div data-ts="box" class="${cls(uiStyles.stack({ density: "compact" }))}">
	<div class="row" style="justify-content:space-between">
		<input id="token-search" data-ts="input" class="${cls(uiStyles.input)}" style="max-width:320px;width:100%" placeholder="Filter color tokens (e.g. primary, danger, sidebar)…" aria-label="Filter semantic color tokens">
		<span id="token-match-count" data-ts="box" class="${cls(uiStyles.badge({ tone: "neutral", size: "small" }))}">${colorNames.length} tokens</span>
	</div>
	<div class="swatch-grid">${swatchesHtml}</div>
</div>`,
	)

	const spaceRows = Object.entries(tokenData.space)
		.sort(([, a], [, b]) => a - b)
		.map(([k, px]) => {
			const barW = Math.min(220, Math.max(2, px * 2))
			return [
				inlineCode(`t.space[${JSON.stringify(k)}]`),
				inlineCode(`${px}px`),
				`<div style="height:10px;width:${barW}px;border-radius:9999px;background:var(--ts-color-primary)"></div>`,
			]
		})

	const radiusChips = Object.entries(tokenData.radius)
		.map(
			([k, px]) => `<div data-ts="box" style="display:flex;flex-direction:column;align-items:center;gap:6px;padding:12px;border:1px solid var(--ts-color-border);border-radius:10px;background:var(--ts-color-surface)">
		<div style="width:48px;height:48px;border:2px solid var(--ts-color-primary);background:var(--ts-color-primary-subtle);border-radius:var(--ts-radius-${k})"></div>
		<code class="ic">${k}</code>
		<span data-ts="text" class="${cls(uiStyles.text({ role: "micro", tone: "muted" }))}">${px === 9999 ? "9999px" : `${px}px base`}</span>
	</div>`,
		)
		.join("\n")

	const spaceRadiusSection = section(
		"space-radius",
		"Spacing & Radius Scales",
		"Switch brand presets (tight / normal / round / full) to watch every live radius tile update proportionally, and toggle <strong>Dense</strong> to compress spacing tokens.",
		`<h3 class="doc-h3">Radius Tokens (Live Scaled)</h3>
<div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(110px,1fr));gap:10px;margin-bottom:24px">${radiusChips}</div>
<h3 class="doc-h3">Spacing Scale</h3>` + apiTable(["Token", "Base Value", "Visual"], spaceRows),
	)

	const shadowCards = Object.keys(tokenData.shadow)
		.map(
			(k) => `<div style="padding:18px;border-radius:12px;background:var(--ts-color-surface);border:1px solid var(--ts-color-border);box-shadow:var(--ts-shadow-${k})">
		<code class="ic">t.shadow.${k}</code>
	</div>`,
		)
		.join("")

	const shadowsMotionSection = section(
		"shadows-motion",
		"Shadows & Motion Tokens",
		"Themed elevation shadows adapt separately for Light and Dark schemes. Motion tokens pair keyframes with semantic durations and cubic-bezier easings, respecting <code class=\"ic\">reducedMotion: \"instant\"</code>.",
		`<div class="auto-grid" style="margin-bottom:18px">${shadowCards}</div>` +
			apiTable(
				["Category", "Available Tokens"],
				[
					[inlineCode("t.duration"), Object.entries(tokenData.duration).map(([k, v]) => `\`${k}\` (${v}ms)`).join(", ")],
					[inlineCode("t.easing"), Object.keys(tokenData.easing).map((k) => `\`${k}\``).join(", ")],
					[inlineCode("t.motion"), Object.keys(tokenData.motion).map((k) => `\`${k}\``).join(", ")],
					[inlineCode("t.material"), Object.keys(tokenData.material).map((k) => `\`${k}\``).join(", ")],
				],
			) +
			codeTabs([
				{
					label: "Using Tokens (TS)",
					lang: "ts",
					code: `import { style } from "@mapletechlabs/tessera/style"
import { uiTokens as t } from "@mapletechlabs/tessera/ui/style"

const elevatedCard = style({
  padding: t.space[4],
  radius: t.radius.xl,
  background: t.color.surface,
  shadow: t.shadow.md,
  transition: { property: ["colors", "transform"], duration: t.duration.fast, easing: t.easing.out },
})`,
				},
			]),
	)

	const dsScalesSection = section(
		"ds-scales",
		"Tessera UI Named Scales & Layouts",
		"Tessera UI's strict <code class=\"ic\">DesignSystem&lt;\"tessera-ui\"&gt;</code> exports named non-CSS-var scales plus reusable module-interned <code class=\"ic\">uiLayouts</code> for safe component positioning.",
		apiTable(
			["Handle", "Keys"],
			[
				[inlineCode("ui.size"), "`hairline (1)`, `progressTrack (6)`, `dot (8)`, `iconSm (16)`, `iconMd (20)`, `controlXs (24)`, `controlToolbar (28)`, `controlSm (32)`, `controlMd (36)`, `controlLg (44)`, `avatarLg (48)`, `avatarXl (64)`, `sidebar (260)`, `dialogMin (320)`, `dialogMax (520)`, `contentMax (720)`, `shellMax (1080)`"],
				[inlineCode("ui.opacity"), "`disabled (0.5)`, `muted (0.8)`, `hover (0.92)`, `full (1)`"],
				[inlineCode("ui.scale"), "`press (0.98)`, `normal (1)`"],
				[inlineCode("ui.zIndex"), "`base (0)`, `sticky (10)`, `overlay (20)`, `modal (30)`, `toast (40)`"],
				[inlineCode("ui.focusRing"), "`default (2px / 2px offset)`, `tight (2px / 1px offset)`"],
				[inlineCode("uiLayouts"), "`fullWidth`, `grow`, `growFill`, `shrink0`, `minW0`, `alignStart`, `alignCenter`, `alignEnd`"],
			],
		),
	)

	return renderPage({
		path: "components/tokens.html",
		title: "Themes & Design Tokens",
		eyebrow: "Themes · Foundations",
		description:
			"Inspect and search Tessera UI's semantic color tokens, spacing and radius scales, strict DesignSystem named scales, elevation shadows, and live ui.createTheme presets.",
		section: "components",
		toc,
		content: brandSection + colorsSection + spaceRadiusSection + dsScalesSection + shadowsMotionSection,
	})
}
