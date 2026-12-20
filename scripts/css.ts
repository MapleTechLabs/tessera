/**
 * Tessera CSS compiler (`docs/style-language.md`):
 * Compiles a style system or linked program into clean, self-contained CSS:
 * - Custom properties for palette, host colour channels, semantic colour roles, typography, spacing,
 *   radii, durations, easings, and structured shadows.
 * - First-class Surface scoping with zero-specificity mutated-token resets (`:where([data-ts-surface])`),
 *   transitive reverse-dependency token re-emission, and compile-time equivalence-class `@scope`
 *   donuts (emitting both `:where(:scope)<sel>` self and `<sel>` descendant selectors).
 * - Uniform targeting for `primitive` (`[data-ts]`), `extension` (`[data-ts="ext"][data-ext]`), and
 *   `role` (`[data-ts-role]`).
 * - Composed shadow (`--ts-ring-shadow` + `--ts-drop-shadow`), transform (`--ts-tx/ty/rot/scale`),
 *   and background-image (`--ts-bg-overlay` + `--ts-bg-grad`) layers reset on every box to prevent
 *   CSS custom-property inheritance leaks.
 * - Pseudo-element rules (`::placeholder`, `::selection`), container dividers (`divideColor`),
 *   structural overlay/underlay pins, hover/focus-within groups, and motion keyframes.
 */
import { Effect } from "effect"
import { StyleContractError, type StyleValidationError } from "../src/style/errors.ts"
import { linkSheets, StyleProgram, type LinkedSheets, type SheetSource } from "../src/style/link.ts"
import {
	isInteractionState,
	normalizePartSpec,
	normalizeShadowToken,
	type ResolvedSurface,
	flattenRecipe,
	type CompiledRecipe,
	type ResolvedSurfaceGraph,
	targetKey,
	targetOf,
} from "../src/style/normalize.ts"
import type {
	AnyRecipe,
	CanonicalDeclarations,
	CanonicalLength,
	CanonicalMaxSizeLength,
	CanonicalOverlayPin,
	CanonicalRadius,
	CanonicalSizeLength,
	CanonicalTransformOffset,
	ColorExpr,
	ColorValue,
	InteractionState,
	Keyframe,
	Offset,
	Pose,
	RecipeTarget,
	ShadowLayer,
	State,
	Tokens,
} from "../src/style/schema.ts"

/** Default size-class breakpoint on the web: `regular` from 48rem (768px) up. */
export const REGULAR_MEDIA = "(width >= 48rem)"

const regularMediaOf = (tokens: Tokens): string =>
	tokens.regularBreakpoint === undefined || tokens.regularBreakpoint === 768
		? REGULAR_MEDIA
		: `(width >= ${tokens.regularBreakpoint}px)`

const safe = (name: string) => name.replaceAll(".", "_")
const kebab = (name: string) =>
	name.startsWith("--") ? name : name.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)
const roundPct = (fraction: number) => Math.round(fraction * 1_000_000) / 10_000

export const colorVar = (name: string) =>
	name.startsWith("palette.") ? `var(--ts-palette-${safe(name.slice(8))})` : `var(--ts-color-${safe(name)})`
const hostColorVar = (name: string) => `var(--ts-host-color-${safe(name)})`
const spaceVar = (step: string) => `var(--ts-space-${safe(step)})`
const radiusVar = (name: string) => `var(--ts-radius-${safe(name)})`

export const colorCss = (expr: ColorExpr<string, string>): string => {
	if ("literal" in expr) return expr.literal
	if ("host" in expr) return hostColorVar(expr.host)
	if ("ref" in expr) return colorVar(expr.ref)
	if ("mix" in expr) {
		const space = expr.space ?? "oklab"
		return `color-mix(in ${space}, ${colorCss(expr.mix[0])} ${expr.mix[1]}%, ${colorCss(expr.mix[2])})`
	}
	const percent = roundPct(expr.alpha[1])
	return `color-mix(in oklab, ${colorCss(expr.alpha[0])} ${percent}%, transparent)`
}

const colorValueCss = (value: ColorValue<string, string>): string => {
	if (value === "transparent") return "transparent"
	if (typeof value === "string") return colorVar(value)
	if ("light" in value && "dark" in value) {
		const l = colorCss(value.light)
		const d = colorCss(value.dark)
		return l === d ? l : `light-dark(${l}, ${d})`
	}
	return colorCss(value)
}

const pxCss = (n: number) => (n === 0 ? "0" : `${n}px`)

const shadowLayersCss = (layers: ReadonlyArray<ShadowLayer<string, string>>): string =>
	layers.length === 0
		? "none"
		: layers
				.map((l) => {
					const prefix = l.inset ? "inset " : ""
					const spread = l.spread !== undefined && l.spread !== 0 ? ` ${pxCss(l.spread)}` : ""
					return `${prefix}${pxCss(l.x)} ${pxCss(l.y)} ${pxCss(l.blur)}${spread} ${colorValueCss(l.color)}`
				})
				.join(", ")

const shadowTokenCss = (shadow: Tokens["shadow"][string], scheme: "light" | "dark"): string => {
	const side = shadow[scheme]
	return typeof side === "string" ? side : shadowLayersCss(side)
}

/** A palette step the host may set at runtime (brand preset, ink tint) reads the host's variable first. */
const paletteValue = (tokens: Tokens, name: string, value: string) => {
	const host = tokens.hostPalette?.find((entry) => name.startsWith(entry.prefix))
	return host === undefined ? value : `var(${host.cssPrefix}${name.slice(host.prefix.length)}, ${value})`
}

const sameExpr = (a: ColorExpr<string, string>, b: ColorExpr<string, string>) =>
	JSON.stringify(a) === JSON.stringify(b)

const typeFacets = [
	"font-size",
	"line-height",
	"letter-spacing",
	"font-weight",
	"font-family",
	"font-feature-settings",
	"font-variant-numeric",
	"text-transform",
] as const
const family = (font: string) => (font === "mono" || font === "sans" ? `var(--ts-font-${font})` : font)
const features = (font: string) =>
	font === "mono"
		? 'var(--ts-font-mono-features, "zero")'
		: font === "sans"
			? "var(--ts-font-sans-features, normal)"
			: "normal"
const fontWeight = (weight: string | number) =>
	typeof weight === "number" ? String(weight) : `var(--ts-weight-${safe(weight)})`
const displayRule = "display: var(--ts-visibility, var(--ts-clamp-display, var(--ts-layout, revert)));"

const block = (selector: string, lines: ReadonlyArray<string>, indent = "") =>
	`${indent}${selector} {\n${lines.map((line) => `${indent}\t${line}`).join("\n")}\n${indent}}`

