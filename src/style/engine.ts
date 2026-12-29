/**
 * Pure synchronous runtime Style Engine, Symbolic Color Evaluator & Debug Inspector.
 *
 * - `StyleEngine.make(tokens)` → `StyleEngine<"rgba">` (concrete extended-sRGB colors).
 * - `StyleEngine.make(tokens, { colorMode: "symbolic" })` → `StyleEngine<"symbolic">` (symbolic AST for Rune).
 * - Enforces automatic `disabled` inertness across all interaction & group states.
 * - Matches the exact canonical tier order used by Web atomic CSS and SwiftUI.
 */
import { mixOklab, mixSrgbRgba, parseColor, sameRgba, toHex, transparent, withAlpha, type Rgba } from "./color.ts"
import {
	conditionKey,
	type AlignValue,
	type BorderStyleValue,
	type CanonicalDeclarations,
	type Condition,
	type CornerShapeValue,
	type CursorValue,
	type GroupStateKey,
	type InteractionKey,
	type JustifyValue,
	type LayoutMode,
	type MotionBindings,
	type ObjectFitValue,
	type OverflowValue,
	type OverflowWrapValue,
	type PrimitiveStateKey,
	type Style,
	type StyleEntry,
	type TextAlignValue,
	type TextWrapValue,
	type WhiteSpaceValue,
} from "./style.ts"
import { getThemeData, resolveColorExpr, type AnyTheme, type RuntimeColorOverrides } from "./theme.ts"
import { getTokenData, type TokenSchema, type TokenSystem, type TokenSystemData } from "./tokens.ts"
import {
	isColorOp,
	isSpringSpec,
	isThemedColor,
	isTokenRef,
	springToCssLinear,
	type ColorInput,
	type ColorScheme,
	type GlassVariant,
	type GridColumnsDef,
	type HostDeclarations,
	type Length,
	type LinearGradient,
	type MaxSizeLength,
	type MixSpace,
	type PinDef,
	type RadiusLength,
	type SizeClass,
	type SizeLength,
	type SpringSpec,
	type StyleColor,
	type TokenRef,
	type TransitionSpec,
} from "./values.ts"

// ---------------------------------------------------------------------------
// Symbolic Color AST (for Rune O(1) Live Theme Dragging)
// ---------------------------------------------------------------------------

export type SymbolicColor =
	| { readonly kind: "transparent" }
	| { readonly kind: "rgba"; readonly rgba: Rgba; readonly hex: string }
	| {
			readonly kind: "host"
			readonly token: string
			readonly fallback: { readonly light: Rgba; readonly dark: Rgba }
	  }
	| { readonly kind: "alpha"; readonly of: SymbolicColor; readonly alpha: number }
	| {
			readonly kind: "mix"
			readonly a: SymbolicColor
			readonly b: SymbolicColor
			readonly t: number
			readonly space: MixSpace
	  }
	| { readonly kind: "themed"; readonly light: SymbolicColor; readonly dark: SymbolicColor }

export type ColorMode = "rgba" | "symbolic"
export type ResolvedColor<M extends ColorMode = "rgba"> = M extends "symbolic" ? SymbolicColor : Rgba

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
				Math.abs(a.t - other.t) < 1e-6 &&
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

const simplifyAlpha = (of: SymbolicColor, factor: number): SymbolicColor => {
	if (factor <= 0 || of.kind === "transparent") return { kind: "transparent" }
	if (factor >= 1) return of
	if (of.kind === "rgba") return makeRgbaSymbolic(withAlpha(of.rgba, factor))
	if (of.kind === "alpha") return simplifyAlpha(of.of, of.alpha * factor)
	if (of.kind === "themed") {
		const light = simplifyAlpha(of.light, factor)
		const dark = simplifyAlpha(of.dark, factor)
		return sameSymbolic(light, dark) ? light : { kind: "themed", light, dark }
	}
	return { kind: "alpha", of, alpha: factor }
}

const simplifyMix = (a: SymbolicColor, b: SymbolicColor, t: number, space: MixSpace): SymbolicColor => {
	if (t <= 0) return a
	if (t >= 1) return b
	if (sameSymbolic(a, b)) return a
	const percentA = (1 - t) * 100
	if ((a.kind === "rgba" || a.kind === "transparent") && (b.kind === "rgba" || b.kind === "transparent")) {
		const ra = a.kind === "rgba" ? a.rgba : transparent
		const rb = b.kind === "rgba" ? b.rgba : transparent
		return makeRgbaSymbolic(space === "srgb" ? mixSrgbRgba(ra, percentA, rb) : mixOklab(ra, percentA, rb))
	}
	if (a.kind === "themed" || b.kind === "themed") {
		const al = a.kind === "themed" ? a.light : a
		const ad = a.kind === "themed" ? a.dark : a
		const bl = b.kind === "themed" ? b.light : b
		const bd = b.kind === "themed" ? b.dark : b
		const light = simplifyMix(al, bl, t, space)
		const dark = simplifyMix(ad, bd, t, space)
		return sameSymbolic(light, dark) ? light : { kind: "themed", light, dark }
	}
	return { kind: "mix", a, b, t, space }
}

