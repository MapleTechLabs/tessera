/**
 * Main Docs — Strict Design Systems (`design-system.html`).
 * Documents PR #16's `createDesignSystem`, `bindDesignSystem`, named scales,
 * layout-only overrides (`ds.layout`), and `WebHost.layer({ designSystem })` runtime auditing.
 */
import { renderPage, type TocItem } from "../layout.ts"
import { cls, kitStyles } from "../theme-data.ts"
import { apiTable, callout, codeTabs, compareCards, demoCard, inlineCode, section, steps } from "../ui.ts"

const toc: TocItem[] = [
	{ id: "why-closed", label: "Closed Token Domain" },
	{ id: "create", label: "createDesignSystem & bindDesignSystem" },
	{ id: "ds-api", label: "DesignSystem API Surface" },
	{ id: "scales", label: "Named Scales (Zero Magic Numbers)" },
	{ id: "layout-overrides", label: "Layout-Only Overrides (ds.layout)" },
	{ id: "runtime-audit", label: "Runtime Auditing in WebHost" },
]

export const buildDocsDesignSystem = (): string => {
	const whySection = section(
		"why-closed",
		"Closed Token Domain",
		"While <code class=\"ic\">style()</code> and <code class=\"ic\">createStyles()</code> accept arbitrary literals for rapid prototyping, <code class=\"ic\">createDesignSystem(tokens, config)</code> locks every style, variant, theme, and component to one nominal <code class=\"ic\">Brand</code> — enforced both at <strong>TypeScript compile time</strong> and at <strong>runtime</strong> via <code class=\"ic\">StyleContractError</code>.",
		compareCards({
			goodTitle: "Allowed in kit.style(...) / kit.layout(...)",
			goodCode: `const t = kit.tokens

const card = kit.style({
  layout: "column",
  gap: t.space[3],
  padding: t.space[4],
  background: t.color.card,
  color: t.color.fg,
  radius: t.radius.xl,
  shadow: t.shadow.xs,
  press: { scale: kit.scale.press },
  focusVisible: { focusRing: kit.focusRing.default },
})

// Layout-only placement safe for component props:
const full = kit.layout({
  width: "full",
  marginTop: t.space[2],
})`,
			badTitle: "Rejected at compile-time & runtime (StyleContractError)",
			badCode: `// ✗ Raw hex/oklch colors or inline light/dark
kit.style({ background: "#ff0000" })
kit.style({ dark: { background: t.color.bg } })

// ✗ Magic px numbers for spacing, radii, or font sizes
kit.style({ padding: 13, radius: 9, fontSize: 15 })

// ✗ Raw opacity, shadows, or host.web escape hatches
kit.style({ opacity: 0.42, host: { web: { color: "red" } } })

// ✗ Foreign tokens from another TokenSystem
kit.style({ background: otherTokens.color.bg })

// ✗ Repainting visual tokens inside ds.layout()
kit.layout({ background: t.color.primary })`,
		}),
	)

	const createSection = section(
		"create",
		"createDesignSystem & bindDesignSystem",
		"Pair <code class=\"ic\">createDesignSystem(tokens, { name, scales })</code> with <code class=\"ic\">bindDesignSystem(ds)</code> to export one branded design system handle (just like <code class=\"ic\">kit</code> in <code class=\"ic\">@mapletechlabs/tessera/kit/style</code>).",
		steps([
			{
				title: "Define your closed design system & named scales",
				body: codeTabs([
					{
						label: "design-system.ts",
						lang: "ts",
						code: `import { bindDesignSystem } from "@mapletechlabs/tessera"
import { createDesignSystem } from "@mapletechlabs/tessera/style"
import { kitTokens } from "@mapletechlabs/tessera/kit/style"

const ds = createDesignSystem(kitTokens, {
  name: "tessera-kit",
  scales: {
    size: { controlSm: 32, controlMd: 36, controlLg: 44, contentMax: 720 },
    opacity: { disabled: 0.5, muted: 0.8, hover: 0.92, full: 1 },
    scale: { press: 0.98, normal: 1 },
    zIndex: { base: 0, sticky: 10, overlay: 20, modal: 30, toast: 40 },
    focusRing: {
      default: { color: kitTokens.color.ring, width: 2, offset: 2 },
      tight: { color: kitTokens.color.ring, width: 2, offset: 1 },
    },
  },
})

// Combines token/style/theme APIs with branded screen(), component(), and compose()
export const kit = Object.freeze({
  ...ds,
  ...bindDesignSystem(ds),
})`,
					},
				]),
			},
			{
				title: "Author strict styles, variants & geometry-only dynamics",
				body: codeTabs([
					{
						label: "styles.ts",
						lang: "ts",
						code: `const t = kit.tokens

export const styles = kit.createStyles({
  progressTrack: {
    width: "full",
    height: kit.size.progressTrack,
    radius: t.radius.full,
    background: t.color.muted,
    overflow: "clip",
  },
  // Static base stays closed to tokens; dynamic callback only emits geometry!
  progressFill: kit.dynamic(
    { height: "full", radius: t.radius.full, background: t.color.primary },
    (pct: number) => ({ width: \`\${Math.max(0, Math.min(100, pct))}%\` }),
  ),
})`,
					},
				]),
			},
		]),
	)

	const apiSection = section(
		"ds-api",
		"DesignSystem API Surface",
		"Every method returned by <code class=\"ic\">createDesignSystem(tokens, config)</code> and <code class=\"ic\">bindDesignSystem(ds)</code> carries the nominal <code class=\"ic\">Brand</code> type parameter.",
		apiTable(
			["Method / Property", "Signature", "Purpose"],
			[
				[inlineCode("ds.tokens"), "`BrandedTokenSystem<Brand, S>`", "Branded token refs (`color`, `space`, `radius`, `text`, `shadow`, `material`, `duration`, `easing`, `weight`, `motion`)."],
				[inlineCode("ds.style(def)"), "`StrictStyleDef => BrandedStyle<Brand>`", "Token-closed style constructor; rejects raw literals & foreign tokens at compile + runtime."],
				[inlineCode("ds.variants(def)"), "`StrictVariantsDef => (props?) => BrandedStyle<Brand>`", "Token-closed Tamagui-style variants & `compoundVariants`."],
				[inlineCode("new MeasuredLength(n)"), "Finite non-negative number", "Use for dynamic width or height from content dimensions, chart data or a resize gesture. Fixed sizes still require tokens or named scales."],
				[inlineCode("ds.dynamic(base, fn)"), "`(StrictStyleDef, (...args) => GeometryOnly) => (...args) => BrandedStyle<Brand>`", "Closed static base paired with geometry-only dynamic callback (e.g. `width`, `translateX`)."],
				[inlineCode("ds.createStyles(map)"), "Co-located strict stylesheet", "Validates every entry belongs to `ds`."],
				[inlineCode("ds.layout(def)"), "`LayoutDeclarations => LayoutStyle<Brand>`", "Layout-only overrides (`width`, `height`, `grow`, `shrink`, `margin*`, `alignSelf`, `pin`, `zIndex`). Forbids paint/typography."],
				[inlineCode("ds.composeStyles / composeLayout"), "Left-to-right branded merge", "Throws `StyleContractError` if any input is unbranded or foreign."],
				[inlineCode("ds.createTheme(overrides)"), "`BrandedTheme<Brand, S>`", "Creates a branded sparse delta theme."],
				[inlineCode("ds.validateStyle / assertStyle"), "`Style => StyleIssue[]` / `void`", "Runtime audit returning issues or throwing `StyleContractError`."],
				[inlineCode("ds.isStyle / isLayoutStyle / isTheme"), "Type guards", "Runtime brand membership checks."],
				[inlineCode("ds.screen / ds.compose"), "Bound `strictPrimitives` builders", "Strips raw px props (`box.padding/gap/width/height`, `text.size`, `image.width/height`)."],
				[inlineCode("ds.component(opts)"), "`{ props, events?, styleSlot?: \"layout\"|\"full\"|\"none\", children?: \"elements\"|\"text\"|\"none\", view }`", "Defaults to `styleSlot: \"layout\"` so callers cannot repaint component internals."],
				[inlineCode("ds.mount(screen, props, container)"), "Type-safe `Renderer.mount`", "Compile-time rejects screens not created with `ds.screen(...)`."],
			],
		),
	)

	const scalesSection = section(
		"scales",
		"Named Scales (Zero Magic Numbers)",
		"Non-CSS-variable properties like control heights, press scales, disabled opacity, z-index layers, and focus rings are declared once under <code class=\"ic\">scales</code> and referenced as strongly-typed <code class=\"ic\">ScaleRef</code> values — with zero wire-format changes.",
		apiTable(
			["Scale Category", "Tessera Kit Examples", "Eliminates"],
			[
				[inlineCode("ds.size.*"), "`controlXs (24)`, `controlSm (32)`, `controlMd (36)`, `controlLg (44)`, `dialogMax (520)`", "Arbitrary `width` / `height` / `maxWidth` px literals"],
				[inlineCode("ds.opacity.*"), "`disabled (0.5)`, `muted (0.8)`, `hover (0.92)`, `full (1)`", "Ad-hoc `opacity: 0.42` magic floats"],
				[inlineCode("ds.scale.*"), "`press (0.98)`, `normal (1)`", "Inconsistent press/hover transform scales"],
				[inlineCode("ds.zIndex.*"), "`base (0)`, `sticky (10)`, `overlay (20)`, `modal (30)`, `toast (40)`", "`zIndex: 9999` layering conflicts"],
				[inlineCode("ds.focusRing.*"), "`default (2px / 2px offset)`, `tight (2px / 1px offset)`", "Mismatched focus ring widths & colors"],
			],
		),
	)

	const layoutPreview = `<div data-ts="box" class="${cls(kitStyles.card)}" style="max-width:440px;width:100%">
	<div class="row" style="justify-content:space-between">
		<span data-ts="text" class="${cls(kitStyles.text({ role: "label", weight: "semibold" }))}">Strict Component Placement</span>
		<span class="mono-pill">LayoutStyle&lt;"tessera-kit"&gt;</span>
	</div>
	<span data-ts="text" class="${cls(kitStyles.text({ role: "xs", tone: "muted" }))}">Callers can stretch or position a strict component with <code class="ic">kitLayouts.fullWidth</code> without ever overriding its brand colors or radius.</span>
	<button type="button" data-ts="pressable" class="${cls(kitStyles.button({ variant: "default", size: "default" }))}" style="width:100%">Continue with kitLayouts.fullWidth</button>
</div>`

	const layoutSection = section(
		"layout-overrides",
		"Layout-Only Overrides (ds.layout)",
		"Components built with <code class=\"ic\">kit.component(...)</code> accept <code class=\"ic\">LayoutStyle&lt;Brand&gt;</code> in their <code class=\"ic\">style</code> prop — letting callers control width, flex growth, margins, alignment, and z-index while making it impossible to repaint the component's visual identity.",
		demoCard({
			title: "Layout-Safe Component Overrides",
			subtitle: "Use reusable module-interned presets from kitLayouts or compose with kit.layout(...)",
			badge: "ds.layout(...)",
			centered: true,
			preview: layoutPreview,
			tabs: [
				{
					label: "TypeScript",
					lang: "ts",
					code: `import { kit, kitLayouts, kitStyles } from "@mapletechlabs/tessera/kit/style"
import { Schema } from "effect"

const PrimaryButton = kit.component({
  props: { label: Schema.String },
  events: { press: Schema.Void },
  view: (h, props, emit) =>
    h.pressable
      .style(kitStyles.button({ variant: "default" }))
      .on("press", emit.press)
      .children(h.text(props.label)),
})

// ✓ Allowed: positioning & sizing via kitLayouts or kit.layout(...)
PrimaryButton(
  { label: "Continue", style: kitLayouts.fullWidth },
  { press: () => Msg.Continue() },
)

// ✗ Compile-time & runtime error: visual styles cannot be passed as component overrides
PrimaryButton(
  { label: "Continue", style: kit.style({ background: kit.tokens.color.destructive }) },
  { press: () => Msg.Continue() },
)`,
				},
			],
		}),
	)

	const auditSection = section(
		"runtime-audit",
		"Runtime Auditing in WebHost",
		"Pass <code class=\"ic\">{ designSystem: kit }</code> to <code class=\"ic\">WebHost.layer(...)</code> to verify every mounted style and theme at runtime — catching any <code class=\"ic\">as any</code> bypasses in tests or development.",
		codeTabs([
			{
				label: "WebHost Auditing",
				lang: "ts",
				code: `import { Renderer } from "@effect/ui"
import { WebHost } from "@mapletechlabs/tessera/web/host"
import { kit } from "@mapletechlabs/tessera/kit/style"
import { Effect } from "effect"

const app = Renderer.mount(MyScreen, {}, document.body).pipe(
  Effect.provide(WebHost.layer({ designSystem: kit })),
  Effect.andThen(Effect.never),
  Effect.scoped,
  Effect.runFork,
)

// Also inspect or assert styles directly in unit tests:
kit.validateStyle(myStyle) // -> readonly StyleIssue[]
kit.assertStyle(myStyle)   // -> throws StyleContractError on violation`,
			},
		]) +
			callout(
				"info",
				"Zero runtime cost when not enabled",
				`If you omit <code class="ic">designSystem</code> from <code class="ic">WebHost.layer()</code>, unrestricted styles continue to work normally. Enable <code class="ic">{ designSystem: kit }</code> in tests and dev builds to guarantee 100% token hygiene across your entire app.`,
			),
	)

	return renderPage({
		path: "design-system.html",
		title: "Design Systems",
		eyebrow: "Docs · Getting Started",
		description:
			"Enforce a strict, token-closed design system with createDesignSystem, named scales, layout-only component overrides, and runtime WebHost auditing.",
		toc,
		content: whySection + createSection + apiSection + scalesSection + layoutSection + auditSection,
	})
}