const emitTokenLines = (
	tokens: Tokens,
	filter?: {
		readonly hostColors?: ReadonlySet<string>
		readonly colors?: ReadonlySet<string>
		readonly space?: ReadonlySet<string>
		readonly radius?: ReadonlySet<string>
		readonly text?: ReadonlySet<string>
		readonly duration?: ReadonlySet<string>
		readonly materials?: ReadonlySet<string>
		readonly shadows?: ReadonlySet<string>
		readonly includeBase?: boolean
	},
): { light: string[]; dark: string[]; regular: string[] } => {
	const light: string[] = []
	const dark: string[] = []
	const regular: string[] = []
	const includeBase = filter?.includeBase ?? true

	if (includeBase) {
		for (const [name, value] of Object.entries(tokens.palette))
			light.push(`--ts-palette-${safe(name)}: ${paletteValue(tokens, name, value)};`)
	}

	for (const [name, spec] of Object.entries(tokens.hostColor ?? {})) {
		if (filter?.hostColors !== undefined && !filter.hostColors.has(name)) continue
		const lightFb = colorCss(spec.fallback.light)
		const darkFb = colorCss(spec.fallback.dark)
		const lightVal = spec.cssVar !== undefined ? `var(${spec.cssVar}, ${lightFb})` : lightFb
		const darkVal = spec.cssVar !== undefined ? `var(${spec.cssVar}, ${darkFb})` : darkFb
		light.push(`--ts-host-color-${safe(name)}: ${lightVal};`)
		if (darkVal !== lightVal) dark.push(`--ts-host-color-${safe(name)}: ${darkVal};`)
	}

	for (const [name, value] of Object.entries(tokens.color)) {
		if (filter?.colors !== undefined && !filter.colors.has(name)) continue
		light.push(`--ts-color-${safe(name)}: ${colorCss(value.light)};`)
		if (!sameExpr(value.light, value.dark))
			dark.push(`--ts-color-${safe(name)}: ${colorCss(value.dark)};`)
	}

	if (includeBase) {
		light.push(`--ts-font-sans: ${tokens.font.sans};`, `--ts-font-mono: ${tokens.font.mono};`)
		if (tokens.font.sansFeatures !== undefined)
			light.push(`--ts-font-sans-features: ${tokens.font.sansFeatures};`)
		if (tokens.font.monoFeatures !== undefined)
			light.push(`--ts-font-mono-features: ${tokens.font.monoFeatures};`)
		for (const [wName, wVal] of Object.entries(tokens.font.weight))
			light.push(`--ts-weight-${safe(wName)}: ${wVal};`)
	}

	for (const [role, metrics] of Object.entries(tokens.text)) {
		if (filter?.text !== undefined && !filter.text.has(role)) continue
		light.push(
			`--ts-text-${role}-size: ${metrics.compact.size}px;`,
			`--ts-text-${role}-leading: ${metrics.compact.lineHeight}px;`,
		)
		regular.push(
			`--ts-text-${role}-size: ${metrics.regular.size}px;`,
			`--ts-text-${role}-leading: ${metrics.regular.lineHeight}px;`,
		)
		light.push(
			`--ts-text-${role}-tracking: ${metrics.compact.tracking ?? 0}px;`,
			`--ts-text-${role}-family: ${metrics.font ? family(metrics.font) : "initial"};`,
			`--ts-text-${role}-features: ${metrics.font ? features(metrics.font) : "initial"};`,
			`--ts-text-${role}-weight: ${metrics.weight === undefined ? "initial" : fontWeight(metrics.weight)};`,
			`--ts-text-${role}-numeric: ${metrics.numeric ? "tabular-nums" : "initial"};`,
			`--ts-text-${role}-case: ${metrics.uppercase ? "uppercase" : "initial"};`,
		)
		regular.push(`--ts-text-${role}-tracking: ${metrics.regular.tracking ?? 0}px;`)
	}

	for (const [step, px] of Object.entries(tokens.space)) {
		if (filter?.space !== undefined && !filter.space.has(step)) continue
		light.push(`--ts-space-${safe(step)}: ${px}px;`)
	}
	for (const [name, px] of Object.entries(tokens.radius)) {
		if (filter?.radius !== undefined && !filter.radius.has(name)) continue
		light.push(`--ts-radius-${safe(name)}: ${px}px;`)
	}
	for (const [name, ms] of Object.entries(tokens.duration)) {
		if (filter?.duration !== undefined && !filter.duration.has(name)) continue
		light.push(`--ts-duration-${safe(name)}: ${ms}ms;`)
	}
	if (includeBase) {
		for (const [name, curve] of Object.entries(tokens.easing))
			light.push(`--ts-ease-${safe(name)}: cubic-bezier(${curve.join(", ")});`)
	}
	for (const [name, material] of Object.entries(tokens.material ?? {})) {
		if (filter?.materials && !filter.materials.has(name)) continue
		const key = safe(name)
		const fallback = colorValueCss(material.fallback)
		light.push(
			`--ts-material-color-${key}: ${fallback};`,
			`--ts-material-tint-${key}: ${material.variant === "regular" ? "68%" : "28%"};`,
		)
		// Re-resolve references at the theme boundary, including inherited semantic colors.
		dark.push(`--ts-material-color-${key}: ${fallback};`)
	}
	for (const [name, shadow] of Object.entries(tokens.shadow)) {
		if (filter?.shadows !== undefined && !filter.shadows.has(name)) continue
		const l = shadowTokenCss(shadow, "light")
		const d = shadowTokenCss(shadow, "dark")
		light.push(`--ts-shadow-${safe(name)}: ${l};`)
		if (d !== l || includeBase) dark.push(`--ts-shadow-${safe(name)}: ${d};`)
	}

	return { light, dark, regular }
}

const tokenAndResetBlocks = (tokens: Tokens, useLayers: boolean): { tokensCss: string; resetCss: string } => {
	const { light, dark, regular } = emitTokenLines(tokens)
	const media = regularMediaOf(tokens)
	const tokensParts = [
		block(":root", light),
		...(dark.length > 0 ? [block(".dark", dark)] : []),
		...(regular.length > 0 ? [`@media ${media} {\n${block(":root", regular, "\t")}\n}`] : []),
	]

	const box = ":where([data-ts], [data-ts-part], [data-ts-slot], [data-ts-role])"
	const hasMaterials = Object.keys(tokens.material ?? {}).length > 0
	const resetParts = [
		block(box, [
			"box-sizing: border-box;",
			"margin: 0;",
			"padding: 0;",
			"border: 0 solid transparent;",
			"background: none;",
			"color: inherit;",
			"font: inherit;",
			"letter-spacing: inherit;",
			"text-align: inherit;",
			"text-decoration: none;",
			"appearance: none;",
			"--ts-visibility: initial;",
			"--ts-layout: initial;",
			"--ts-clamp-display: initial;",
			"--ts-clamp-overflow: initial;",
			"--ts-clamp-whitespace: initial;",
			"--ts-overflow: initial;",
			"--ts-whitespace: initial;",
			...typeFacets.flatMap((property) => [
				`--ts-role-${property}: initial;`,
				`--ts-explicit-${property}: initial;`,
			]),
			"--ts-ring-shadow: 0 0 #0000;",
			"--ts-drop-shadow: 0 0 #0000;",
			"--ts-tx: 0px;",
			"--ts-ty: 0px;",
			"--ts-rot: 0deg;",
			"--ts-scale: 1;",
			"--ts-bg-overlay: linear-gradient(transparent, transparent);",
			...(hasMaterials
				? ["--ts-bg-solid: initial;", "--ts-material-fill: initial;", "--ts-material-tint: initial;"]
				: []),
			"--ts-bg-grad: none;",
		]),
		block(":where([data-ts], [data-ts-part], [data-ts-slot], [data-ts-role])[hidden]", [
			"display: none !important;",
		]),
		block(":where([data-ts]:not([data-ts] *))", [
			"font-family: var(--ts-font-sans);",
			...(tokens.font.sansFeatures !== undefined
				? ["font-feature-settings: var(--ts-font-sans-features);"]
				: []),
			"font-variation-settings: normal;",
			"-webkit-font-smoothing: antialiased;",
			"-moz-osx-font-smoothing: grayscale;",
			"text-rendering: optimizeLegibility;",
		]),
	]

	// Keep the opaque fallback on browsers without a transparency preference or backdrop support.
	if (hasMaterials)
		resetParts.push(`@supports ((backdrop-filter: blur(1px)) or (-webkit-backdrop-filter: blur(1px))) and (color: color-mix(in srgb, white, transparent)) {
 @media (prefers-reduced-transparency: no-preference) and (forced-colors: none) {
${block(box, ["--ts-glass-filter: blur(20px) saturate(150%);", "--ts-glass-tint: color-mix(in srgb, var(--ts-material-fill) var(--ts-material-tint), transparent);"], "\t\t")}
 }
}`)

	const resetCss = useLayers ? `@layer ts.reset {\n${resetParts.join("\n\n")}\n}` : resetParts.join("\n\n")

	return { tokensCss: tokensParts.join("\n\n"), resetCss }
}

