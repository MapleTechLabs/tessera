/**
 * `Theme.make(base, overrides)`:
 *
 * - First-class scoped themes (Tamagui sub-themes + StyleX `createTheme`).
 * - Sparse delta representation: nesting `.theme(dense)` inside `.theme(darkCard)` preserves
 *   `darkCard`'s colors while overriding `space`/`duration`.
 * - Automatic transitive recomputation of derived `color`, `material`, `shadow`, and `motion`
 *   tokens whenever an upstream token changes.
 * - Pre-resolves flat `WireTheme` JSON tables for SwiftUI so native never parses CSS colors.
 */
import { Schema } from "effect"
import { mixOklab, mixSrgbRgba, parseColor, transparent, withAlpha, type Rgba } from "./color.ts"
import {
	buildReverseDeps,
	computeAffectedTokens,
	getPaletteRefs,
	getSystemHandle,
	getTokenData,
	validateTokenData,
	type NormalizedShadowToken,
	type NormalizedTextToken,
	type TokenOverrides,
	type TokenSchema,
	type TokenSystem,
	type TokenSystemData,
} from "./tokens.ts"
import {
	hashString,
	isColorOp,
	isThemedColor,
	isTokenRef,
	stableJson,
	type ColorInput,
	type ColorScheme,
	type MaterialDef,
	type MixSpace,
	type ShadowLayer,
	type TextTokenDef,
	type ThemedShadow,
	type TokenRef,
	type TypeMetrics,
} from "./values.ts"

export type ThemeColorScheme<S extends TokenSchema = TokenSchema> =
	| ColorScheme
	| TokenRef<"hostScheme", S["hostScheme"]>

export interface ThemeOverrides<S extends TokenSchema = TokenSchema> extends TokenOverrides<S> {
	readonly name?: string | undefined
	readonly colorScheme?: ThemeColorScheme<S> | undefined
}

type PaletteMap<S extends TokenSchema> = {
	readonly [K in S["palette"]]: TokenRef<"palette", K>
}

export type ThemeOverridesInput<S extends TokenSchema, Name extends string = string> =
	| (ThemeOverrides<S> & { readonly name?: Name extends "" ? never : Name | undefined })
	| ((
			tokens: TokenSystem<S>,
			palette: PaletteMap<S>,
	  ) => ThemeOverrides<S> & { readonly name?: Name extends "" ? never : Name | undefined })

export interface Theme<S extends TokenSchema = TokenSchema> {
	readonly $theme: true
	readonly id: string
	readonly name: string
	readonly colorScheme?: ThemeColorScheme<S> | undefined
	readonly extend: <const Name extends string = string>(
		overrides: ThemeOverridesInput<S, Name>,
	) => Theme<S>
}

export interface AnyTheme {
	readonly $theme: true
	readonly id: string
	readonly name: string
	readonly colorScheme?: ThemeColorScheme<any> | undefined
}

export interface ThemeDelta {
	readonly color?: Readonly<Record<string, ColorInput>> | undefined
	readonly space?: Readonly<Record<string, number>> | undefined
	readonly radius?: Readonly<Record<string, number>> | undefined
	readonly duration?: Readonly<Record<string, number>> | undefined
	readonly easing?: Readonly<Record<string, readonly [number, number, number, number]>> | undefined
	readonly weight?: Readonly<Record<string, number>> | undefined
	readonly text?: Readonly<Record<string, NormalizedTextToken>> | undefined
	readonly shadow?: Readonly<Record<string, NormalizedShadowToken>> | undefined
	readonly material?: Readonly<Record<string, MaterialDef<ColorInput>>> | undefined
}

export interface ThemeData {
	readonly id: string
	readonly name: string
	readonly root: TokenSystemData
	readonly parent?: ThemeData | undefined
	readonly colorScheme?: ThemeColorScheme | undefined
	/** Sparse explicit overrides on this theme (combined with parent chain for resolution). */
	readonly delta: ThemeDelta
	/** Full effective TokenSystemData after applying parent chain + this theme's overrides. */
	readonly effective: TokenSystemData
	/** Keys (`category:name`) directly overridden OR transitively affected by this theme (including ancestors). */
	readonly affected: ReadonlySet<string>
}

