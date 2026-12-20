/**
 * Pure-TypeScript, zero-DOM, memoized runtime Style Resolver & Symbolic Color Engine
 * (`docs/style-language.md`).
 *
 * Supports:
 * - `colorMode: "rgba"`: evaluates all colour expressions to extended sRGB `Rgba`
 * - `colorMode: "symbolic"`: partially evaluates colour expressions down to host-managed
 *   symbolic leaves (`SymbolicColor`), enabling O(1) live theme dragging on GPU renderers (Rune)
 * - Cascading Surfaces with transitive token re-evaluation and O(1) recipe dispatch
 * - Authoritative `resolve(query)` + sparse, minimal-diff `resolveInteractive(query)`
 * - Bounded memoization cache per immutable `CompiledTheme` snapshot (`withOverrides`)
 */
import { Effect } from "effect"
import { StyleContractError, type StyleValidationError } from "./errors.ts"
import {
	mixOklab,
	mixSrgbRgba,
	parseColor,
	type Rgba,
	sameRgba,
	toHex,
	transparent,
	withAlpha,
} from "./color.ts"
import { checkStates } from "./normalize.ts"
import { linkSheets, type LinkedSheets, type SourceNames, type SheetSource } from "./link.ts"
import {
	type CompiledLayer,
	type CompiledRecipe,
	isInteractionState,
	mergeCanonical,
	normalizeShadowToken,
	type ResolvedSurface,
	targetKey,
} from "./normalize.ts"
import type {
	BorderStyleValue,
	CanonicalDeclarations,
	CanonicalGridColumns,
	CanonicalLength,
	CanonicalMaxSizeLength,
	CanonicalOverlayPin,
	CanonicalRadius,
	CanonicalSizeLength,
	CanonicalTransformOffset,
	ColorExpr,
	ColorScheme,
	ColorValue,
	CursorValue,
	DataState,
	HostDeclarations,
	MaterialToken,
	InteractionState,
	MixSpace,
	OverlayAnchor,
	RecipeTarget,
	ShadowLayer,
	SizeClass,
	State,
	SurfaceColorScheme,
	Tokens,
	TokenNames,
} from "./schema.ts"

// ---------------------------------------------------------------------------
// Symbolic Color AST & Normalization
// ---------------------------------------------------------------------------

export type SymbolicColor =
	| { readonly kind: "transparent" }
	| { readonly kind: "rgba"; readonly rgba: Rgba; readonly hex: string }
	| {
			readonly kind: "host"
			readonly token: string
			readonly fallback?: Rgba | { readonly light: Rgba; readonly dark: Rgba }
	  }
	| { readonly kind: "alpha"; readonly of: SymbolicColor; readonly alpha: number }
	| {
			readonly kind: "mix"
			readonly a: SymbolicColor
			readonly ratio: number // 0..1 weight of `a`
			readonly b: SymbolicColor
			readonly space: MixSpace
	  }
	| { readonly kind: "themed"; readonly light: SymbolicColor; readonly dark: SymbolicColor }

export type ColorMode = "rgba" | "symbolic"
export type ResolvedColor<M extends ColorMode = "rgba"> = M extends "symbolic" ? SymbolicColor : Rgba

export interface RuntimeColorOverrides {
	/** `brand-600`, `ink-1`, ...: CSS colours. */
	readonly palette?: Readonly<Record<string, string>>
	/** Colour roles in light mode only: CSS colours. */
	readonly light?: Readonly<Record<string, string>>
	/** Colour roles in dark mode only: CSS colours. */
	readonly dark?: Readonly<Record<string, string>>
	/** Runtime values for host colours (used in `rgba` mode or fallback evaluation). */
	readonly hostColor?: Readonly<Record<string, string | { readonly light: string; readonly dark: string }>>
}

const makeRgbaSymbolic = (rgba: Rgba): SymbolicColor =>
	rgba.a <= 0 ? { kind: "transparent" } : { kind: "rgba", rgba, hex: toHex(rgba) }

export const sameSymbolic = (a: SymbolicColor, b: SymbolicColor): boolean => {
	if (a.kind !== b.kind) return false
	switch (a.kind) {
		case "transparent":
			return true
		case "rgba":
			return sameRgba(a.rgba, (b as typeof a).rgba)
		case "host":
			return a.token === (b as typeof a).token
		case "alpha":
			return Math.abs(a.alpha - (b as typeof a).alpha) < 1e-6 && sameSymbolic(a.of, (b as typeof a).of)
		case "mix": {
			const other = b as typeof a
			return (
				a.space === other.space &&
				Math.abs(a.ratio - other.ratio) < 1e-6 &&
				sameSymbolic(a.a, other.a) &&
				sameSymbolic(a.b, other.b)
			)
		}
		case "themed": {
			const other = b as typeof a
			return sameSymbolic(a.light, other.light) && sameSymbolic(a.dark, other.dark)
		}
	}
}

const simplifyAlpha = (of: SymbolicColor, alphaValue: number): SymbolicColor => {
	const a = Math.max(0, Math.min(1, alphaValue))
	if (a <= 0 || of.kind === "transparent") return { kind: "transparent" }
	if (a >= 1) return of
	if (of.kind === "rgba") return makeRgbaSymbolic(withAlpha(of.rgba, a))
	if (of.kind === "alpha") return simplifyAlpha(of.of, of.alpha * a)
	if (of.kind === "themed") {
		const light = simplifyAlpha(of.light, a)
		const dark = simplifyAlpha(of.dark, a)
		return sameSymbolic(light, dark) ? light : { kind: "themed", light, dark }
	}
	return { kind: "alpha", of, alpha: a }
}

const simplifyMix = (
	first: SymbolicColor,
	percent: number,
	second: SymbolicColor,
	space: MixSpace,
): SymbolicColor => {
	const p = Math.max(0, Math.min(100, percent))
	if (p <= 0) return second
	if (p >= 100) return first
	if (sameSymbolic(first, second)) return first
	if (first.kind === "themed" || second.kind === "themed") {
		const fl = first.kind === "themed" ? first.light : first
		const fd = first.kind === "themed" ? first.dark : first
		const sl = second.kind === "themed" ? second.light : second
		const sd = second.kind === "themed" ? second.dark : second
		const light = simplifyMix(fl, p, sl, space)
		const dark = simplifyMix(fd, p, sd, space)
		return sameSymbolic(light, dark) ? light : { kind: "themed", light, dark }
	}
	if (second.kind === "transparent") return simplifyAlpha(first, p / 100)
	if (first.kind === "transparent") return simplifyAlpha(second, (100 - p) / 100)
	if (first.kind === "rgba" && second.kind === "rgba") {
		const mixed =
			space === "srgb" ? mixSrgbRgba(first.rgba, p, second.rgba) : mixOklab(first.rgba, p, second.rgba)
		return makeRgbaSymbolic(mixed)
	}
	return { kind: "mix", a: first, ratio: p / 100, b: second, space }
}