const surfaceTokenBlocks = (graph: ResolvedSurfaceGraph, media: string): string => {
	if (graph.surfaces.size === 0) return ""
	const out: string[] = []

	// Zero-specificity reset of ONLY tokens mutated by any surface so nested non-extending surfaces
	// revert cleanly to root values instead of inheriting an outer surface's tokens.
	const hasAnyMutated =
		graph.allAffectedColors.size > 0 ||
		graph.allAffectedMaterials.size > 0 ||
		graph.allAffectedShadows.size > 0 ||
		graph.allAffectedHostColors.size > 0 ||
		graph.allAffectedSpace.size > 0 ||
		graph.allAffectedRadius.size > 0 ||
		graph.allAffectedText.size > 0 ||
		graph.allAffectedDuration.size > 0

	if (hasAnyMutated) {
		const reset = emitTokenLines(graph.rootTokens, {
			includeBase: false,
			hostColors: graph.allAffectedHostColors,
			colors: graph.allAffectedColors,
			space: graph.allAffectedSpace,
			radius: graph.allAffectedRadius,
			text: graph.allAffectedText,
			duration: graph.allAffectedDuration,
			materials: graph.allAffectedMaterials,
			shadows: graph.allAffectedShadows,
		})
		if (reset.light.length > 0) out.push(block(":where([data-ts-surface])", reset.light))
		if (reset.dark.length > 0)
			out.push(block(":where(.dark [data-ts-surface], .dark[data-ts-surface])", reset.dark))
		if (reset.regular.length > 0)
			out.push(`@media ${media} {\n${block(":where([data-ts-surface])", reset.regular, "\t")}\n}`)
	}

	for (const surf of graph.surfaces.values()) {
		const lines = emitTokenLines(surf.tokens, {
			includeBase: false,
			hostColors: surf.overriddenHostColors,
			colors: surf.affectedColors,
			space: surf.overriddenSpace,
			radius: surf.overriddenRadius,
			text: surf.overriddenText,
			duration: surf.overriddenDuration,
			materials: surf.affectedMaterials,
			shadows: surf.affectedShadows,
		})
		const lightLines = [...lines.light]
		if (surf.colorScheme !== undefined) {
			if (typeof surf.colorScheme === "string") {
				lightLines.unshift(`color-scheme: ${surf.colorScheme};`)
			} else if (surf.colorScheme.cssVar !== undefined) {
				const fallback =
					graph.rootTokens.hostScheme?.[surf.colorScheme.hostScheme]?.fallback ?? "light"
				lightLines.unshift(`color-scheme: var(${surf.colorScheme.cssVar}, ${fallback});`)
			}
		}
		const sel = `[data-ts-surface="${surf.name}"]`
		if (lightLines.length > 0) out.push(block(sel, lightLines))
		if (lines.dark.length > 0) out.push(block(`:is(.dark ${sel}, .dark${sel})`, lines.dark))
		if (lines.regular.length > 0) out.push(`@media ${media} {\n${block(sel, lines.regular, "\t")}\n}`)
	}

	return out.join("\n\n")
}

// ---------------------------------------------------------------------------
// Canonical Declaration -> CSS Emission
// ---------------------------------------------------------------------------

const lengthCss = (len: CanonicalLength): string => {
	if (len.kind === "px") return pxCss(len.px)
	const base = spaceVar(len.step)
	const signed = len.negate ? `calc(${base} * -1)` : base
	if (len.offset === undefined || len.offset === 0) return signed
	const op = len.offset < 0 ? "-" : "+"
	const mag = Math.abs(len.offset)
	return len.negate ? `calc(${base} * -1 ${op} ${mag}px)` : `calc(${base} ${op} ${mag}px)`
}

const sizeLengthCss = (len: CanonicalSizeLength): string => {
	if (len.kind === "full") return "100%"
	if (len.kind === "auto") return "auto"
	if (len.kind === "pct") return `${len.pct}%`
	return lengthCss(len)
}

const maxSizeLengthCss = (len: CanonicalMaxSizeLength): string => {
	if (len.kind === "full") return "100%"
	if (len.kind === "none") return "none"
	if (len.kind === "pct") return `${len.pct}%`
	return lengthCss(len)
}

const transformOffsetCss = (off: CanonicalTransformOffset): string =>
	off.kind === "pct" ? `${off.pct}%` : lengthCss(off)

const radiusCss = (rad: CanonicalRadius): string =>
	rad.kind === "token" ? radiusVar(rad.token) : pxCss(rad.px)

const sameLen = (a: CanonicalLength | undefined, b: CanonicalLength | undefined): boolean =>
	a !== undefined && b !== undefined && JSON.stringify(a) === JSON.stringify(b)

const sameRad = (a: CanonicalRadius | undefined, b: CanonicalRadius | undefined): boolean =>
	a !== undefined && b !== undefined && JSON.stringify(a) === JSON.stringify(b)

interface EmittedDecls {
	readonly main: ReadonlyArray<string>
	readonly pseudo: ReadonlyArray<{ readonly suffix: string; readonly lines: ReadonlyArray<string> }>
	readonly children: ReadonlyArray<{ readonly suffix: string; readonly lines: ReadonlyArray<string> }>
}

const pinCssLines = (pin: CanonicalOverlayPin): ReadonlyArray<string> => {
	const out: string[] = ["position: absolute;"]
	if (pin.at === "fill") {
		out.push(`inset-block-start: ${pin.top !== undefined ? lengthCss(pin.top) : "0"};`)
		out.push(`inset-block-end: ${pin.bottom !== undefined ? lengthCss(pin.bottom) : "0"};`)
		out.push(`inset-inline-start: ${pin.start !== undefined ? lengthCss(pin.start) : "0"};`)
		out.push(`inset-inline-end: ${pin.end !== undefined ? lengthCss(pin.end) : "0"};`)
		return out
	}
	const ox = pin.offsetX !== undefined ? lengthCss(pin.offsetX) : "0"
	const oy = pin.offsetY !== undefined ? lengthCss(pin.offsetY) : "0"
	const v = pin.at.startsWith("top") ? "top" : pin.at.startsWith("bottom") ? "bottom" : "center"
	const h =
		pin.at.endsWith("Start") || pin.at === "start"
			? "start"
			: pin.at.endsWith("End") || pin.at === "end"
				? "end"
				: "center"
	if (v === "top") out.push(`inset-block-start: ${oy};`)
	else if (v === "bottom") out.push(`inset-block-end: ${oy};`)
	else out.push(`inset-block-start: 50%;`)

	if (h === "start") out.push(`inset-inline-start: ${ox};`)
	else if (h === "end") out.push(`inset-inline-end: ${ox};`)
	else out.push(`inset-inline-start: 50%;`)

	if (v === "center" || h === "center") {
		const tx = h === "center" ? (pin.offsetX !== undefined ? `calc(-50% + ${ox})` : "-50%") : "0"
		const ty = v === "center" ? (pin.offsetY !== undefined ? `calc(-50% + ${oy})` : "-50%") : "0"
		out.push(`--ts-tx: ${tx};`, `--ts-ty: ${ty};`)
	}
	return out
}