const themeDataMap = new WeakMap<object, ThemeData>()

/** What a `theme` prop takes. */
export type ThemeInput = AnyTheme | false | null | undefined

export const isTheme = (value: unknown): value is AnyTheme =>
	typeof value === "object" && value !== null && "$theme" in value && (value as AnyTheme).$theme === true

/** Effect `Schema` for passing a scoped `Theme` through `effect/ui` component props. */
export const ThemeInput: Schema.declare<ThemeInput> = Schema.declare(
	(u): u is ThemeInput => u === undefined || u === false || u === null || isTheme(u),
)

export const getThemeData = (theme: AnyTheme): ThemeData => {
	const data = themeDataMap.get(theme)
	if (!data) throw new Error("Invalid Theme handle")
	return data
}

const normalizeText = (def: TextTokenDef): NormalizedTextToken => {
	const font = def.font === undefined ? undefined : isTokenRef(def.font, "font") ? def.font.name : def.font
	if ("compact" in def) {
		return {
			compact: def.compact,
			regular: def.regular,
			...(font !== undefined && { font }),
			...(def.weight !== undefined && { weight: def.weight }),
			...(def.uppercase !== undefined && { uppercase: def.uppercase }),
			...(def.numeric !== undefined && { numeric: def.numeric }),
		}
	}
	const compact: TypeMetrics = {
		size: def.size,
		lineHeight: def.lineHeight,
		...(def.tracking !== undefined && { tracking: def.tracking }),
	}
	const regular: TypeMetrics = {
		size: def.regular?.size ?? def.size,
		lineHeight: def.regular?.lineHeight ?? def.lineHeight,
		...(def.regular?.tracking !== undefined
			? { tracking: def.regular.tracking }
			: def.tracking !== undefined
				? { tracking: def.tracking }
				: {}),
	}
	return {
		compact,
		regular,
		...(font !== undefined && { font }),
		...(def.weight !== undefined && { weight: def.weight }),
		...(def.uppercase !== undefined && { uppercase: def.uppercase }),
		...(def.numeric !== undefined && { numeric: def.numeric }),
	}
}

const normalizeShadow = (def: ThemedShadow<ColorInput>): NormalizedShadowToken =>
	Array.isArray(def) ? { light: def, dark: def } : (def as NormalizedShadowToken)

const cleanRecord = <V>(rec: Readonly<Record<string, V | undefined>> | undefined): Record<string, V> | undefined => {
	if (!rec) return undefined
	const out: Record<string, V> = {}
	let count = 0
	for (const [k, v] of Object.entries(rec)) {
		if (v !== undefined) {
			out[k] = v
			count++
		}
	}
	return count > 0 ? out : undefined
}