const evalColorExpr = (
	tokens: Tokens,
	expr: ColorExpr<string, string>,
	scheme: ColorScheme,
	mode: ColorMode,
	overrides: RuntimeColorOverrides,
	seen: Set<string>,
): SymbolicColor => {
	if ("literal" in expr) return makeRgbaSymbolic(parseColor(expr.literal))
	if ("host" in expr) {
		const spec = tokens.hostColor?.[expr.host]
		const hostOverride = overrides.hostColor?.[expr.host]
		const resolveFallback = (): Rgba | undefined => {
			if (hostOverride !== undefined) {
				const raw = typeof hostOverride === "string" ? hostOverride : hostOverride[scheme]
				return parseColor(raw)
			}
			if (spec === undefined) return undefined
			const fb = evalColorExpr(tokens, spec.fallback[scheme], scheme, "rgba", overrides, seen)
			return fb.kind === "rgba" ? fb.rgba : transparent
		}
		if (mode === "rgba") {
			const fb = resolveFallback()
			if (fb === undefined) throw new Error(`Unknown host colour "${expr.host}"`)
			return makeRgbaSymbolic(fb)
		}
		const fb = resolveFallback()
		return { kind: "host", token: expr.host, ...(fb !== undefined ? { fallback: fb } : {}) }
	}
	if ("ref" in expr) {
		if (expr.ref.startsWith("palette.")) {
			const step = expr.ref.slice(8)
			const val = overrides.palette?.[step] ?? tokens.palette[step]
			if (val === undefined) throw new Error(`Unknown palette step "${expr.ref}"`)
			return makeRgbaSymbolic(parseColor(val))
		}
		const override = scheme === "light" ? overrides.light?.[expr.ref] : overrides.dark?.[expr.ref]
		if (override !== undefined) return makeRgbaSymbolic(parseColor(override))
		const role = tokens.color[expr.ref]
		if (role === undefined) throw new Error(`Unknown colour role "${expr.ref}"`)
		if (seen.has(expr.ref)) throw new Error(`Circular colour reference involving "${expr.ref}"`)
		seen.add(expr.ref)
		const out = evalColorExpr(tokens, role[scheme], scheme, mode, overrides, seen)
		seen.delete(expr.ref)
		return out
	}
	if ("mix" in expr) {
		const [a, percent, b] = expr.mix
		const space: MixSpace = expr.space ?? "oklab"
		return simplifyMix(
			evalColorExpr(tokens, a, scheme, mode, overrides, seen),
			percent,
			evalColorExpr(tokens, b, scheme, mode, overrides, seen),
			space,
		)
	}
	const [of, alphaVal] = expr.alpha
	return simplifyAlpha(evalColorExpr(tokens, of, scheme, mode, overrides, seen), alphaVal)
}

const evalColorValue = (
	tokens: Tokens,
	value: ColorValue<string, string>,
	scheme: ColorScheme | "both",
	mode: ColorMode,
	overrides: RuntimeColorOverrides,
): SymbolicColor => {
	if (value === "transparent") return { kind: "transparent" }
	const evalOne = (s: ColorScheme): SymbolicColor => {
		const seen = new Set<string>()
		if (typeof value === "string") return evalColorExpr(tokens, { ref: value }, s, mode, overrides, seen)
		if ("light" in value && "dark" in value)
			return evalColorExpr(tokens, value[s], s, mode, overrides, seen)
		return evalColorExpr(tokens, value, s, mode, overrides, seen)
	}
	if (scheme === "both") {
		const light = evalOne("light")
		const dark = evalOne("dark")
		if (light.kind === "host" && dark.kind === "host" && light.token === dark.token) {
			return {
				kind: "host",
				token: light.token,
				...(light.fallback !== undefined && dark.fallback !== undefined
					? {
							fallback: sameRgba(light.fallback as Rgba, dark.fallback as Rgba)
								? (light.fallback as Rgba)
								: { light: light.fallback as Rgba, dark: dark.fallback as Rgba },
						}
					: {}),
			}
		}
		return sameSymbolic(light, dark) ? light : { kind: "themed", light, dark }
	}
	return evalOne(scheme)
}

const toRgba = (sym: SymbolicColor): Rgba => {
	if (sym.kind === "transparent") return transparent
	if (sym.kind === "rgba") return sym.rgba
	throw new Error(`Expected resolved RGBA colour, got symbolic "${sym.kind}"`)
}

// ---------------------------------------------------------------------------
// Resolved Style Types
// ---------------------------------------------------------------------------

/** The same RGBA evaluator powers host code generation and live theme customization. */
export const colorResolver =
	(tokens: Tokens, overrides: RuntimeColorOverrides = {}) =>
	(value: ColorValue<string, string>, scheme: ColorScheme) =>
		toRgba(evalColorValue(tokens, value, scheme, "rgba", overrides))

export type ResolvedSize = number | { readonly pct: number } | "full" | "auto"

export type ResolvedMaxSize = number | { readonly pct: number } | "full" | "none"

export type ResolvedTransformOffset = number | { readonly pct: number }

export type ResolvedGridColumns =
	| { readonly kind: "fixed"; readonly count: number }
	| { readonly kind: "equal" }
	| { readonly kind: "adaptive"; readonly minWidth: number; readonly fit: "fill" | "fit" }

export type ResolvedOverlayPin =
	| {
			readonly at: "fill"
			readonly top?: number
			readonly bottom?: number
			readonly start?: number
			readonly end?: number
	  }
	| {
			readonly at: OverlayAnchor
			readonly offsetX?: number
			readonly offsetY?: number
	  }

export interface ResolvedShadowLayer<C = Rgba> {
	readonly x: number
	readonly y: number
	readonly blur: number
	readonly spread: number
	readonly color: C
	readonly inset: boolean
}

export interface ResolvedShadow<C = Rgba> {
	readonly token?: string
	readonly colorScheme?: SurfaceColorScheme<string>
	readonly light: ReadonlyArray<ResolvedShadowLayer<C>>
	readonly dark?: ReadonlyArray<ResolvedShadowLayer<C>>
}

export interface ResolvedGradient<C = Rgba> {
	readonly angle: number
	readonly stops: ReadonlyArray<{ readonly color: C; readonly at: number }>
}

export interface ResolvedRing<C = Rgba> {
	readonly color: C
	readonly width: number
	readonly inset: boolean
}

export interface ResolvedFocusRing<C = Rgba> {
	readonly color: C
	readonly width: number
	readonly offset: number
}

export interface ResolvedMaterial<C = Rgba> {
	readonly token: string
	readonly kind: "glass"
	readonly variant: MaterialToken["variant"]
	readonly fallback: C
}

export interface ResolvedStyle<C = Rgba> {
	readonly layout?: "row" | "column" | "inline-row" | "grid" | "contents"
	readonly columns?: ResolvedGridColumns
	readonly wrap?: boolean
	readonly align?: "start" | "center" | "end" | "stretch" | "baseline"
	readonly alignSelf?: "start" | "center" | "end" | "stretch"
	readonly justify?: "start" | "center" | "end" | "between"
	readonly columnGap?: number
	readonly rowGap?: number
	readonly grow?: boolean
	readonly shrink?: boolean
	readonly hidden?: boolean

	readonly divideColor?: C
	readonly divideInsetStart?: number
	readonly divideInsetEnd?: number

	readonly width?: ResolvedSize
	readonly height?: ResolvedSize
	readonly minWidth?: ResolvedSize
	readonly maxWidth?: ResolvedMaxSize
	readonly minHeight?: ResolvedSize
	readonly maxHeight?: ResolvedMaxSize
	readonly aspectRatio?: number

	readonly paddingTop?: number
	readonly paddingBottom?: number
	readonly paddingStart?: number
	readonly paddingEnd?: number
	readonly marginTop?: number
	readonly marginBottom?: number
	readonly marginStart?: number
	readonly marginEnd?: number

	readonly overflow?: "visible" | "clip" | "scrollX" | "scrollY" | "scroll"
	readonly scrollPadding?: number
	readonly scrollbar?: "auto" | "hidden"
	readonly pin?: ResolvedOverlayPin
	readonly zIndex?: number
	readonly pointerEvents?: "auto" | "none"

