/**
 * Core value types, typed token references, and color/length/motion expressions.
 *
 * Design principles:
 * - Zero ambiguity: `t.space[2]` is always a token ref; `8` is always 8 logical px; `"62%"` is always a percent.
 * - Zero wrapper boilerplate: `"#6938ef"` is a static color, `{ light, dark }` is a themed color.
 * - Uniform 0..1 scale in `alpha(color, 0.09)` and `mix(a, b, 0.4, { space })`.
 * - Serializable JSON shapes with no unexported symbol leaks for `.d.ts` portability.
 */

export const sizeClasses = ["compact", "regular"] as const
export type SizeClass = (typeof sizeClasses)[number]

export type ColorScheme = "light" | "dark"
export type MixSpace = "oklab" | "srgb"
export type Percent = `${number}%`

/** Exact-optional-property friendly input object (permits `undefined` on optional keys). */
export type Opt<T> = { readonly [K in keyof T]?: T[K] | undefined }

/** Extracts stringified keys from an object whose keys may include numbers (`0`, `2`, `"0.5"`). */
export type KeyString<T> = [T] extends [undefined]
	? never
	: keyof T extends infer K
		? K extends string | number
			? `${K}`
			: never
		: never

export type TokenCategory =
	| "palette"
	| "color"
	| "hostColor"
	| "hostScheme"
	| "space"
	| "radius"
	| "duration"
	| "easing"
	| "font"
	| "weight"
	| "text"
	| "shadow"
	| "material"
	| "keyframes"
	| "motion"

/** Strongly-typed token reference returned by `defineTokens(...)`. */
export interface TokenRef<out Cat extends TokenCategory = TokenCategory, out Name extends string = string> {
	readonly $token: Cat
	readonly name: Name
}

export const isTokenRef = <C extends TokenCategory = TokenCategory>(
	value: unknown,
	category?: C,
): value is TokenRef<C, string> =>
	typeof value === "object" &&
	value !== null &&
	"$token" in value &&
	"name" in value &&
	typeof (value as TokenRef).$token === "string" &&
	typeof (value as TokenRef).name === "string" &&
	(category === undefined || (value as TokenRef).$token === category)

/** A CSS color literal (`#hex`, `rgb(...)`, `rgba(...)`, `oklch(...)`, `oklab(...)`, `transparent`). */
export type ColorLiteral =
	| "transparent"
	| `#${string}`
	| `rgb(${string})`
	| `rgba(${string})`
	| `oklch(${string})`
	| `oklab(${string})`

export type ColorExpr =
	| ColorLiteral
	| TokenRef<"color" | "hostColor" | "palette", string>
	| { readonly $op: "alpha"; readonly of: ColorInput; readonly alpha: number }
	| {
			readonly $op: "mix"
			readonly a: ColorInput
			readonly b: ColorInput
			readonly t: number
			readonly space: MixSpace
	  }

export interface ThemedColor {
	readonly light: ColorInput
	readonly dark: ColorInput
}

/**
 * Valid color value inside `style()` declarations (deliberately excludes raw `palette` refs
 * so components always consume semantic theme tokens or explicit literals/expressions).
 */
export type StyleColor =
	| ColorLiteral
	| TokenRef<"color" | "hostColor", string>
	| { readonly $op: "alpha"; readonly of: StyleColor; readonly alpha: number }
	| {
			readonly $op: "mix"
			readonly a: StyleColor
			readonly b: StyleColor
			readonly t: number
			readonly space: MixSpace
	  }
	| { readonly light: StyleColor; readonly dark: StyleColor }

/** Valid color value inside `defineTokens()` / `createTheme()` (may also reference `palette`). */
export type ColorInput = ColorExpr | ThemedColor

export const isThemedColor = (value: unknown): value is ThemedColor =>
	typeof value === "object" &&
	value !== null &&
	"light" in value &&
	"dark" in value &&
	!("$token" in value) &&
	!("$op" in value)