export const resolveSymbolicExpr = (
	expr: ColorInput,
	scheme: ColorScheme | "both",
	data: TokenSystemData,
	overrides?: RuntimeColorOverrides,
	seen = new Set<string>(),
): SymbolicColor => {
	if (typeof expr === "string") return makeRgbaSymbolic(parseColor(expr))
	if (isThemedColor(expr)) {
		if (scheme === "both") {
			const light = resolveSymbolicExpr(expr.light, "light", data, overrides, seen)
			const dark = resolveSymbolicExpr(expr.dark, "dark", data, overrides, seen)
			return sameSymbolic(light, dark) ? light : { kind: "themed", light, dark }
		}
		return resolveSymbolicExpr(scheme === "light" ? expr.light : expr.dark, scheme, data, overrides, seen)
	}
	if (isTokenRef(expr)) {
		if (expr.$token === "palette") {
			const raw = overrides?.palette?.[expr.name] ?? data.palette[expr.name]
			if (raw === undefined) throw new Error(`Unknown palette token: ${expr.name}`)
			return makeRgbaSymbolic(parseColor(raw))
		}
		if (expr.$token === "hostColor") {
			const def = data.hostColor[expr.name]
			if (def === undefined) throw new Error(`Unknown hostColor token: ${expr.name}`)
			return {
				kind: "host",
				token: expr.name,
				fallback: { light: parseColor(def.light), dark: parseColor(def.dark) },
			}
		}
		if (expr.$token === "color") {
			if (scheme !== "both") {
				const direct = scheme === "light" ? overrides?.light?.[expr.name] : overrides?.dark?.[expr.name]
				if (direct !== undefined) return makeRgbaSymbolic(parseColor(direct))
			}
			if (seen.has(expr.name)) throw new Error(`Cyclic color token reference: ${expr.name}`)
			const def = data.color[expr.name]
			if (def === undefined) throw new Error(`Unknown color token: ${expr.name}`)
			const nextSeen = new Set(seen)
			nextSeen.add(expr.name)
			if (scheme === "both") {
				const light =
					overrides?.light?.[expr.name] !== undefined
						? makeRgbaSymbolic(parseColor(overrides.light[expr.name]!))
						: resolveSymbolicExpr(def, "light", data, overrides, nextSeen)
				const dark =
					overrides?.dark?.[expr.name] !== undefined
						? makeRgbaSymbolic(parseColor(overrides.dark[expr.name]!))
						: resolveSymbolicExpr(def, "dark", data, overrides, nextSeen)
				return sameSymbolic(light, dark) ? light : { kind: "themed", light, dark }
			}
			return resolveSymbolicExpr(def, scheme, data, overrides, nextSeen)
		}
		return { kind: "transparent" }
	}
	if (isColorOp(expr)) {
		if (expr.$op === "alpha") {
			return simplifyAlpha(resolveSymbolicExpr(expr.of, scheme, data, overrides, seen), expr.alpha)
		}
		return simplifyMix(
			resolveSymbolicExpr(expr.a, scheme, data, overrides, seen),
			resolveSymbolicExpr(expr.b, scheme, data, overrides, seen),
			expr.t,
			expr.space,
		)
	}
	return { kind: "transparent" }
}

// ---------------------------------------------------------------------------
// Resolved Style Shape
// ---------------------------------------------------------------------------

export type ResolvedSize = number | `${number}%` | "full" | "auto" | "none"

export interface ResolvedBorderEdge<M extends ColorMode = "rgba"> {
	readonly color: ResolvedColor<M>
	readonly width: number
	readonly style: BorderStyleValue
}

export interface ResolvedShadowLayer<M extends ColorMode = "rgba"> {
	readonly x: number
	readonly y: number
	readonly blur: number
	readonly spread: number
	readonly color: ResolvedColor<M>
	readonly inset?: boolean | undefined
}

export interface ResolvedMaterial<M extends ColorMode = "rgba"> {
	readonly token: string
	readonly kind: "glass"
	readonly variant: GlassVariant
	readonly fallback: ResolvedColor<M>
	readonly tint?: ResolvedColor<M> | undefined
}

export interface ResolvedRing<M extends ColorMode = "rgba"> {
	readonly color: ResolvedColor<M>
	readonly width: number
	readonly inset?: boolean | undefined
}

export interface ResolvedFocusRing<M extends ColorMode = "rgba"> {
	readonly color: ResolvedColor<M>
	readonly width: number
	readonly offset: number
}

export interface ResolvedGradient<M extends ColorMode = "rgba"> {
	readonly angle: number
	readonly stops: readonly { readonly color: ResolvedColor<M>; readonly at?: number | undefined }[]
}

export interface ResolvedTransition {
	readonly property: readonly string[]
	readonly durationMs: number
	readonly easing?: readonly [number, number, number, number] | undefined
	readonly spring?: SpringSpec | undefined
}

export interface ResolvedStyle<M extends ColorMode = "rgba"> {
	readonly layout?: LayoutMode
	readonly columns?: GridColumnsDef
	readonly wrap?: boolean
	readonly align?: AlignValue
	readonly alignSelf?: AlignValue
	readonly justify?: JustifyValue
	readonly columnGap?: number
	readonly rowGap?: number
	readonly grow?: number
	readonly shrink?: number
	readonly hidden?: boolean

	readonly width?: ResolvedSize
	readonly height?: ResolvedSize
	readonly minWidth?: ResolvedSize
	readonly maxWidth?: ResolvedSize
	readonly minHeight?: ResolvedSize
	readonly maxHeight?: ResolvedSize
	readonly aspectRatio?: number

	readonly paddingTop?: number
	readonly paddingBottom?: number
	readonly paddingStart?: number
	readonly paddingEnd?: number

	readonly marginTop?: number
	readonly marginBottom?: number
	readonly marginStart?: number
	readonly marginEnd?: number

