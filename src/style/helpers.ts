/**
 * Ergonomic, type-safe constructors for Tessera Styling Language expressions:
 * colour expressions, lengths, shadows, gradients, focus rings, and overlay pins.
 */
import { parseColor } from "./color.ts"
import type {
	ColorExpr,
	ColorValue,
	FocusRing,
	GradientStop,
	Length,
	LinearGradient,
	MixSpace,
	OverlayAnchor,
	RingStyle,
	ShadowLayer,
	ThemedColor,
} from "./schema.ts"

const toColorExpr = <Ref extends string, Host extends string>(
	value: Ref | ColorExpr<Ref, Host>,
): ColorExpr<Ref, Host> => (typeof value === "string" ? { ref: value } : value)

/** Static colour literal (`#fff`, `oklch(...)`, `rgb(...)`). */
export const lit = (literal: string): ColorExpr<never, never> => ({ literal })

/** Reference to a semantic colour token (or `palette.<step>` inside `tokens.color`). */
export const ref = <const R extends string>(name: R): ColorExpr<R, never> => ({ ref: name })

/** Reference to a declared runtime host colour channel (e.g. Rune's `"ink-text"`). */
export const hostColor = <const H extends string>(name: H): ColorExpr<never, H> => ({ host: name })

/** Mix `percent`% (0..100) of `a` with `100 - percent`% of `b` (default Oklab). */
export function mix<const Ref extends string>(
	a: Ref,
	percent: number,
	b: Ref,
	space?: MixSpace,
): ColorExpr<Ref, never>
export function mix<const Ref extends string = never, const Host extends string = never>(
	a: Ref | ColorExpr<Ref, Host>,
	percent: number,
	b: Ref | ColorExpr<Ref, Host>,
	space?: MixSpace,
): ColorExpr<Ref, Host>
export function mix<Ref extends string, Host extends string>(
	a: Ref | ColorExpr<Ref, Host>,
	percent: number,
	b: Ref | ColorExpr<Ref, Host>,
	space?: MixSpace,
): ColorExpr<Ref, Host> {
	return space === undefined
		? { mix: [toColorExpr(a), percent, toColorExpr(b)] }
		: { mix: [toColorExpr(a), percent, toColorExpr(b)], space }
}

/** Mix `percent`% (0..100) of `a` with `100 - percent`% of `b` in sRGB (exact parity with Rune `a+b@p`). */
export function mixSrgb<const Ref extends string>(a: Ref, percent: number, b: Ref): ColorExpr<Ref, never>
export function mixSrgb<const Ref extends string = never, const Host extends string = never>(
	a: Ref | ColorExpr<Ref, Host>,
	percent: number,
	b: Ref | ColorExpr<Ref, Host>,
): ColorExpr<Ref, Host>
export function mixSrgb<Ref extends string, Host extends string>(
	a: Ref | ColorExpr<Ref, Host>,
	percent: number,
	b: Ref | ColorExpr<Ref, Host>,
): ColorExpr<Ref, Host> {
	return { mix: [toColorExpr(a), percent, toColorExpr(b)], space: "srgb" }
}

/** Scale a colour's alpha by `value` (0..1). */
export function alpha<const Ref extends string>(of: Ref, value: number): ColorExpr<Ref, never>
export function alpha<const Ref extends string = never, const Host extends string = never>(
	of: Ref | ColorExpr<Ref, Host>,
	value: number,
): ColorExpr<Ref, Host>
export function alpha<Ref extends string, Host extends string>(
	of: Ref | ColorExpr<Ref, Host>,
	value: number,
): ColorExpr<Ref, Host> {
	return { alpha: [toColorExpr(of), value] }
}

/** Scheme-invariant `ThemedColor` (same colour expression in light and dark). */
export function same<const Ref extends string>(value: Ref): ThemedColor<Ref, never>
export function same<const Ref extends string = never, const Host extends string = never>(
	value: Ref | ColorExpr<Ref, Host>,
): ThemedColor<Ref, Host>
export function same<Ref extends string, Host extends string>(
	value: Ref | ColorExpr<Ref, Host>,
): ThemedColor<Ref, Host> {
	const expr = toColorExpr(value)
	return { light: expr, dark: expr }
}

/** Dual-scheme `ThemedColor` (distinct expressions in light and dark). */
export function themed<const Ref extends string>(light: Ref, dark: Ref): ThemedColor<Ref, never>
export function themed<const Ref extends string = never, const Host extends string = never>(
	light: Ref | ColorExpr<Ref, Host>,
	dark: Ref | ColorExpr<Ref, Host>,
): ThemedColor<Ref, Host>
export function themed<Ref extends string, Host extends string>(
	light: Ref | ColorExpr<Ref, Host>,
	dark: Ref | ColorExpr<Ref, Host>,
): ThemedColor<Ref, Host> {
	return { light: toColorExpr(light), dark: toColorExpr(dark) }
}