const buildThemeData = (
	root: TokenSystemData,
	parent: ThemeData | undefined,
	overrides: ThemeOverrides<any>,
): ThemeData => {
	if (overrides.name !== undefined && !overrides.name.trim()) {
		throw new Error("Theme name must not be empty")
	}

	const base = parent ? parent.effective : root
	const rawColor = cleanRecord(overrides.color as Readonly<Record<string, ColorInput | undefined>> | undefined)
	const rawSpace = cleanRecord(overrides.space as Readonly<Record<string, number | undefined>> | undefined)
	const rawRadius = cleanRecord(overrides.radius as Readonly<Record<string, number | undefined>> | undefined)
	const rawDuration = cleanRecord(overrides.duration as Readonly<Record<string, number | undefined>> | undefined)
	const rawEasing = cleanRecord(
		overrides.easing as Readonly<Record<string, readonly [number, number, number, number] | undefined>> | undefined,
	)
	const rawWeight = cleanRecord(overrides.weight as Readonly<Record<string, number | undefined>> | undefined)
	const rawTextIn = cleanRecord(overrides.text as Readonly<Record<string, TextTokenDef | undefined>> | undefined)
	const rawText = rawTextIn
		? Object.fromEntries(Object.entries(rawTextIn).map(([k, v]) => [k, normalizeText(v)]))
		: undefined
	const rawShadowIn = cleanRecord(
		overrides.shadow as Readonly<Record<string, ThemedShadow<ColorInput> | undefined>> | undefined,
	)
	const rawShadow = rawShadowIn
		? Object.fromEntries(Object.entries(rawShadowIn).map(([k, v]) => [k, normalizeShadow(v)]))
		: undefined
	const rawMaterial = cleanRecord(
		overrides.material as Readonly<Record<string, MaterialDef<ColorInput> | undefined>> | undefined,
	)

	const delta: ThemeDelta = {
		...(rawColor && { color: rawColor }),
		...(rawSpace && { space: rawSpace }),
		...(rawRadius && { radius: rawRadius }),
		...(rawDuration && { duration: rawDuration }),
		...(rawEasing && { easing: rawEasing }),
		...(rawWeight && { weight: rawWeight }),
		...(rawText && { text: rawText }),
		...(rawShadow && { shadow: rawShadow }),
		...(rawMaterial && { material: rawMaterial }),
	}

	const mutated = new Set<string>(parent ? parent.affected : [])
	const mark = (cat: string, rec?: Record<string, unknown>) => {
		if (!rec) return
		for (const k of Object.keys(rec)) mutated.add(`${cat}:${k}`)
	}
	mark("color", rawColor)
	mark("space", rawSpace)
	mark("radius", rawRadius)
	mark("duration", rawDuration)
	mark("easing", rawEasing)
	mark("weight", rawWeight)
	mark("text", rawText)
	mark("shadow", rawShadow)
	mark("material", rawMaterial)

	const effColor = rawColor ? { ...base.color, ...rawColor } : base.color
	const effText = rawText ? { ...base.text, ...rawText } : base.text
	const effShadow = rawShadow ? { ...base.shadow, ...rawShadow } : base.shadow
	const effMaterial = rawMaterial ? { ...base.material, ...rawMaterial } : base.material
	const reverseDeps = buildReverseDeps(effColor, effShadow, effMaterial, base.motion, effText, base.keyframes)

	const effective: TokenSystemData = {
		...base,
		color: effColor,
		space: rawSpace ? { ...base.space, ...rawSpace } : base.space,
		radius: rawRadius ? { ...base.radius, ...rawRadius } : base.radius,
		duration: rawDuration ? { ...base.duration, ...rawDuration } : base.duration,
		easing: rawEasing ? { ...base.easing, ...rawEasing } : base.easing,
		weight: rawWeight ? { ...base.weight, ...rawWeight } : base.weight,
		text: effText,
		shadow: effShadow,
		material: effMaterial,
		reverseDeps,
	}

	const affected = computeAffectedTokens(reverseDeps, mutated)
	const colorScheme = overrides.colorScheme ?? parent?.colorScheme
	const contentHash = hashString(
		stableJson({
			root: root.id,
			parent: parent?.id,
			name: overrides.name,
			colorScheme,
			delta,
		}),
	)
	const name = overrides.name ?? `t-${contentHash}`
	const id = overrides.name ? `${overrides.name}-${contentHash}` : contentHash

	return {
		id,
		name,
		root,
		...(parent && { parent }),
		...(colorScheme !== undefined && { colorScheme }),
		delta,
		effective,
		affected,
	}
}

const resolveThemeInput = <S extends TokenSchema>(
	root: TokenSystemData,
	input: ThemeOverridesInput<S, any>,
): ThemeOverrides<S> => {
	if (typeof input !== "function") return input
	const handle = getSystemHandle(root) as TokenSystem<S>
	const palette = getPaletteRefs(root) as PaletteMap<S>
	return input(handle, palette)
}

const makeThemeHandle = <S extends TokenSchema>(data: ThemeData): Theme<S> => {
	const handle: Theme<S> = {
		$theme: true as const,
		id: data.id,
		name: data.name,
		colorScheme: data.colorScheme as ThemeColorScheme<S> | undefined,
		extend(overrides) {
			return makeThemeHandle<S>(buildThemeData(data.root, data, resolveThemeInput(data.root, overrides)))
		},
	}
	Object.freeze(handle)
	themeDataMap.set(handle, data)
	return handle
}

/**
 * One theme for what stands inside of several: each token has the value of the innermost theme that changes it, as
 * CSS variables have it on the web. `systems` are the token systems a style reads, and `chain` the themes around it,
 * outermost first.
 */