	readonly overflow?: OverflowValue
	readonly scrollPadding?: number
	readonly scrollbar?: "auto" | "hidden"
	readonly pin?: PinDef
	readonly zIndex?: number
	readonly pointerEvents?: "auto" | "none"

	readonly material?: ResolvedMaterial<M>
	readonly background?: ResolvedColor<M>
	readonly backgroundOverlay?: ResolvedColor<M>
	readonly backgroundGradient?: ResolvedGradient<M>
	readonly color?: ResolvedColor<M>

	readonly borderColor?: ResolvedColor<M>
	readonly borderWidth?: number
	readonly borderStyle?: BorderStyleValue
	readonly borderTop?: ResolvedBorderEdge<M>
	readonly borderBottom?: ResolvedBorderEdge<M>
	readonly borderStart?: ResolvedBorderEdge<M>
	readonly borderEnd?: ResolvedBorderEdge<M>

	readonly divideColor?: ResolvedColor<M>
	readonly divideInsetStart?: number
	readonly divideInsetEnd?: number

	readonly radiusTopStart?: number
	readonly radiusTopEnd?: number
	readonly radiusBottomStart?: number
	readonly radiusBottomEnd?: number
	readonly cornerShape?: CornerShapeValue

	readonly ring?: ResolvedRing<M>
	readonly focusRing?: ResolvedFocusRing<M>
	readonly shadow?: readonly ResolvedShadowLayer<M>[]
	readonly opacity?: number

	readonly scale?: number
	readonly rotate?: number
	readonly translateX?: number | `${number}%`
	readonly translateY?: number | `${number}%`

	readonly textRole?: string
	readonly font?: string
	readonly fontSize?: number
	readonly fontWeight?: number
	readonly lineHeight?: number | { readonly multiple: number }
	readonly letterSpacing?: number | "wider"
	readonly italic?: boolean
	readonly uppercase?: boolean
	readonly textAlign?: TextAlignValue
	readonly textWrap?: TextWrapValue
	readonly whiteSpace?: WhiteSpaceValue
	readonly overflowWrap?: OverflowWrapValue
	readonly lineClamp?: number
	readonly truncate?: boolean
	readonly numeric?: boolean
	readonly selectable?: boolean

	readonly caretColor?: ResolvedColor<M>
	readonly placeholderColor?: ResolvedColor<M>
	readonly selectionBackground?: ResolvedColor<M>
	readonly selectionColor?: ResolvedColor<M>
	readonly objectFit?: ObjectFitValue
	readonly objectPosition?: string
	readonly cursor?: CursorValue
	readonly transition?: ResolvedTransition
	readonly motion?: MotionBindings
	readonly host?: HostDeclarations
}

export interface ResolveContext {
	readonly theme?: AnyTheme | undefined
	readonly colorScheme?: ColorScheme | undefined
	readonly sizeClass?: SizeClass | undefined
	readonly states?: readonly (PrimitiveStateKey | InteractionKey)[] | undefined
	/** Active group states: `"*"` for nearest/anonymous `.group()`, or group name (`"row"`, `"option"`). */
	readonly groups?: Readonly<Record<string, readonly GroupStateKey[]>> | undefined
	readonly reducedMotion?: boolean | undefined
}

export interface StylePatch<M extends ColorMode = "rgba"> {
	readonly set: ResolvedStyle<M>
	readonly cleared: readonly (keyof ResolvedStyle<M>)[]
}

export interface ResolvedInteractive<M extends ColorMode = "rgba"> {
	readonly rest: ResolvedStyle<M>
	readonly hover?: StylePatch<M> | undefined
	readonly press?: StylePatch<M> | undefined
	readonly hoverPress?: StylePatch<M> | undefined
	readonly focus?: StylePatch<M> | undefined
	readonly focusVisible?: StylePatch<M> | undefined
	readonly focusWithin?: StylePatch<M> | undefined
	readonly groupHover?: StylePatch<M> | undefined
}

export interface InspectionEntry {
	readonly condition: Condition
	readonly key: string
	readonly tier: number
	readonly matched: boolean
	readonly declarations: CanonicalDeclarations
}

export interface StyleInspection<M extends ColorMode = "rgba"> {
	readonly style: ResolvedStyle<M>
	readonly writes: CanonicalDeclarations
	readonly trace: readonly InspectionEntry[]
}

// ---------------------------------------------------------------------------
// Matching & Materialization
// ---------------------------------------------------------------------------

const INTERACTION_SET = new Set<string>(["hover", "focus", "focusWithin", "focusVisible", "press"])

const matchesCondition = (
	c: Condition,
	scheme: ColorScheme,
	sizeClass: SizeClass,
	reducedMotion: boolean,
	activeStates: ReadonlySet<string>,
	activeGroups: Readonly<Record<string, ReadonlySet<string>>>,
	inert: boolean,
): boolean => {
	if (c.scheme !== undefined && c.scheme !== scheme) return false
	if (c.sizeClass !== undefined && c.sizeClass !== sizeClass) return false
	if (c.reducedMotion && !reducedMotion) return false
	if (c.state !== undefined && !activeStates.has(c.state)) return false
	if (c.interaction !== undefined) {
		if (inert) return false
		if (!activeStates.has(c.interaction)) return false
	}
	if (c.group !== undefined) {
		const isGroupInteraction = c.group.state !== "selected"
		if (inert && isGroupInteraction) return false
		const groupKey = c.group.name ?? "*"
		const states = activeGroups[groupKey]
		if (!states || !states.has(c.group.state)) return false
		if (c.group.selected && !states.has("selected")) return false
	}
	return true
}