	readonly material?: ResolvedMaterial<C>
	readonly background?: C
	readonly backgroundOverlay?: C
	readonly backgroundGradient?: ResolvedGradient<C>
	readonly color?: C
	readonly borderColor?: C
	readonly borderWidth?: number
	readonly borderStyle?: BorderStyleValue
	readonly ruleBottom?: C
	readonly ruleTop?: C
	readonly ruleStart?: C
	readonly radiusTopStart?: number
	readonly radiusTopEnd?: number
	readonly radiusBottomEnd?: number
	readonly radiusBottomStart?: number
	readonly cornerShape?: "round" | "continuous"
	readonly ring?: ResolvedRing<C>
	readonly focusRing?: ResolvedFocusRing<C>
	readonly shadow?: ResolvedShadow<C>
	readonly opacity?: number

	readonly scale?: number
	readonly rotate?: number
	readonly translateX?: ResolvedTransformOffset
	readonly translateY?: ResolvedTransformOffset

	readonly text?: string
	readonly font?: string
	readonly fontSize?: number
	readonly lineHeight?: number
	readonly tracking?: number
	readonly weight?: number
	readonly italic?: boolean
	readonly uppercase?: boolean
	readonly textAlign?: "start" | "center" | "end"
	readonly textWrap?: "wrap" | "balance" | "pretty"
	readonly whitespace?: "normal" | "nowrap" | "pre" | "pre-wrap" | "pre-line"
	readonly overflowWrap?: "normal" | "anywhere"
	readonly lineClamp?: number
	readonly numeric?: boolean
	readonly selectable?: boolean
	readonly stroke?: boolean

	readonly caretColor?: C
	readonly placeholderColor?: C
	readonly selectionBackground?: C
	readonly selectionColor?: C

	readonly objectFit?: "cover" | "contain" | "fill"
	readonly objectPosition?: "center" | "top" | "bottom"
	readonly cursor?: CursorValue

	readonly transitionDuration?: number // ms
	readonly transitionEase?: readonly [number, number, number, number]

	readonly colorScheme?: SurfaceColorScheme<string>
	readonly host?: HostDeclarations
}

export interface StylePatch<C = Rgba> {
	readonly set: Partial<ResolvedStyle<C>>
	readonly cleared: ReadonlyArray<keyof ResolvedStyle<C>>
}

export interface ResolvedInteractive<C = Rgba> {
	readonly rest: ResolvedStyle<C>
	readonly hover?: StylePatch<C>
	readonly pressed?: StylePatch<C>
	readonly hoverPressed?: StylePatch<C>
	readonly focus?: StylePatch<C>
	readonly focusVisible?: StylePatch<C>
	readonly focusWithin?: StylePatch<C>
	readonly groupHover?: StylePatch<C>
	/** Diff applied to this part when its owning root or parent part is hovered (GPU owner->child hover). */
	readonly ownerHover?: StylePatch<C>
	readonly ownerHovers?: Readonly<Record<string, StylePatch<C>>>
	/** True when this root/part acts as a hover group for its children (suppressed when inert). */
	readonly triggersChildHover: boolean
}

export interface ResolveQuery {
	readonly target: RecipeTarget | string
	/** Optional semantic role recipe layered over a primitive/extension recipe. */
	readonly role?: string
	/** Part name; omit for root. */
	readonly part?: string
	/** Active surface name (or stack; last valid surface wins, inheriting its `extends` chain). */
	readonly surface?: string | ReadonlyArray<string>
	readonly options?: Readonly<Record<string, string>>
	readonly flags?: ReadonlyArray<string> | ReadonlySet<string>
	readonly states?: ReadonlyArray<State> | ReadonlySet<State>
	readonly partStates?: Readonly<Record<string, ReadonlyArray<State> | ReadonlySet<State>>>
	readonly sizeClass?: SizeClass
	readonly colorScheme?: ColorScheme | "both"
}

export type CompileThemeOptions<M extends ColorMode = "rgba"> = ("rgba" extends M
	? { readonly colorMode?: M }
	: { readonly colorMode: M }) & {
	readonly overrides?: RuntimeColorOverrides
	readonly radiusScale?: number
	readonly maxCacheEntries?: number
}

type SchemeFor<M extends ColorMode> = ColorScheme | (M extends "symbolic" ? "both" : never)
type QueryFor<M extends ColorMode> = ResolveQuery & { readonly colorScheme?: SchemeFor<M> }
type ThemeColor<N extends TokenNames> = ColorValue<N["color"], Exclude<N["hostColor"], undefined>>
export interface CompiledTheme<M extends ColorMode = "rgba", N extends TokenNames = TokenNames> {
	readonly resolvePair: (
		value: ThemeColor<N>,
		surface?: string,
	) => { light: ResolvedColor<M>; dark: ResolvedColor<M> }
	readonly program: LinkedSheets<N>
	readonly colorMode: M
	readonly radiusScale: number
	readonly surfaceNames: ReadonlyArray<string>
	readonly inspect: (query: QueryFor<M>) => {
		matches: RuleMatch[]
		writes: CanonicalDeclarations
		style: ResolvedStyle<ResolvedColor<M>>
	}
	readonly resolveChecked: (query: QueryFor<M>) => ResolvedStyle<ResolvedColor<M>>
	readonly resolve: (query: QueryFor<M>) => ResolvedStyle<ResolvedColor<M>>
	/** One host record per cached interactive result. The host chooses how to encode/publish it. */
	readonly bind: <A>(
		lower: (style: ResolvedInteractive<ResolvedColor<M>>) => A,
	) => (query: QueryFor<M>) => A
	readonly resolveInteractive: (query: QueryFor<M>) => ResolvedInteractive<ResolvedColor<M>>
	readonly resolveColor: (
		value: ThemeColor<N>,
		options?: { readonly surface?: string; readonly colorScheme?: SchemeFor<M> },
	) => ResolvedColor<M>
	readonly tokensFor: (surface?: string) => Tokens
	readonly surfaceOf: (surface?: string) => ResolvedSurface | undefined
	readonly withOverrides: (
		overrides: RuntimeColorOverrides,
		options?: { readonly radiusScale?: number },
	) => CompiledTheme<M, N>
}

// ---------------------------------------------------------------------------
// Scalar Resolution Helpers
// ---------------------------------------------------------------------------

const resolveLengthPx = (tokens: Tokens, len: CanonicalLength): number => {
	if (len.kind === "px") return len.px
	const step = tokens.space[len.step]
	if (step === undefined) throw new Error(`Unknown space step "${len.step}"`)
	const signed = len.negate ? -step : step
	return signed + (len.offset ?? 0)
}

const resolveSize = (tokens: Tokens, size: CanonicalSizeLength): ResolvedSize => {
	if (size.kind === "full") return "full"
	if (size.kind === "auto") return "auto"
	if (size.kind === "pct") return { pct: size.pct }
	return resolveLengthPx(tokens, size)
}

const resolveMaxSize = (tokens: Tokens, size: CanonicalMaxSizeLength): ResolvedMaxSize => {
	if (size.kind === "full") return "full"
	if (size.kind === "none") return "none"
	if (size.kind === "pct") return { pct: size.pct }
	return resolveLengthPx(tokens, size)
}

const resolveTransformOffset = (tokens: Tokens, off: CanonicalTransformOffset): ResolvedTransformOffset =>
	off.kind === "pct" ? { pct: off.pct } : resolveLengthPx(tokens, off)