export const layerThemes = (systems: readonly TokenSystemData[], chain: readonly AnyTheme[]): AnyTheme | undefined => {
	const layers = chain.map(getThemeData).filter((theme) => systems.includes(theme.root))
	const root = systems[0] ?? layers[0]?.root
	if (root === undefined) return undefined
	if (systems.length < 2 && layers.length === 1) return chain.find((theme) => getThemeData(theme) === layers[0])
	const effective: Record<string, any> = { ...root }
	for (const category of themedCategories) {
		effective[category] = Object.assign({}, ...systems.map((system) => system[category]).reverse())
	}
	for (const { affected, effective: from } of layers) {
		for (const entry of affected) {
			const at = entry.indexOf(":")
			const [category, name] = [entry.slice(0, at) as (typeof themedCategories)[number], entry.slice(at + 1)]
			const value = from[category]?.[name]
			if (value !== undefined && themedCategories.includes(category)) {
				effective[category][name] = settleColors(category, name, value, from)
			}
		}
	}
	const id = [...systems.map((system) => system.id), ...layers.map((layer) => layer.id)].join("+")
	return makeThemeHandle({ id, name: id, root, delta: {}, effective: effective as TokenSystemData, affected: new Set() })
}

const themedCategories = [
	"color", "hostColor", "hostScheme", "space", "radius", "duration", "easing", "weight", "text", "shadow", "material",
] as const

/** A token with its colours worked out in the theme it comes from, as another one may change what they refer to. */
const settleColors = (category: string, name: string, value: any, data: TokenSystemData): unknown => {
	const settled = (color: ColorInput): ColorInput => {
		const literal = (scheme: ColorScheme): ColorInput => {
			const { r, g, b, a } = resolveColorExpr(color, scheme, data)
			return `rgba(${r * 255}, ${g * 255}, ${b * 255}, ${a})`
		}
		return { light: literal("light"), dark: literal("dark") }
	}
	const layers = (list: readonly ShadowLayer<ColorInput>[]) => list.map((layer) => ({ ...layer, color: settled(layer.color) }))
	switch (category) {
		case "color":
			return settled({ $token: "color", name })
		case "shadow":
			return { light: layers(value.light), dark: layers(value.dark) }
		case "material":
			return { ...value, fallback: settled(value.fallback), ...(value.tint && { tint: settled(value.tint) }) }
		case "text":
			return typeof value.weight === "object" ? { ...value, weight: data.weight[value.weight.name] } : value
		default:
			return value
	}
}

/** Validate a theme's effective token graph (catches cycles, NaNs, and invalid overrides). */
export const validateThemeData = (theme: ThemeData) => validateTokenData(theme.effective)

/**
 * Create a scoped theme override from a `TokenSystem` or parent `Theme`.
 * Supports a callback `(t, p) => ({ ... })` to reference raw `palette` tokens cleanly.
 */
function make<S extends TokenSchema, const Name extends string = string>(
	base: TokenSystem<S> | Theme<S>,
	overrides: ThemeOverridesInput<S, Name>,
): Theme<S> {
	if (isTheme(base)) {
		const parent = getThemeData(base)
		return makeThemeHandle<S>(buildThemeData(parent.root, parent, resolveThemeInput(parent.root, overrides)))
	}
	const root = getTokenData(base as TokenSystem<S>)
	return makeThemeHandle<S>(buildThemeData(root, undefined, resolveThemeInput(root, overrides)))
}

/** `Theme.make(base, overrides)`: a theme that changes some of a system's tokens. */
export const Theme = { make } as const

// ---------------------------------------------------------------------------
// Color Resolution & Pre-Resolved WireTheme (for Native / SwiftUI)
// ---------------------------------------------------------------------------

export interface RuntimeColorOverrides {
	readonly palette?: Readonly<Record<string, string>> | undefined
	readonly light?: Readonly<Record<string, string>> | undefined
	readonly dark?: Readonly<Record<string, string>> | undefined
	readonly hostColor?:
		| Readonly<Record<string, string | { readonly light: string; readonly dark: string }>>
		| undefined
	readonly radiusScale?: number | undefined
}

