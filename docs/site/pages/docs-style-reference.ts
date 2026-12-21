/**
 * Main Docs — Exhaustive Style Properties, Conditions & Engine API Reference (`style-reference.html`).
 * Tailwind-style complete property tables covering every key in `StyleDeclarations`,
 * state/environment/group nesting, color/length/motion expressions, `StyleEngine`, and error classes.
 */
import { renderPage, type TocItem } from "../layout.ts"
import { apiTable, callout, codeTabs, inlineCode, section } from "../ui.ts"

const toc: TocItem[] = [
	{ id: "layout-sizing", label: "Layout & Sizing" },
	{ id: "spacing-overflow", label: "Spacing, Overflow & Pin" },
	{ id: "paint-borders", label: "Paint, Borders, Radii & Effects" },
	{ id: "typography-transforms", label: "Typography & Transforms" },
	{ id: "inputs-motion", label: "Inputs, Cursor, Transitions & Motion" },
	{ id: "conditions", label: "States, Environment & Group Blocks" },
	{ id: "expressions", label: "Color, Length & Spring Helpers" },
	{ id: "engine-api", label: "StyleEngine, Schemas & Errors" },
]

export const buildDocsStyleReference = (): string => {
	const layoutSizing = section(
		"layout-sizing",
		"Layout & Sizing",
		"All bare numbers are logical px (zero ambiguity). Percentages use template literals (<code class=\"ic\">\"62%\"</code>); <code class=\"ic\">\"full\"</code> compiles to <code class=\"ic\">100%</code>. Properties marked nullable accept <code class=\"ic\">null</code> to explicitly clear an inherited declaration.",
		apiTable(
			["Property", "Accepted Types", "Notes"],
			[
				[inlineCode("layout"), "`\"row\" | \"column\" | \"inline-row\" | \"grid\" | \"contents\"`", "Flex/grid display mode (maps to `HStack` / `VStack` / `LazyVGrid` on SwiftUI)."],
				[inlineCode("columns"), "`number | { minWidth: Length, mode?: \"fill\" | \"fit\" } | null`", "Grid column count or responsive `auto-fill` / `auto-fit` tracks."],
				[inlineCode("wrap"), "`boolean`", "Enables `flex-wrap: wrap`."],
				[inlineCode("align / alignSelf"), "`\"start\" | \"center\" | \"end\" | \"stretch\" | \"baseline\"`", "Cross-axis alignment (`align-items` / `align-self`)."],
				[inlineCode("justify"), "`\"start\" | \"center\" | \"end\" | \"between\" | \"around\" | \"evenly\"`", "Main-axis distribution (`justify-content`)."],
				[inlineCode("gap / columnGap / rowGap"), "`Length` (`number | TokenRef<\"space\"> | offset | neg`)", "`gap` expands to `columnGap` + `rowGap` before cross-style merging."],
				[inlineCode("grow / shrink"), "`boolean | number`", "`true` normalizes to `1`, `false` to `0`."],
				[inlineCode("hidden"), "`boolean`", "Hides the element (`display: none` / `EmptyView`)."],
				[inlineCode("size"), "`SizeLength` (`Length | \"full\" | \"auto\" | \"${number}%\"`)", "Shorthand setting both `width` and `height`."],
				[inlineCode("width / height"), "`SizeLength`", "Exact element dimensions."],
				[inlineCode("minWidth / maxWidth / minHeight / maxHeight"), "`SizeLength | \"none\" | null`", "Dimension bounds (`null` clears inherited max/min constraints)."],
				[inlineCode("aspectRatio"), "`number | null`", "Explicit width/height ratio (e.g. `16 / 9`)."],
			],
		),
	)

	const spacingOverflow = section(
		"spacing-overflow",
		"Spacing, Overflow & Positioning",
		"Logical properties (<code class=\"ic\">Start</code> / <code class=\"ic\">End</code>) ensure automatic RTL support. Intra-object precedence is specific edge > axis (<code class=\"ic\">X</code>/<code class=\"ic\">Y</code>) > all-side; across composed styles, shorthands expand to canonical edges first.",
		apiTable(
			["Property", "Accepted Types", "Notes"],
			[
				[inlineCode("padding / paddingX / paddingY"), "`Length | null`", "Expands to `paddingTop`, `paddingBottom`, `paddingStart`, `paddingEnd`."],
				[inlineCode("paddingTop / paddingBottom / paddingStart / paddingEnd"), "`Length | null`", "Canonical logical padding edges."],
				[inlineCode("margin / marginX / marginY"), "`Length | null`", "Expands to `marginTop`, `marginBottom`, `marginStart`, `marginEnd`."],
				[inlineCode("marginTop / marginBottom / marginStart / marginEnd"), "`Length | null`", "Canonical logical margin edges (supports `neg(t.space[2])`)."],
				[inlineCode("overflow"), "`\"visible\" | \"clip\" | \"scrollX\" | \"scrollY\" | \"scroll\"`", "Overflow clipping & scroll axes."],
				[inlineCode("scrollPadding"), "`Length`", "Scroll snap / reveal padding."],
				[inlineCode("scrollbar"), "`\"auto\" | \"hidden\"`", "Hides scrollbar chrome cleanly on Web."],
				[inlineCode("pin"), "`\"fill\" | { top?, bottom?, start?, end?, inset? } | null`", "Absolute overlay pinning (`\"fill\"` pins all 4 edges to `0`)."],
				[inlineCode("zIndex"), "`number | null`", "Stacking order (use `ds.zIndex.*` under strict `DesignSystem`)."],
				[inlineCode("pointerEvents"), "`\"auto\" | \"none\"`", "Hit-testing participation."],
			],
		),
	)

	const paintBorders = section(
		"paint-borders",
		"Paint, Borders, Radii & Effects",
		"All color properties accept <code class=\"ic\">StyleColor</code>: semantic <code class=\"ic\">t.color.*</code> / <code class=\"ic\">t.hostColor.*</code> refs, literals (<code class=\"ic\">#hex</code>, <code class=\"ic\">oklch(...)</code>, <code class=\"ic\">transparent</code>), <code class=\"ic\">{ light, dark }</code> pairs, or <code class=\"ic\">alpha()</code>/<code class=\"ic\">mix()</code> expressions. Raw <code class=\"ic\">palette</code> refs are rejected outside <code class=\"ic\">defineTokens().extend()</code>.",
		apiTable(
			["Property", "Accepted Types", "Notes"],
			[
				[inlineCode("material"), "`TokenRef<\"material\"> | null`", "Translucent glass backdrop (`t.material.floating` / `elevated`). Set `null` to reveal cascaded `background`."],
				[inlineCode("background / backgroundOverlay"), "`StyleColor | null`", "Fill color and optional layered overlay tint."],
				[inlineCode("backgroundGradient"), "`LinearGradient | null`", "Created via `linearGradient(angle, stops)`."],
				[inlineCode("color"), "`StyleColor | null`", "Foreground text & template-image tint color."],
				[inlineCode("borderWidth / borderStyle / borderColor"), "`number | \"none\" | \"hairline\" | \"thick\"`, `\"solid\" | \"dashed\"`, `StyleColor | null`", "`\"hairline\"` renders crisp 1px physical hairlines."],
				[inlineCode("borderTop / borderBottom / borderStart / borderEnd"), "`StyleColor | { color, width?, style? } | null`", "Per-edge border overrides."],
				[inlineCode("divideColor / divideInsetStart / divideInsetEnd"), "`StyleColor | null`, `Length`", "Automatic hairlines between sibling children."],
				[inlineCode("radius / radiusTop / radiusBottom / radiusStart / radiusEnd"), "`RadiusLength | null` (`number | TokenRef<\"radius\">`)", "Expands to the 4 canonical logical corners."],
				[inlineCode("radiusTopStart / radiusTopEnd / radiusBottomStart / radiusBottomEnd"), "`RadiusLength | null`", "Individual logical corner radii."],
				[inlineCode("cornerShape"), "`\"round\" | \"continuous\"`", "Apple squircle continuous corners on SwiftUI."],
				[inlineCode("ring / focusRing"), "`{ color, width, inset? } | null`, `{ color, width, offset? } | null`", "Non-layout outline ring & accessible focus ring."],
				[inlineCode("shadow"), "`TokenRef<\"shadow\"> | readonly ShadowLayer[] | null`", "Multi-layer light/dark elevation shadows."],
				[inlineCode("opacity"), "`number` (`0..1`)", "Element opacity."],
			],
		),
	)

	const typoTransforms = section(
		"typography-transforms",
		"Typography & Transforms",
		"Use semantic <code class=\"ic\">text: t.text.*</code> roles for responsive compact/regular sizing, tracking, and line heights. Individual transform properties compose safely without colliding with keyframe motion.",
		apiTable(
			["Property", "Accepted Types", "Notes"],
			[
				[inlineCode("text"), "`TokenRef<\"text\">`", "Applies responsive compact/regular `size`, `lineHeight`, `tracking`, optional `font`, `uppercase`, `numeric`."],
				[inlineCode("font"), "`TokenRef<\"font\"> | \"sans\" | \"mono\" | null`", "Font family override."],
				[inlineCode("fontSize / lineHeight / letterSpacing"), "`number | null`, `number | { multiple } | null`, `number | \"wider\" | null`", "Pass `null` to restore the active `text` role's metrics."],
				[inlineCode("fontWeight"), "`TokenRef<\"weight\"> | number | null`", "Semantic weight token or numeric `1..1000`."],
				[inlineCode("italic / uppercase / numeric / truncate / selectable"), "`boolean | null`", "`numeric: true` enables `tabular-nums`; `selectable: false` disables text selection."],
				[inlineCode("textAlign / textWrap / whiteSpace / overflowWrap"), "`\"start\"|\"center\"|\"end\"`, `\"wrap\"|\"nowrap\"|\"balance\"|\"pretty\"`, `\"normal\"|\"nowrap\"|\"pre\"|\"pre-wrap\"`, `\"normal\"|\"anywhere\"|\"break-word\"`", "Full typography wrapping & alignment controls."],
				[inlineCode("lineClamp"), "`number | null`", "Multi-line clamp (`null` cleanly restores `layout`/`overflow`/`whiteSpace`)."],
				[inlineCode("scale / rotate / translateX / translateY"), "`number | null`, `Length | \"${number}%\" | null`", "Composed GPU-friendly transforms (`rotate` in degrees)."],
			],
		),
	)

	const inputsMotion = section(
		"inputs-motion",
		"Inputs, Cursor, Transitions, Motion & Host Escape",
		"Interactive polish, keyframe bindings, and typed per-host escape hatches.",
		apiTable(
			["Property", "Accepted Types", "Notes"],
			[
				[inlineCode("caretColor / placeholderColor / selectionBackground / selectionColor"), "`StyleColor | null`", "Input caret, placeholder, and text selection highlight styling."],
				[inlineCode("objectFit / objectPosition"), "`\"cover\" | \"contain\" | \"fill\" | \"none\"`, `string`", "Media scaling inside `h.image`."],
				[inlineCode("cursor"), "`\"auto\" | \"default\" | \"pointer\" | \"text\" | \"not-allowed\" | \"grab\" | \"grabbing\" | \"ew-resize\" | \"ns-resize\" | \"col-resize\" | \"row-resize\"`", "Web pointer cursor."],
				[inlineCode("transition"), "`TokenRef<\"duration\"> | SpringSpec | { property?, duration, easing? } | null`", "`property`: `\"colors\" | \"opacity\" | \"transform\" | \"shadow\" | \"layout\" | \"all\"` (or array). Springs compile to CSS `linear(...)` + SwiftUI `.spring(...)`."],
				[inlineCode("motion"), "`{ enter?, exit?, loop?, pop?, countUp?, countDown? }`", "Binds `TokenRef<\"motion\">` keyframe presets to lifecycle triggers (`null` clears)."],
				[inlineCode("host"), "`{ web?: Record<string, string | number>, swift?: Record<string, unknown> }`", "Typed escape hatch for host-only properties (forbidden under strict `createDesignSystem`)."],
			],
		),
	)

	const conditionsSection = section(
		"conditions",
		"States, Environment & Group Blocks",
		"Every state key lives flat on your style object (Tamagui ergonomics) and resolves through the exact same canonical tier order on Web, SwiftUI, and Rune.",
		apiTable(
			["Category", "Condition Keys", "Nesting & Host Semantics"],
			[
				["Environment (Tier 1)", "`compact`, `regular`, `light`, `dark`, `reducedMotion`", "`compact`/`regular` can nest `light`/`dark` (and vice versa) + interaction/group/selected/disabled blocks. `reducedMotion` can override base & interaction blocks (e.g. turning off `press.scale`)."],
				["Groups (Tier 2)", "`groupHover`, `groupPress`, `groupFocusWithin`, `groupSelected`, `groups: { [name]: { hover?, press?, focusWithin?, selected? } }`", "Triggered by an ancestor with `.group()` or `.group(\"name\")`. Named `groups[name].selected` may also nest `hover`."],
				["Interactions (Tiers 3–5)", "`hover`, `focus`, `focusWithin`, `focusVisible`, `press`", "`hover` wraps in `@media (hover: hover)` on Web. Automatically suppressed when `disabled`."],
				["Primitive States (Tiers 6–8)", "`selected`, `disabled`", "`selected` can refine nested `hover`/`focus`/`focusWithin`/`focusVisible`/`press` (Tier 7). `disabled` (Tier 8) always wins and suppresses all interactions."],
			],
		),
	)

	const expressionsSection = section(
		"expressions",
		"Color, Length, Gradient & Spring Helpers",
		"All value expressions are pure, JSON-serializable, and evaluate identically across CSS, SwiftUI, JSON v4, and Rune GPU.",
		codeTabs([
			{
				label: "Value Expressions (TS)",
				lang: "ts",
				code: `import { alpha, linearGradient, mix, neg, offset, spring, style } from "@mapletechlabs/tessera/style"
import { hazelTokens as t } from "@mapletechlabs/tessera/ui/hazel"

const heroPill = style({
  // alpha(color, 0..1): multiplies alpha channel in sRGB
  borderColor: alpha(t.color.primary, 0.35),
  // mix(a, b, 0..1, { space?: "oklab" | "srgb" }): default premultiplied Oklab
  color: mix(t.color.fg, t.color.primary, 0.25),
  // linearGradient(angleDeg, stops)
  backgroundGradient: linearGradient(135, [
    { color: t.color.primary, at: 0 },
    { color: alpha(t.color.primary, 0.65), at: 1 },
  ]),
  // offset(spaceToken, px) & neg(spaceToken)
  paddingX: offset(t.space[3], 2),
  marginTop: neg(t.space[1]),
  // spring({ stiffness, damping, mass? }) -> CSS linear(...) + SwiftUI .spring(...)
  transition: spring({ stiffness: 420, damping: 32, mass: 1 }),
})`,
			},
		]),
	)

	const engineSection = section(
		"engine-api",
		"StyleEngine, Schemas & Typed Errors",
		"Evaluate styles synchronously in Node/Bun, inspect winning declarations per condition for debugging, validate tokens, or pass styles safely through Effect Schemas.",
		apiTable(
			["Export", "Signature / Purpose"],
			[
				[inlineCode("createEngine(tokens, opts?)"), "`{ colorMode?: \"rgba\" | \"symbolic\", overrides?: RuntimeColorOverrides }` → `StyleEngine<S, M>`"],
				[inlineCode("engine.resolve(style, ctx?)"), "Resolves a `Style` for `{ theme?, scheme?, sizeClass?, reducedMotion?, disabled?, selected?, hovered?, pressed?, focused?, groups? }`."],
				[inlineCode("engine.resolveInteractive(style, ctx?)"), "Returns resolved base + interaction patches for GPU/native renderers."],
				[inlineCode("engine.inspect(style, ctx?)"), "Returns `StyleInspection` with per-property winning entry, tier, specificity, and source condition."],
				[inlineCode("engine.resolveColor / resolvePair"), "Resolves a single token ref to `Rgba` / `SymbolicColor` or `{ light, dark }` sRGB pair."],
				[inlineCode("engine.withOverrides(overrides)"), "Returns a derived engine with runtime color/palette overrides."],
				[inlineCode("validateTokens / validateTokensResult"), "Validates token definitions (cycle detection, contrast/color syntax, broken refs) returning `Effect` or `Result`."],
				[inlineCode("stylePropsFields"), "`{ style: optional(StyleInputSchema), theme: optional(ThemeInputSchema), group: optional(GroupInputSchema) }` for `@effect/ui` `Schema.Struct`."],
				[inlineCode("StyleValidationError / StyleContractError / ArtifactDecodeError"), "Tagged Effect errors (`formatStyleIssue(issue)` formats human-readable diagnostics)."],
			],
		) +
			codeTabs([
				{
					label: "Inspecting Resolved Styles (TS)",
					lang: "ts",
					code: `import { createEngine } from "@mapletechlabs/tessera/style"
import { hazelStyles, hazelThemes, hazelTokens } from "@mapletechlabs/tessera/ui/hazel"

const engine = createEngine(hazelTokens)

const resolved = engine.resolve(hazelStyles.button({ variant: "primary" }), {
  theme: hazelThemes.dense,
  scheme: "dark",
  hovered: true,
})

// Debug why a specific property won in the 12-bucket cascade:
const report = engine.inspect(hazelStyles.button({ variant: "primary" }), {
  scheme: "dark",
  pressed: true,
})`,
				},
			]),
	)

	return renderPage({
		path: "style-reference.html",
		title: "Style Properties Reference",
		eyebrow: "Docs · API Reference",
		description:
			"Exhaustive reference for every declaration in StyleDeclarations, condition blocks, color/length/spring helpers, StyleEngine resolution, Effect Schemas, and typed errors.",
		section: "docs",
		toc,
		content:
			layoutSizing +
			spacingOverflow +
			paintBorders +
			typoTransforms +
			inputsMotion +
			conditionsSection +
			expressionsSection +
			engineSection,
	})
}