const resolveRadiusPx = (tokens: Tokens, rad: CanonicalRadius, radiusScale: number): number => {
	const raw = rad.kind === "px" ? rad.px : tokens.radius[rad.token]
	if (raw === undefined) throw new Error(`Unknown radius token "${rad.kind === "token" ? rad.token : ""}"`)
	// `full` (9999) stays pill-shaped regardless of radiusScale
	return raw >= 9999 ? raw : raw * radiusScale
}

const resolveGridColumns = (tokens: Tokens, cols: CanonicalGridColumns): ResolvedGridColumns => {
	if (cols.kind === "fixed" || cols.kind === "equal") return cols
	return { kind: "adaptive", minWidth: resolveLengthPx(tokens, cols.minWidth), fit: cols.fit }
}

const resolveOverlayPin = (tokens: Tokens, pin: CanonicalOverlayPin): ResolvedOverlayPin => {
	if (pin.at === "fill") {
		return {
			at: "fill",
			...(pin.top !== undefined ? { top: resolveLengthPx(tokens, pin.top) } : {}),
			...(pin.bottom !== undefined ? { bottom: resolveLengthPx(tokens, pin.bottom) } : {}),
			...(pin.start !== undefined ? { start: resolveLengthPx(tokens, pin.start) } : {}),
			...(pin.end !== undefined ? { end: resolveLengthPx(tokens, pin.end) } : {}),
		}
	}
	return {
		at: pin.at,
		...(pin.offsetX !== undefined ? { offsetX: resolveLengthPx(tokens, pin.offsetX) } : {}),
		...(pin.offsetY !== undefined ? { offsetY: resolveLengthPx(tokens, pin.offsetY) } : {}),
	}
}

const normalizeTarget = (target: RecipeTarget | string): RecipeTarget =>
	typeof target === "string" ? { kind: "primitive", name: target } : target

const toSet = <T extends string>(items: ReadonlyArray<T> | ReadonlySet<T> | undefined): ReadonlySet<T> =>
	items === undefined ? new Set() : items instanceof Set ? items : new Set(items)

const layerMatches = (
	layer: CompiledLayer,
	chosenOptions: Readonly<Record<string, string>>,
	flags: ReadonlySet<string>,
	rawStates: ReadonlySet<State>,
	activeStates: ReadonlySet<State>,
	partStates: Readonly<Record<string, ReadonlySet<State>>>,
	sizeClass: SizeClass,
): boolean => {
	const { when } = layer
	if (when.sizeClass !== undefined && when.sizeClass !== sizeClass) return false
	for (const [k, v] of Object.entries(when.options)) if (chosenOptions[k] !== v) return false
	for (const f of when.flags) if (!flags.has(f)) return false
	for (const s of when.states) if (!activeStates.has(s)) return false
	for (const u of when.unless) if (rawStates.has(u)) return false
	if (when.owner !== undefined) {
		const own = partStates[when.owner.part] ?? new Set<State>()
		if (own.has("disabled") && when.owner.all.some(isInteractionState)) return false
		if (!when.owner.all.every((s) => own.has(s)) || when.owner.none.some((s) => own.has(s))) return false
	}
	return true
}

export interface RuleMatch {
	readonly target: string
	readonly index: number
	readonly matches: boolean
	readonly layer: CompiledLayer
}

/** Both tracing and resolution select the same stream, including inherited inert states. */
export function selectWrites(
	sheets: readonly CompiledRecipe[],
	part: string | undefined,
	options: ResolveQuery["options"],
	flags: ReadonlySet<string>,
	states: ReadonlySet<State>,
	partStates: Readonly<Record<string, ReadonlySet<State>>>,
	sizeClass: SizeClass,
	trace?: RuleMatch[],
) {
	const inert = sheets.some((s) => s.inert.some((k) => states.has(k)))
	const active = inert ? new Set([...states].filter((s) => !isInteractionState(s))) : states
	let result: CanonicalDeclarations = {}
	for (const sheet of sheets) {
		const chosen = options ? { ...sheet.defaults, ...options } : sheet.defaults
		for (const layer of sheet.byPart.get(part ?? "") ?? []) {
			const matches =
				!(inert && layer.when.owner?.all.some(isInteractionState)) &&
				layerMatches(layer, chosen, flags, states, active, partStates, sizeClass)
			if (trace)
				trace.push({
					target: targetKey(sheet.target),
					index: sheet.layers.indexOf(layer),
					matches,
					layer,
				})
			if (matches) result = mergeCanonical(result, layer.declarations)
		}
	}
	return result
}