/** What colors come out as: plain numbers, or an expression that still names its tokens. */
export interface ColorTarget<A> {
	readonly literal: (color: Rgba) => A
	/** A color of the platform, which looks like `light` and `dark` where there is none. */
	readonly host: (token: string, light: Rgba, dark: Rgba, scheme: ColorScheme | "both") => A
	readonly themed: (light: A, dark: A) => A
	readonly alpha: (of: A, alpha: number) => A
	readonly mix: (a: A, b: A, t: number, space: MixSpace) => A
}

/** Follows `expr` through the tokens and overrides of a system. Every kind of color is resolved here. */
export const foldColorExpr = <A>(
	expr: ColorInput,
	scheme: ColorScheme | "both",
	data: TokenSystemData,
	overrides: RuntimeColorOverrides | undefined,
	to: ColorTarget<A>,
	seen: ReadonlySet<string> = new Set(),
): A => {
	const literal = (css: string) => to.literal(parseColor(css))
	const fold = (next: ColorInput, at = scheme, after = seen): A => foldColorExpr(next, at, data, overrides, to, after)
	const each = (pick: (scheme: ColorScheme) => A): A =>
		scheme === "both" ? to.themed(pick("light"), pick("dark")) : pick(scheme)

	if (typeof expr === "string") return literal(expr)
	if (isThemedColor(expr)) return each((at) => fold(expr[at], at))
	if (isTokenRef(expr)) {
		const { name } = expr
		if (expr.$token === "palette") {
			const raw = overrides?.palette?.[name] ?? data.palette[name]
			if (raw === undefined) throw new Error(`Unknown palette token: ${name}`)
			return literal(raw)
		}
		if (expr.$token === "hostColor") {
			const override = overrides?.hostColor?.[name]
			if (override !== undefined) return each((at) => literal(typeof override === "string" ? override : override[at]))
			const def = data.hostColor[name]
			if (def === undefined) throw new Error(`Unknown hostColor token: ${name}`)
			return to.host(name, parseColor(def.light), parseColor(def.dark), scheme)
		}
		if (expr.$token === "color") {
			return each((at) => {
				const override = overrides?.[at]?.[name]
				if (override !== undefined) return literal(override)
				if (seen.has(name)) throw new Error(`Cyclic color token reference: ${name}`)
				const def = data.color[name]
				if (def === undefined) throw new Error(`Unknown color token: ${name}`)
				return fold(def, at, new Set([...seen, name]))
			})
		}
		return to.literal(transparent)
	}
	if (isColorOp(expr)) {
		return expr.$op === "alpha"
			? to.alpha(fold(expr.of), expr.alpha)
			: to.mix(fold(expr.a), fold(expr.b), expr.t, expr.space)
	}
	return to.literal(transparent)
}

const rgbaTarget: ColorTarget<Rgba> = {
	literal: (color) => color,
	host: (_, light, dark, scheme) => (scheme === "dark" ? dark : light),
	themed: (light) => light,
	alpha: withAlpha,
	mix: (a, b, t, space) => (space === "srgb" ? mixSrgbRgba : mixOklab)(a, (1 - t) * 100, b),
}

export const resolveColorExpr = (
	expr: ColorInput,
	scheme: ColorScheme,
	data: TokenSystemData,
	overrides?: RuntimeColorOverrides,
): Rgba => foldColorExpr(expr, scheme, data, overrides, rgbaTarget)

export type WireRgba = readonly [number, number, number, number]
export type WireThemedRgba = { readonly light: WireRgba; readonly dark: WireRgba }

export interface WireShadowLayer {
	readonly x: number
	readonly y: number
	readonly blur: number
	readonly spread: number
	readonly color: WireRgba
	readonly inset?: boolean | undefined
}

export interface WireMaterial {
	readonly variant: "regular" | "clear" | "tinted"
	readonly fallback: WireThemedRgba
	readonly tint?: WireThemedRgba | undefined
}

export interface WireTextToken {
	readonly compact: TypeMetrics
	readonly regular: TypeMetrics
	readonly font?: "sans" | "mono" | undefined
	readonly weight?: number | undefined
	readonly uppercase?: boolean | undefined
	readonly numeric?: boolean | undefined
}