export const resolveLength = (val: Length, data: TokenSystemData): number => {
	if (typeof val === "number") return val
	if (isTokenRef(val, "space")) {
		const n = data.space[val.name]
		if (n === undefined) throw new Error(`Unknown space token: ${val.name}`)
		return n
	}
	if (val.$op === "offset") {
		const base = data.space[val.token.name]
		if (base === undefined) throw new Error(`Unknown space token: ${val.token.name}`)
		return base + val.px
	}
	const base = data.space[val.token.name]
	if (base === undefined) throw new Error(`Unknown space token: ${val.token.name}`)
	return -base
}

const resolveSizeLength = (val: SizeLength | MaxSizeLength, data: TokenSystemData): ResolvedSize => {
	if (typeof val === "string") return val
	return resolveLength(val, data)
}

const resolveRadiusLength = (val: RadiusLength, data: TokenSystemData, radiusScale: number): number => {
	const raw = typeof val === "number" ? val : data.radius[val.name]
	if (raw === undefined) throw new Error(`Unknown radius token: ${(val as TokenRef).name}`)
	// Pill invariant: radii >= 9999 never scale
	return raw >= 9999 ? raw : Math.round(raw * radiusScale * 100) / 100
}

const materialize = <M extends ColorMode>(
	writes: CanonicalDeclarations,
	mode: M,
	scheme: ColorScheme,
	symbolicScheme: ColorScheme | "both",
	sizeClass: SizeClass,
	data: TokenSystemData,
	overrides?: RuntimeColorOverrides,
): ResolvedStyle<M> => {
	const out: Record<string, unknown> = {}
	const radiusScale = overrides?.radiusScale ?? 1
	const evalColor = (c: StyleColor): ResolvedColor<M> =>
		(mode === "symbolic"
			? resolveSymbolicExpr(c, symbolicScheme, data, overrides)
			: resolveColorExpr(c, scheme, data, overrides)) as ResolvedColor<M>

	// Text role defaults first; explicit writes override them (and explicit `null` falls back to role!)
	let textRoleToken = writes.text ? data.text[writes.text.name] : undefined
	if (writes.text && textRoleToken) {
		out.textRole = writes.text.name
		const metrics = sizeClass === "regular" ? textRoleToken.regular : textRoleToken.compact
		out.fontSize = metrics.size
		out.lineHeight = metrics.lineHeight
		if (metrics.tracking !== undefined) out.letterSpacing = metrics.tracking
		if (textRoleToken.font !== undefined) out.font = data.font[textRoleToken.font]
		if (textRoleToken.weight !== undefined) {
			out.fontWeight =
				typeof textRoleToken.weight === "number"
					? textRoleToken.weight
					: data.weight[textRoleToken.weight.name]
		}
		if (textRoleToken.uppercase !== undefined) out.uppercase = textRoleToken.uppercase
		if (textRoleToken.numeric !== undefined) out.numeric = textRoleToken.numeric
	}

	if (writes.layout !== undefined) out.layout = writes.layout
	if (writes.columns !== undefined && writes.columns !== null) out.columns = writes.columns
	if (writes.wrap !== undefined) out.wrap = writes.wrap
	if (writes.align !== undefined) out.align = writes.align
	if (writes.alignSelf !== undefined) out.alignSelf = writes.alignSelf
	if (writes.justify !== undefined) out.justify = writes.justify
	if (writes.columnGap !== undefined) out.columnGap = resolveLength(writes.columnGap, data)
	if (writes.rowGap !== undefined) out.rowGap = resolveLength(writes.rowGap, data)
	if (writes.grow !== undefined) out.grow = writes.grow
	if (writes.shrink !== undefined) out.shrink = writes.shrink
	if (writes.hidden !== undefined) out.hidden = writes.hidden

	if (writes.width !== undefined) out.width = resolveSizeLength(writes.width, data)
	if (writes.height !== undefined) out.height = resolveSizeLength(writes.height, data)
	if (writes.minWidth !== undefined && writes.minWidth !== null)
		out.minWidth = resolveSizeLength(writes.minWidth, data)
	if (writes.maxWidth !== undefined && writes.maxWidth !== null)
		out.maxWidth = resolveSizeLength(writes.maxWidth, data)
	if (writes.minHeight !== undefined && writes.minHeight !== null)
		out.minHeight = resolveSizeLength(writes.minHeight, data)
	if (writes.maxHeight !== undefined && writes.maxHeight !== null)
		out.maxHeight = resolveSizeLength(writes.maxHeight, data)
	if (writes.aspectRatio !== undefined && writes.aspectRatio !== null) out.aspectRatio = writes.aspectRatio

	for (const edge of [
		"paddingTop",
		"paddingBottom",
		"paddingStart",
		"paddingEnd",
		"marginTop",
		"marginBottom",
		"marginStart",
		"marginEnd",
	] as const) {
		const v = writes[edge]
		if (v !== undefined && v !== null) out[edge] = resolveLength(v, data)
	}

	if (writes.overflow !== undefined) out.overflow = writes.overflow
	if (writes.scrollPadding !== undefined) out.scrollPadding = resolveLength(writes.scrollPadding, data)
	if (writes.scrollbar !== undefined) out.scrollbar = writes.scrollbar
	if (writes.pin !== undefined && writes.pin !== null) out.pin = writes.pin
	if (writes.zIndex !== undefined && writes.zIndex !== null) out.zIndex = writes.zIndex
	if (writes.pointerEvents !== undefined) out.pointerEvents = writes.pointerEvents

	if (writes.material !== undefined && writes.material !== null) {
		const def = data.material[writes.material.name]
		if (!def) throw new Error(`Unknown material token: ${writes.material.name}`)
		out.material = {
			token: writes.material.name,
			kind: def.kind,
			variant: def.variant,
			fallback:
				mode === "symbolic"
					? resolveSymbolicExpr(def.fallback, symbolicScheme, data, overrides)
					: resolveColorExpr(def.fallback, scheme, data, overrides),
			...(def.tint !== undefined && {
				tint:
					mode === "symbolic"
						? resolveSymbolicExpr(def.tint, symbolicScheme, data, overrides)
						: resolveColorExpr(def.tint, scheme, data, overrides),
			}),
		}
	}
	if (writes.background !== undefined && writes.background !== null) out.background = evalColor(writes.background)
	if (writes.backgroundOverlay !== undefined && writes.backgroundOverlay !== null) {
		out.backgroundOverlay = evalColor(writes.backgroundOverlay)
	}
	if (writes.backgroundGradient !== undefined && writes.backgroundGradient !== null) {
		out.backgroundGradient = {
			angle: writes.backgroundGradient.angle,
			stops: writes.backgroundGradient.stops.map((s) => ({
				color: evalColor(s.color),
				...(s.at !== undefined && { at: s.at }),
			})),
		}
	}
	if (writes.color !== undefined && writes.color !== null) out.color = evalColor(writes.color)

	if (writes.borderColor !== undefined && writes.borderColor !== null) out.borderColor = evalColor(writes.borderColor)
	if (writes.borderWidth !== undefined) out.borderWidth = writes.borderWidth
	if (writes.borderStyle !== undefined) out.borderStyle = writes.borderStyle
	for (const edge of ["borderTop", "borderBottom", "borderStart", "borderEnd"] as const) {
		const v = writes[edge]
		if (v !== undefined && v !== null) {
			out[edge] = { color: evalColor(v.color), width: v.width ?? 1, style: v.style ?? "solid" }
		}
	}
	if (writes.divideColor !== undefined && writes.divideColor !== null) out.divideColor = evalColor(writes.divideColor)
	if (writes.divideInsetStart !== undefined) out.divideInsetStart = resolveLength(writes.divideInsetStart, data)
	if (writes.divideInsetEnd !== undefined) out.divideInsetEnd = resolveLength(writes.divideInsetEnd, data)

	for (const corner of ["radiusTopStart", "radiusTopEnd", "radiusBottomStart", "radiusBottomEnd"] as const) {
		const v = writes[corner]
		if (v !== undefined && v !== null) out[corner] = resolveRadiusLength(v, data, radiusScale)
	}
	if (writes.cornerShape !== undefined) out.cornerShape = writes.cornerShape

	if (writes.ring !== undefined && writes.ring !== null) {
		out.ring = {
			color: evalColor(writes.ring.color),
			width: writes.ring.width ?? 1,
			...(writes.ring.inset && { inset: true }),
		}
	}
	if (writes.focusRing !== undefined && writes.focusRing !== null) {
		out.focusRing = {
			color: evalColor(writes.focusRing.color),
			width: writes.focusRing.width ?? 2,
			offset: writes.focusRing.offset ?? 2,
		}
	}
	if (writes.shadow !== undefined && writes.shadow !== null) {
		const layers = isTokenRef(writes.shadow, "shadow")
			? data.shadow[writes.shadow.name]?.[scheme]
			: writes.shadow
		if (layers) {
			out.shadow = layers.map((l) => ({
				x: l.x ?? 0,
				y: l.y ?? 0,
				blur: l.blur ?? 0,
				spread: l.spread ?? 0,
				color:
					mode === "symbolic"
						? resolveSymbolicExpr(l.color, symbolicScheme, data, overrides)
						: resolveColorExpr(l.color, scheme, data, overrides),
				...(l.inset && { inset: true }),
			}))
		}
	}
	if (writes.opacity !== undefined) out.opacity = writes.opacity

	if (writes.scale !== undefined && writes.scale !== null) out.scale = writes.scale
	if (writes.rotate !== undefined && writes.rotate !== null) out.rotate = writes.rotate
	if (writes.translateX !== undefined && writes.translateX !== null) {
		out.translateX = typeof writes.translateX === "string" ? writes.translateX : resolveLength(writes.translateX, data)
	}
	if (writes.translateY !== undefined && writes.translateY !== null) {
		out.translateY = typeof writes.translateY === "string" ? writes.translateY : resolveLength(writes.translateY, data)
	}

	// Explicit typography overrides (explicit `null` leaves role default intact)
	if (writes.font !== undefined && writes.font !== null) {
		const fontName = isTokenRef(writes.font, "font") ? writes.font.name : writes.font
		out.font = fontName === "mono" ? data.font.mono : data.font.sans
	}
	if (writes.fontSize !== undefined && writes.fontSize !== null) out.fontSize = writes.fontSize
	if (writes.fontWeight !== undefined && writes.fontWeight !== null) {
		out.fontWeight =
			typeof writes.fontWeight === "number" ? writes.fontWeight : data.weight[writes.fontWeight.name]
	}
	if (writes.lineHeight !== undefined && writes.lineHeight !== null) out.lineHeight = writes.lineHeight
	if (writes.letterSpacing !== undefined && writes.letterSpacing !== null) out.letterSpacing = writes.letterSpacing
	if (writes.italic !== undefined) out.italic = writes.italic
	if (writes.uppercase !== undefined && writes.uppercase !== null) out.uppercase = writes.uppercase
	if (writes.textAlign !== undefined) out.textAlign = writes.textAlign
	if (writes.textWrap !== undefined) out.textWrap = writes.textWrap
	if (writes.whiteSpace !== undefined) out.whiteSpace = writes.whiteSpace
	if (writes.overflowWrap !== undefined) out.overflowWrap = writes.overflowWrap
	if (writes.lineClamp !== undefined && writes.lineClamp !== null) out.lineClamp = writes.lineClamp
	if (writes.truncate !== undefined) out.truncate = writes.truncate
	if (writes.numeric !== undefined && writes.numeric !== null) out.numeric = writes.numeric
	if (writes.selectable !== undefined) out.selectable = writes.selectable

	if (writes.caretColor !== undefined && writes.caretColor !== null) out.caretColor = evalColor(writes.caretColor)
	if (writes.placeholderColor !== undefined && writes.placeholderColor !== null) {
		out.placeholderColor = evalColor(writes.placeholderColor)
	}
	if (writes.selectionBackground !== undefined && writes.selectionBackground !== null) {
		out.selectionBackground = evalColor(writes.selectionBackground)
	}
	if (writes.selectionColor !== undefined && writes.selectionColor !== null) {
		out.selectionColor = evalColor(writes.selectionColor)
	}
	if (writes.objectFit !== undefined) out.objectFit = writes.objectFit
	if (writes.objectPosition !== undefined) out.objectPosition = writes.objectPosition
	if (writes.cursor !== undefined) out.cursor = writes.cursor
	if (writes.transition !== undefined && writes.transition !== null) {
		const springSpec =
			writes.transition.easing && isSpringSpec(writes.transition.easing)
				? writes.transition.easing
				: undefined
		const dur =
			typeof writes.transition.duration === "number"
				? writes.transition.duration
				: writes.transition.duration !== undefined
					? (data.duration[writes.transition.duration.name] ?? 0)
					: springSpec
						? springToCssLinear(springSpec).durationMs
						: 0
		const ease =
			writes.transition.easing && isTokenRef(writes.transition.easing, "easing")
				? data.easing[writes.transition.easing.name]
				: undefined
		const prop = writes.transition.property
		out.transition = {
			property: prop === undefined ? ["colors", "opacity", "transform"] : Array.isArray(prop) ? prop : [prop],
			durationMs: dur,
			...(ease && { easing: ease }),
			...(springSpec && { spring: springSpec }),
		}
	}
	if (writes.motion !== undefined) out.motion = writes.motion
	if (writes.host !== undefined) out.host = writes.host

	return out as ResolvedStyle<M>
}