export const isColorOp = (
	value: unknown,
): value is
	| { readonly $op: "alpha"; readonly of: ColorInput; readonly alpha: number }
	| { readonly $op: "mix"; readonly a: ColorInput; readonly b: ColorInput; readonly t: number; readonly space: MixSpace } =>
	typeof value === "object" && value !== null && "$op" in value

/** Multiply a color's alpha by `value` (`0..1`). Works on token refs, hex literals, themed pairs, and expressions. */
export function alpha(color: StyleColor, value: number): StyleColor
export function alpha(color: ColorInput, value: number): ColorInput
export function alpha(color: ColorInput, value: number): ColorInput {
	if (!Number.isFinite(value) || value < 0 || value > 1) {
		throw new RangeError(`alpha() expects a finite number between 0 and 1, received ${value}`)
	}
	return { $op: "alpha", of: color, alpha: value }
}

/**
 * Interpolate from `a` (`t = 0`) to `b` (`t = 1`) in premultiplied Oklab (default) or sRGB.
 * Example: `mix(t.color.fg, t.color.bg, 0.28)` = 72% `fg` + 28% `bg`.
 */
export function mix(
	a: StyleColor,
	b: StyleColor,
	t: number,
	options?: { readonly space?: MixSpace | undefined },
): StyleColor
export function mix(
	a: ColorInput,
	b: ColorInput,
	t: number,
	options?: { readonly space?: MixSpace | undefined },
): ColorInput
export function mix(
	a: ColorInput,
	b: ColorInput,
	t: number,
	options?: { readonly space?: MixSpace | undefined },
): ColorInput {
	if (!Number.isFinite(t) || t < 0 || t > 1) {
		throw new RangeError(`mix() expects t in 0..1, received ${t}`)
	}
	return { $op: "mix", a, b, t, space: options?.space ?? "oklab" }
}

// ---------------------------------------------------------------------------
// Lengths & Geometry Expressions
// ---------------------------------------------------------------------------

export interface OffsetLength {
	readonly $op: "offset"
	readonly token: TokenRef<"space", string>
	readonly px: number
}

export interface NegLength {
	readonly $op: "neg"
	readonly token: TokenRef<"space", string>
}

/** Spacing length (padding, margin, gap): exact px number, space token, offset, or negated token. */
export type Length = number | TokenRef<"space", string> | OffsetLength | NegLength

/** Sizing length (width, height, minWidth, minHeight): adds percentages, `"full"`, and `"auto"`. */
export type SizeLength = Length | Percent | "full" | "auto"

/** Maximum size constraint (maxWidth, maxHeight): adds percentages, `"full"`, and `"none"`. */
export type MaxSizeLength = Length | Percent | "full" | "none"

/** Corner radius value: exact px number or radius token ref. */
export type RadiusLength = number | TokenRef<"radius", string>

/** Offset a space token by a constant px delta (e.g. `offset(t.space[2], -1)` to account for a 1px border). */
export const offset = (token: TokenRef<"space", string>, px: number): OffsetLength => {
	if (!Number.isFinite(px)) throw new RangeError(`offset() expects a finite px value, received ${px}`)
	return { $op: "offset", token, px }
}

/** Negate a space token (e.g. `neg(t.space[1])` for negative optical bleed margins). */
export const neg = (token: TokenRef<"space", string>): NegLength => ({ $op: "neg", token })

// ---------------------------------------------------------------------------
// Gradients, Borders, Rings, Shadows, Materials, Motion
// ---------------------------------------------------------------------------

export interface GradientStop {
	readonly color: StyleColor
	readonly at?: number | undefined // 0..1
}

export interface LinearGradient {
	readonly $op: "linearGradient"
	readonly angle: number
	readonly stops: readonly GradientStop[]
}

export const linearGradient = (
	angle: number,
	...stops: readonly (StyleColor | readonly [StyleColor, number])[]
): LinearGradient => {
	if (!Number.isFinite(angle)) throw new RangeError(`linearGradient() expects a finite angle, received ${angle}`)
	if (stops.length < 1) throw new RangeError("linearGradient() requires at least one stop")
	return {
		$op: "linearGradient",
		angle,
		stops: stops.map((stop) => {
			if (Array.isArray(stop)) {
				const [color, at] = stop
				if (!Number.isFinite(at) || at < 0 || at > 1) {
					throw new RangeError(`linearGradient() stop position must be in 0..1, received ${at}`)
				}
				return { color: color as StyleColor, at }
			}
			return { color: stop as StyleColor }
		}),
	}
}