/** Pre-resolved JSON theme table sent lazily to SwiftUI/Native hosts (zero CSS parsing on native). */
export interface WireTheme {
	readonly id: string
	readonly name?: string | undefined
	readonly parentId?: string | undefined
	readonly colorScheme?: ColorScheme | undefined
	readonly regularBreakpoint?: number | undefined
	readonly radiusScale?: number | undefined
	readonly color?: Readonly<Record<string, WireThemedRgba>> | undefined
	readonly hostColor?: Readonly<Record<string, WireThemedRgba>> | undefined
	readonly space?: Readonly<Record<string, number>> | undefined
	readonly radius?: Readonly<Record<string, number>> | undefined
	readonly duration?: Readonly<Record<string, number>> | undefined
	readonly easing?: Readonly<Record<string, readonly [number, number, number, number]>> | undefined
	readonly weight?: Readonly<Record<string, number>> | undefined
	readonly text?: Readonly<Record<string, WireTextToken>> | undefined
	readonly shadow?:
		| Readonly<Record<string, { readonly light: readonly WireShadowLayer[]; readonly dark: readonly WireShadowLayer[] }>>
		| undefined
	readonly material?: Readonly<Record<string, WireMaterial>> | undefined
}

export const rgbaToWire = (c: Rgba): WireRgba => [
	Math.round(c.r * 1e6) / 1e6,
	Math.round(c.g * 1e6) / 1e6,
	Math.round(c.b * 1e6) / 1e6,
	Math.round(c.a * 1e6) / 1e6,
]

const resolveShadowLayers = (
	layers: readonly ShadowLayer<ColorInput>[],
	scheme: ColorScheme,
	data: TokenSystemData,
	overrides?: RuntimeColorOverrides,
): WireShadowLayer[] =>
	layers.map((l) => ({
		x: l.x ?? 0,
		y: l.y ?? 0,
		blur: l.blur ?? 0,
		spread: l.spread ?? 0,
		color: rgbaToWire(resolveColorExpr(l.color, scheme, data, overrides)),
		...(l.inset && { inset: true }),
	}))

const resolveTextForWire = (def: NormalizedTextToken, data: TokenSystemData): WireTextToken => {
	const weight =
		def.weight === undefined
			? undefined
			: typeof def.weight === "number"
				? def.weight
				: data.weight[def.weight.name]
	return {
		compact: def.compact,
		regular: def.regular,
		...(def.font !== undefined && { font: def.font }),
		...(weight !== undefined && { weight }),
		...(def.uppercase !== undefined && { uppercase: def.uppercase }),
		...(def.numeric !== undefined && { numeric: def.numeric }),
	}
}

/** Build a full root `WireTheme` from a `TokenSystemData`. */
export const rootToWireTheme = (data: TokenSystemData, overrides?: RuntimeColorOverrides): WireTheme => {
	const color: Record<string, WireThemedRgba> = {}
	for (const k of Object.keys(data.color)) {
		const ref = { $token: "color" as const, name: k }
		color[k] = {
			light: rgbaToWire(resolveColorExpr(ref, "light", data, overrides)),
			dark: rgbaToWire(resolveColorExpr(ref, "dark", data, overrides)),
		}
	}
	const hostColor: Record<string, WireThemedRgba> = {}
	for (const [k, def] of Object.entries(data.hostColor)) {
		const ov = overrides?.hostColor?.[k]
		hostColor[k] = {
			light: rgbaToWire(parseColor(typeof ov === "string" ? ov : (ov?.light ?? def.light))),
			dark: rgbaToWire(parseColor(typeof ov === "string" ? ov : (ov?.dark ?? def.dark))),
		}
	}
	const text: Record<string, WireTextToken> = {}
	for (const [k, def] of Object.entries(data.text)) {
		text[k] = resolveTextForWire(def, data)
	}
	const shadow: Record<string, { readonly light: WireShadowLayer[]; readonly dark: WireShadowLayer[] }> = {}
	for (const [k, def] of Object.entries(data.shadow)) {
		shadow[k] = {
			light: resolveShadowLayers(def.light, "light", data, overrides),
			dark: resolveShadowLayers(def.dark, "dark", data, overrides),
		}
	}
	const material: Record<string, WireMaterial> = {}
	for (const [k, def] of Object.entries(data.material)) {
		material[k] = {
			variant: def.variant,
			fallback: {
				light: rgbaToWire(resolveColorExpr(def.fallback, "light", data, overrides)),
				dark: rgbaToWire(resolveColorExpr(def.fallback, "dark", data, overrides)),
			},
			...(def.tint !== undefined && {
				tint: {
					light: rgbaToWire(resolveColorExpr(def.tint, "light", data, overrides)),
					dark: rgbaToWire(resolveColorExpr(def.tint, "dark", data, overrides)),
				},
			}),
		}
	}
	return {
		id: data.id,
		regularBreakpoint: data.regularBreakpoint,
		...(overrides?.radiusScale !== undefined && { radiusScale: overrides.radiusScale }),
		color,
		...(Object.keys(hostColor).length > 0 && { hostColor }),
		space: { ...data.space },
		radius: { ...data.radius },
		duration: { ...data.duration },
		easing: { ...data.easing },
		weight: { ...data.weight },
		text,
		shadow,
		material,
	}
}