const materializeStyle = <M extends ColorMode>(
	canonical: CanonicalDeclarations,
	tokens: Tokens,
	sizeClass: SizeClass,
	scheme: ColorScheme | "both",
	mode: M,
	overrides: RuntimeColorOverrides,
	radiusScale: number,
	surfaceScheme: SurfaceColorScheme<string> | undefined,
): ResolvedStyle<ResolvedColor<M>> => {
	const evalColor = (val: ColorValue<string, string>): ResolvedColor<M> => {
		const sym = evalColorValue(tokens, val, scheme, mode, overrides)
		return (mode === "symbolic" ? sym : toRgba(sym)) as ResolvedColor<M>
	}

	type Output = ResolvedStyle<ResolvedColor<M>>
	const out: { -readonly [K in keyof Output]: Output[K] } = {}
	if (surfaceScheme !== undefined) out.colorScheme = surfaceScheme

	if (canonical.layout !== undefined) out.layout = canonical.layout
	if (canonical.columns !== undefined && canonical.columns !== null)
		out.columns = resolveGridColumns(tokens, canonical.columns)
	if (canonical.wrap !== undefined) out.wrap = canonical.wrap
	if (canonical.align !== undefined) out.align = canonical.align
	if (canonical.alignSelf !== undefined && canonical.alignSelf !== null) out.alignSelf = canonical.alignSelf
	if (canonical.justify !== undefined) out.justify = canonical.justify
	if (canonical.columnGap !== undefined) out.columnGap = resolveLengthPx(tokens, canonical.columnGap)
	if (canonical.rowGap !== undefined) out.rowGap = resolveLengthPx(tokens, canonical.rowGap)
	if (canonical.grow !== undefined) out.grow = canonical.grow
	if (canonical.shrink !== undefined) out.shrink = canonical.shrink
	if (canonical.hidden !== undefined) out.hidden = canonical.hidden

	if (canonical.divideColor !== undefined && canonical.divideColor !== null)
		out.divideColor = evalColor(canonical.divideColor)
	if (canonical.divideInsetStart !== undefined && canonical.divideInsetStart !== null)
		out.divideInsetStart = resolveLengthPx(tokens, canonical.divideInsetStart)
	if (canonical.divideInsetEnd !== undefined && canonical.divideInsetEnd !== null)
		out.divideInsetEnd = resolveLengthPx(tokens, canonical.divideInsetEnd)

	if (canonical.width !== undefined && canonical.width !== null)
		out.width = resolveSize(tokens, canonical.width)
	if (canonical.height !== undefined && canonical.height !== null)
		out.height = resolveSize(tokens, canonical.height)
	if (canonical.minWidth !== undefined && canonical.minWidth !== null)
		out.minWidth = resolveSize(tokens, canonical.minWidth)
	if (canonical.maxWidth !== undefined && canonical.maxWidth !== null)
		out.maxWidth = resolveMaxSize(tokens, canonical.maxWidth)
	if (canonical.minHeight !== undefined && canonical.minHeight !== null)
		out.minHeight = resolveSize(tokens, canonical.minHeight)
	if (canonical.maxHeight !== undefined && canonical.maxHeight !== null)
		out.maxHeight = resolveMaxSize(tokens, canonical.maxHeight)
	if (canonical.aspectRatio !== undefined && canonical.aspectRatio !== null)
		out.aspectRatio = canonical.aspectRatio

	if (canonical.paddingTop !== undefined) out.paddingTop = resolveLengthPx(tokens, canonical.paddingTop)
	if (canonical.paddingBottom !== undefined)
		out.paddingBottom = resolveLengthPx(tokens, canonical.paddingBottom)
	if (canonical.paddingStart !== undefined)
		out.paddingStart = resolveLengthPx(tokens, canonical.paddingStart)
	if (canonical.paddingEnd !== undefined) out.paddingEnd = resolveLengthPx(tokens, canonical.paddingEnd)
	if (canonical.marginTop !== undefined) out.marginTop = resolveLengthPx(tokens, canonical.marginTop)
	if (canonical.marginBottom !== undefined)
		out.marginBottom = resolveLengthPx(tokens, canonical.marginBottom)
	if (canonical.marginStart !== undefined) out.marginStart = resolveLengthPx(tokens, canonical.marginStart)
	if (canonical.marginEnd !== undefined) out.marginEnd = resolveLengthPx(tokens, canonical.marginEnd)

	if (canonical.overflow !== undefined) out.overflow = canonical.overflow
	if (canonical.scrollPadding !== undefined && canonical.scrollPadding !== null)
		out.scrollPadding = resolveLengthPx(tokens, canonical.scrollPadding)
	if (canonical.scrollbar !== undefined) out.scrollbar = canonical.scrollbar
	if (canonical.pin !== undefined && canonical.pin !== null)
		out.pin = resolveOverlayPin(tokens, canonical.pin)
	if (canonical.zIndex !== undefined && canonical.zIndex !== null) out.zIndex = canonical.zIndex
	if (canonical.pointerEvents !== undefined) out.pointerEvents = canonical.pointerEvents

	if (canonical.material != null) {
		const token = canonical.material
		const material = tokens.material?.[token]
		if (!material) throw new Error(`Unknown material token "${token}"`)
		out.material = {
			token,
			kind: material.kind,
			variant: material.variant,
			fallback: evalColor(material.fallback),
		}
	} else if (canonical.background !== undefined && canonical.background !== null)
		out.background = evalColor(canonical.background)
	if (canonical.backgroundOverlay !== undefined && canonical.backgroundOverlay !== null)
		out.backgroundOverlay = evalColor(canonical.backgroundOverlay)
	if (canonical.backgroundGradient !== undefined && canonical.backgroundGradient !== null) {
		out.backgroundGradient = {
			angle: canonical.backgroundGradient.angle,
			stops: canonical.backgroundGradient.stops.map((stop) => ({
				color: evalColor(stop.color),
				at: stop.at,
			})),
		}
	}
	if (canonical.color !== undefined && canonical.color !== null) out.color = evalColor(canonical.color)
	if (canonical.borderColor !== undefined && canonical.borderColor !== null)
		out.borderColor = evalColor(canonical.borderColor)
	if (canonical.borderWidth !== undefined) out.borderWidth = canonical.borderWidth
	if (canonical.borderStyle !== undefined) out.borderStyle = canonical.borderStyle
	if (canonical.ruleBottom !== undefined && canonical.ruleBottom !== null)
		out.ruleBottom = evalColor(canonical.ruleBottom)
	if (canonical.ruleTop !== undefined && canonical.ruleTop !== null)
		out.ruleTop = evalColor(canonical.ruleTop)
	if (canonical.ruleStart !== undefined && canonical.ruleStart !== null)
		out.ruleStart = evalColor(canonical.ruleStart)

	if (canonical.radiusTopStart !== undefined)
		out.radiusTopStart = resolveRadiusPx(tokens, canonical.radiusTopStart, radiusScale)
	if (canonical.radiusTopEnd !== undefined)
		out.radiusTopEnd = resolveRadiusPx(tokens, canonical.radiusTopEnd, radiusScale)
	if (canonical.radiusBottomEnd !== undefined)
		out.radiusBottomEnd = resolveRadiusPx(tokens, canonical.radiusBottomEnd, radiusScale)
	if (canonical.radiusBottomStart !== undefined)
		out.radiusBottomStart = resolveRadiusPx(tokens, canonical.radiusBottomStart, radiusScale)
	if (canonical.cornerShape !== undefined) out.cornerShape = canonical.cornerShape

	if (canonical.ring !== undefined && canonical.ring !== null) {
		out.ring = {
			color: evalColor(canonical.ring.color),
			width: canonical.ring.width ?? 1,
			inset: canonical.ring.inset ?? true,
		}
	}
	if (canonical.focusRing !== undefined && canonical.focusRing !== null) {
		out.focusRing = {
			color: evalColor(canonical.focusRing.color),
			width: canonical.focusRing.width ?? 2,
			offset: canonical.focusRing.offset ?? 2,
		}
	}
	if (canonical.shadow !== undefined && canonical.shadow !== null) {
		const mapLayers = (
			layers: ReadonlyArray<ShadowLayer<string, string>>,
			layerScheme: ColorScheme | "both",
		): ReadonlyArray<ResolvedShadowLayer<ResolvedColor<M>>> =>
			layers.map((layer) => {
				const sym = evalColorValue(tokens, layer.color, layerScheme, mode, overrides)
				return {
					x: layer.x,
					y: layer.y,
					blur: layer.blur,
					spread: layer.spread ?? 0,
					color: (mode === "symbolic" ? sym : toRgba(sym)) as ResolvedColor<M>,
					inset: layer.inset === true,
				}
			})

		if (typeof canonical.shadow === "string") {
			const tokenShadow = tokens.shadow[canonical.shadow]
			if (tokenShadow === undefined) throw new Error(`Unknown shadow token "${canonical.shadow}"`)
			const norm = normalizeShadowToken(tokenShadow)
			if (scheme === "both") {
				out.shadow = {
					token: canonical.shadow,
					...(surfaceScheme !== undefined ? { colorScheme: surfaceScheme } : {}),
					light: mapLayers(norm.light, "light"),
					dark: mapLayers(norm.dark, "dark"),
				}
			} else {
				out.shadow = {
					token: canonical.shadow,
					...(surfaceScheme !== undefined ? { colorScheme: surfaceScheme } : {}),
					light: mapLayers(norm[scheme], scheme),
				}
			}
		} else {
			out.shadow = {
				...(surfaceScheme !== undefined ? { colorScheme: surfaceScheme } : {}),
				light: mapLayers(canonical.shadow, scheme === "both" ? "light" : scheme),
				...(scheme === "both" ? { dark: mapLayers(canonical.shadow, "dark") } : {}),
			}
		}
	}
	if (canonical.opacity !== undefined) out.opacity = canonical.opacity

	if (canonical.scale !== undefined && canonical.scale !== null) out.scale = canonical.scale
	if (canonical.rotate !== undefined && canonical.rotate !== null) out.rotate = canonical.rotate
	if (canonical.translateX !== undefined && canonical.translateX !== null)
		out.translateX = resolveTransformOffset(tokens, canonical.translateX)
	if (canonical.translateY !== undefined && canonical.translateY !== null)
		out.translateY = resolveTransformOffset(tokens, canonical.translateY)

	// Typography (with role facet expansion before explicit overrides)
	let resolvedFontSize: number | undefined
	if (canonical.text !== undefined) {
		const role = tokens.text[canonical.text]
		if (role === undefined) throw new Error(`Unknown text role "${canonical.text}"`)
		const metrics = role[sizeClass]
		out.text = canonical.text
		out.fontSize = metrics.size
		resolvedFontSize = metrics.size
		out.lineHeight = metrics.lineHeight
		out.tracking = metrics.tracking ?? 0
		if (role.font !== undefined) out.font = role.font
		if (role.weight !== undefined) {
			out.weight =
				typeof role.weight === "number"
					? role.weight
					: (tokens.font.weight[role.weight] ?? tokens.font.weight.regular ?? 400)
		}
		if (role.uppercase !== undefined) out.uppercase = role.uppercase
		if (role.numeric !== undefined) out.numeric = role.numeric
	}
	if (canonical.font !== undefined) out.font = canonical.font
	if (canonical.fontSize !== undefined && canonical.fontSize !== null) {
		out.fontSize = canonical.fontSize
		resolvedFontSize = canonical.fontSize
	}
	if (canonical.leading !== undefined && canonical.leading !== null) {
		if (canonical.leading.kind === "multiple") {
			const baseSize = resolvedFontSize ?? 14
			out.lineHeight = Math.round(baseSize * canonical.leading.multiple * 1000) / 1000
		} else {
			out.lineHeight = resolveLengthPx(tokens, canonical.leading)
		}
	}
	if (canonical.tracking !== undefined && canonical.tracking !== null) {
		out.tracking = canonical.tracking === "wider" ? (resolvedFontSize ?? 12) * 0.05 : canonical.tracking
	}
	if (canonical.weight !== undefined && canonical.weight !== null) {
		out.weight =
			typeof canonical.weight === "number"
				? canonical.weight
				: (tokens.font.weight[canonical.weight] ?? tokens.font.weight.regular ?? 400)
	}
	if (canonical.italic !== undefined) out.italic = canonical.italic
	if (canonical.uppercase !== undefined) out.uppercase = canonical.uppercase
	if (canonical.textAlign !== undefined) out.textAlign = canonical.textAlign
	if (canonical.textWrap !== undefined) out.textWrap = canonical.textWrap
	if (canonical.whitespace !== undefined) out.whitespace = canonical.whitespace
	if (canonical.overflowWrap !== undefined) out.overflowWrap = canonical.overflowWrap
	if (canonical.lineClamp !== undefined && canonical.lineClamp !== null) out.lineClamp = canonical.lineClamp
	if (canonical.numeric !== undefined) out.numeric = canonical.numeric
	if (canonical.selectable !== undefined) out.selectable = canonical.selectable
	if (canonical.stroke !== undefined) out.stroke = canonical.stroke

	if (canonical.caretColor !== undefined && canonical.caretColor !== null)
		out.caretColor = evalColor(canonical.caretColor)
	if (canonical.placeholderColor !== undefined && canonical.placeholderColor !== null)
		out.placeholderColor = evalColor(canonical.placeholderColor)
	if (canonical.selectionBackground !== undefined && canonical.selectionBackground !== null)
		out.selectionBackground = evalColor(canonical.selectionBackground)
	if (canonical.selectionColor !== undefined && canonical.selectionColor !== null)
		out.selectionColor = evalColor(canonical.selectionColor)

	if (canonical.objectFit !== undefined) out.objectFit = canonical.objectFit
	if (canonical.objectPosition !== undefined) out.objectPosition = canonical.objectPosition
	if (canonical.cursor !== undefined) out.cursor = canonical.cursor

	if (canonical.transition !== undefined && canonical.transition !== null) {
		const ms = tokens.duration[canonical.transition]
		if (ms === undefined) throw new Error(`Unknown duration token "${canonical.transition}"`)
		out.transitionDuration = ms
		const easeName = canonical.transitionEase ?? "out"
		const ease = tokens.easing[easeName]
		if (ease !== undefined) out.transitionEase = ease
	} else if (canonical.transitionEase !== undefined && canonical.transitionEase !== null) {
		const ease = tokens.easing[canonical.transitionEase]
		if (ease !== undefined) out.transitionEase = ease
	}

	if (canonical.host !== undefined) out.host = canonical.host

	return out
}