export interface ShadowLayer<C = StyleColor> {
	readonly x?: number | undefined
	readonly y?: number | undefined
	readonly blur?: number | undefined
	readonly spread?: number | undefined
	readonly color: C
	readonly inset?: boolean | undefined
}

export type ThemedShadow<C = ColorInput> =
	| readonly ShadowLayer<C>[]
	| { readonly light: readonly ShadowLayer<C>[]; readonly dark: readonly ShadowLayer<C>[] }

export type GlassVariant = "regular" | "clear" | "tinted"

export interface MaterialDef<C = ColorInput> {
	readonly kind: "glass"
	readonly variant: GlassVariant
	readonly fallback: C
	readonly tint?: C | undefined
}

export interface RingDef {
	readonly color: StyleColor
	readonly width?: number | undefined
	readonly inset?: boolean | undefined
}

export interface FocusRingDef {
	readonly color: StyleColor
	readonly width?: number | undefined
	readonly offset?: number | undefined
}

export interface BorderEdgeDef {
	readonly color: StyleColor
	readonly width?: number | "none" | "hairline" | "thick" | undefined
	readonly style?: "solid" | "dashed" | undefined
}

export type OverlayAnchor =
	| "topStart"
	| "top"
	| "topEnd"
	| "start"
	| "center"
	| "end"
	| "bottomStart"
	| "bottom"
	| "bottomEnd"

export type PinDef =
	| "fill"
	| {
			readonly top?: Length | undefined
			readonly bottom?: Length | undefined
			readonly start?: Length | undefined
			readonly end?: Length | undefined
	  }
	| {
			readonly anchor: OverlayAnchor
			readonly offsetX?: Length | undefined
			readonly offsetY?: Length | undefined
	  }

export type GridColumnsDef =
	| number
	| {
			readonly minWidth: Length
			readonly mode?: "fill" | "fit" | undefined
	  }

export interface KeyframeStop {
	readonly at: number // 0..1
	readonly opacity?: number | undefined
	readonly x?: number | undefined
	readonly y?: number | undefined
	readonly scale?: number | undefined
	readonly rotate?: number | undefined
	readonly easing?: TokenRef<"easing", string> | undefined
}

export interface SpringSpec {
	readonly $op: "spring"
	readonly stiffness: number
	readonly damping: number
	readonly mass: number
}

export const spring = (
	options:
		| { readonly stiffness: number; readonly damping: number; readonly mass?: number | undefined }
		| { readonly response: number; readonly bounce?: number | undefined },
): SpringSpec => {
	if ("stiffness" in options) {
		const mass = options.mass ?? 1
		if (![options.stiffness, options.damping, mass].every((n) => Number.isFinite(n) && n > 0)) {
			throw new RangeError("spring() requires positive finite stiffness, damping, and mass")
		}
		return { $op: "spring", stiffness: options.stiffness, damping: options.damping, mass }
	}
	const bounce = options.bounce ?? 0
	if (!Number.isFinite(options.response) || options.response <= 0 || !Number.isFinite(bounce) || bounce >= 1) {
		throw new RangeError("spring() requires positive response (ms) and bounce < 1")
	}
	const omega = (2000 * Math.PI) / options.response
	return { $op: "spring", stiffness: omega * omega, damping: 2 * omega * (1 - bounce), mass: 1 }
}

export const isSpringSpec = (value: unknown): value is SpringSpec =>
	typeof value === "object" && value !== null && (value as SpringSpec).$op === "spring"