/** Build a sparse delta `WireTheme` for a scoped `ThemeData` (contains overridden + transitively affected keys only). */
export const themeToWireTheme = (theme: ThemeData, overrides?: RuntimeColorOverrides): WireTheme => {
	const eff = theme.effective
	const color: Record<string, WireThemedRgba> = {}
	const space: Record<string, number> = {}
	const radius: Record<string, number> = {}
	const duration: Record<string, number> = {}
	const easing: Record<string, readonly [number, number, number, number]> = {}
	const weight: Record<string, number> = {}
	const text: Record<string, WireTextToken> = {}
	const shadow: Record<string, { readonly light: WireShadowLayer[]; readonly dark: WireShadowLayer[] }> = {}
	const material: Record<string, WireMaterial> = {}

	for (const entry of theme.affected) {
		const sep = entry.indexOf(":")
		const cat = entry.slice(0, sep)
		const name = entry.slice(sep + 1)
		switch (cat) {
			case "color":
				if (Object.hasOwn(eff.color, name)) {
					const ref = { $token: "color" as const, name }
					color[name] = {
						light: rgbaToWire(resolveColorExpr(ref, "light", eff, overrides)),
						dark: rgbaToWire(resolveColorExpr(ref, "dark", eff, overrides)),
					}
				}
				break
			case "space":
				if (Object.hasOwn(eff.space, name)) space[name] = eff.space[name]!
				break
			case "radius":
				if (Object.hasOwn(eff.radius, name)) radius[name] = eff.radius[name]!
				break
			case "duration":
				if (Object.hasOwn(eff.duration, name)) duration[name] = eff.duration[name]!
				break
			case "easing":
				if (Object.hasOwn(eff.easing, name)) easing[name] = eff.easing[name]!
				break
			case "weight":
				if (Object.hasOwn(eff.weight, name)) weight[name] = eff.weight[name]!
				break
			case "text":
				if (Object.hasOwn(eff.text, name)) text[name] = resolveTextForWire(eff.text[name]!, eff)
				break
			case "shadow":
				if (Object.hasOwn(eff.shadow, name)) {
					const s = eff.shadow[name]!
					shadow[name] = {
						light: resolveShadowLayers(s.light, "light", eff, overrides),
						dark: resolveShadowLayers(s.dark, "dark", eff, overrides),
					}
				}
				break
			case "material":
				if (Object.hasOwn(eff.material, name)) {
					const m = eff.material[name]!
					material[name] = {
						variant: m.variant,
						fallback: {
							light: rgbaToWire(resolveColorExpr(m.fallback, "light", eff, overrides)),
							dark: rgbaToWire(resolveColorExpr(m.fallback, "dark", eff, overrides)),
						},
						...(m.tint !== undefined && {
							tint: {
								light: rgbaToWire(resolveColorExpr(m.tint, "light", eff, overrides)),
								dark: rgbaToWire(resolveColorExpr(m.tint, "dark", eff, overrides)),
							},
						}),
					}
				}
				break
		}
	}

	const colorScheme =
		theme.colorScheme === undefined
			? undefined
			: typeof theme.colorScheme === "string"
				? theme.colorScheme
				: eff.hostScheme[theme.colorScheme.name]?.fallback

	return {
		id: theme.id,
		name: theme.name,
		parentId: theme.parent ? theme.parent.id : theme.root.id,
		...(colorScheme !== undefined && { colorScheme }),
		...(Object.keys(color).length > 0 && { color }),
		...(Object.keys(space).length > 0 && { space }),
		...(Object.keys(radius).length > 0 && { radius }),
		...(Object.keys(duration).length > 0 && { duration }),
		...(Object.keys(easing).length > 0 && { easing }),
		...(Object.keys(weight).length > 0 && { weight }),
		...(Object.keys(text).length > 0 && { text }),
		...(Object.keys(shadow).length > 0 && { shadow }),
		...(Object.keys(material).length > 0 && { material }),
	}
}