const declarations = (
	d: CanonicalDeclarations,

	tokens?: Tokens,
	isOverlayOwner?: boolean,
): EmittedDecls => {
	const main: string[] = []
	const pseudo: Array<{ readonly suffix: string; readonly lines: ReadonlyArray<string> }> = []
	const children: Array<{ readonly suffix: string; readonly lines: ReadonlyArray<string> }> = []
	const add = (property: string, value: string) => {
		if (property === "display") {
			main.push("--ts-layout: " + value + ";", displayRule)
		} else main.push(`${property}: ${value};`)
	}

	if (isOverlayOwner && d.pin === undefined) add("position", "relative")

	if (d.layout === "contents") add("display", "contents")
	else if (d.layout === "grid") add("display", "grid")
	else if (d.layout !== undefined) {
		add("display", d.layout === "inline-row" ? "inline-flex" : "flex")
		add("flex-direction", d.layout === "column" ? "column" : "row")
	}
	if (d.columns !== undefined) {
		if (d.columns === null) add("grid-template-columns", "none")
		else if (d.columns.kind === "fixed")
			add("grid-template-columns", `repeat(${d.columns.count}, minmax(0, 1fr))`)
		else if (d.columns.kind === "equal") {
			add("grid-auto-flow", "column")
			add("grid-auto-columns", "1fr")
		} else {
			const mode = d.columns.fit === "fit" ? "auto-fit" : "auto-fill"
			add(
				"grid-template-columns",
				`repeat(${mode}, minmax(min(100%, ${lengthCss(d.columns.minWidth)}), 1fr))`,
			)
		}
	}
	if (d.hidden !== undefined) {
		add("--ts-visibility", d.hidden ? "none" : "initial")
		main.push(displayRule)
	}
	if (d.wrap !== undefined) add("flex-wrap", d.wrap ? "wrap" : "nowrap")

	if (d.width !== undefined) add("width", d.width === null ? "auto" : sizeLengthCss(d.width))
	if (d.height !== undefined) add("height", d.height === null ? "auto" : sizeLengthCss(d.height))
	if (d.minWidth !== undefined) add("min-width", d.minWidth === null ? "auto" : sizeLengthCss(d.minWidth))
	if (d.maxWidth !== undefined)
		add("max-width", d.maxWidth === null ? "none" : maxSizeLengthCss(d.maxWidth))
	if (d.minHeight !== undefined)
		add("min-height", d.minHeight === null ? "auto" : sizeLengthCss(d.minHeight))
	if (d.maxHeight !== undefined)
		add("max-height", d.maxHeight === null ? "none" : maxSizeLengthCss(d.maxHeight))
	if (d.aspectRatio !== undefined)
		add("aspect-ratio", d.aspectRatio === null ? "auto" : String(d.aspectRatio))

	if (d.align !== undefined) {
		const map = {
			start: "flex-start",
			center: "center",
			end: "flex-end",
			stretch: "stretch",
			baseline: "baseline",
		} as const
		add("align-items", map[d.align])
	}
	if (d.alignSelf !== undefined) {
		const map = { start: "flex-start", center: "center", end: "flex-end", stretch: "stretch" } as const
		add("align-self", d.alignSelf === null ? "auto" : map[d.alignSelf])
	}
	if (d.justify !== undefined) {
		const map = {
			start: "flex-start",
			center: "center",
			end: "flex-end",
			between: "space-between",
		} as const
		add("justify-content", map[d.justify])
	}

	if (d.background !== undefined || d.material !== undefined) {
		const solid = d.background == null ? "transparent" : colorValueCss(d.background)
		if (tokens?.material || d.material !== undefined) {
			if (d.background !== undefined) add("--ts-bg-solid", solid)
			if (d.material !== undefined) {
				const name = d.material === null ? null : safe(d.material)
				add("--ts-material-fill", name === null ? "initial" : `var(--ts-material-color-${name})`)
				add("--ts-material-tint", name === null ? "initial" : `var(--ts-material-tint-${name})`)
				const filter = name === null ? "none" : "var(--ts-glass-filter, none)"
				add("-webkit-backdrop-filter", filter)
				add("backdrop-filter", filter)
			}
			add(
				"background-color",
				"var(--ts-glass-tint, var(--ts-material-fill, var(--ts-bg-solid, transparent)))",
			)
		} else add("background-color", solid)
	}

	const hasBgStack = d.backgroundGradient !== undefined || d.backgroundOverlay !== undefined
	if (d.backgroundOverlay !== undefined) {
		if (d.backgroundOverlay === null) {
			add("--ts-bg-overlay", "linear-gradient(transparent, transparent)")
		} else {
			const c = colorValueCss(d.backgroundOverlay)
			add("--ts-bg-overlay", `linear-gradient(${c}, ${c})`)
		}
	}
	if (d.backgroundGradient !== undefined) {
		if (d.backgroundGradient === null) {
			add("--ts-bg-grad", "none")
		} else {
			const stops = d.backgroundGradient.stops
				.map((s) => `${colorValueCss(s.color)} ${roundPct(s.at)}%`)
				.join(", ")
			add("--ts-bg-grad", `linear-gradient(${d.backgroundGradient.angle}deg, ${stops})`)
		}
	}
	if (hasBgStack) {
		if (d.backgroundGradient === null && d.backgroundOverlay === null) add("background-image", "none")
		else if (
			d.backgroundGradient !== undefined &&
			d.backgroundGradient !== null &&
			d.backgroundOverlay === undefined
		)
			add("background-image", "var(--ts-bg-overlay), var(--ts-bg-grad)")
		else if (
			d.backgroundOverlay !== undefined &&
			d.backgroundOverlay !== null &&
			d.backgroundGradient === undefined
		)
			add("background-image", "var(--ts-bg-overlay)")
		else add("background-image", "var(--ts-bg-overlay), var(--ts-bg-grad)")
	}

	if (d.color !== undefined) add("color", d.color === null ? "inherit" : colorValueCss(d.color))

	if (d.borderWidth !== undefined) {
		const styleStr =
			d.borderStyle === undefined
				? "solid"
				: typeof d.borderStyle === "string"
					? d.borderStyle
					: "dashed"
		add("border-style", styleStr)
		add("border-width", pxCss(d.borderWidth))
	} else if (d.borderStyle !== undefined) {
		add("border-style", typeof d.borderStyle === "string" ? d.borderStyle : "dashed")
	}
	if (d.borderColor !== undefined)
		add("border-color", d.borderColor === null ? "transparent" : colorValueCss(d.borderColor))

	// Radii (recompress when all 4 corners match for compact CSS)
	if (
		sameRad(d.radiusTopStart, d.radiusTopEnd) &&
		sameRad(d.radiusTopStart, d.radiusBottomEnd) &&
		sameRad(d.radiusTopStart, d.radiusBottomStart) &&
		d.radiusTopStart !== undefined
	) {
		add("border-radius", radiusCss(d.radiusTopStart))
	} else {
		if (d.radiusTopStart !== undefined) add("border-start-start-radius", radiusCss(d.radiusTopStart))
		if (d.radiusTopEnd !== undefined) add("border-start-end-radius", radiusCss(d.radiusTopEnd))
		if (d.radiusBottomEnd !== undefined) add("border-end-end-radius", radiusCss(d.radiusBottomEnd))
		if (d.radiusBottomStart !== undefined) add("border-end-start-radius", radiusCss(d.radiusBottomStart))
	}
	if (d.cornerShape !== undefined)
		add("corner-shape", d.cornerShape === "continuous" ? "squircle" : "round")

	// Ring + shadow composition (never clobber each other across layers!)
	if (d.ring !== undefined || d.shadow !== undefined) {
		if (d.ring !== undefined) {
			if (d.ring === null) {
				add("--ts-ring-shadow", "0 0 #0000")
			} else {
				const inset = d.ring.inset === false ? "" : "inset "
				add(
					"--ts-ring-shadow",
					`${inset}0 0 0 ${pxCss(d.ring.width ?? 1)} ${colorValueCss(d.ring.color)}`,
				)
			}
		}
		if (d.shadow !== undefined) {
			if (d.shadow === null) add("--ts-drop-shadow", "0 0 #0000")
			else if (typeof d.shadow === "string")
				add("--ts-drop-shadow", `var(--ts-shadow-${safe(d.shadow)})`)
			else add("--ts-drop-shadow", shadowLayersCss(d.shadow))
		}
		add("box-shadow", "var(--ts-ring-shadow), var(--ts-drop-shadow)")
	}

	if (d.focusRing !== undefined) {
		if (d.focusRing === null) {
			add("outline", "none")
		} else {
			add("outline", `${pxCss(d.focusRing.width ?? 2)} solid ${colorValueCss(d.focusRing.color)}`)
			add("outline-offset", pxCss(d.focusRing.offset ?? 2))
		}
	}

	// Edge hairlines
	if (d.ruleBottom !== undefined)
		add("border-bottom", d.ruleBottom === null ? "none" : `1px solid ${colorValueCss(d.ruleBottom)}`)
	if (d.ruleTop !== undefined)
		add("border-top", d.ruleTop === null ? "none" : `1px solid ${colorValueCss(d.ruleTop)}`)
	if (d.ruleStart !== undefined)
		add("border-inline-start", d.ruleStart === null ? "none" : `1px solid ${colorValueCss(d.ruleStart)}`)

	// Container dividers between participating children
	if (d.divideColor !== undefined) {
		const isRow = d.layout === "row" || d.layout === "inline-row"
		const prop = isRow ? "border-inline-start" : "border-top"
		const lines = [
			d.divideColor === null ? `${prop}: none;` : `${prop}: 1px solid ${colorValueCss(d.divideColor)};`,
		]
		if (!isRow && d.divideInsetStart !== undefined && d.divideInsetStart !== null)
			lines.push(`margin-inline-start: ${lengthCss(d.divideInsetStart)};`)
		if (!isRow && d.divideInsetEnd !== undefined && d.divideInsetEnd !== null)
			lines.push(`margin-inline-end: ${lengthCss(d.divideInsetEnd)};`)
		children.push({ suffix: " > :not([hidden]) ~ :not([hidden])", lines })
	}

	// Padding (recompress symmetric axes)
	if (sameLen(d.paddingStart, d.paddingEnd) && d.paddingStart !== undefined) {
		add("padding-inline", lengthCss(d.paddingStart))
	} else {
		if (d.paddingStart !== undefined) add("padding-inline-start", lengthCss(d.paddingStart))
		if (d.paddingEnd !== undefined) add("padding-inline-end", lengthCss(d.paddingEnd))
	}
	if (sameLen(d.paddingTop, d.paddingBottom) && d.paddingTop !== undefined) {
		add("padding-block", lengthCss(d.paddingTop))
	} else {
		if (d.paddingTop !== undefined) add("padding-top", lengthCss(d.paddingTop))
		if (d.paddingBottom !== undefined) add("padding-bottom", lengthCss(d.paddingBottom))
	}

	if (d.columnGap !== undefined) add("column-gap", lengthCss(d.columnGap))
	if (d.rowGap !== undefined) add("row-gap", lengthCss(d.rowGap))

	// Margin (recompress symmetric axes)
	if (sameLen(d.marginStart, d.marginEnd) && d.marginStart !== undefined) {
		add("margin-inline", lengthCss(d.marginStart))
	} else {
		if (d.marginStart !== undefined) add("margin-inline-start", lengthCss(d.marginStart))
		if (d.marginEnd !== undefined) add("margin-inline-end", lengthCss(d.marginEnd))
	}
	if (sameLen(d.marginTop, d.marginBottom) && d.marginTop !== undefined) {
		add("margin-block", lengthCss(d.marginTop))
	} else {
		if (d.marginTop !== undefined) add("margin-top", lengthCss(d.marginTop))
		if (d.marginBottom !== undefined) add("margin-bottom", lengthCss(d.marginBottom))
	}

	// Overflow, scroll, overlay pin, layering
	if (d.overflow !== undefined) {
		const values = {
			visible: "visible",
			clip: "hidden",
			scroll: "auto",
			scrollX: "auto hidden",
			scrollY: "hidden auto",
		}
		add("--ts-overflow", values[d.overflow])
	}
	if (d.overflow !== undefined || d.lineClamp !== undefined)
		add("overflow", "var(--ts-clamp-overflow, var(--ts-overflow, visible))")
	if (d.scrollPadding !== undefined)
		add("scroll-padding", d.scrollPadding === null ? "auto" : lengthCss(d.scrollPadding))
	if (d.scrollbar === "hidden") add("scrollbar-width", "none")
	else if (d.scrollbar === "auto") add("scrollbar-width", "auto")

	let pinUsesTransform = false
	if (d.pin !== undefined) {
		if (d.pin === null) {
			add("position", "static")
			add("inset", "auto")
		} else {
			const lines = pinCssLines(d.pin)
			for (const l of lines) {
				main.push(l)
				if (l.startsWith("--ts-tx:")) pinUsesTransform = true
			}
		}
	}
	if (d.zIndex !== undefined) add("z-index", d.zIndex === null ? "auto" : String(d.zIndex))
	if (d.pointerEvents !== undefined) add("pointer-events", d.pointerEvents)

	// Transforms (composed on `transform` via reset vars so `@keyframes` individual translate/scale stay free!)
	const hasTransform =
		pinUsesTransform ||
		d.scale !== undefined ||
		d.rotate !== undefined ||
		d.translateX !== undefined ||
		d.translateY !== undefined
	if (d.translateX !== undefined)
		add("--ts-tx", d.translateX === null ? "0px" : transformOffsetCss(d.translateX))
	if (d.translateY !== undefined)
		add("--ts-ty", d.translateY === null ? "0px" : transformOffsetCss(d.translateY))
	if (d.rotate !== undefined) add("--ts-rot", d.rotate === null ? "0deg" : `${d.rotate}deg`)
	if (d.scale !== undefined) add("--ts-scale", d.scale === null ? "1" : String(d.scale))
	if (hasTransform) {
		add("transform", "translate(var(--ts-tx), var(--ts-ty)) rotate(var(--ts-rot)) scale(var(--ts-scale))")
	}

	// A role supplies defaults independently of explicit facets, even across rules.
	function facet(
		property: (typeof typeFacets)[number],
		suffix: string,
		explicit: string | null | undefined,
	) {
		if (d.text === undefined && explicit === undefined) return
		if (d.text !== undefined) add("--ts-role-" + property, `var(--ts-text-${d.text}-${suffix})`)
		if (explicit !== undefined) add("--ts-explicit-" + property, explicit ?? "initial")
		add(property, `var(--ts-explicit-${property}, var(--ts-role-${property}, inherit))`)
	}
	facet("font-size", "size", d.fontSize == null ? d.fontSize : pxCss(d.fontSize))
	facet(
		"line-height",
		"leading",
		d.leading == null
			? d.leading
			: d.leading.kind === "multiple"
				? String(d.leading.multiple)
				: lengthCss(d.leading),
	)
	facet(
		"letter-spacing",
		"tracking",
		d.tracking == null ? d.tracking : d.tracking === "wider" ? "0.05em" : pxCss(d.tracking),
	)
	facet("font-weight", "weight", d.weight == null ? d.weight : fontWeight(d.weight))
	facet("font-family", "family", d.font === undefined ? undefined : family(d.font))
	facet("font-feature-settings", "features", d.font === undefined ? undefined : features(d.font))
	facet(
		"font-variant-numeric",
		"numeric",
		d.numeric === undefined ? undefined : d.numeric ? "tabular-nums" : "normal",
	)
	facet(
		"text-transform",
		"case",
		d.uppercase === undefined ? undefined : d.uppercase ? "uppercase" : "none",
	)
	if (d.italic !== undefined) add("font-style", d.italic ? "italic" : "normal")

	if (d.textAlign !== undefined) add("text-align", d.textAlign)
	if (d.whitespace !== undefined) add("--ts-whitespace", d.whitespace)
	if (d.whitespace !== undefined || d.lineClamp !== undefined)
		add("white-space", "var(--ts-clamp-whitespace, var(--ts-whitespace, inherit))")
	if (d.textWrap !== undefined) {
		// Emit `text-wrap-style` so it stays orthogonal to `white-space` across layers
		add("text-wrap-style", d.textWrap === "wrap" ? "auto" : d.textWrap)
	}
	if (d.overflowWrap !== undefined) add("overflow-wrap", d.overflowWrap)

	if (d.lineClamp !== undefined) {
		const multi = d.lineClamp !== null && d.lineClamp > 1
		add("--ts-clamp-display", multi ? "-webkit-box" : "initial")
		main.push(displayRule)
		add("-webkit-box-orient", multi ? "vertical" : "initial")
		add("-webkit-line-clamp", multi ? String(d.lineClamp) : "unset")
		add("--ts-clamp-overflow", d.lineClamp === null ? "initial" : "hidden")
		add(
			"--ts-clamp-whitespace",
			d.lineClamp === 1 ? "nowrap" : multi ? "var(--ts-whitespace, normal)" : "initial",
		)
		add("text-overflow", d.lineClamp === 1 ? "ellipsis" : "clip")
	}
	if (d.stroke) add("-webkit-text-stroke", "0.011em currentColor")

	if (d.selectable !== undefined) {
		add("-webkit-user-select", d.selectable ? "text" : "none")
		add("user-select", d.selectable ? "text" : "none")
	}
	if (d.opacity !== undefined) add("opacity", String(d.opacity))

	if (d.grow !== undefined) add("flex-grow", d.grow ? "1" : "0")
	if (d.shrink !== undefined) add("flex-shrink", d.shrink ? "1" : "0")

	if (d.objectFit !== undefined) add("object-fit", d.objectFit)
	if (d.objectPosition !== undefined) add("object-position", d.objectPosition)
	if (d.cursor !== undefined) add("cursor", d.cursor)

	if (d.caretColor !== undefined)
		add("caret-color", d.caretColor === null ? "auto" : colorValueCss(d.caretColor))
	if (d.placeholderColor !== undefined) {
		pseudo.push({
			suffix: "::placeholder",
			lines:
				d.placeholderColor === null
					? ["color: inherit;"]
					: [`color: ${colorValueCss(d.placeholderColor)};`, "opacity: 1;"],
		})
	}
	if (d.selectionBackground !== undefined || d.selectionColor !== undefined) {
		const selLines: string[] = []
		if (d.selectionBackground !== undefined)
			selLines.push(
				`background-color: ${d.selectionBackground === null ? "Highlight" : colorValueCss(d.selectionBackground)};`,
			)
		if (d.selectionColor !== undefined)
			selLines.push(
				`color: ${d.selectionColor === null ? "HighlightText" : colorValueCss(d.selectionColor)};`,
			)
		pseudo.push({ suffix: "::selection", lines: selLines })
	}

	if (d.transition !== undefined) {
		if (d.transition === null) {
			add("transition-property", "none")
		} else {
			add(
				"transition-property",
				"color, background-color, border-color, box-shadow, opacity, transform",
			)
			add("transition-duration", `var(--ts-duration-${safe(d.transition)})`)
			add("transition-timing-function", `var(--ts-ease-${safe(d.transitionEase ?? "out")})`)
		}
	}

	// Host-specific Web CSS declarations (last so explicit host overrides win)
	for (const [prop, val] of Object.entries(d.host?.web ?? {})) {
		if (val === null || val === undefined) continue
		add(kebab(prop), String(val))
	}

	return { main, pseudo, children }
}