const sameValue = (a: unknown, b: unknown): boolean => {
	if (a === b) return true
	if (a === null || b === null || typeof a !== "object" || typeof b !== "object") return false
	if ("r" in a && "g" in a && "b" in a && "a" in a && "r" in b && "g" in b && "b" in b && "a" in b) {
		return sameRgba(a as Rgba, b as Rgba)
	}
	if ("kind" in a && "kind" in b) return sameSymbolic(a as SymbolicColor, b as SymbolicColor)
	return JSON.stringify(a) === JSON.stringify(b)
}

const diffResolved = <M extends ColorMode>(
	base: ResolvedStyle<M>,
	next: ResolvedStyle<M>,
): StylePatch<M> | undefined => {
	const set: Record<string, unknown> = {}
	const cleared: (keyof ResolvedStyle<M>)[] = []
	const keys = new Set([...Object.keys(base), ...Object.keys(next)]) as Set<keyof ResolvedStyle<M>>
	for (const k of keys) {
		const bv = base[k]
		const nv = next[k]
		if (nv === undefined && bv !== undefined) cleared.push(k)
		else if (nv !== undefined && !sameValue(bv, nv)) set[k] = nv
	}
	if (Object.keys(set).length === 0 && cleared.length === 0) return undefined
	return { set: set as ResolvedStyle<M>, cleared }
}