/** Sample a `SpringSpec` into a CSS `linear(...)` timing function + settled duration (ms). */
export const springToCssLinear = (spec: SpringSpec): { readonly easing: string; readonly durationMs: number } => {
	const { stiffness: k, damping: c, mass: m } = spec
	const dt = 0.004
	let x = 0
	let v = 0
	const samples: number[] = [0]
	let t = 0
	let settled = 0
	for (let step = 1; step <= 750; step++) {
		t = step * dt
		const a = (k * (1 - x) - c * v) / m
		v += a * dt
		x += v * dt
		samples.push(x)
		if (Math.abs(1 - x) < 0.001 && Math.abs(v) < 0.01) {
			settled = t
			if (step > 25) break
		}
	}
	const durationMs = Math.max(120, Math.round((settled || t) * 1000))
	const stride = Math.max(1, Math.floor(samples.length / 24))
	const points: string[] = []
	for (let i = 0; i < samples.length; i += stride) {
		points.push((Math.round(samples[i]! * 1000) / 1000).toString())
	}
	if (points[points.length - 1] !== "1") points.push("1")
	return { easing: `linear(${points.join(", ")})`, durationMs }
}
export interface MotionDef {
	readonly keyframes: TokenRef<"keyframes", string>
	readonly duration: TokenRef<"duration", string> | number
	readonly easing?: TokenRef<"easing", string> | SpringSpec | undefined
	readonly delay?: TokenRef<"duration", string> | number | undefined
	readonly repeat?: "once" | "forever" | undefined
}

export type TransitionProperty = "colors" | "transform" | "opacity" | "shadow" | "all" | (string & {})

export type TransitionSpec =
	| {
			readonly property?: TransitionProperty | readonly TransitionProperty[] | undefined
			readonly duration: TokenRef<"duration", string> | number
			readonly easing?: TokenRef<"easing", string> | SpringSpec | undefined
	  }
	| {
			readonly property?: TransitionProperty | readonly TransitionProperty[] | undefined
			readonly duration?: TokenRef<"duration", string> | number | undefined
			readonly easing: SpringSpec
	  }

export interface TypeMetrics {
	readonly size: number
	readonly lineHeight: number
	readonly tracking?: number | undefined
}

export type TextTokenDef = (
	| (TypeMetrics & { readonly regular?: Partial<TypeMetrics> | undefined })
	| { readonly compact: TypeMetrics; readonly regular: TypeMetrics }
) & {
	readonly font?: "sans" | "mono" | TokenRef<"font", "sans" | "mono"> | undefined
	readonly weight?: TokenRef<"weight", string> | number | undefined
	readonly uppercase?: boolean | undefined
	readonly numeric?: boolean | undefined
}

export interface HostColorDef {
	readonly light: ColorLiteral
	readonly dark: ColorLiteral
	readonly cssVar?: string | undefined
}

export interface HostSchemeDef {
	readonly fallback: ColorScheme
	readonly cssVar?: string | undefined
}

export interface HostDeclarations {
	readonly web?: Readonly<Record<string, string | number | null | undefined>> | undefined
	readonly swift?:
		| {
				readonly hoverEffect?: boolean | undefined
				readonly focusEffectDisabled?: boolean | undefined
		  }
		| undefined
	readonly rune?: Readonly<Record<string, string | number | boolean | null | undefined>> | undefined
}

// ---------------------------------------------------------------------------
// Deterministic FNV-1a 32-bit Hash (base36)
// ---------------------------------------------------------------------------

export const hashString = (input: string): string => {
	let h = 0x811c9dc5
	for (let i = 0; i < input.length; i++) {
		h ^= input.charCodeAt(i)
		h = Math.imul(h, 0x01000193)
	}
	return (h >>> 0).toString(36)
}

/** Deterministic canonical JSON serializer (sorts object keys, omits undefined). */
export const stableJson = (value: unknown): string => {
	if (value === null || typeof value !== "object") return JSON.stringify(value)
	if (Array.isArray(value)) return `[${value.map((v) => stableJson(v)).join(",")}]`
	const keys = Object.keys(value as Record<string, unknown>).sort()
	const parts: string[] = []
	for (const k of keys) {
		const v = (value as Record<string, unknown>)[k]
		if (v === undefined) continue
		parts.push(`${JSON.stringify(k)}:${stableJson(v)}`)
	}
	return `{${parts.join(",")}}`
}