// ---------------------------------------------------------------------------
// Recipe Rule Compilation
// ---------------------------------------------------------------------------

const interactionSelector: Readonly<Record<Exclude<InteractionState, "groupHover">, string>> = {
	hover: ":hover",
	pressed: ":active",
	focus: ":focus",
	focusVisible: ":focus-visible",
	focusWithin: ":focus-within",
}

const HOVER_MEDIA = "(hover: hover)"

const targetSelector = (target: RecipeTarget): string => {
	if (target.kind === "primitive") return `[data-ts="${target.name}"]`
	if (target.kind === "extension") return `[data-ts="ext"][data-ext="${target.name}"]`
	return `[data-ts-role="${target.name}"][data-ts-role]`
}

const stateSelector = (state: State, stops: ReadonlyArray<string>): string => {
	if (!isInteractionState(state)) return `[data-${kebab(state)}]`
	const not = stops.length === 0 ? "" : `:not(${stops.map((s) => `[data-${kebab(s)}]`).join(", ")})`
	return state === "groupHover" ? not : `${interactionSelector[state]}${not}`
}

const optionSelector = (recipe: AnyRecipe, option: string, value: string): string => {
	const attribute = `data-${kebab(option)}`
	const isDefault = recipe.options[option]?.default === value
	return isDefault ? `:is([${attribute}="${value}"], :not([${attribute}]))` : `[${attribute}="${value}"]`
}