const deepEqual = (a: unknown, b: unknown): boolean => {
	if (Object.is(a, b)) return true
	if (typeof a !== typeof b || a === null || b === null) return false
	if (Array.isArray(a) && Array.isArray(b)) {
		if (a.length !== b.length) return false
		for (let i = 0; i < a.length; i++) if (!deepEqual(a[i], b[i])) return false
		return true
	}
	if (typeof a === "object" && typeof b === "object") {
		const ka = Object.keys(a)
		const kb = Object.keys(b)
		if (ka.length !== kb.length) return false
		for (const k of ka) {
			if (!Object.prototype.hasOwnProperty.call(b, k)) return false
			if (!deepEqual((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k])) return false
		}
		return true
	}
	return false
}

const diffStyle = <C>(rest: ResolvedStyle<C>, next: ResolvedStyle<C>): StylePatch<C> | undefined => {
	const set: Record<string, unknown> = {}
	const cleared: Array<keyof ResolvedStyle<C>> = []
	const keys = new Set([...Object.keys(rest), ...Object.keys(next)]) as Set<keyof ResolvedStyle<C>>
	for (const k of keys) {
		const a = rest[k]
		const b = next[k]
		if (deepEqual(a, b)) continue
		if (b === undefined) cleared.push(k)
		else set[k as string] = b
	}
	if (Object.keys(set).length === 0 && cleared.length === 0) return undefined
	return { set: set as Partial<ResolvedStyle<C>>, cleared }
}

const canonicalCacheKey = (
	surfaceName: string | undefined,
	target: RecipeTarget,
	role: string | undefined,
	part: string | undefined,
	options: Readonly<Record<string, string>> | undefined,
	flags: ReadonlySet<string>,
	states: ReadonlySet<State>,
	partStates: Readonly<Record<string, ReadonlySet<State>>>,
	sizeClass: SizeClass,
	scheme: ColorScheme | "both",
): string => {
	// Preserve boundaries even for host option values containing =, , or |.
	return JSON.stringify([
		surfaceName,
		target.kind,
		target.name,
		role,
		part,
		options &&
			Object.keys(options)
				.sort()
				.map((k) => [k, options[k]]),
		[...flags].sort(),
		[...states].sort(),
		Object.keys(partStates)
			.sort()
			.map((p) => [p, [...(partStates[p] ?? [])].sort()]),
		sizeClass,
		scheme,
	])
}

// ---------------------------------------------------------------------------
// Public `compileTheme` Entry Point
// ---------------------------------------------------------------------------

/**
 * Compiles a `StyleSystem` or `LinkedSheets` into an immutable, memoized theme snapshot
 * supporting both static RGBA resolution (`colorMode: "rgba"`) and symbolic GPU host
 * resolution (`colorMode: "symbolic"`).
 */
export function compileTheme<S extends SheetSource>(
	source: S,
	options?: CompileThemeOptions<"rgba">,
): Effect.Effect<CompiledTheme<"rgba", SourceNames<S>>, StyleValidationError | StyleContractError>
export function compileTheme<M extends ColorMode, S extends SheetSource = SheetSource>(
	source: S,
	options: CompileThemeOptions<ColorMode> & { readonly colorMode: M },
): Effect.Effect<CompiledTheme<M, SourceNames<S>>, StyleValidationError | StyleContractError>
export function compileTheme(
	source: SheetSource,
	options: CompileThemeOptions<ColorMode> = {},
): Effect.Effect<CompiledTheme<ColorMode>, StyleValidationError | StyleContractError> {
	return Effect.gen(function* () {
		const mode = options.colorMode ?? "rgba"
		if (mode !== "rgba" && mode !== "symbolic") {
			return yield* Effect.fail(new StyleContractError({ target: "compileTheme", reason: "Invalid color mode" }))
		}
		const radiusScale = options.radiusScale ?? 1
		const maxCache = options.maxCacheEntries ?? 4096
		if (!Number.isFinite(radiusScale) || radiusScale < 0) {
			return yield* Effect.fail(new StyleContractError({ target: "compileTheme", reason: "Invalid radius scale" }))
		}
		if (!Number.isSafeInteger(maxCache) || maxCache < 0) {
			return yield* Effect.fail(new StyleContractError({ target: "compileTheme", reason: "Invalid cache capacity" }))
		}
		const program = yield* linkSheets(source)
		return createTheme(program, mode, options)
	})
}