/**
 * Serialize a `Style` for the Native/SwiftUI wire: pre-parses CSS color literals into `[r,g,b,a]`
 * tuples while preserving `TokenRef`s (`{ $token, name }`) and `alpha`/`mix` ops so SwiftUI
 * resolves tokens dynamically against `@Environment(\.tesseraTheme)` without parsing CSS strings.
 */
const serializeColorForWire = (expr: unknown): unknown => {
	if (typeof expr === "string") {
		if (expr === "transparent") return [0, 0, 0, 0]
		try {
			return rgbaToWire(parseColor(expr))
		} catch {
			return expr
		}
	}
	if (expr === null || typeof expr !== "object") return expr
	if (isTokenRef(expr)) return { $token: expr.$token, name: expr.name }
	if (isThemedColor(expr)) {
		return { light: serializeColorForWire(expr.light), dark: serializeColorForWire(expr.dark) }
	}
	if (isColorOp(expr)) {
		if (expr.$op === "alpha") return { $op: "alpha", of: serializeColorForWire(expr.of), alpha: expr.alpha }
		return {
			$op: "mix",
			a: serializeColorForWire(expr.a),
			b: serializeColorForWire(expr.b),
			t: expr.t,
			space: expr.space,
		}
	}
	return expr
}

const COLOR_KEYS = new Set([
	"background",
	"backgroundOverlay",
	"color",
	"borderColor",
	"divideColor",
	"caretColor",
	"placeholderColor",
	"selectionBackground",
	"selectionColor",
])

const serializeDeclsForWire = (decls: Record<string, unknown>): Record<string, unknown> => {
	const out: Record<string, unknown> = {}
	for (const [k, v] of Object.entries(decls)) {
		if (v === undefined) continue
		if (v === null) {
			out[k] = null
			continue
		}
		if (COLOR_KEYS.has(k)) {
			out[k] = serializeColorForWire(v)
		} else if (
			(k === "borderTop" || k === "borderBottom" || k === "borderStart" || k === "borderEnd" || k === "ring" || k === "focusRing") &&
			typeof v === "object" &&
			"color" in v
		) {
			out[k] = { ...(v as Record<string, unknown>), color: serializeColorForWire((v as { color: unknown }).color) }
		} else if (k === "shadow" && Array.isArray(v)) {
			out[k] = v.map((l) => ({ ...l, color: serializeColorForWire(l.color) }))
		} else if (k === "backgroundGradient" && typeof v === "object" && "stops" in v) {
			const g = v as { angle: number; stops: readonly { color: unknown; at?: number }[] }
			out[k] = {
				angle: g.angle,
				stops: g.stops.map((s) => ({
					color: serializeColorForWire(s.color),
					...(s.at !== undefined && { at: s.at }),
				})),
			}
		} else {
			out[k] = v
		}
	}
	return out
}

const wireStyleCache = new WeakMap<object, { readonly e: unknown; readonly d?: unknown }>()

/** `e` are its entries, and `d` the values that were set while rendering. */
export const serializeStyleForWire = (style: {
	readonly entries: readonly { readonly condition: unknown; readonly declarations: Record<string, unknown> }[]
	readonly dynamic?: Record<string, unknown> | undefined
}): { readonly e: unknown; readonly d?: unknown } => {
	const hit = wireStyleCache.get(style)
	if (hit) return hit
	const serialized = {
		e: style.entries.map((entry) => ({
			c: entry.condition,
			d: serializeDeclsForWire(entry.declarations),
		})),
		...(style.dynamic && { d: serializeDeclsForWire(style.dynamic) }),
	}
	wireStyleCache.set(style, serialized)
	return serialized
}