const partPath = (recipe: AnyRecipe, part: string, seen: ReadonlySet<string> = new Set()): string => {
	const raw = recipe.parts[part]
	if (raw === undefined) throw new Error(`${targetKey(targetOf(recipe))} has no part ${part}`)
	if (seen.has(part)) throw new Error(`${targetKey(targetOf(recipe))}'s part ${part} is inside itself`)
	const spec = normalizePartSpec(raw)
	const self =
		spec.kind === "children"
			? "[data-ts]"
			: spec.kind === "pseudo"
				? `[data-ts-part="${part}"]`
				: `[${spec.kind === "slot" ? "data-ts-slot" : "data-ts-part"}="${part}"]`
	const parent = spec.in === undefined ? "" : partPath(recipe, spec.in, new Set([...seen, part]))
	return `${parent} > ${self}`
}

const partSelector = (recipe: AnyRecipe, part: string): string => {
	const raw = recipe.parts[part]
	if (raw === undefined) throw new Error(`${targetKey(targetOf(recipe))} has no part ${part}`)
	const spec = normalizePartSpec(raw)
	return spec.kind === "children"
		? "[data-ts]"
		: `[${spec.kind === "slot" ? "data-ts-slot" : "data-ts-part"}="${part}"]`
}

export interface Rule {
	readonly media: ReadonlyArray<string>
	readonly scope?: { readonly root: string; readonly limit: string }
	readonly selector: string
	readonly lines: ReadonlyArray<string>
}

const overlayOwnersOf = (recipe: AnyRecipe): ReadonlySet<string> => {
	const owners = new Set<string>()
	for (const raw of Object.values(recipe.parts)) {
		const spec = normalizePartSpec(raw)
		if (spec.layer === "overlay" || spec.layer === "underlay") {
			owners.add(spec.in ?? "")
		}
	}
	return owners
}

const pushEmitted = (
	rules: Rule[],
	selector: string,
	emitted: EmittedDecls,
	media: ReadonlyArray<string>,
	scope?: Rule["scope"],
) => {
	if (emitted.main.length > 0)
		rules.push({ media, ...(scope ? { scope } : {}), selector, lines: emitted.main })
	for (const p of emitted.pseudo) {
		for (const suffix of p.suffix === "::selection" ? ["::selection", " ::selection"] : [p.suffix]) {
			rules.push({ media, ...(scope ? { scope } : {}), selector: selector + suffix, lines: p.lines })
		}
	}
	for (const c of emitted.children) {
		rules.push({ media, ...(scope ? { scope } : {}), selector: `${selector}${c.suffix}`, lines: c.lines })
	}
}

const testSelector = (required: readonly State[], excluded: readonly State[], inert: readonly State[]) => {
	const stops = required.some(isInteractionState) ? [...inert, ...excluded] : excluded
	const negative = [...new Set(stops)].map((s) => stateSelector(s, [])).filter(Boolean)
	const test =
		required.map((s) => stateSelector(s, [])).join("") +
		(negative.length ? `:not(${negative.join(", ")})` : "")
	return test ? `:where(${test})` : ""
}

const GROUP_HOVER_SCOPE_HOVER = {
	root: "[data-ts-hover-group]:not([data-disabled], [data-loading]):hover",
	limit: ":scope [data-ts-hover-group]",
} as const

