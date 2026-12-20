/**
 * Shared deterministic Atomic CSS compiler & `Scope`-managed `WebStyleSheet`.
 *
 * 12 fixed ordered cascade buckets (identical in runtime `WebHost.layer()` and static `generateCss`):
 *   0: reset     — box/pressable defaults, non-inheritance var resets, `@supports` glass toggle
 *   1: tokens    — `:root`, `.dark`, `@media regular`, `[data-ts-theme]`, `@keyframes`, reduced motion
 *   2: base      — tier 0 static atoms
 *   3: dynamic   — post-base dynamic CSS-var atoms (beats static base, beaten by tiers 1..8)
 *   4: env       — tier 1 (`compact`/`regular`/`light`/`dark`/`reducedMotion`)
 *   5: group     — tier 2 (`groupHover`, `groupFocusWithin`, `groups[name].*`)
 *   6: hover     — tier 3 (`@media (hover: hover)` + inert disabled guard)
 *   7: focus     — tier 4 (`focus`, `focusWithin`, `focusVisible`)
 *   8: press     — tier 5 (`:active`)
 *   9: selected  — tier 6 (`[data-selected]`, `[aria-pressed="true"]`, `[aria-selected="true"]`)
 *  10: selectedInteraction — tier 7 (`selected` + interaction)
 *  11: disabled  — tier 8 (`:disabled`, `[aria-disabled="true"]`, `[data-disabled]`)
 */
import {
	conditionKey,
	getStyleTokenOwners,
	type CanonicalDeclarations,
	type Condition,
	type MotionBindings,
	type Style,
} from "./style.ts"
import { getThemeData, type AnyTheme, type ThemeData } from "./theme.ts"
import type { TokenSystemData } from "./tokens.ts"
import {
	hashString,
	isColorOp,
	isSpringSpec,
	isThemedColor,
	isTokenRef,
	springToCssLinear,
	stableJson,
	type BorderEdgeDef,
	type ColorInput,
	type ColorScheme,
	type Length,
	type LinearGradient,
	type MaxSizeLength,
	type RadiusLength,
	type ShadowLayer,
	type SizeLength,
	type StyleColor,
} from "./values.ts"

// ---------------------------------------------------------------------------
// CSS Value Serialization
// ---------------------------------------------------------------------------

export const cssVarName = (category: string, name: string): string =>
	`--ts-${category}-${name.replace(/[^a-zA-Z0-9_-]/g, "-")}`