// ---------------------------------------------------------------------------
// Public `StyleEngine<S, M>` & `StyleEngine.make(...)`
// ---------------------------------------------------------------------------

export interface StyleEngine<S extends TokenSchema = TokenSchema, M extends ColorMode = "rgba"> {
	readonly colorMode: M
	readonly tokens: TokenSystem<S>
	readonly resolve: (style: Style, ctx?: ResolveContext) => ResolvedStyle<M>
	readonly resolveInteractive: (style: Style, ctx?: ResolveContext) => ResolvedInteractive<M>
	readonly inspect: (style: Style, ctx?: ResolveContext) => StyleInspection<M>
	readonly resolveColor: (
		color: S["color"] | TokenRef<"color", S["color"]> | TokenRef<"hostColor", S["hostColor"]>,
		options?: { readonly colorScheme?: ColorScheme | undefined; readonly theme?: AnyTheme | undefined },
	) => ResolvedColor<M>
	readonly resolvePair: (
		color: S["color"] | TokenRef<"color", S["color"]> | TokenRef<"hostColor", S["hostColor"]>,
		options?: { readonly theme?: AnyTheme | undefined },
	) => { readonly light: Rgba; readonly dark: Rgba }
	readonly withOverrides: (overrides: RuntimeColorOverrides) => StyleEngine<S, M>
}

export type StyleEngineOptions<M extends ColorMode = "rgba"> = M extends "symbolic"
	? { readonly colorMode: "symbolic"; readonly overrides?: RuntimeColorOverrides | undefined }
	: { readonly colorMode?: "rgba" | undefined; readonly overrides?: RuntimeColorOverrides | undefined }