/** Pure synchronous constructor when you already hold a validated `LinkedSheets` program. */
export function compileLinkedTheme<N extends TokenNames>(
	program: LinkedSheets<N>,
	options?: CompileThemeOptions<"rgba">,
): CompiledTheme<"rgba", N>
export function compileLinkedTheme<M extends ColorMode, N extends TokenNames = TokenNames>(
	program: LinkedSheets<N>,
	options: CompileThemeOptions<ColorMode> & { readonly colorMode: M },
): CompiledTheme<M, N>
export function compileLinkedTheme(
	program: LinkedSheets,
	options: CompileThemeOptions<ColorMode> = {},
): CompiledTheme<ColorMode> {
	const mode = options.colorMode ?? "rgba"
	if (mode !== "rgba" && mode !== "symbolic") {
		throw new StyleContractError({ target: "compileTheme", reason: "Invalid color mode" })
	}
	return createTheme(program, mode, options)
}

function createTheme<M extends ColorMode>(
	program: LinkedSheets,
	colorMode: M,
	options: CompileThemeOptions<ColorMode>,
): CompiledTheme<M> {
	const overrides: RuntimeColorOverrides = options?.overrides ?? {}
	const radiusScale = options?.radiusScale ?? 1
	const maxCache = options?.maxCacheEntries ?? 4096
	if (!Number.isFinite(radiusScale) || radiusScale < 0) {
		throw new StyleContractError({ target: "compileTheme", reason: "Invalid radius scale" })
	}
	if (!Number.isSafeInteger(maxCache) || maxCache < 0) {
		throw new StyleContractError({ target: "compileTheme", reason: "Invalid cache capacity" })
	}

	const { graph } = program

	const pickSurface = (
		surface: string | ReadonlyArray<string> | undefined,
	): ResolvedSurface | undefined => {
		if (surface === undefined) return undefined
		if (typeof surface === "string") return graph.surfaces.get(surface)
		for (let i = surface.length - 1; i >= 0; i--) {
			const hit = graph.surfaces.get(surface[i]!)
			if (hit !== undefined) return hit
		}
		return undefined
	}

	const getRecipe = (
		surface: ResolvedSurface | undefined,
		target: RecipeTarget,
	): CompiledRecipe | undefined => {
		const key = targetKey(target)
		const recipe = (surface?.recipes ?? graph.rootRecipes).get(key)
		return recipe === undefined ? undefined : program.sheet(recipe)
	}

	function selectedSheets(surface: ResolvedSurface | undefined, target: RecipeTarget, role?: string) {
		const base = getRecipe(surface, target)
		const extra = role === undefined ? undefined : getRecipe(surface, { kind: "role", name: role })
		if (extra?.recipe.control && (target.kind !== "primitive" || extra.recipe.control !== target.name))
			throw Error("Role " + role + " cannot style " + target.name)
		return [base, extra].filter((r): r is CompiledRecipe => r !== undefined)
	}

	const styleCache = new Map<string, ResolvedStyle<ResolvedColor<M>>>()
	const interactiveCache = new Map<string, ResolvedInteractive<ResolvedColor<M>>>()

	const setBounded = <V>(map: Map<string, V>, key: string, value: V) => {
		if (maxCache === 0) return
		if (map.size >= maxCache) {
			const first = map.keys().next().value
			if (first !== undefined) map.delete(first)
		}
		map.set(key, value)
	}

	const normalizePartStates = (
		raw: ResolveQuery["partStates"],
	): Readonly<Record<string, ReadonlySet<State>>> => {
		if (raw === undefined) return {}
		const out: Record<string, ReadonlySet<State>> = {}
		for (const [p, s] of Object.entries(raw)) out[p] = toSet(s)
		return out
	}

	const resolveStyleInner = (
		surface: ResolvedSurface | undefined,
		target: RecipeTarget,
		role: string | undefined,
		part: string | undefined,
		opts: Readonly<Record<string, string>> | undefined,
		flags: ReadonlySet<string>,
		states: ReadonlySet<State>,
		partStates: Readonly<Record<string, ReadonlySet<State>>>,
		sizeClass: SizeClass,
		scheme: ColorScheme | "both",
	): ResolvedStyle<ResolvedColor<M>> => {
		const key = canonicalCacheKey(
			surface?.name,
			target,
			role,
			part,
			opts,
			flags,
			states,
			partStates,
			sizeClass,
			scheme,
		)
		const cached = styleCache.get(key)
		if (cached !== undefined) return cached

		const tokens = surface?.tokens ?? graph.rootTokens
		const sheets = selectedSheets(surface, target, role)
		const canonical = selectWrites(sheets, part, opts, flags, states, partStates, sizeClass)

		const result = materializeStyle(
			canonical,
			tokens,
			sizeClass,
			scheme,
			colorMode,
			overrides,
			radiusScale,
			surface?.colorScheme,
		)
		setBounded(styleCache, key, result)
		return result
	}

	const resolve = (query: ResolveQuery): ResolvedStyle<ResolvedColor<M>> => {
		const surface = pickSurface(query.surface)
		const target = normalizeTarget(query.target)
		const sizeClass: SizeClass = query.sizeClass ?? "regular"
		const scheme = query.colorScheme ?? (colorMode === "symbolic" ? "both" : "light")
		return resolveStyleInner(
			surface,
			target,
			query.role,
			query.part,
			query.options,
			toSet(query.flags),
			toSet(query.states),
			normalizePartStates(query.partStates),
			sizeClass,
			scheme,
		)
	}

	const resolveInteractive = (query: ResolveQuery): ResolvedInteractive<ResolvedColor<M>> => {
		const surface = pickSurface(query.surface)
		const target = normalizeTarget(query.target)
		const sizeClass: SizeClass = query.sizeClass ?? "regular"
		const scheme = query.colorScheme ?? (colorMode === "symbolic" ? "both" : "light")
		const flags = toSet(query.flags)
		const baseStates = toSet(query.states)
		const partStates = normalizePartStates(query.partStates)

		const key = canonicalCacheKey(
			surface?.name,
			target,
			query.role,
			query.part,
			query.options,
			flags,
			baseStates,
			partStates,
			sizeClass,
			scheme,
		)
		const cached = interactiveCache.get(key)
		if (cached !== undefined) return cached

		// Rest state strips interaction states so interaction diffs are clean and deterministic
		const restStates = new Set<State>([...baseStates].filter((s) => !isInteractionState(s)))
		const rest = resolveStyleInner(
			surface,
			target,
			query.role,
			query.part,
			query.options,
			flags,
			restStates,
			partStates,
			sizeClass,
			scheme,
		)

		const primary = getRecipe(surface, target)
		const roleRecipe =
			query.role !== undefined ? getRecipe(surface, { kind: "role", name: query.role }) : undefined
		const inertStates = new Set<DataState>([...(primary?.inert ?? []), ...(roleRecipe?.inert ?? [])])
		const isInert = [...inertStates].some((s) => restStates.has(s))

		const evalWithState = (added: ReadonlyArray<InteractionState>) => {
			if (!added.some((s) => reads.has(s))) return undefined
			const nextStates = new Set<State>(restStates)
			for (const s of added) nextStates.add(s)
			const next = resolveStyleInner(
				surface,
				target,
				query.role,
				query.part,
				query.options,
				flags,
				nextStates,
				partStates,
				sizeClass,
				scheme,
			)
			return diffStyle(rest, next)
		}

		const reads = new Set<State>()
		const owners = new Set<string>()
		for (const sheet of [primary, roleRecipe]) {
			for (const { when } of sheet?.byPart.get(query.part ?? "") ?? []) {
				for (const st of [...when.states, ...when.unless]) reads.add(st)
				if (when.owner && [...when.owner.all, ...when.owner.none].includes("hover"))
					owners.add(when.owner.part)
			}
		}
		const ownerHovers: Record<string, StylePatch<ResolvedColor<M>>> = {}
		if (!isInert)
			for (const owner of owners) {
				const next = {
					...partStates,
					[owner]: new Set<State>([...(partStates[owner] ?? []), "hover"]),
				}
				const patch = diffStyle(
					rest,
					resolveStyleInner(
						surface,
						target,
						query.role,
						query.part,
						query.options,
						flags,
						restStates,
						next,
						sizeClass,
						scheme,
					),
				)
				if (patch) ownerHovers[owner] = patch
			}
		const ownerKeys = Object.keys(ownerHovers)
		const hover = isInert ? undefined : evalWithState(["hover"])
		const ownerHover =
			ownerKeys.length === 1
				? ownerHovers[ownerKeys[0]!]
				: owners.size === 0 && query.part !== undefined
					? hover
					: undefined
		const pressed = isInert ? undefined : evalWithState(["pressed"])
		const hoverPressedRaw = isInert ? undefined : evalWithState(["hover", "pressed"])
		// Only emit `hoverPressed` if it differs from independent `pressed` (e.g. nested hover->pressed rule)
		const hoverPressed =
			hoverPressedRaw !== undefined && !deepEqual(hoverPressedRaw, pressed)
				? hoverPressedRaw
				: undefined
		const focus = isInert ? undefined : evalWithState(["focus"])
		const focusVisible = isInert ? undefined : evalWithState(["focusVisible"])
		const focusWithin = isInert ? undefined : evalWithState(["focusWithin"])
		const groupHover = isInert ? undefined : evalWithState(["groupHover"])

		const triggersChildHover =
			!isInert &&
			(query.part === undefined
				? Boolean(primary?.rootTriggersChildHover || roleRecipe?.rootTriggersChildHover)
				: Boolean(
						primary?.hoverGroupParts.has(query.part) ||
						roleRecipe?.hoverGroupParts.has(query.part),
					))

		const out: ResolvedInteractive<ResolvedColor<M>> = {
			rest,
			...(hover !== undefined ? { hover } : {}),
			...(pressed !== undefined ? { pressed } : {}),
			...(hoverPressed !== undefined ? { hoverPressed } : {}),
			...(focus !== undefined ? { focus } : {}),
			...(focusVisible !== undefined ? { focusVisible } : {}),
			...(focusWithin !== undefined ? { focusWithin } : {}),
			...(groupHover !== undefined ? { groupHover } : {}),
			...(ownerKeys.length ? { ownerHovers } : {}),
			...(ownerHover !== undefined ? { ownerHover } : {}),
			triggersChildHover,
		}
		setBounded(interactiveCache, key, out)
		return out
	}

	const resolveColor = (
		value: ColorValue<string, string>,
		opts?: { readonly surface?: string; readonly colorScheme?: ColorScheme | "both" },
	): ResolvedColor<M> => {
		const surface = pickSurface(opts?.surface)
		const tokens = surface?.tokens ?? graph.rootTokens
		const scheme = opts?.colorScheme ?? (colorMode === "symbolic" ? "both" : "light")
		const sym = evalColorValue(tokens, value, scheme, colorMode, overrides)
		return (colorMode === "symbolic" ? sym : toRgba(sym)) as ResolvedColor<M>
	}

	return {
		program,
		colorMode,
		radiusScale,
		surfaceNames: [...graph.surfaces.keys()],
		resolvePair(value, surface) {
			return {
				light: resolveColor(value, {
					...(surface === undefined ? {} : { surface }),
					colorScheme: "light",
				}),
				dark: resolveColor(value, {
					...(surface === undefined ? {} : { surface }),
					colorScheme: "dark",
				}),
			}
		},
		inspect(query) {
			const surface = pickSurface(query.surface)
			const matches: RuleMatch[] = []
			const writes = selectWrites(
				selectedSheets(surface, normalizeTarget(query.target), query.role),
				query.part,
				query.options,
				toSet(query.flags),
				toSet(query.states),
				normalizePartStates(query.partStates),
				query.sizeClass ?? "regular",
				matches,
			)
			return { matches, writes, style: resolve(query) }
		},
		resolveChecked(query) {
			if (
				query.colorScheme !== undefined &&
				query.colorScheme !== "light" &&
				query.colorScheme !== "dark" &&
				!(colorMode === "symbolic" && query.colorScheme === "both")
			)
				throw Error("Invalid color scheme " + query.colorScheme)
			checkStates(query.states ?? [], "Root")
			for (const [part, states] of Object.entries(query.partStates ?? {})) checkStates(states, part)
			if (
				query.sizeClass !== undefined &&
				query.sizeClass !== "regular" &&
				query.sizeClass !== "compact"
			)
				throw Error("Unknown size class " + query.sizeClass)
			for (const s of typeof query.surface === "string" ? [query.surface] : (query.surface ?? []))
				if (!graph.surfaces.has(s)) throw Error("Unknown surface " + s)
			const surface = pickSurface(query.surface)?.name
			const base = program.lookup(query.target, surface)
			const sheets =
				query.role === undefined
					? [base]
					: [base, program.lookup({ kind: "role", name: query.role }, surface)]
			for (const p of [
				...Object.keys(query.partStates ?? {}),
				...(query.part === undefined ? [] : [query.part]),
			])
				if (!sheets.some((s) => Object.hasOwn(s.parts, p))) throw Error("Unknown part " + p)
			for (const [k, v] of Object.entries(query.options ?? {}))
				if (
					typeof v !== "string" ||
					!sheets.some((s) => Object.hasOwn(s.recipe.options[k]?.values ?? {}, v))
				)
					throw Error("Unknown option " + k + "=" + v)
			for (const f of query.flags ?? [])
				if (!sheets.some((s) => Object.hasOwn(s.recipe.flags ?? {}, f)))
					throw Error("Unknown flag " + f)
			return resolve(query)
		},
		resolve,
		resolveInteractive,
		bind(lower) {
			const records = new WeakMap<ResolvedInteractive<ResolvedColor<M>>, ReturnType<typeof lower>>()
			return (query) => {
				const resolved = resolveInteractive(query)
				if (records.has(resolved)) return records.get(resolved)!
				const record = lower(resolved)
				records.set(resolved, record)
				return record
			}
		},
		resolveColor,
		tokensFor: (surface) => pickSurface(surface)?.tokens ?? graph.rootTokens,
		surfaceOf: (surface) => pickSurface(surface),
		withOverrides: (nextOverrides, nextOpts) =>
			createTheme(program, colorMode, {
				colorMode,
				overrides: nextOverrides,
				radiusScale: nextOpts?.radiusScale ?? radiusScale,
				maxCacheEntries: maxCache,
			}),
	}
}