const escapeCssAttr = (s: string): string => s.replace(/\\/g, "\\\\").replace(/"/g, '\\"')

export const formatLengthCss = (value: Length | SizeLength | MaxSizeLength): string => {
	if (typeof value === "number") return value === 0 ? "0px" : `${value}px`
	if (value === "full") return "100%"
	if (value === "auto" || value === "none") return value
	if (typeof value === "string") return value
	if (isTokenRef(value, "space")) return `var(${cssVarName("space", value.name)})`
	if (value.$op === "offset") {
		const sign = value.px >= 0 ? "+" : "-"
		return `calc(var(${cssVarName("space", value.token.name)}) ${sign} ${Math.abs(value.px)}px)`
	}
	return `calc(var(${cssVarName("space", value.token.name)}) * -1)`
}

export const formatRadiusCss = (value: RadiusLength): string => {
	if (typeof value === "number") return value === 0 ? "0px" : `${value}px`
	return `var(${cssVarName("radius", value.name)})`
}

export const formatColorCss = (
	expr: ColorInput,
	scheme?: ColorScheme,
	data?: TokenSystemData,
): string => {
	if (typeof expr === "string") return expr
	if (isThemedColor(expr)) {
		if (scheme) return formatColorCss(scheme === "light" ? expr.light : expr.dark, scheme, data)
		const light = formatColorCss(expr.light, "light", data)
		const dark = formatColorCss(expr.dark, "dark", data)
		return light === dark ? light : `light-dark(${light}, ${dark})`
	}
	if (isTokenRef(expr)) {
		if (expr.$token === "palette") {
			return data?.palette[expr.name] ?? `var(${cssVarName("palette", expr.name)})`
		}
		if (expr.$token === "hostColor") {
			const def = data?.hostColor[expr.name]
			if (def) {
				const fallback = scheme
					? def[scheme]
					: def.light === def.dark
						? def.light
						: `light-dark(${def.light}, ${def.dark})`
				return def.cssVar ? `var(${def.cssVar}, ${fallback})` : fallback
			}
			return `var(${cssVarName("host", expr.name)})`
		}
		if (expr.$token === "color") {
			return `var(${cssVarName("color", expr.name)})`
		}
		return "transparent"
	}
	if (isColorOp(expr)) {
		if (expr.$op === "alpha") {
			const base = formatColorCss(expr.of, scheme, data)
			const pct = Math.round(expr.alpha * 10000) / 100
			return `color-mix(in srgb, ${base} ${pct}%, transparent)`
		}
		const a = formatColorCss(expr.a, scheme, data)
		const b = formatColorCss(expr.b, scheme, data)
		const pctA = Math.round((1 - expr.t) * 10000) / 100
		return `color-mix(in ${expr.space}, ${a} ${pctA}%, ${b})`
	}
	return "transparent"
}

const formatShadowLayersCss = (
	layers: readonly ShadowLayer<ColorInput>[],
	scheme?: ColorScheme,
	data?: TokenSystemData,
): string => {
	if (layers.length === 0) return "none"
	return layers
		.map((l) => {
			const inset = l.inset ? "inset " : ""
			const c = formatColorCss(l.color, scheme, data)
			return `${inset}${l.x ?? 0}px ${l.y ?? 0}px ${l.blur ?? 0}px ${l.spread ?? 0}px ${c}`
		})
		.join(", ")
}

const formatGradientCss = (g: LinearGradient): string => {
	const stops = g.stops
		.map((s) => {
			const c = formatColorCss(s.color)
			return s.at === undefined ? c : `${c} ${Math.round(s.at * 10000) / 100}%`
		})
		.join(", ")
	return `linear-gradient(${g.angle}deg, ${stops})`
}

const formatBorderEdgeCss = (edge: BorderEdgeDef): string => {
	const w =
		edge.width === undefined || edge.width === "hairline"
			? 1
			: edge.width === "none"
				? 0
				: edge.width === "thick"
					? 2
					: edge.width
	return `${w}px ${edge.style ?? "solid"} ${formatColorCss(edge.color)}`
}

const formatTransitionProps = (prop: string | readonly string[] | undefined): string => {
	const list = prop === undefined ? ["colors", "opacity", "transform"] : Array.isArray(prop) ? prop : [prop]
	const expanded: string[] = []
	for (const p of list) {
		if (p === "colors") expanded.push("color", "background-color", "border-color", "outline-color")
		else if (p === "shadow") expanded.push("box-shadow")
		else expanded.push(p)
	}
	return expanded.join(", ")
}

// ---------------------------------------------------------------------------
// Base Reset & Token / Theme CSS Generation
// ---------------------------------------------------------------------------

export const BASE_RESET_CSS = `
:where([data-ts]) {
  box-sizing: border-box;
  --ts-visibility: initial;
  --ts-layout: initial;
  --ts-clamp-display: initial;
  --ts-clamp-overflow: initial;
  --ts-clamp-whitespace: initial;
  --ts-overflow: initial;
  --ts-whitespace: initial;
  --ts-bg-solid: initial;
  --ts-material-fill: initial;
  --ts-material-tint: initial;
  --ts-glass-filter: none;
  --ts-glass-on: initial;
  --ts-glass-off: ;
  --ts-border-style: solid;
  --ts-bg-overlay: linear-gradient(transparent, transparent);
  --ts-bg-grad: linear-gradient(transparent, transparent);
  --ts-ring-shadow: 0 0 #0000;
  --ts-drop-shadow: 0 0 #0000;
  --ts-tx: 0px;
  --ts-ty: 0px;
  --ts-rot: 0deg;
  --ts-scale: 1;
  --ts-pin-tx: 0px;
  --ts-pin-ty: 0px;
  --ts-divide-inset-start: 0px;
  --ts-divide-inset-end: 0px;
  --ts-role-font-size: initial;
  --ts-role-line-height: initial;
  --ts-role-letter-spacing: initial;
  --ts-role-font-weight: initial;
  --ts-role-font-family: initial;
  --ts-role-text-transform: initial;
  --ts-role-font-variant-numeric: initial;
  --ts-explicit-font-size: initial;
  --ts-explicit-line-height: initial;
  --ts-explicit-letter-spacing: initial;
  --ts-explicit-font-weight: initial;
  --ts-explicit-font-family: initial;
  --ts-explicit-text-transform: initial;
  --ts-explicit-font-variant-numeric: initial;
}
:where([data-ts="box"], [data-ts="box"] > [data-ts-content]) {
  --ts-layout: flex;
  display: var(--ts-visibility, var(--ts-clamp-display, var(--ts-layout, flex)));
  flex-direction: column;
}
:where([data-ts="box"][data-axis="horizontal"], [data-ts="box"] > [data-ts-content][data-axis="horizontal"]) {
  flex-direction: row;
}
:where([data-ts="box"][data-grid], [data-ts="box"] > [data-ts-content][data-grid]) {
  --ts-layout: grid;
}
:where([data-ts="box"][data-hidden], [data-ts="box"] > [data-ts-content][data-hidden]) {
  --ts-visibility: none;
}
:where([data-ts="pressable"]) {
  font: inherit;
  color: inherit;
  background: transparent;
  border: 0;
  padding: 0;
  margin: 0;
  text-decoration: none;
  cursor: pointer;
}
:where([data-ts="pressable"]:disabled, [data-ts="pressable"][data-disabled]) {
  cursor: default;
}
:where([data-ts="input"]) {
  font: inherit;
  color: inherit;
  background: transparent;
  border: 0;
  padding: 0;
  margin: 0;
  outline: none;
}
:where([data-ts="slot"]) {
  display: contents;
}
@supports (backdrop-filter: blur(1px)) or (-webkit-backdrop-filter: blur(1px)) {
  :where([data-ts]) {
    --ts-glass-on: ;
    --ts-glass-off: initial;
  }
}
@media (prefers-reduced-transparency: reduce), (forced-colors: active) {
  :where([data-ts]) {
    --ts-glass-on: initial;
    --ts-glass-off: ;
  }
}
`.trim()

const emitTokenVarEntries = (
	data: TokenSystemData,
	scheme: ColorScheme,
	filter?: ReadonlySet<string>,
): string[] => {
	const lines: string[] = []
	const include = (cat: string, name: string) => !filter || filter.has(`${cat}:${name}`)

	for (const [k, def] of Object.entries(data.hostColor)) {
		if (!include("hostColor", k)) continue
		const val = def.cssVar ? `var(${def.cssVar}, ${def[scheme]})` : def[scheme]
		lines.push(`${cssVarName("host", k)}: ${val};`)
	}
	for (const [k, def] of Object.entries(data.color)) {
		if (!include("color", k)) continue
		lines.push(`${cssVarName("color", k)}: ${formatColorCss(def, scheme, data)};`)
	}
	for (const [k, def] of Object.entries(data.material)) {
		if (!include("material", k)) continue
		const fb = formatColorCss(def.fallback, scheme, data)
		const glassPct = def.variant === "clear" ? "45%" : def.variant === "tinted" ? "82%" : "72%"
		const tint =
			def.tint !== undefined
				? formatColorCss(def.tint, scheme, data)
				: `color-mix(in srgb, ${fb} ${glassPct}, transparent)`
		const blur = def.variant === "clear" ? "12px" : def.variant === "tinted" ? "24px" : "20px"
		lines.push(`${cssVarName("material-fallback", k)}: ${fb};`)
		lines.push(`${cssVarName("material-tint", k)}: ${tint};`)
		lines.push(`${cssVarName("material-blur", k)}: blur(${blur}) saturate(180%);`)
	}
	for (const [k, def] of Object.entries(data.shadow)) {
		if (!include("shadow", k)) continue
		lines.push(`${cssVarName("shadow", k)}: ${formatShadowLayersCss(def[scheme], scheme, data)};`)
	}

	if (scheme === "light") {
		if (!filter) {
			lines.push(`--ts-font-sans: ${data.font.sans};`)
			lines.push(`--ts-font-mono: ${data.font.mono};`)
			if (data.font.features) lines.push(`--ts-font-features: ${data.font.features};`)
		}
		for (const [k, v] of Object.entries(data.space)) {
			if (!include("space", k)) continue
			lines.push(`${cssVarName("space", k)}: ${v === 0 ? "0px" : `${v}px`};`)
		}
		for (const [k, v] of Object.entries(data.radius)) {
			if (!include("radius", k)) continue
			lines.push(`${cssVarName("radius", k)}: ${v === 0 ? "0px" : `${v}px`};`)
		}
		for (const [k, v] of Object.entries(data.duration)) {
			if (!include("duration", k)) continue
			lines.push(`${cssVarName("duration", k)}: ${v}ms;`)
		}
		for (const [k, v] of Object.entries(data.easing)) {
			if (!include("easing", k)) continue
			lines.push(`${cssVarName("easing", k)}: cubic-bezier(${v.join(", ")});`)
		}
		for (const [k, v] of Object.entries(data.weight)) {
			if (!include("weight", k)) continue
			lines.push(`${cssVarName("weight", k)}: ${v};`)
		}
		for (const [k, def] of Object.entries(data.text)) {
			if (!include("text", k)) continue
			lines.push(`${cssVarName("text-size", k)}: ${def.compact.size}px;`)
			lines.push(`${cssVarName("text-lh", k)}: ${def.compact.lineHeight}px;`)
			lines.push(
				`${cssVarName("text-ls", k)}: ${def.compact.tracking !== undefined ? `${def.compact.tracking}px` : "normal"};`,
			)
			if (def.font) lines.push(`${cssVarName("text-font", k)}: var(--ts-font-${def.font});`)
			if (def.weight !== undefined) {
				const w =
					typeof def.weight === "number" ? String(def.weight) : `var(${cssVarName("weight", def.weight.name)})`
				lines.push(`${cssVarName("text-weight", k)}: ${w};`)
			}
			if (def.uppercase !== undefined) {
				lines.push(`${cssVarName("text-upper", k)}: ${def.uppercase ? "uppercase" : "none"};`)
			}
			if (def.numeric !== undefined) {
				lines.push(`${cssVarName("text-num", k)}: ${def.numeric ? "tabular-nums" : "normal"};`)
			}
		}
		for (const [k, m] of Object.entries(data.motion)) {
			if (!include("motion", k)) continue
			const dur =
				typeof m.duration === "number" ? `${m.duration}ms` : `var(${cssVarName("duration", m.duration.name)})`
			const ease =
				m.easing === undefined
					? "ease"
					: isSpringSpec(m.easing)
						? springToCssLinear(m.easing).easing
						: `var(${cssVarName("easing", m.easing.name)})`
			const delay =
				m.delay === undefined
					? "0ms"
					: typeof m.delay === "number"
						? `${m.delay}ms`
						: `var(${cssVarName("duration", m.delay.name)})`
			const iter = m.repeat === "forever" ? "infinite none" : "1 both"
			lines.push(`${cssVarName("motion", k)}: ts-kf-${m.keyframes.name} ${dur} ${ease} ${delay} ${iter};`)
		}
	}
	return lines
}

const emitRegularTextVarEntries = (data: TokenSystemData, filter?: ReadonlySet<string>): string[] => {
	const lines: string[] = []
	for (const [k, def] of Object.entries(data.text)) {
		if (filter && !filter.has(`text:${k}`)) continue
		if (
			def.regular.size !== def.compact.size ||
			def.regular.lineHeight !== def.compact.lineHeight ||
			def.regular.tracking !== def.compact.tracking
		) {
			lines.push(`${cssVarName("text-size", k)}: ${def.regular.size}px;`)
			lines.push(`${cssVarName("text-lh", k)}: ${def.regular.lineHeight}px;`)
			lines.push(
				`${cssVarName("text-ls", k)}: ${def.regular.tracking !== undefined ? `${def.regular.tracking}px` : "normal"};`,
			)
		}
	}
	return lines
}

export const emitRootTokensCss = (data: TokenSystemData): string => {
	const blocks: string[] = []
	const light = emitTokenVarEntries(data, "light")
	if (light.length > 0) blocks.push(`:root, [data-ts-scheme="light"] {\n  color-scheme: light;\n  ${light.join("\n  ")}\n}`)
	const dark = emitTokenVarEntries(data, "dark")
	if (dark.length > 0) {
		blocks.push(`.dark, [data-ts-scheme="dark"] {\n  color-scheme: dark;\n  ${dark.join("\n  ")}\n}`)
	}
	const reg = emitRegularTextVarEntries(data)
	if (reg.length > 0) {
		blocks.push(`@media (width >= ${data.regularBreakpoint}px) {\n  :root {\n    ${reg.join("\n    ")}\n  }\n}`)
	}
	for (const [name, stops] of Object.entries(data.keyframes)) {
		const frames = stops.map((s) => {
			const props: string[] = []
			if (s.opacity !== undefined) props.push(`opacity: ${s.opacity};`)
			if (s.x !== undefined || s.y !== undefined) props.push(`translate: ${s.x ?? 0}px ${s.y ?? 0}px;`)
			if (s.scale !== undefined) props.push(`scale: ${s.scale};`)
			if (s.rotate !== undefined) props.push(`rotate: ${s.rotate}deg;`)
			if (s.easing) props.push(`animation-timing-function: var(${cssVarName("easing", s.easing.name)});`)
			return `  ${Math.round(s.at * 10000) / 100}% { ${props.join(" ")} }`
		})
		blocks.push(`@keyframes ts-kf-${name} {\n${frames.join("\n")}\n}`)
	}
	if (data.reducedMotion === "instant") {
		const zeros = Object.keys(data.duration).map((k) => `${cssVarName("duration", k)}: 0ms;`)
		if (zeros.length > 0) {
			blocks.push(`@media (prefers-reduced-motion: reduce) {\n  :root {\n    ${zeros.join("\n    ")}\n  }\n}`)
		}
	}
	return blocks.join("\n")
}

export const emitThemeCss = (theme: ThemeData): string => {
	const sel = `[data-ts-theme="${escapeCssAttr(theme.id)}"]`
	const blocks: string[] = []

	const staticScheme = typeof theme.colorScheme === "string" ? theme.colorScheme : undefined
	const schemeHint =
		theme.colorScheme === undefined
			? undefined
			: typeof theme.colorScheme === "string"
				? theme.colorScheme
				: theme.effective.hostScheme[theme.colorScheme.name]?.cssVar
					? `var(${theme.effective.hostScheme[theme.colorScheme.name]!.cssVar}, ${theme.effective.hostScheme[theme.colorScheme.name]!.fallback})`
					: theme.effective.hostScheme[theme.colorScheme.name]?.fallback

	// If a theme forces `colorScheme: "dark"` or `"light"`, emit its full scheme-dependent tokens directly
	// so `.theme(hazelThemes.dark)` works inside a light page AND a light theme works inside `.dark`!
	const isSchemeVar = (l: string) =>
		l.startsWith("--ts-color-") || l.startsWith("--ts-material-") || l.startsWith("--ts-shadow-") || l.startsWith("--ts-host-")
	if (staticScheme === "dark") {
		const allDark = emitTokenVarEntries(theme.effective, "dark")
		const extraSpaceEtc = emitTokenVarEntries(theme.effective, "light", theme.affected).filter((l) => !isSchemeVar(l))
		blocks.push(`${sel}, ${sel}[data-ts-scheme="dark"] {\n  color-scheme: dark;\n  ${[...extraSpaceEtc, ...allDark].join("\n  ")}\n}`)
	} else if (staticScheme === "light") {
		const allLightScheme = emitTokenVarEntries(theme.effective, "light").filter(isSchemeVar)
		const extraSpaceEtc = emitTokenVarEntries(theme.effective, "light", theme.affected).filter((l) => !isSchemeVar(l))
		blocks.push(`.dark ${sel}, [data-ts-scheme="dark"] ${sel}, ${sel}[data-ts-scheme="light"], ${sel} {\n  color-scheme: light;\n  ${[...extraSpaceEtc, ...allLightScheme].join("\n  ")}\n}`)
	} else {
		const light = emitTokenVarEntries(theme.effective, "light", theme.affected)
		if (light.length > 0 || schemeHint) {
			const extra = schemeHint ? [`color-scheme: ${schemeHint};`] : []
			blocks.push(`${sel} {\n  ${[...extra, ...light].join("\n  ")}\n}`)
		}
		const dark = emitTokenVarEntries(theme.effective, "dark", theme.affected)
		if (dark.length > 0) {
			blocks.push(
				`.dark ${sel}, [data-ts-scheme="dark"] ${sel}, ${sel}[data-ts-scheme="dark"] {\n  ${dark.join("\n  ")}\n}`,
			)
		}
	}

	const reg = emitRegularTextVarEntries(theme.effective, theme.affected)
	if (reg.length > 0) {
		blocks.push(
			`@media (width >= ${theme.effective.regularBreakpoint}px) {\n  ${sel} {\n    ${reg.join("\n    ")}\n  }\n}`,
		)
	}
	return blocks.join("\n")
}

// ---------------------------------------------------------------------------
// Atomic Rule Compilation (Shared by Runtime WebHost & Static `generateCss`)
// ---------------------------------------------------------------------------

export interface CompiledAtom {
	readonly className: string
	readonly bucket: number // 2..11
	readonly specificity: number
	readonly css: string
}

const DISPLAY_MUX = "display: var(--ts-visibility, var(--ts-clamp-display, var(--ts-layout, revert)));"
const OVERFLOW_MUX = "overflow: var(--ts-clamp-overflow, var(--ts-overflow, visible));"
const WHITESPACE_MUX = "white-space: var(--ts-clamp-whitespace, var(--ts-whitespace, normal));"
const TRANSFORM_MUX =
	"transform: translate(calc(var(--ts-tx, 0px) + var(--ts-pin-tx, 0px)), calc(var(--ts-ty, 0px) + var(--ts-pin-ty, 0px))) rotate(var(--ts-rot, 0deg)) scale(var(--ts-scale, 1));"
const SHADOW_MUX = "box-shadow: var(--ts-ring-shadow, 0 0 #0000), var(--ts-drop-shadow, 0 0 #0000);"
const BG_IMAGE_MUX =
	"background-image: var(--ts-bg-overlay, linear-gradient(transparent, transparent)), var(--ts-bg-grad, linear-gradient(transparent, transparent));"

const ALIGN_MAP: Record<string, string> = {
	start: "flex-start",
	center: "center",
	end: "flex-end",
	stretch: "stretch",
	baseline: "baseline",
}

const JUSTIFY_MAP: Record<string, string> = {
	start: "flex-start",
	center: "center",
	end: "flex-end",
	between: "space-between",
	around: "space-around",
	evenly: "space-evenly",
}

const BG_COLOR_MUX =
	"background-color: var(--ts-glass-on, var(--ts-material-fill, var(--ts-bg-solid, transparent))) var(--ts-glass-off, var(--ts-material-tint, var(--ts-material-fill, var(--ts-bg-solid, transparent))));"

const compilePropertyBody = (
	prop: string,
	value: unknown,
): { readonly body: string; readonly pseudo?: string; readonly childSuffix?: string } | null => {
	switch (prop) {
		case "layout": {
			const v = value as string
			if (v === "row") return { body: `--ts-layout: flex; flex-direction: row; ${DISPLAY_MUX}` }
			if (v === "column") return { body: `--ts-layout: flex; flex-direction: column; ${DISPLAY_MUX}` }
			if (v === "inline-row") return { body: `--ts-layout: inline-flex; flex-direction: row; ${DISPLAY_MUX}` }
			if (v === "grid") return { body: `--ts-layout: grid; ${DISPLAY_MUX}` }
			return { body: `--ts-layout: contents; ${DISPLAY_MUX}` }
		}
		case "columns": {
			if (value === null) return { body: "grid-template-columns: none;" }
			if (typeof value === "number") return { body: `grid-template-columns: repeat(${value}, minmax(0, 1fr));` }
			const g = value as { readonly minWidth: Length; readonly mode?: "fill" | "fit" }
			const mode = g.mode === "fit" ? "auto-fit" : "auto-fill"
			return { body: `grid-template-columns: repeat(${mode}, minmax(${formatLengthCss(g.minWidth)}, 1fr));` }
		}
		case "wrap":
			return { body: `flex-wrap: ${value ? "wrap" : "nowrap"};` }
		case "align":
			return { body: `align-items: ${ALIGN_MAP[value as string] ?? value};` }
		case "alignSelf":
			return { body: `align-self: ${ALIGN_MAP[value as string] ?? value};` }
		case "justify":
			return { body: `justify-content: ${JUSTIFY_MAP[value as string] ?? value};` }
		case "columnGap":
			return { body: `column-gap: ${formatLengthCss(value as Length)};` }
		case "rowGap":
			return { body: `row-gap: ${formatLengthCss(value as Length)};` }
		case "grow":
			return { body: `flex-grow: ${value};` }
		case "shrink":
			return { body: `flex-shrink: ${value};` }
		case "hidden":
			return { body: `--ts-visibility: ${value ? "none" : "initial"}; ${DISPLAY_MUX}` }

		case "width":
			return { body: `width: ${formatLengthCss(value as SizeLength)};` }
		case "height":
			return { body: `height: ${formatLengthCss(value as SizeLength)};` }
		case "minWidth":
			return { body: `min-width: ${value === null ? "auto" : formatLengthCss(value as SizeLength)};` }
		case "maxWidth":
			return { body: `max-width: ${value === null ? "none" : formatLengthCss(value as MaxSizeLength)};` }
		case "minHeight":
			return { body: `min-height: ${value === null ? "auto" : formatLengthCss(value as SizeLength)};` }
		case "maxHeight":
			return { body: `max-height: ${value === null ? "none" : formatLengthCss(value as MaxSizeLength)};` }
		case "aspectRatio":
			return { body: `aspect-ratio: ${value === null ? "auto" : String(value)};` }

		case "paddingTop":
			return { body: `padding-block-start: ${value === null ? "0px" : formatLengthCss(value as Length)};` }
		case "paddingBottom":
			return { body: `padding-block-end: ${value === null ? "0px" : formatLengthCss(value as Length)};` }
		case "paddingStart":
			return { body: `padding-inline-start: ${value === null ? "0px" : formatLengthCss(value as Length)};` }
		case "paddingEnd":
			return { body: `padding-inline-end: ${value === null ? "0px" : formatLengthCss(value as Length)};` }

		case "marginTop":
			return { body: `margin-block-start: ${value === null ? "0px" : formatLengthCss(value as Length)};` }
		case "marginBottom":
			return { body: `margin-block-end: ${value === null ? "0px" : formatLengthCss(value as Length)};` }
		case "marginStart":
			return { body: `margin-inline-start: ${value === null ? "0px" : formatLengthCss(value as Length)};` }
		case "marginEnd":
			return { body: `margin-inline-end: ${value === null ? "0px" : formatLengthCss(value as Length)};` }

		case "overflow": {
			const v = value as string
			if (v === "visible") return { body: `--ts-overflow: visible; ${OVERFLOW_MUX}` }
			if (v === "clip") return { body: `--ts-overflow: hidden; ${OVERFLOW_MUX}` }
			if (v === "scrollX") return { body: `--ts-overflow: auto hidden; ${OVERFLOW_MUX}` }
			if (v === "scrollY") return { body: `--ts-overflow: hidden auto; ${OVERFLOW_MUX}` }
			return { body: `--ts-overflow: auto; ${OVERFLOW_MUX}` }
		}
		case "scrollPadding":
			return { body: `scroll-padding: ${formatLengthCss(value as Length)};` }
		case "scrollbar":
			return { body: `scrollbar-width: ${value === "hidden" ? "none" : "auto"};` }
		case "pin": {
			if (value === null) {
				return { body: `position: static; inset: auto; --ts-pin-tx: 0px; --ts-pin-ty: 0px; ${TRANSFORM_MUX}` }
			}
			if (value === "fill") {
				return { body: `position: absolute; inset: 0; --ts-pin-tx: 0px; --ts-pin-ty: 0px; ${TRANSFORM_MUX}` }
			}
			const p = value as Record<string, unknown>
			if ("anchor" in p) {
				const a = p.anchor as string
				const ox = p.offsetX !== undefined ? formatLengthCss(p.offsetX as Length) : "0px"
				const oy = p.offsetY !== undefined ? formatLengthCss(p.offsetY as Length) : "0px"
				const lines = ["position: absolute; inset: auto;"]
				if (a.startsWith("top")) lines.push(`inset-block-start: ${oy}; --ts-pin-ty: 0px;`)
				else if (a.startsWith("bottom")) lines.push(`inset-block-end: ${oy}; --ts-pin-ty: 0px;`)
				else lines.push(`inset-block-start: 50%; --ts-pin-ty: calc(-50% + ${oy});`)
				if (a.endsWith("Start") || a === "start") lines.push(`inset-inline-start: ${ox}; --ts-pin-tx: 0px;`)
				else if (a.endsWith("End") || a === "end") lines.push(`inset-inline-end: ${ox}; --ts-pin-tx: 0px;`)
				else lines.push(`inset-inline-start: 50%; --ts-pin-tx: calc(-50% + ${ox});`)
				lines.push(TRANSFORM_MUX)
				return { body: lines.join(" ") }
			}
			const edges: string[] = ["position: absolute; inset: auto; --ts-pin-tx: 0px; --ts-pin-ty: 0px;"]
			if (p.top !== undefined) edges.push(`inset-block-start: ${formatLengthCss(p.top as Length)};`)
			if (p.bottom !== undefined) edges.push(`inset-block-end: ${formatLengthCss(p.bottom as Length)};`)
			if (p.start !== undefined) edges.push(`inset-inline-start: ${formatLengthCss(p.start as Length)};`)
			if (p.end !== undefined) edges.push(`inset-inline-end: ${formatLengthCss(p.end as Length)};`)
			edges.push(TRANSFORM_MUX)
			return { body: edges.join(" ") }
		}
		case "zIndex":
			return { body: `z-index: ${value === null ? "auto" : String(value)};` }
		case "pointerEvents":
			return { body: `pointer-events: ${value};` }

		case "material": {
			if (value === null) {
				return {
					body: `--ts-material-fill: initial; --ts-material-tint: initial; --ts-glass-filter: none; backdrop-filter: none; -webkit-backdrop-filter: none; background-color: var(--ts-bg-solid, transparent);`,
				}
			}
			const ref = value as { readonly name: string }
			const fb = `var(${cssVarName("material-fallback", ref.name)})`
			const tint = `var(${cssVarName("material-tint", ref.name)})`
			const blur = `var(${cssVarName("material-blur", ref.name)})`
			// Uses CSS space-toggle (`--ts-glass-on` / `--ts-glass-off`) so glass activates ONLY when
			// backdrop-filter is supported AND prefers-reduced-transparency is no-preference AND forced-colors is none!
			return {
				body: [
					`--ts-material-fill: ${fb};`,
					`--ts-material-tint: ${tint};`,
					`--ts-glass-filter: ${blur};`,
					`backdrop-filter: var(--ts-glass-on, none) var(--ts-glass-off, var(--ts-glass-filter));`,
					`-webkit-backdrop-filter: var(--ts-glass-on, none) var(--ts-glass-off, var(--ts-glass-filter));`,
					BG_COLOR_MUX,
				].join(" "),
			}
		}
		case "background": {
			if (value === null) {
				return { body: `--ts-bg-solid: initial; ${BG_COLOR_MUX}` }
			}
			return {
				body: `--ts-bg-solid: ${formatColorCss(value as StyleColor)}; ${BG_COLOR_MUX}`,
			}
		}
		case "backgroundOverlay": {
			if (value === null) {
				return { body: `--ts-bg-overlay: linear-gradient(transparent, transparent); ${BG_IMAGE_MUX}` }
			}
			const c = formatColorCss(value as StyleColor)
			return { body: `--ts-bg-overlay: linear-gradient(${c}, ${c}); ${BG_IMAGE_MUX}` }
		}
		case "backgroundGradient": {
			if (value === null) {
				return { body: `--ts-bg-grad: linear-gradient(transparent, transparent); ${BG_IMAGE_MUX}` }
			}
			return { body: `--ts-bg-grad: ${formatGradientCss(value as LinearGradient)}; ${BG_IMAGE_MUX}` }
		}
		case "color":
			return { body: `color: ${value === null ? "inherit" : formatColorCss(value as StyleColor)};` }

		case "borderColor":
			return { body: `border-color: ${value === null ? "transparent" : formatColorCss(value as StyleColor)};` }
		case "borderWidth":
			return { body: `border-width: ${value}px; border-style: ${value === 0 ? "none" : "var(--ts-border-style, solid)"};` }
		case "borderStyle":
			return { body: `--ts-border-style: ${value}; border-style: ${value};` }
		case "borderTop":
			return { body: `border-block-start: ${value === null ? "none" : formatBorderEdgeCss(value as BorderEdgeDef)};` }
		case "borderBottom":
			return { body: `border-block-end: ${value === null ? "none" : formatBorderEdgeCss(value as BorderEdgeDef)};` }
		case "borderStart":
			return { body: `border-inline-start: ${value === null ? "none" : formatBorderEdgeCss(value as BorderEdgeDef)};` }
		case "borderEnd":
			return { body: `border-inline-end: ${value === null ? "none" : formatBorderEdgeCss(value as BorderEdgeDef)};` }

		case "divideColor":
			return {
				body: value === null ? "border-block-start: none;" : `border-block-start: 1px solid ${formatColorCss(value as StyleColor)};`,
				childSuffix: " > :not([hidden]) ~ :not([hidden])",
			}
		case "divideInsetStart":
			return { body: `--ts-divide-inset-start: ${formatLengthCss(value as Length)};` }
		case "divideInsetEnd":
			return { body: `--ts-divide-inset-end: ${formatLengthCss(value as Length)};` }

		case "radiusTopStart":
			return { body: `border-start-start-radius: ${value === null ? "0px" : formatRadiusCss(value as RadiusLength)};` }
		case "radiusTopEnd":
			return { body: `border-start-end-radius: ${value === null ? "0px" : formatRadiusCss(value as RadiusLength)};` }
		case "radiusBottomStart":
			return { body: `border-end-start-radius: ${value === null ? "0px" : formatRadiusCss(value as RadiusLength)};` }
		case "radiusBottomEnd":
			return { body: `border-end-end-radius: ${value === null ? "0px" : formatRadiusCss(value as RadiusLength)};` }
		case "cornerShape":
			return { body: value === "continuous" ? "corner-shape: squircle;" : "corner-shape: round;" }

		case "ring": {
			if (value === null) return { body: `--ts-ring-shadow: 0 0 #0000; ${SHADOW_MUX}` }
			const r = value as { readonly color: StyleColor; readonly width?: number; readonly inset?: boolean }
			const inset = r.inset ? "inset " : ""
			return {
				body: `--ts-ring-shadow: ${inset}0 0 0 ${r.width ?? 1}px ${formatColorCss(r.color)}; ${SHADOW_MUX}`,
			}
		}
		case "focusRing": {
			if (value === null) return { body: "outline: none;" }
			const f = value as { readonly color: StyleColor; readonly width?: number; readonly offset?: number }
			return {
				body: `outline: ${f.width ?? 2}px solid ${formatColorCss(f.color)}; outline-offset: ${f.offset ?? 2}px;`,
			}
		}
		case "shadow": {
			if (value === null) return { body: `--ts-drop-shadow: 0 0 #0000; ${SHADOW_MUX}` }
			const val = isTokenRef(value, "shadow")
				? `var(${cssVarName("shadow", value.name)})`
				: formatShadowLayersCss(value as readonly ShadowLayer<StyleColor>[])
			return { body: `--ts-drop-shadow: ${val}; ${SHADOW_MUX}` }
		}
		case "opacity":
			return { body: `opacity: ${value};` }

		case "scale":
			return { body: `--ts-scale: ${value === null ? "1" : String(value)}; ${TRANSFORM_MUX}` }
		case "rotate":
			return { body: `--ts-rot: ${value === null ? "0deg" : `${value}deg`}; ${TRANSFORM_MUX}` }
		case "translateX":
			return {
				body: `--ts-tx: ${value === null ? "0px" : typeof value === "string" ? value : formatLengthCss(value as Length)}; ${TRANSFORM_MUX}`,
			}
		case "translateY":
			return {
				body: `--ts-ty: ${value === null ? "0px" : typeof value === "string" ? value : formatLengthCss(value as Length)}; ${TRANSFORM_MUX}`,
			}

		// Typography 8-facet role vs explicit multiplexer
		case "text": {
			const ref = value as { readonly name: string }
			return {
				body: [
					`--ts-role-font-size: var(${cssVarName("text-size", ref.name)});`,
					`--ts-role-line-height: var(${cssVarName("text-lh", ref.name)});`,
					`--ts-role-letter-spacing: var(${cssVarName("text-ls", ref.name)});`,
					`--ts-role-font-weight: var(${cssVarName("text-weight", ref.name)}, initial);`,
					`--ts-role-font-family: var(${cssVarName("text-font", ref.name)}, initial);`,
					`--ts-role-text-transform: var(${cssVarName("text-upper", ref.name)}, initial);`,
					`--ts-role-font-variant-numeric: var(${cssVarName("text-num", ref.name)}, initial);`,
					`font-size: var(--ts-explicit-font-size, var(--ts-role-font-size, inherit));`,
					`line-height: var(--ts-explicit-line-height, var(--ts-role-line-height, inherit));`,
					`letter-spacing: var(--ts-explicit-letter-spacing, var(--ts-role-letter-spacing, normal));`,
					`font-weight: var(--ts-explicit-font-weight, var(--ts-role-font-weight, inherit));`,
					`font-family: var(--ts-explicit-font-family, var(--ts-role-font-family, inherit));`,
					`text-transform: var(--ts-explicit-text-transform, var(--ts-role-text-transform, none));`,
					`font-variant-numeric: var(--ts-explicit-font-variant-numeric, var(--ts-role-font-variant-numeric, normal));`,
				].join(" "),
			}
		}
		case "font": {
			if (value === null) {
				return { body: `--ts-explicit-font-family: initial; font-family: var(--ts-role-font-family, inherit);` }
			}
			const name = isTokenRef(value, "font") ? value.name : (value as string)
			return {
				body: `--ts-explicit-font-family: var(--ts-font-${name}); font-family: var(--ts-explicit-font-family, var(--ts-role-font-family, inherit));`,
			}
		}
		case "fontSize":
			return {
				body: `--ts-explicit-font-size: ${value === null ? "initial" : `${value}px`}; font-size: var(--ts-explicit-font-size, var(--ts-role-font-size, inherit));`,
			}
		case "fontWeight": {
			const val =
				value === null
					? "initial"
					: typeof value === "number"
						? String(value)
						: `var(${cssVarName("weight", (value as { readonly name: string }).name)})`
			return {
				body: `--ts-explicit-font-weight: ${val}; font-weight: var(--ts-explicit-font-weight, var(--ts-role-font-weight, inherit));`,
			}
		}
		case "lineHeight": {
			const val =
				value === null
					? "initial"
					: typeof value === "number"
						? `${value}px`
						: String((value as { readonly multiple: number }).multiple)
			return {
				body: `--ts-explicit-line-height: ${val}; line-height: var(--ts-explicit-line-height, var(--ts-role-line-height, inherit));`,
			}
		}
		case "letterSpacing": {
			const val = value === null ? "initial" : value === "wider" ? "0.05em" : `${value}px`
			return {
				body: `--ts-explicit-letter-spacing: ${val}; letter-spacing: var(--ts-explicit-letter-spacing, var(--ts-role-letter-spacing, normal));`,
			}
		}
		case "italic":
			return { body: `font-style: ${value ? "italic" : "normal"};` }
		case "uppercase":
			return {
				body: `--ts-explicit-text-transform: ${value === null ? "initial" : value ? "uppercase" : "none"}; text-transform: var(--ts-explicit-text-transform, var(--ts-role-text-transform, none));`,
			}
		case "numeric":
			return {
				body: `--ts-explicit-font-variant-numeric: ${value === null ? "initial" : value ? "tabular-nums" : "normal"}; font-variant-numeric: var(--ts-explicit-font-variant-numeric, var(--ts-role-font-variant-numeric, normal));`,
			}
		case "textAlign":
			return { body: `text-align: ${value};` }
		case "textWrap":
			return { body: `text-wrap: ${value};` }
		case "whiteSpace":
			return { body: `--ts-whitespace: ${value}; ${WHITESPACE_MUX}` }
		case "overflowWrap":
			return { body: `overflow-wrap: ${value};` }
		case "lineClamp": {
			if (value === null) {
				return {
					body: `--ts-clamp-display: initial; --ts-clamp-overflow: initial; --ts-clamp-whitespace: initial; -webkit-line-clamp: unset; ${DISPLAY_MUX} ${OVERFLOW_MUX} ${WHITESPACE_MUX}`,
				}
			}
			return {
				body: `--ts-clamp-display: -webkit-box; --ts-clamp-overflow: hidden; --ts-clamp-whitespace: normal; -webkit-box-orient: vertical; -webkit-line-clamp: ${value}; ${DISPLAY_MUX} ${OVERFLOW_MUX} ${WHITESPACE_MUX}`,
			}
		}
		case "truncate":
			return value
				? { body: `min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;` }
				: { body: `text-overflow: clip; ${OVERFLOW_MUX} ${WHITESPACE_MUX}` }
		case "selectable":
			return { body: `user-select: ${value ? "text" : "none"};` }

		case "caretColor":
			return { body: `caret-color: ${value === null ? "auto" : formatColorCss(value as StyleColor)};` }
		case "placeholderColor":
			return {
				body: `color: ${value === null ? "inherit" : formatColorCss(value as StyleColor)};`,
				pseudo: "::placeholder",
			}
		case "selectionBackground":
			return {
				body: `background-color: ${value === null ? "Highlight" : formatColorCss(value as StyleColor)};`,
				pseudo: "::selection",
			}
		case "selectionColor":
			return {
				body: `color: ${value === null ? "HighlightText" : formatColorCss(value as StyleColor)};`,
				pseudo: "::selection",
			}
		case "objectFit":
			return { body: `object-fit: ${value};` }
		case "objectPosition":
			return { body: `object-position: ${value};` }
		case "cursor":
			return { body: `cursor: ${value};` }
		case "transition": {
			if (value === null) return { body: "transition: none;" }
			const t = value as { readonly property?: string | readonly string[]; readonly duration: unknown; readonly easing?: unknown }
			if (t.easing && isSpringSpec(t.easing)) {
				const sampled = springToCssLinear(t.easing)
				const dur =
					typeof t.duration === "number"
						? `${t.duration}ms`
						: t.duration
							? `var(${cssVarName("duration", (t.duration as { readonly name: string }).name)})`
							: `${sampled.durationMs}ms`
				return {
					body: `transition-property: ${formatTransitionProps(t.property)}; transition-duration: ${dur}; transition-timing-function: ${sampled.easing};`,
				}
			}
			const dur =
				typeof t.duration === "number"
					? `${t.duration}ms`
					: `var(${cssVarName("duration", (t.duration as { readonly name: string }).name)})`
			const ease =
				t.easing && isTokenRef(t.easing, "easing")
					? ` var(${cssVarName("easing", t.easing.name)})`
					: ""
			return {
				body: `transition-property: ${formatTransitionProps(t.property)}; transition-duration: ${dur};${ease ? ` transition-timing-function:${ease};` : ""}`,
			}
		}
		case "motion": {
			const bindings = value as MotionBindings
			const active = bindings.loop ?? bindings.enter
			if (!active) return null
			return { body: `animation: var(${cssVarName("motion", active.name)});` }
		}
		case "host": {
			const web = (value as { readonly web?: Record<string, string | number | null | undefined> })?.web
			if (!web) return null
			const decls = Object.entries(web)
				.filter(([, v]) => v !== undefined)
				.map(([k, v]) => `${k}: ${v === null ? "unset" : v};`)
			return decls.length > 0 ? { body: decls.join(" ") } : null
		}
		default:
			return null
	}
}

// Zero-specificity (`:where(...)`) guards ensure EVERY atomic rule across buckets 2..11 has exact
// specificity (0, 1, 0), so canonical bucket order (0..11) + within-bucket specificity sort ALWAYS
// determine the winner identically in layered CSS, unlayered CSS, and runtime `WebStyleSheet`!
const NOT_DISABLED = ':where(:not(:disabled, [aria-disabled="true"], [data-disabled]))'
const SELECTED_SEL = ':where([data-selected], [aria-pressed="true"], [aria-selected="true"])'
const DISABLED_SEL = ':where(:disabled, [aria-disabled="true"], [data-disabled])'

const wrapConditionCss = (
	className: string,
	condition: Condition,
	_specificity: number,
	body: string,
	pseudo: string | undefined,
	childSuffix: string | undefined,
	regularBreakpoint: number,
): string => {
	let target = `.${className}`

	if (condition.state === "disabled") {
		target += DISABLED_SEL
	} else if (condition.state === "selected") {
		target += SELECTED_SEL
	}

	let wrapHoverMedia = false
	if (condition.interaction === "hover") {
		target += `:where(:hover)${NOT_DISABLED}`
		wrapHoverMedia = true
	} else if (condition.interaction === "press") {
		target += `:where(:active)${NOT_DISABLED}`
	} else if (condition.interaction === "focus") {
		target += `:where(:focus)${NOT_DISABLED}`
	} else if (condition.interaction === "focusWithin") {
		target += `:where(:focus-within)${NOT_DISABLED}`
	} else if (condition.interaction === "focusVisible") {
		target += `:where(:focus-visible)${NOT_DISABLED}`
	}

	let fullSelector = target
	if (condition.group) {
		const gAttr = condition.group.name
			? `[data-ts-group="${escapeCssAttr(condition.group.name)}"]`
			: "[data-ts-group]"
		const selMod = condition.group.selected ? ':is([data-selected], [aria-pressed="true"], [aria-selected="true"])' : ""
		const notDisInner = ':not(:disabled, [aria-disabled="true"], [data-disabled])'
		let groupStateSel = ""
		if (condition.group.state === "hover") {
			groupStateSel = `:hover${notDisInner}`
			wrapHoverMedia = true
		} else if (condition.group.state === "press") {
			groupStateSel = `:active${notDisInner}`
		} else if (condition.group.state === "focusWithin") {
			groupStateSel = `:focus-within${notDisInner}`
		} else if (condition.group.state === "selected") {
			groupStateSel = ':is([data-selected], [aria-pressed="true"], [aria-selected="true"])'
		}
		// Guard non-selected group interactions on disabled target BEFORE appending any pseudo-element
		const guardedTarget = condition.group.state === "selected" ? target : `${target}${NOT_DISABLED}`
		fullSelector = `:where(${gAttr}${selMod}${groupStateSel}) ${guardedTarget}`
	}

	// Append scheme exclusions BEFORE childSuffix & pseudo-elements (`::placeholder`, `::selection`)!
	const tail = `${childSuffix ?? ""}${pseudo ?? ""}`
	let selectorList = `${fullSelector}${tail}`
	if (condition.scheme === "dark") {
		const notLightSubtree = ':where(:not([data-ts-scheme="light"], [data-ts-scheme="light"] *))'
		selectorList = condition.group
			? `:where(.dark, [data-ts-scheme="dark"]) ${fullSelector}${notLightSubtree}${tail}`
			: `:where(.dark, [data-ts-scheme="dark"]) ${fullSelector}${notLightSubtree}${tail}, ${fullSelector}:where(.dark, [data-ts-scheme="dark"])${tail}`
	} else if (condition.scheme === "light") {
		const notDarkSubtree = ':where(:not([data-ts-scheme="dark"], [data-ts-scheme="dark"] *))'
		selectorList = condition.group
			? `:where(:root:not(.dark), [data-ts-scheme="light"]) ${fullSelector}${notDarkSubtree}${tail}`
			: `:where(:root:not(.dark), [data-ts-scheme="light"]) ${fullSelector}${notDarkSubtree}${tail}, ${fullSelector}:where([data-ts-scheme="light"])${tail}`
	}

	let rule = `${selectorList} { ${body} }`
	if (wrapHoverMedia) rule = `@media (hover: hover) { ${rule} }`
	if (condition.sizeClass === "regular") {
		rule = `@media (width >= ${regularBreakpoint}px) { ${rule} }`
	} else if (condition.sizeClass === "compact") {
		rule = `@media (width < ${regularBreakpoint}px) { ${rule} }`
	}
	if (condition.reducedMotion) {
		rule = `@media (prefers-reduced-motion: reduce) { ${rule} }`
	}
	return rule
}

/** Compile a `Style` into deterministic atomic CSS rules (buckets 2 and 4..11). */
export const compileStyleAtoms = (s: Style, regularBreakpoint = 768): CompiledAtom[] => {
	const atoms: CompiledAtom[] = []
	for (const entry of s.entries) {
		// Bucket 2 = base (tier 0); Bucket 3 is reserved for dynamic; Buckets 4..11 = tiers 1..8
		const bucket = entry.tier === 0 ? 2 : 3 + entry.tier
		const cKey = conditionKey(entry.condition)
		for (const [prop, val] of Object.entries(entry.declarations)) {
			if (val === undefined) continue
			const compiled = compilePropertyBody(prop, val)
			if (!compiled) continue
			const id = hashString(`${bucket}|${cKey}|${prop}|${stableJson(val)}`)
			const className = `ts-${bucket}-${id}`
			const css = wrapConditionCss(
				className,
				entry.condition,
				entry.specificity,
				compiled.body,
				compiled.pseudo,
				compiled.childSuffix,
				regularBreakpoint,
			)
			atoms.push({ className, bucket, specificity: entry.specificity, css })
		}
	}
	return atoms
}

// ---------------------------------------------------------------------------
// Dynamic Inline Style Variables (Bucket 3 — beats static base, beaten by tiers 1..8!)
// ---------------------------------------------------------------------------

export interface DynamicInlinePatch {
	readonly classes: readonly string[]
	readonly vars: Readonly<Record<string, string>>
	readonly atoms: readonly CompiledAtom[]
}

const DYNAMIC_PROP_CSS: Readonly<Record<string, { readonly varName: string; readonly body: string; readonly clear: string }>> = {
	width: { varName: "--ts-dyn-w", body: "width: var(--ts-dyn-w);", clear: "auto" },
	height: { varName: "--ts-dyn-h", body: "height: var(--ts-dyn-h);", clear: "auto" },
	minWidth: { varName: "--ts-dyn-minw", body: "min-width: var(--ts-dyn-minw);", clear: "auto" },
	maxWidth: { varName: "--ts-dyn-maxw", body: "max-width: var(--ts-dyn-maxw);", clear: "none" },
	minHeight: { varName: "--ts-dyn-minh", body: "min-height: var(--ts-dyn-minh);", clear: "auto" },
	maxHeight: { varName: "--ts-dyn-maxh", body: "max-height: var(--ts-dyn-maxh);", clear: "none" },
	aspectRatio: { varName: "--ts-dyn-ar", body: "aspect-ratio: var(--ts-dyn-ar);", clear: "auto" },
	paddingTop: { varName: "--ts-dyn-pt", body: "padding-block-start: var(--ts-dyn-pt);", clear: "0px" },
	paddingBottom: { varName: "--ts-dyn-pb", body: "padding-block-end: var(--ts-dyn-pb);", clear: "0px" },
	paddingStart: { varName: "--ts-dyn-ps", body: "padding-inline-start: var(--ts-dyn-ps);", clear: "0px" },
	paddingEnd: { varName: "--ts-dyn-pe", body: "padding-inline-end: var(--ts-dyn-pe);", clear: "0px" },
	marginTop: { varName: "--ts-dyn-mt", body: "margin-block-start: var(--ts-dyn-mt);", clear: "0px" },
	marginBottom: { varName: "--ts-dyn-mb", body: "margin-block-end: var(--ts-dyn-mb);", clear: "0px" },
	marginStart: { varName: "--ts-dyn-ms", body: "margin-inline-start: var(--ts-dyn-ms);", clear: "0px" },
	marginEnd: { varName: "--ts-dyn-me", body: "margin-inline-end: var(--ts-dyn-me);", clear: "0px" },
	columnGap: { varName: "--ts-dyn-cgap", body: "column-gap: var(--ts-dyn-cgap);", clear: "0px" },
	rowGap: { varName: "--ts-dyn-rgap", body: "row-gap: var(--ts-dyn-rgap);", clear: "0px" },
	grow: { varName: "--ts-dyn-grow", body: "flex-grow: var(--ts-dyn-grow);", clear: "0" },
	shrink: { varName: "--ts-dyn-shrink", body: "flex-shrink: var(--ts-dyn-shrink);", clear: "1" },
	radiusTopStart: { varName: "--ts-dyn-rts", body: "border-start-start-radius: var(--ts-dyn-rts);", clear: "0px" },
	radiusTopEnd: { varName: "--ts-dyn-rte", body: "border-start-end-radius: var(--ts-dyn-rte);", clear: "0px" },
	radiusBottomStart: { varName: "--ts-dyn-rbs", body: "border-end-start-radius: var(--ts-dyn-rbs);", clear: "0px" },
	radiusBottomEnd: { varName: "--ts-dyn-rbe", body: "border-end-end-radius: var(--ts-dyn-rbe);", clear: "0px" },
	background: {
		varName: "--ts-dyn-bg",
		body: `--ts-bg-solid: var(--ts-dyn-bg); ${BG_COLOR_MUX}`,
		clear: "transparent",
	},
	backgroundOverlay: {
		varName: "--ts-dyn-ov",
		body: `--ts-bg-overlay: linear-gradient(var(--ts-dyn-ov), var(--ts-dyn-ov)); ${BG_IMAGE_MUX}`,
		clear: "transparent",
	},
	color: { varName: "--ts-dyn-color", body: "color: var(--ts-dyn-color);", clear: "inherit" },
	borderColor: { varName: "--ts-dyn-bc", body: "border-color: var(--ts-dyn-bc);", clear: "transparent" },
	borderWidth: {
		varName: "--ts-dyn-bw",
		body: "border-width: var(--ts-dyn-bw); border-style: var(--ts-border-style, solid);",
		clear: "0px",
	},
	opacity: { varName: "--ts-dyn-op", body: "opacity: var(--ts-dyn-op);", clear: "1" },
	scale: { varName: "--ts-dyn-scale", body: `--ts-scale: var(--ts-dyn-scale); ${TRANSFORM_MUX}`, clear: "1" },
	rotate: { varName: "--ts-dyn-rot", body: `--ts-rot: var(--ts-dyn-rot); ${TRANSFORM_MUX}`, clear: "0deg" },
	translateX: { varName: "--ts-dyn-tx", body: `--ts-tx: var(--ts-dyn-tx); ${TRANSFORM_MUX}`, clear: "0px" },
	translateY: { varName: "--ts-dyn-ty", body: `--ts-ty: var(--ts-dyn-ty); ${TRANSFORM_MUX}`, clear: "0px" },
	fontSize: {
		varName: "--ts-dyn-fs",
		body: "--ts-explicit-font-size: var(--ts-dyn-fs); font-size: var(--ts-explicit-font-size, var(--ts-role-font-size, inherit));",
		clear: "initial",
	},
	lineHeight: {
		varName: "--ts-dyn-lh",
		body: "--ts-explicit-line-height: var(--ts-dyn-lh); line-height: var(--ts-explicit-line-height, var(--ts-role-line-height, inherit));",
		clear: "initial",
	},
	letterSpacing: {
		varName: "--ts-dyn-ls",
		body: "--ts-explicit-letter-spacing: var(--ts-dyn-ls); letter-spacing: var(--ts-explicit-letter-spacing, var(--ts-role-letter-spacing, normal));",
		clear: "initial",
	},
	zIndex: { varName: "--ts-dyn-z", body: "z-index: var(--ts-dyn-z);", clear: "auto" },
	hidden: { varName: "--ts-dyn-vis", body: `--ts-visibility: var(--ts-dyn-vis); ${DISPLAY_MUX}`, clear: "initial" },
	pointerEvents: { varName: "--ts-dyn-pevt", body: "pointer-events: var(--ts-dyn-pevt);", clear: "auto" },
}

const formatDynamicVarValue = (prop: string, val: unknown): string | null => {
	const spec = DYNAMIC_PROP_CSS[prop]
	if (!spec) return null
	if (val === null) return spec.clear
	if (val === undefined) return null
	switch (prop) {
		case "width":
		case "height":
		case "minWidth":
		case "maxWidth":
		case "minHeight":
		case "maxHeight":
		case "paddingTop":
		case "paddingBottom":
		case "paddingStart":
		case "paddingEnd":
		case "marginTop":
		case "marginBottom":
		case "marginStart":
		case "marginEnd":
		case "columnGap":
		case "rowGap":
			return formatLengthCss(val as SizeLength)
		case "radiusTopStart":
		case "radiusTopEnd":
		case "radiusBottomStart":
		case "radiusBottomEnd":
			return formatRadiusCss(val as RadiusLength)
		case "translateX":
		case "translateY":
			return typeof val === "string" ? val : formatLengthCss(val as Length)
		case "rotate":
			return `${val}deg`
		case "borderWidth":
		case "fontSize":
			return `${val}px`
		case "lineHeight":
			return typeof val === "number" ? `${val}px` : String((val as { readonly multiple: number }).multiple)
		case "letterSpacing":
			return val === "wider" ? "0.05em" : `${val}px`
		case "opacity":
		case "scale":
		case "grow":
		case "shrink":
		case "zIndex":
		case "aspectRatio":
			return String(val)
		case "hidden":
			return val ? "none" : "initial"
		case "pointerEvents":
			return String(val)
		case "background":
		case "backgroundOverlay":
		case "color":
		case "borderColor":
			return formatColorCss(val as StyleColor)
		default:
			return null
	}
}

export const compileDynamicInline = (decls: CanonicalDeclarations): DynamicInlinePatch => {
	const classes: string[] = []
	const vars: Record<string, string> = {}
	const atoms: CompiledAtom[] = []
	for (const [prop, val] of Object.entries(decls)) {
		if (val === undefined) continue
		const spec = DYNAMIC_PROP_CSS[prop]
		const formatted = formatDynamicVarValue(prop, val)
		if (!spec || formatted === null) continue
		const className = `ts-dyn-${prop}`
		classes.push(className)
		vars[spec.varName] = formatted
		atoms.push({ className, bucket: 3, specificity: 0, css: `.${className} { ${spec.body} }` })
	}
	return { classes, vars, atoms }
}

/** Static helper rules for all dynamic properties (for static `generateCss` when `DynamicStyle`s are passed). */
export const emitAllDynamicRulesCss = (): string =>
	Object.entries(DYNAMIC_PROP_CSS)
		.map(([prop, spec]) => `.ts-dyn-${prop} { ${spec.body} }`)
		.join("\n")

// ---------------------------------------------------------------------------
// Scope-Managed Runtime `WebStyleSheet` (12 Fixed Buckets, Zero Module Globals)
// ---------------------------------------------------------------------------

export const WEB_BUCKET_COUNT = 12

export interface WebStyleSheet {
	readonly applyStyle: (node: HTMLElement, style: Style | undefined) => void
	readonly applyTheme: (node: HTMLElement, theme: AnyTheme | undefined) => void
	readonly ensureTokens: (data: TokenSystemData) => void
	readonly dispose: () => void
}

export const createWebStyleSheet = (doc: Document = document): WebStyleSheet => {
	const buckets: HTMLStyleElement[] = []
	for (let i = 0; i < WEB_BUCKET_COUNT; i++) {
		const el = doc.createElement("style")
		el.dataset.tsBucket = String(i)
		doc.head.append(el)
		buckets.push(el)
	}
	buckets[0]!.textContent = BASE_RESET_CSS

	const emittedTokens = new Set<string>()
	const emittedThemes = new Set<string>()
	const emittedAtoms = new Set<string>()
	const bucketAtoms: CompiledAtom[][] = Array.from({ length: WEB_BUCKET_COUNT }, () => [])
	const appliedClasses = new WeakMap<HTMLElement, readonly string[]>()
	const appliedVars = new WeakMap<HTMLElement, readonly string[]>()
	let regularBreakpoint = 768

	const appendToBucket = (index: number, css: string) => {
		if (!css) return
		const el = buckets[index]!
		el.textContent = el.textContent ? `${el.textContent}\n${css}` : css
	}

	const insertAtom = (atom: CompiledAtom) => {
		if (emittedAtoms.has(atom.className)) return
		emittedAtoms.add(atom.className)
		const list = bucketAtoms[atom.bucket]!
		// Fast path: append when specificity is >= last item (common case)
		const last = list[list.length - 1]
		if (!last || atom.specificity > last.specificity || (atom.specificity === last.specificity && atom.className >= last.className)) {
			list.push(atom)
			appendToBucket(atom.bucket, atom.css)
			return
		}
		// Maintain deterministic (specificity, className) order inside the bucket regardless of mount order
		let lo = 0
		let hi = list.length
		while (lo < hi) {
			const mid = (lo + hi) >>> 1
			const cur = list[mid]!
			const cmp = cur.specificity - atom.specificity || cur.className.localeCompare(atom.className)
			if (cmp < 0) lo = mid + 1
			else hi = mid
		}
		list.splice(lo, 0, atom)
		buckets[atom.bucket]!.textContent = list.map((a) => a.css).join("\n")
	}

	const ensureTokens = (data: TokenSystemData) => {
		if (emittedTokens.has(data.id)) return
		emittedTokens.add(data.id)
		regularBreakpoint = data.regularBreakpoint
		appendToBucket(1, emitRootTokensCss(data))
	}

	const ensureTheme = (theme: ThemeData) => {
		ensureTokens(theme.root)
		if (theme.parent) ensureTheme(theme.parent)
		if (emittedThemes.has(theme.id)) return
		emittedThemes.add(theme.id)
		appendToBucket(1, emitThemeCss(theme))
	}

	const applyStyle = (node: HTMLElement, s: Style | undefined) => {
		const prevClasses = appliedClasses.get(node)
		if (prevClasses) {
			for (const c of prevClasses) node.classList.remove(c)
		}
		const prevVars = appliedVars.get(node)
		if (prevVars) {
			for (const v of prevVars) node.style.removeProperty(v)
		}
		if (!s) {
			appliedClasses.delete(node)
			appliedVars.delete(node)
			return
		}
		for (const owner of getStyleTokenOwners(s)) ensureTokens(owner)

		const nextClasses: string[] = []
		const atoms = compileStyleAtoms(s, regularBreakpoint)
		for (const atom of atoms) {
			insertAtom(atom)
			node.classList.add(atom.className)
			nextClasses.push(atom.className)
		}

		if (s.dynamic) {
			const dyn = compileDynamicInline(s.dynamic)
			for (const atom of dyn.atoms) {
				insertAtom(atom)
			}
			for (const c of dyn.classes) {
				node.classList.add(c)
				nextClasses.push(c)
			}
			const nextVars: string[] = []
			for (const [k, v] of Object.entries(dyn.vars)) {
				node.style.setProperty(k, v)
				nextVars.push(k)
			}
			appliedVars.set(node, nextVars)
		} else {
			appliedVars.delete(node)
		}

		appliedClasses.set(node, nextClasses)
	}

	const applyTheme = (node: HTMLElement, theme: AnyTheme | undefined) => {
		if (!theme) {
			delete node.dataset.tsTheme
			delete node.dataset.tsScheme
			return
		}
		const data = getThemeData(theme)
		ensureTheme(data)
		node.dataset.tsTheme = data.id
		if (data.colorScheme === "dark" || data.colorScheme === "light") {
			node.dataset.tsScheme = data.colorScheme
		} else {
			delete node.dataset.tsScheme
		}
	}

	const dispose = () => {
		for (const el of buckets) el.remove()
		buckets.length = 0
		emittedTokens.clear()
		emittedThemes.clear()
		emittedAtoms.clear()
	}

	return { applyStyle, applyTheme, ensureTokens, dispose }
}

interface SharedDocumentSheet {
	readonly sheet: WebStyleSheet
	readonly sentinel: HTMLStyleElement
	refs: number
	standalone: boolean
}

const sharedDocumentSheets = new WeakMap<Document, SharedDocumentSheet>()

const ensureSharedDocumentSheet = (doc: Document): SharedDocumentSheet => {
	let entry = sharedDocumentSheets.get(doc)
	if (entry && !entry.sentinel.isConnected) {
		sharedDocumentSheets.delete(doc)
		entry = undefined
	}
	if (!entry) {
		const before = doc.head.children.length
		const sheet = createWebStyleSheet(doc)
		const sentinel = doc.head.children[before] as HTMLStyleElement
		entry = { sheet, sentinel, refs: 0, standalone: false }
		sharedDocumentSheets.set(doc, entry)
	}
	return entry
}

/**
 * Acquire a ref-counted handle to the document's shared 12-bucket `WebStyleSheet`.
 *
 * Used by `WebHost.layer()` so multiple hosts or imperative web extensions on the same
 * `Document` share one single set of 12 `<style data-ts-bucket>` elements instead of
 * mounting duplicate style buckets. Calling `dispose()` on the returned handle releases
 * this acquisition and removes the `<style>` elements once all owners have released (unless
 * imperative callers created a standalone sheet via `getDocumentStyleSheet` prior to host mount).
 */
export const acquireDocumentStyleSheet = (doc: Document = document): WebStyleSheet => {
	const entry = ensureSharedDocumentSheet(doc)
	entry.refs += 1
	let released = false
	return {
		applyStyle: entry.sheet.applyStyle,
		applyTheme: entry.sheet.applyTheme,
		ensureTokens: entry.sheet.ensureTokens,
		dispose: () => {
			if (released) return
			released = true
			entry.refs = Math.max(0, entry.refs - 1)
			if (entry.refs === 0 && !entry.standalone) {
				sharedDocumentSheets.delete(doc)
				entry.sheet.dispose()
			}
		},
	}
}

/**
 * Borrow the document's shared 12-bucket `WebStyleSheet` for imperative DOM extensions
 * (`BrandPanel`, `GifPicker`, `HtmlRender`, etc.) without mounting a second set of
 * `<style data-ts-bucket>` tags. Shares the active `WebHost`'s buckets whenever present.
 */
export const getDocumentStyleSheet = (doc: Document = document): WebStyleSheet => {
	const entry = ensureSharedDocumentSheet(doc)
	if (entry.refs === 0) entry.standalone = true
	return {
		applyStyle: entry.sheet.applyStyle,
		applyTheme: entry.sheet.applyTheme,
		ensureTokens: entry.sheet.ensureTokens,
		dispose: () => {
			entry.standalone = false
			if (entry.refs === 0) {
				sharedDocumentSheets.delete(doc)
				entry.sheet.dispose()
			}
		},
	}
}