/**
 * Create a pure synchronous style engine over a `TokenSystem`.
 * Default mode is `"rgba"`. Pass `{ colorMode: "symbolic" }` explicitly for Rune GPU rendering.
 */
function make<S extends TokenSchema>(tokens: TokenSystem<S>): StyleEngine<S, "rgba">
function make<S extends TokenSchema>(
	tokens: TokenSystem<S>,
	options: { readonly colorMode: "symbolic"; readonly overrides?: RuntimeColorOverrides | undefined },
): StyleEngine<S, "symbolic">
function make<S extends TokenSchema>(
	tokens: TokenSystem<S>,
	options?: { readonly colorMode?: "rgba" | undefined; readonly overrides?: RuntimeColorOverrides | undefined },
): StyleEngine<S, "rgba">
function make<S extends TokenSchema, M extends ColorMode>(
	tokens: TokenSystem<S>,
	options?: { readonly colorMode?: M | undefined; readonly overrides?: RuntimeColorOverrides | undefined },
): StyleEngine<S, M> {
	const mode = (options?.colorMode ?? "rgba") as M
	const rootData = getTokenData(tokens)
	const overrides = options?.overrides
	const cache = new Map<string, ResolvedStyle<M>>()
	const MAX_CACHE = 4096

	const dataFor = (theme?: AnyTheme): TokenSystemData => (theme ? getThemeData(theme).effective : rootData)

	const schemeFor = (theme?: AnyTheme, explicit?: ColorScheme): ColorScheme => {
		if (explicit) return explicit
		if (theme) {
			const td = getThemeData(theme)
			if (td.colorScheme !== undefined) {
				return typeof td.colorScheme === "string"
					? td.colorScheme
					: (td.effective.hostScheme[td.colorScheme.name]?.fallback ?? "light")
			}
		}
		return "light"
	}

	const symbolicSchemeFor = (theme?: AnyTheme, explicit?: ColorScheme): ColorScheme | "both" => {
		if (explicit) return explicit
		if (theme) {
			const td = getThemeData(theme)
			if (typeof td.colorScheme === "string") return td.colorScheme
		}
		return "both"
	}

	const evaluate = (s: Style, ctx?: ResolveContext, recordTrace = false) => {
		const data = dataFor(ctx?.theme)
		const scheme: ColorScheme = schemeFor(ctx?.theme, ctx?.colorScheme)
		const symbolicScheme: ColorScheme | "both" = symbolicSchemeFor(ctx?.theme, ctx?.colorScheme)
		const sizeClass: SizeClass = ctx?.sizeClass ?? "compact"
		const reducedMotion = ctx?.reducedMotion ?? false
		const activeStates = new Set<string>(ctx?.states ?? [])
		const inert = activeStates.has("disabled")
		const activeGroups: Record<string, Set<string>> = {}
		if (ctx?.groups) {
			for (const [k, list] of Object.entries(ctx.groups)) {
				activeGroups[k] = new Set(list)
			}
		}

		const writes: Record<string, unknown> = {}
		const trace: InspectionEntry[] = []

		const applyDecls = (decls: CanonicalDeclarations) => {
			for (const [k, v] of Object.entries(decls)) {
				if (v === undefined) continue
				if (k === "host" && writes.host && v && typeof v === "object") {
					const prev = writes.host as HostDeclarations
					const next = v as HostDeclarations
					writes.host = {
						...(prev.web || next.web ? { web: { ...prev.web, ...next.web } } : {}),
						...(prev.swift || next.swift ? { swift: { ...prev.swift, ...next.swift } } : {}),
						...(prev.rune || next.rune ? { rune: { ...prev.rune, ...next.rune } } : {}),
					}
				} else if (k === "motion" && writes.motion && v && typeof v === "object") {
					writes.motion = { ...(writes.motion as MotionBindings), ...(v as MotionBindings) }
				} else {
					writes[k] = v
				}
			}
		}

		// Apply tier 0 (base), then `dynamic` (post-base), then tiers 1..8 (env/group/interaction/selected/disabled)
		// so hover/press/selected/disabled beat dynamic identically across Web, SwiftUI, JS, and Rune!
		let dynamicApplied = false
		for (const entry of s.entries) {
			if (!dynamicApplied && entry.tier > 0 && s.dynamic) {
				applyDecls(s.dynamic)
				dynamicApplied = true
			}
			const matched = matchesCondition(
				entry.condition,
				scheme,
				sizeClass,
				reducedMotion,
				activeStates,
				activeGroups,
				inert,
			)
			if (recordTrace) {
				trace.push({
					condition: entry.condition,
					key: entry.key,
					tier: entry.tier,
					matched,
					declarations: entry.declarations,
				})
			}
			if (matched) applyDecls(entry.declarations)
		}
		if (!dynamicApplied && s.dynamic) applyDecls(s.dynamic)

		const resolved = materialize(
			writes as CanonicalDeclarations,
			mode,
			scheme,
			symbolicScheme,
			sizeClass,
			data,
			overrides,
		)
		return { resolved, writes: writes as CanonicalDeclarations, trace }
	}

	const cacheKeyOf = (s: Style, ctx?: ResolveContext): string => {
		const themeId = ctx?.theme ? getThemeData(ctx.theme).id : ""
		const scheme = mode === "symbolic" ? symbolicSchemeFor(ctx?.theme, ctx?.colorScheme) : schemeFor(ctx?.theme, ctx?.colorScheme)
		const sizeClass = ctx?.sizeClass ?? "compact"
		const rm = ctx?.reducedMotion ? "1" : "0"
		const states = ctx?.states?.length ? [...ctx.states].sort().join(",") : ""
		const groups = ctx?.groups
			? Object.entries(ctx.groups)
					.sort(([a], [b]) => a.localeCompare(b))
					.map(([k, v]) => `${k}:${[...v].sort().join(",")}`)
					.join(";")
			: ""
		return `${s.hash}|${themeId}|${scheme}|${sizeClass}|${rm}|${states}|${groups}`
	}

	const resolve = (s: Style, ctx?: ResolveContext): ResolvedStyle<M> => {
		const key = cacheKeyOf(s, ctx)
		const hit = cache.get(key)
		if (hit) return hit
		const { resolved } = evaluate(s, ctx, false)
		if (cache.size >= MAX_CACHE) {
			const oldest = cache.keys().next().value
			if (oldest !== undefined) cache.delete(oldest)
		}
		cache.set(key, resolved)
		return resolved
	}

	const resolveInteractive = (s: Style, ctx?: ResolveContext): ResolvedInteractive<M> => {
		const baseStates = (ctx?.states ?? []).filter((st) => !INTERACTION_SET.has(st))
		const baseCtx: ResolveContext = { ...ctx, states: baseStates }
		const rest = resolve(s, baseCtx)
		const withState = (...extra: (PrimitiveStateKey | InteractionKey)[]) =>
			diffResolved(rest, resolve(s, { ...baseCtx, states: [...baseStates, ...extra] }))
		const hover = withState("hover")
		const press = withState("press")
		const hoverPressFull = resolve(s, { ...baseCtx, states: [...baseStates, "hover", "press"] })
		const pressFull = resolve(s, { ...baseCtx, states: [...baseStates, "press"] })
		const hoverPress = diffResolved(pressFull, hoverPressFull) ? diffResolved(rest, hoverPressFull) : undefined
		const focus = withState("focus")
		const focusVisible = withState("focusVisible")
		const focusWithin = withState("focusWithin")
		const existingAnon = baseCtx.groups?.["*"] ?? []
		const groupHover = diffResolved(
			rest,
			resolve(s, {
				...baseCtx,
				groups: {
					...baseCtx.groups,
					"*": existingAnon.includes("hover") ? existingAnon : [...existingAnon, "hover"],
				},
			}),
		)
		return {
			rest,
			...(hover && { hover }),
			...(press && { press }),
			...(hoverPress && { hoverPress }),
			...(focus && { focus }),
			...(focusVisible && { focusVisible }),
			...(focusWithin && { focusWithin }),
			...(groupHover && { groupHover }),
		}
	}

	const inspect = (s: Style, ctx?: ResolveContext): StyleInspection<M> => {
		const { resolved, writes, trace } = evaluate(s, ctx, true)
		return { style: resolved, writes, trace }
	}

	const toColorRef = (c: string | TokenRef<"color" | "hostColor", string>): ColorInput =>
		typeof c === "string" ? { $token: "color", name: c } : c

	const resolveColor = (
		color: S["color"] | TokenRef<"color", S["color"]> | TokenRef<"hostColor", S["hostColor"]>,
		opts?: { readonly colorScheme?: ColorScheme | undefined; readonly theme?: AnyTheme | undefined },
	): ResolvedColor<M> => {
		const data = dataFor(opts?.theme)
		const ref = toColorRef(color)
		if (mode === "symbolic") {
			return resolveSymbolicExpr(
				ref,
				symbolicSchemeFor(opts?.theme, opts?.colorScheme),
				data,
				overrides,
			) as ResolvedColor<M>
		}
		return resolveColorExpr(ref, schemeFor(opts?.theme, opts?.colorScheme), data, overrides) as ResolvedColor<M>
	}

	const resolvePair = (
		color: S["color"] | TokenRef<"color", S["color"]> | TokenRef<"hostColor", S["hostColor"]>,
		opts?: { readonly theme?: AnyTheme | undefined },
	): { readonly light: Rgba; readonly dark: Rgba } => {
		const data = dataFor(opts?.theme)
		const ref = toColorRef(color)
		return {
			light: resolveColorExpr(ref, "light", data, overrides),
			dark: resolveColorExpr(ref, "dark", data, overrides),
		}
	}

	const withOverrides = (nextOverrides: RuntimeColorOverrides): StyleEngine<S, M> => {
		const merged: RuntimeColorOverrides = {
			...(overrides?.radiusScale !== undefined || nextOverrides.radiusScale !== undefined
				? { radiusScale: nextOverrides.radiusScale ?? overrides?.radiusScale }
				: {}),
			...(overrides?.palette || nextOverrides.palette
				? { palette: { ...overrides?.palette, ...nextOverrides.palette } }
				: {}),
			...(overrides?.light || nextOverrides.light
				? { light: { ...overrides?.light, ...nextOverrides.light } }
				: {}),
			...(overrides?.dark || nextOverrides.dark
				? { dark: { ...overrides?.dark, ...nextOverrides.dark } }
				: {}),
			...(overrides?.hostColor || nextOverrides.hostColor
				? { hostColor: { ...overrides?.hostColor, ...nextOverrides.hostColor } }
				: {}),
		}
		return StyleEngine.make(tokens, { colorMode: mode, overrides: merged } as any) as StyleEngine<S, M>
	}

	return {
		colorMode: mode,
		tokens,
		resolve,
		resolveInteractive,
		inspect,
		resolveColor,
		resolvePair,
		withOverrides,
	}
}

/** `StyleEngine.make(tokens, options?)`: works out styles where there is no screen. */
export const StyleEngine = { make } as const