/** Exact points/pixels length (`{ px }`). */
export const px = (value: number): { readonly px: number } => ({ px: value })

/** Percentage length (`{ pct }`, 0..100). */
export const pct = (value: number): { readonly pct: number } => ({ pct: value })

/** Spacing step reduced by 1px border (`calc(--spacing(step) - 1px)`). */
export const lessBorder = <const S extends string>(step: S): { readonly step: S; readonly lessBorder: true } => ({
	step,
	lessBorder: true,
})

/** Spacing step adjusted by `delta` px (positive or negative). */
export const offset = <const S extends string>(
	step: S,
	delta: number,
): { readonly step: S; readonly offset: number } => ({ step, offset: delta })

/** Negated spacing step (e.g. negative inline margin). */
export const bleed = <const S extends string>(step: S): { readonly step: S; readonly negate: true } => ({
	step,
	negate: true,
})

/** Construct one structured shadow layer. */
export const shadowLayer = <C extends string = never, H extends string = never>(
	x: number,
	y: number,
	blur: number,
	color: ColorValue<C, H>,
	options?: { readonly spread?: number; readonly inset?: boolean },
): ShadowLayer<C, H> => ({
	x,
	y,
	blur,
	...(options?.spread !== undefined && options.spread !== 0 ? { spread: options.spread } : {}),
	color,
	...(options?.inset ? { inset: true } : {}),
})

/** Construct a linear gradient (CSS degrees: 0 = up, 90 = right, 180 = down). */
export const linearGradient = <C extends string = never, H extends string = never>(
	angle: number,
	stops: ReadonlyArray<readonly [color: ColorValue<C, H>, at: number] | GradientStop<C, H>>,
): LinearGradient<C, H> => ({
	angle,
	stops: stops.map((stop) => (Array.isArray(stop) ? { color: stop[0], at: stop[1] } : (stop as GradientStop<C, H>))),
})

/** Construct a keyboard focus ring (width defaults to 2, offset defaults to 2). */
export const focusRing = <C extends string = never, H extends string = never>(
	color: ColorValue<C, H>,
	width = 2,
	ringOffset = 2,
): FocusRing<C, H> => ({ color, width, offset: ringOffset })

/** Construct a hairline ring (width defaults to 1, inset defaults to true). */
export const ring = <C extends string = never, H extends string = never>(
	color: ColorValue<C, H>,
	width = 1,
	inset = true,
): RingStyle<C, H> => ({ color, width, inset })

type PinLengthInput = Length<string> | number

/** Fill-mode overlay pin. */
export function pinFill(): { readonly at: "fill" }
export function pinFill<
	const E extends {
		readonly inset?: PinLengthInput
		readonly top?: PinLengthInput
		readonly bottom?: PinLengthInput
		readonly start?: PinLengthInput
		readonly end?: PinLengthInput
	},
>(edges: E): { readonly at: "fill" } & E
export function pinFill(edges?: Record<string, unknown>): { readonly at: "fill" } & Record<string, unknown> {
	return { at: "fill", ...(edges ?? {}) }
}

/** Anchor-mode overlay pin. */
export function pinAnchor<const A extends OverlayAnchor>(at: A): { readonly at: A }
export function pinAnchor<
	const A extends OverlayAnchor,
	const O extends {
		readonly offsetX?: PinLengthInput
		readonly offsetY?: PinLengthInput
	},
>(at: A, offsets: O): { readonly at: A } & O
export function pinAnchor(
	at: OverlayAnchor,
	offsets?: Record<string, unknown>,
): { readonly at: OverlayAnchor } & Record<string, unknown> {
	return { at, ...(offsets ?? {}) }
}

/**
 * Parses a legacy CSS `box-shadow` string (comma-separated layers) into structured `ShadowLayer[]`.
 * Used for backward compatibility when a `ShadowToken` still supplies `{ light: string; dark: string }`.
 */
export const parseCssShadow = (css: string): ReadonlyArray<ShadowLayer<never, never>> =>
	css
		.split(/,(?![^(]*\))/)
		.map((raw) => raw.trim())
		.filter((raw) => raw.length > 0 && raw !== "none")
		.map((layer) => {
			const parts = layer.split(/\s+(?![^(]*\))/)
			const inset = parts[0] === "inset"
			const rest = inset ? parts.slice(1) : parts
			const lengths = rest.filter((part) => /^-?\d/.test(part)).map((part) => Number.parseFloat(part))
			const colorLiteral = rest.filter((part) => !/^-?\d/.test(part)).join(" ")
			// Validate literal early
			parseColor(colorLiteral)
			const [x = 0, y = 0, blur = 0, spread = 0] = lengths
			return {
				x,
				y,
				blur,
				...(spread !== 0 ? { spread } : {}),
				color: { literal: colorLiteral },
				...(inset ? { inset: true } : {}),
			}
		})