const GROUP_HOVER_SCOPE_FOCUS = {
	root: "[data-ts-hover-group]:not([data-disabled], [data-loading]):focus-within",
	limit: ":scope [data-ts-hover-group]",
} as const

export const recipeRules = (rawRecipe: AnyRecipe, tokens: Tokens): ReadonlyArray<Rule> =>
	sheetRules(flattenRecipe(rawRecipe), tokens)

const sheetRules = (sheet: CompiledRecipe, tokens: Tokens): ReadonlyArray<Rule> => {
	const { recipe, layers, inert, target } = sheet

	const owners = overlayOwnersOf(recipe)
	const rules: Rule[] = []
	for (const { when, part, declarations: writes } of layers) {
		let selector = targetSelector(target)
		const filters =
			Object.entries(when.options)
				.map(([k, v]) => optionSelector(recipe, k, v))
				.join("") + when.flags.map((f) => `[data-${kebab(f)}]`).join("")
		if (filters) selector += ":where(" + filters + ")"
		if (recipe.control) selector += `:where([data-ts="${recipe.control}"])`
		const own = when.owner
		if (
			when.unless.includes("groupHover") ||
			own?.all.includes("groupHover") ||
			own?.none.includes("groupHover")
		)
			throw Error(target.name + ": CSS supports groupHover only as a positive root predicate")
		const interacting = own?.all.some(isInteractionState)
		selector += testSelector(when.states, interacting ? [...when.unless, ...inert] : when.unless, inert)
		const path = part === null ? "" : partPath(recipe, part)
		if (own) {
			const ancestor = partPath(recipe, own.part)
			selector += ancestor + testSelector(own.all, own.none, ["disabled"]) + path.slice(ancestor.length)
		} else selector += path
		const emitted = declarations(writes, tokens, !own && owners.has(part ?? ""))
		const regular = tokens ? regularMediaOf(tokens) : REGULAR_MEDIA
		const media =
			when.sizeClass === undefined
				? []
				: [when.sizeClass === "regular" ? regular : regular.replace(">=", "<")]
		const state = own?.all.at(-1) ?? when.states.at(-1)
		if (when.states.includes("groupHover")) {
			pushEmitted(
				rules,
				`:scope ${selector}`,
				emitted,
				[HOVER_MEDIA, ...media],
				GROUP_HOVER_SCOPE_HOVER,
			)
			pushEmitted(
				rules,
				`:scope ${selector}`,
				emitted,
				state === "hover" ? [HOVER_MEDIA, ...media] : media,
				GROUP_HOVER_SCOPE_FOCUS,
			)
		} else pushEmitted(rules, selector, emitted, state === "hover" ? [HOVER_MEDIA, ...media] : media)
	}
	return rules
}

const printRule = (rule: Rule, baseIndent = ""): string => {
	const body = (indent: string) =>
		`${indent}${rule.selector} {\n${rule.lines.map((line) => `${indent}\t${line}`).join("\n")}\n${indent}}`
	let rendered = body(baseIndent)
	if (rule.scope !== undefined) {
		const inner = body(`${baseIndent}\t`)
		rendered = `${baseIndent}@scope (${rule.scope.root}) to (${rule.scope.limit}) {\n${inner}\n${baseIndent}}`
	}
	if (rule.media.length === 0) return rendered
	const mediaInner =
		rule.scope !== undefined
			? rendered
					.split("\n")
					.map((l) => `\t${l}`)
					.join("\n")
			: body(`${baseIndent}\t`)
	return `${baseIndent}@media ${rule.media.join(" and ")} {\n${mediaInner}\n${baseIndent}}`
}

/** Qualifies a selector inside a surface `@scope` so it matches BOTH the scope root itself and descendants. */
const scopeDualSelector = (selector: string): string =>
	selector.startsWith(":scope ") ? selector : `:where(:scope)${selector}, ${selector}`

// ---------------------------------------------------------------------------
// Motion
// ---------------------------------------------------------------------------

const offset = (value: Offset | undefined) =>
	value === undefined ? "0" : typeof value === "number" ? `${value}px` : value

const poseCss = (pose: Pose): string => {
	const out: string[] = []
	if (pose.opacity !== undefined) out.push(`opacity: ${pose.opacity};`)
	if (pose.x !== undefined || pose.y !== undefined)
		out.push(`translate: ${offset(pose.x)} ${offset(pose.y)};`)
	if (pose.scale !== undefined) out.push(`scale: ${pose.scale};`)
	return out.join(" ")
}

type RestPose = { -readonly [K in keyof Pose]: Pose[K] }

const restCss = (frames: ReadonlyArray<Keyframe>, pose: Pose): string => {
	const uses = (key: keyof Pose) => frames.some((frame) => frame.pose[key] !== undefined)
	const full: RestPose = {}
	if (uses("opacity")) full.opacity = pose.opacity ?? 1
	if (uses("x") || uses("y")) {
		full.x = pose.x ?? 0
		full.y = pose.y ?? 0
	}
	if (uses("scale")) full.scale = pose.scale ?? 1
	return poseCss(full)
}

const keyframesCss = (name: string, frames: ReadonlyArray<Keyframe>) =>
	`@keyframes ts-${name} {\n${frames
		.map(
			(frame) =>
				`\t${Math.round(frame.at * 1000) / 10}% { ${restCss(frames, frame.pose)}${frame.easing === undefined ? "" : ` animation-timing-function: var(--ts-ease-${frame.easing});`} }`,
		)
		.join("\n")}\n}`

export const motionAnimation = (tokens: Tokens, name: string): string => {
	const motion = tokens.motion[name]
	if (motion === undefined) throw new Error(`Unknown motion ${name}`)
	for (const [kind, value, table] of [
		["duration", motion.duration, tokens.duration],
		["easing", motion.easing, tokens.easing],
		["delay", motion.delay, tokens.duration],
		["keyframes", motion.keyframes, tokens.keyframes],
	] as const)
		if (value !== undefined && !(value in table))
			throw new Error(`Motion ${name}: unknown ${kind} ${value}`)
	return [
		`ts-${motion.keyframes}`,
		`var(--ts-duration-${motion.duration})`,
		`var(--ts-ease-${motion.easing})`,
		motion.delay === undefined ? "0s" : `var(--ts-duration-${motion.delay})`,
		motion.repeat === "forever" ? "infinite" : "1",
		motion.repeat === "forever" ? "none" : "both",
	].join(" ")
}

const motionRules = (tokens: Tokens, sheet: ReturnType<LinkedSheets["sheet"]>): ReadonlyArray<Rule> => {
	const regularMedia = regularMediaOf(tokens)
	const { recipe } = sheet
	return sheet.bindings.flatMap(({ trigger, use, track, regular }) => {
		const root = `${targetSelector(sheet.target)}${Object.entries(use.when ?? {})
			.filter((entry): entry is [string, string] => entry[1] !== undefined)
			.map(([name, value]) => optionSelector(recipe, name, value))
			.join("")}`
		const target = `${use.part === undefined ? root : `${root} ${partSelector(recipe, use.part)}`}[data-motion~="${trigger}"]${use.backdrop ? "::backdrop" : ""}`
		const rule = (media: ReadonlyArray<string>, name: string): Rule => ({
			media,
			selector: target,
			lines: [`animation: ${motionAnimation(tokens, name)};`],
		})
		const stagger = use.stagger
		const staggered =
			stagger === undefined
				? []
				: [2, 3, 4, 5, 6].map((nth): Rule => ({
						media: [],
						selector: target.replace(
							`[data-motion~="${trigger}"]`,
							`:${use.staggerAhead ? "nth-last-child" : "nth-child"}(${nth})[data-motion~="${trigger}"]`,
						),
						lines: [
							`animation-delay: ${Math.round((use.staggerAhead ? -1 : 1) * (nth - 1) * stagger * 1000) / 1000}s;`,
						],
					}))
		return [
			rule([], track.name),
			...(regular === undefined ? [] : [rule([regularMedia], regular.name)]),
			...staggered,
		]
	})
}

const reducedMotionCss = (tokens: Tokens) => {
	if (tokens.reducedMotion !== "instant") throw new Error(`Unknown reducedMotion ${tokens.reducedMotion}`)
	return `@media (prefers-reduced-motion: reduce) {
	[data-ts], [data-ts] *, [data-ts] *::before, [data-ts] *::after, [data-ts] *::backdrop, [data-ts-role], [data-ts-role] * {
		animation-duration: 0.01ms !important;
		animation-iteration-count: 1 !important;
		transition-duration: 0.01ms !important;
	}
}`
}

// ---------------------------------------------------------------------------
// Public `generateCss` entry point
// ---------------------------------------------------------------------------

export interface CssGenerateOptions {
	/** Wrap output in `@layer ts.reset, ts.base, ts.renderer, ts.role;` (default: `false`). */
	readonly layers?: boolean
}

const emitTargetSection = (key: string, program: LinkedSheets, tokens: Tokens): string => {
	const { graph } = program
	const rulesFor = (recipe: AnyRecipe) => {
		const sheet = program.sheet(recipe)
		return [...sheetRules(sheet, tokens), ...motionRules(tokens, sheet)]
	}
	const rootRecipe = graph.rootRecipes.get(key)
	const overridingSurfaces: ResolvedSurface[] = []
	const nonOverridingSurfaces: string[] = []
	for (const surf of graph.surfaces.values()) {
		if (surf.overriddenRecipeKeys.has(key)) overridingSurfaces.push(surf)
		else nonOverridingSurfaces.push(surf.name)
	}

	const label = rootRecipe !== undefined ? targetOf(rootRecipe).name : key

	// Fast path: no surface overrides this target -> emit plain global rules (zero @scope overhead!)
	if (overridingSurfaces.length === 0) {
		if (rootRecipe === undefined) return ""
		const all = rulesFor(rootRecipe).filter((rule) => rule.lines.length > 0)
		return `/* ${label} */\n${all.map((r) => printRule(r)).join("\n\n")}`
	}

	const sections: string[] = []

	// Root equivalence class: `:root` plus all non-overriding surfaces so nested non-overriding surfaces match!
	if (rootRecipe !== undefined) {
		const scopeRoots = [":root", ...nonOverridingSurfaces.map((s) => `[data-ts-surface="${s}"]`)].join(
			", ",
		)
		const rules = rulesFor(rootRecipe)
			.filter((r) => r.lines.length > 0)
			.map((r) => ({ ...r, selector: scopeDualSelector(r.selector) }))
		if (rules.length > 0) {
			sections.push(
				`@scope (${scopeRoots}) to (:scope [data-ts-surface]) {\n${rules.map((r) => printRule(r, "\t")).join("\n\n")}\n}`,
			)
		}
	}

	// Group surfaces by generated rules. Decoded recipes only retain the compiled writes.
	const groups = new Map<string, { readonly surfaces: string[]; readonly compiled: readonly Rule[] }>()
	for (const surf of overridingSurfaces) {
		const rec = surf.recipes.get(key)
		if (rec === undefined) continue
		const compiled = rulesFor(rec)
		const sig = JSON.stringify(compiled)
		const existing = groups.get(sig)
		if (existing !== undefined) existing.surfaces.push(surf.name)
		else groups.set(sig, { surfaces: [surf.name], compiled })
	}

	for (const { surfaces, compiled } of groups.values()) {
		const scopeRoots = surfaces.map((s) => `[data-ts-surface="${s}"]`).join(", ")
		const rules = compiled
			.filter((r) => r.lines.length > 0)
			.map((r) => ({ ...r, selector: scopeDualSelector(r.selector) }))
		if (rules.length > 0) {
			sections.push(
				`@scope (${scopeRoots}) to (:scope [data-ts-surface]) {\n${rules.map((r) => printRule(r, "\t")).join("\n\n")}\n}`,
			)
		}
	}

	return sections.length === 0 ? "" : `/* ${label} */\n${sections.join("\n\n")}`
}

const emitProgramCss = (
	program: LinkedSheets,
	options: CssGenerateOptions = {},
): Effect.Effect<string, StyleContractError> =>
	Effect.try({
		try: () => {
			const useLayers = options.layers === true
			const { graph } = program
			const tokens = graph.rootTokens
			for (const group of [
				"palette",
				"color",
				"hostColor",
				"material",
				"space",
				"radius",
				"text",
				"duration",
				"easing",
				"shadow",
			] as const) {
				const names = new Map<string, string>()
				for (const name of Object.keys(tokens[group] ?? {})) {
					const key = safe(name)
					if (names.has(key))
						throw new StyleContractError({
							target: group,
							reason: `CSS ${group} collision: ${names.get(key)} and ${name} map to ${key}`,
						})
					names.set(key, name)
				}
			}
			const media = regularMediaOf(tokens)
			const { tokensCss, resetCss } = tokenAndResetBlocks(tokens, useLayers)
			const surfacesCss = surfaceTokenBlocks(graph, media)

			const allKeys: string[] = []
			const seenKeys = new Set<string>()
			for (const k of graph.rootRecipes.keys()) {
				seenKeys.add(k)
				allKeys.push(k)
			}
			for (const surf of graph.surfaces.values()) {
				for (const k of surf.recipes.keys()) {
					if (!seenKeys.has(k)) {
						seenKeys.add(k)
						allKeys.push(k)
					}
				}
			}

			const baseKeys = allKeys.filter((k) => !k.startsWith("role:"))
			const roleKeys = allKeys.filter((k) => k.startsWith("role:"))

			const baseBlocks = baseKeys
				.map((k) => emitTargetSection(k, program, tokens))
				.filter((s) => s.length > 0)
			const roleBlocks = roleKeys
				.map((k) => emitTargetSection(k, program, tokens))
				.filter((s) => s.length > 0)

			const motionSection = `/* motion */\n${Object.entries(tokens.keyframes)
				.map(([name, frames]) => keyframesCss(name, frames))
				.join("\n\n")}\n\n${reducedMotionCss(tokens)}`

			const parts: string[] = [
				`/* Generated by Tessera CSS compiler (${program.name}). Do not edit. */`,
				...(useLayers ? ["@layer ts.reset, ts.base, ts.renderer, ts.role;"] : []),
				tokensCss,
				...(surfacesCss.length > 0 ? [`/* surfaces */\n${surfacesCss}`] : []),
				resetCss,
				motionSection,
				...(useLayers
					? [
							...(baseBlocks.length > 0
								? [`@layer ts.base {\n${baseBlocks.join("\n\n")}\n}`]
								: []),
							...(roleBlocks.length > 0
								? [`@layer ts.role {\n${roleBlocks.join("\n\n")}\n}`]
								: []),
						]
					: [...baseBlocks, ...roleBlocks]),
			]

			return `${parts.join("\n\n")}\n`
		},
		catch: (error) =>
			error instanceof StyleContractError
				? error
				: new StyleContractError({
						target: program.name,
						reason: error instanceof Error ? error.message : String(error),
					}),
	})

export const generateCss: (
	source: SheetSource,
	options?: CssGenerateOptions,
) => Effect.Effect<string, StyleValidationError | StyleContractError> = Effect.fn("tessera.css.generate")(
	function* (source: SheetSource, options: CssGenerateOptions = {}) {
		const program = yield* linkSheets(source)
		return yield* emitProgramCss(program, options)
	},
)

/** Emit CSS from the `StyleProgram` service in `Context`. */
export const emitCss = (
	options: CssGenerateOptions = {},
): Effect.Effect<string, StyleContractError, StyleProgram> =>
	Effect.flatMap(StyleProgram, (program) => emitProgramCss(program, options))
