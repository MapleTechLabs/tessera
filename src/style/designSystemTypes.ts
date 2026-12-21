import { StyleContractError, type StyleIssue } from "./errors.ts"
import {
	type AlignValue,
	type BorderStyleValue,
	type CornerShapeValue,
	type CursorValue,
	type JustifyValue,
	type LayoutMode,
	type MotionTrigger,
	type ObjectFitValue,
	type OverflowValue,
	type OverflowWrapValue,
	type Style,
	type StyleDef,
	type TextAlignValue,
	type TextWrapValue,
	type WhiteSpaceValue,
} from "./style.ts"
import { type AnyTheme, type Theme, type ThemeOverridesInput } from "./theme.ts"
import { type TokenSchema, type TokenSystem } from "./tokens.ts"
import {
	type KeyString,
	type LinearGradient,
	type NegLength,
	type OverlayAnchor,
	type Percent,
	type TokenCategory,
	type TokenRef,
	type TransitionProperty,
} from "./values.ts"

// ---------------------------------------------------------------------------
// Branded Tokens, Scales, Styles, LayoutStyles, and Themes
// ---------------------------------------------------------------------------

/** Strongly-typed token reference nominally bound to one `DesignSystem<Brand>`. */
export interface BrandedTokenRef<
	out Brand extends string = string,
	out Cat extends TokenCategory = TokenCategory,
	out Name extends string = string,
> extends TokenRef<Cat, Name> {
	readonly "~system": Brand
}

export type BrandedRefMap<Brand extends string, Cat extends TokenCategory, Keys extends string> = {
	readonly [K in Keys]: BrandedTokenRef<Brand, Cat, K>
}

export interface BrandedTokenSystem<Brand extends string, S extends TokenSchema = TokenSchema> {
	readonly $tokens: true
	readonly id: string
	readonly "~system": Brand
	readonly color: BrandedRefMap<Brand, "color", S["color"]>
	readonly hostColor: BrandedRefMap<Brand, "hostColor", S["hostColor"]>
	readonly hostScheme: BrandedRefMap<Brand, "hostScheme", S["hostScheme"]>
	readonly space: BrandedRefMap<Brand, "space", S["space"]>
	readonly radius: BrandedRefMap<Brand, "radius", S["radius"]>
	readonly duration: BrandedRefMap<Brand, "duration", S["duration"]>
	readonly easing: BrandedRefMap<Brand, "easing", S["easing"]>
	readonly font: {
		readonly sans: BrandedTokenRef<Brand, "font", "sans">
		readonly mono: BrandedTokenRef<Brand, "font", "mono">
	}
	readonly weight: BrandedRefMap<Brand, "weight", S["weight"]>
	readonly text: BrandedRefMap<Brand, "text", S["text"]>
	readonly shadow: BrandedRefMap<Brand, "shadow", S["shadow"]>
	readonly material: BrandedRefMap<Brand, "material", S["material"]>
	readonly keyframes: BrandedRefMap<Brand, "keyframes", S["keyframes"]>
	readonly motion: BrandedRefMap<Brand, "motion", S["motion"]>
}

export type ScaleCategory = "size" | "opacity" | "scale" | "zIndex" | "focusRing"

/** Named non-CSS-var scale value bound to a `DesignSystem` (e.g. `ds.size.controlMd`, `ds.opacity.disabled`). */
export interface ScaleRef<
	out Brand extends string = string,
	out Cat extends ScaleCategory = ScaleCategory,
	out Name extends string = string,
> {
	readonly $scale: Cat
	readonly name: Name
	readonly "~system": Brand
}

export type ScaleRefMap<Brand extends string, Cat extends ScaleCategory, Keys extends string> = {
	readonly [K in Keys]: ScaleRef<Brand, Cat, K>
}

export interface FocusRingScaleDef<S extends TokenSchema = TokenSchema> {
	readonly color: TokenRef<"color", S["color"]> | TokenRef<"hostColor", S["hostColor"]>
	readonly width: number
	readonly offset?: number | undefined
}

export interface DesignSystemScalesInput<S extends TokenSchema = TokenSchema> {
	readonly size?: Readonly<Record<string, number | TokenRef<"space", S["space"]>>> | undefined
	readonly opacity?: Readonly<Record<string, number>> | undefined
	readonly scale?: Readonly<Record<string, number>> | undefined
	readonly zIndex?: Readonly<Record<string, number>> | undefined
	readonly focusRing?: Readonly<Record<string, FocusRingScaleDef<S>>> | undefined
}

export interface ScaleSchema {
	readonly size: string
	readonly opacity: string
	readonly scale: string
	readonly zIndex: string
	readonly focusRing: string
}

export type ExtractScaleSchema<D extends DesignSystemScalesInput<any> | undefined> = D extends DesignSystemScalesInput<any>
	? {
			readonly size: KeyString<D["size"]>
			readonly opacity: KeyString<D["opacity"]>
			readonly scale: KeyString<D["scale"]>
			readonly zIndex: KeyString<D["zIndex"]>
			readonly focusRing: KeyString<D["focusRing"]>
		}
	: {
			readonly size: never
			readonly opacity: never
			readonly scale: never
			readonly zIndex: never
			readonly focusRing: never
		}

export interface BrandedNegLength<
	out Brand extends string = string,
	out SpaceKeys extends string = string,
> extends NegLength {
	readonly token: BrandedTokenRef<Brand, "space", SpaceKeys>
	readonly "~system": Brand
}

export interface BrandedLinearGradient<out Brand extends string = string> extends LinearGradient {
	readonly "~system": Brand
}

/** A compiled `Style` nominally guaranteed to come from `DesignSystem<Brand>`. */
export interface BrandedStyle<out Brand extends string = string> extends Style {
	readonly "~system": Brand
}

/**
 * A layout-only `BrandedStyle` (`ds.layout(...)`) safe to pass as a component override prop:
 * controls placement, flex/grid participation, sizing, margins, overflow, and visibility — never paint or typography.
 */
export interface LayoutStyle<out Brand extends string = string> extends BrandedStyle<Brand> {
	readonly "~layout": true
}

export type BrandedStyleInput<Brand extends string = string> =
	| BrandedStyle<Brand>
	| false
	| null
	| undefined
	| readonly BrandedStyleInput<Brand>[]

export type LayoutStyleInput<Brand extends string = string> =
	| LayoutStyle<Brand>
	| false
	| null
	| undefined
	| readonly LayoutStyleInput<Brand>[]

/** A scoped `Theme` nominally bound to `DesignSystem<Brand>`. `.extend(...)` preserves the brand. */
export interface BrandedTheme<Brand extends string = string, S extends TokenSchema = TokenSchema> extends AnyTheme {
	readonly "~system": Brand
	readonly colorScheme?: Theme<S>["colorScheme"]
	readonly extend: <const Name extends string = string>(
		overrides: ThemeOverridesInput<S, Name>,
	) => BrandedTheme<Brand, S>
}

export type BrandedThemeInput<Brand extends string = string, S extends TokenSchema = TokenSchema> =
	| BrandedTheme<Brand, S>
	| false
	| null
	| undefined

// ---------------------------------------------------------------------------
// Strict Value & Declaration Types (Zero Raw Literals)
// ---------------------------------------------------------------------------

export type StrictColor<Brand extends string, S extends TokenSchema> =
	| BrandedTokenRef<Brand, "color", S["color"]>
	| BrandedTokenRef<Brand, "hostColor", S["hostColor"]>
	| "transparent"

export type StrictSpace<Brand extends string, S extends TokenSchema> = BrandedTokenRef<Brand, "space", S["space"]>

export type StrictMargin<Brand extends string, S extends TokenSchema> =
	| StrictSpace<Brand, S>
	| BrandedNegLength<Brand, S["space"]>

export type StrictSize<Brand extends string, S extends TokenSchema, Sc extends ScaleSchema> =
	| StrictSpace<Brand, S>
	| ScaleRef<Brand, "size", Sc["size"]>
	| Percent
	| "full"
	| "auto"

export type StrictMaxSize<Brand extends string, S extends TokenSchema, Sc extends ScaleSchema> =
	| StrictSpace<Brand, S>
	| ScaleRef<Brand, "size", Sc["size"]>
	| Percent
	| "full"
	| "none"

export type StrictRadius<Brand extends string, S extends TokenSchema> = BrandedTokenRef<Brand, "radius", S["radius"]>

export type StrictBorderWidth = "none" | "hairline" | "thick"

export interface StrictBorderEdgeDef<Brand extends string, S extends TokenSchema> {
	readonly color: StrictColor<Brand, S>
	readonly width?: StrictBorderWidth | undefined
	readonly style?: BorderStyleValue | undefined
}

export interface StrictRingDef<Brand extends string, S extends TokenSchema> {
	readonly color: StrictColor<Brand, S>
	readonly width?: 1 | 2 | undefined
	readonly inset?: boolean | undefined
}

export type StrictPinDef<Brand extends string, S extends TokenSchema> =
	| "fill"
	| {
			readonly top?: StrictMargin<Brand, S> | undefined
			readonly bottom?: StrictMargin<Brand, S> | undefined
			readonly start?: StrictMargin<Brand, S> | undefined
			readonly end?: StrictMargin<Brand, S> | undefined
	  }
	| {
			readonly anchor: OverlayAnchor
			readonly offsetX?: StrictMargin<Brand, S> | undefined
			readonly offsetY?: StrictMargin<Brand, S> | undefined
	  }

export type StrictGridColumnsDef<Brand extends string, S extends TokenSchema, Sc extends ScaleSchema> =
	| number
	| {
			readonly minWidth: StrictSpace<Brand, S> | ScaleRef<Brand, "size", Sc["size"]>
			readonly mode?: "fill" | "fit" | undefined
	  }

export interface StrictTransitionSpec<Brand extends string, S extends TokenSchema> {
	readonly property?: TransitionProperty | readonly TransitionProperty[] | undefined
	readonly duration: BrandedTokenRef<Brand, "duration", S["duration"]>
	readonly easing?: BrandedTokenRef<Brand, "easing", S["easing"]> | undefined
}

export type StrictMotionBindings<Brand extends string, S extends TokenSchema> = {
	readonly [K in MotionTrigger]?: BrandedTokenRef<Brand, "motion", S["motion"]> | null | undefined
}

type ForbiddenKeys<K extends PropertyKey> = { readonly [P in K]?: never }

/**
 * Shared layout declaration fields (inherited by both `StrictLayoutDeclarations` and `StrictStyleDeclarations`).
 */
export interface StrictLayoutBaseDeclarations<
	Brand extends string,
	S extends TokenSchema,
	Sc extends ScaleSchema,
> {
	readonly layout?: LayoutMode | undefined
	readonly columns?: StrictGridColumnsDef<Brand, S, Sc> | null | undefined
	readonly wrap?: boolean | undefined
	readonly align?: AlignValue | undefined
	readonly alignSelf?: AlignValue | undefined
	readonly justify?: JustifyValue | undefined
	readonly gap?: StrictSpace<Brand, S> | undefined
	readonly columnGap?: StrictSpace<Brand, S> | undefined
	readonly rowGap?: StrictSpace<Brand, S> | undefined
	readonly grow?: boolean | number | undefined
	readonly shrink?: boolean | number | undefined
	readonly hidden?: boolean | undefined

	readonly size?: StrictSize<Brand, S, Sc> | undefined
	readonly width?: StrictSize<Brand, S, Sc> | undefined
	readonly height?: StrictSize<Brand, S, Sc> | undefined
	readonly minWidth?: StrictSize<Brand, S, Sc> | null | undefined
	readonly maxWidth?: StrictMaxSize<Brand, S, Sc> | null | undefined
	readonly minHeight?: StrictSize<Brand, S, Sc> | null | undefined
	readonly maxHeight?: StrictMaxSize<Brand, S, Sc> | null | undefined
	readonly aspectRatio?: number | null | undefined

	readonly margin?: StrictMargin<Brand, S> | null | undefined
	readonly marginX?: StrictMargin<Brand, S> | null | undefined
	readonly marginY?: StrictMargin<Brand, S> | null | undefined
	readonly marginTop?: StrictMargin<Brand, S> | null | undefined
	readonly marginBottom?: StrictMargin<Brand, S> | null | undefined
	readonly marginStart?: StrictMargin<Brand, S> | null | undefined
	readonly marginEnd?: StrictMargin<Brand, S> | null | undefined

	readonly overflow?: OverflowValue | undefined
	readonly scrollPadding?: StrictSpace<Brand, S> | undefined
	readonly scrollbar?: "auto" | "hidden" | undefined
	readonly pin?: StrictPinDef<Brand, S> | null | undefined
	readonly zIndex?: ScaleRef<Brand, "zIndex", Sc["zIndex"]> | null | undefined
	readonly pointerEvents?: "auto" | "none" | undefined
}

type LayoutForbiddenKey = Exclude<keyof StyleDef, keyof StrictLayoutBaseDeclarations<any, any, any> | "compact" | "regular">

/**
 * Layout-only declarations (`ds.layout(...)`). Safe for callers to pass into design-system
 * components without overriding surface paint, borders, radii, shadows, or typography.
 * Non-layout keys from `StyleDef` are explicitly `?: never` to block variable indirection.
 */
export type StrictLayoutDeclarations<
	Brand extends string,
	S extends TokenSchema,
	Sc extends ScaleSchema,
> = StrictLayoutBaseDeclarations<Brand, S, Sc> & ForbiddenKeys<LayoutForbiddenKey>

/** Full strict style declarations: every color, spacing, size, radius, typography, shadow, and motion value must come from tokens or declared scales. */
export interface StrictStyleDeclarations<
	Brand extends string,
	S extends TokenSchema,
	Sc extends ScaleSchema,
> extends StrictLayoutBaseDeclarations<Brand, S, Sc> {
	// Spacing (padding)
	readonly padding?: StrictSpace<Brand, S> | null | undefined
	readonly paddingX?: StrictSpace<Brand, S> | null | undefined
	readonly paddingY?: StrictSpace<Brand, S> | null | undefined
	readonly paddingTop?: StrictSpace<Brand, S> | null | undefined
	readonly paddingBottom?: StrictSpace<Brand, S> | null | undefined
	readonly paddingStart?: StrictSpace<Brand, S> | null | undefined
	readonly paddingEnd?: StrictSpace<Brand, S> | null | undefined

	// Paint, materials, borders, radii & effects
	readonly material?: BrandedTokenRef<Brand, "material", S["material"]> | null | undefined
	readonly background?: StrictColor<Brand, S> | null | undefined
	readonly backgroundOverlay?: StrictColor<Brand, S> | null | undefined
	readonly backgroundGradient?: BrandedLinearGradient<Brand> | null | undefined
	readonly color?: StrictColor<Brand, S> | null | undefined

	readonly borderColor?: StrictColor<Brand, S> | null | undefined
	readonly borderWidth?: StrictBorderWidth | undefined
	readonly borderStyle?: BorderStyleValue | undefined
	readonly borderTop?: StrictColor<Brand, S> | StrictBorderEdgeDef<Brand, S> | null | undefined
	readonly borderBottom?: StrictColor<Brand, S> | StrictBorderEdgeDef<Brand, S> | null | undefined
	readonly borderStart?: StrictColor<Brand, S> | StrictBorderEdgeDef<Brand, S> | null | undefined
	readonly borderEnd?: StrictColor<Brand, S> | StrictBorderEdgeDef<Brand, S> | null | undefined

	readonly divideColor?: StrictColor<Brand, S> | null | undefined
	readonly divideInsetStart?: StrictSpace<Brand, S> | undefined
	readonly divideInsetEnd?: StrictSpace<Brand, S> | undefined

	readonly radius?: StrictRadius<Brand, S> | null | undefined
	readonly radiusTop?: StrictRadius<Brand, S> | null | undefined
	readonly radiusBottom?: StrictRadius<Brand, S> | null | undefined
	readonly radiusStart?: StrictRadius<Brand, S> | null | undefined
	readonly radiusEnd?: StrictRadius<Brand, S> | null | undefined
	readonly radiusTopStart?: StrictRadius<Brand, S> | null | undefined
	readonly radiusTopEnd?: StrictRadius<Brand, S> | null | undefined
	readonly radiusBottomStart?: StrictRadius<Brand, S> | null | undefined
	readonly radiusBottomEnd?: StrictRadius<Brand, S> | null | undefined
	readonly cornerShape?: CornerShapeValue | undefined

	readonly ring?: StrictRingDef<Brand, S> | null | undefined
	readonly focusRing?: ScaleRef<Brand, "focusRing", Sc["focusRing"]> | null | undefined
	readonly shadow?: BrandedTokenRef<Brand, "shadow", S["shadow"]> | null | undefined
	readonly opacity?: ScaleRef<Brand, "opacity", Sc["opacity"]> | undefined

	// Transforms
	readonly scale?: ScaleRef<Brand, "scale", Sc["scale"]> | null | undefined
	readonly translateX?: StrictMargin<Brand, S> | Percent | null | undefined
	readonly translateY?: StrictMargin<Brand, S> | Percent | null | undefined

	// Typography (text role + font family + weight tokens only — no raw fontSize/lineHeight/letterSpacing)
	readonly text?: BrandedTokenRef<Brand, "text", S["text"]> | undefined
	readonly font?: BrandedTokenRef<Brand, "font", "sans" | "mono"> | null | undefined
	readonly fontWeight?: BrandedTokenRef<Brand, "weight", S["weight"]> | null | undefined
	readonly italic?: boolean | undefined
	readonly uppercase?: boolean | null | undefined
	readonly textAlign?: TextAlignValue | undefined
	readonly textWrap?: TextWrapValue | undefined
	readonly whiteSpace?: WhiteSpaceValue | undefined
	readonly overflowWrap?: OverflowWrapValue | undefined
	readonly lineClamp?: number | null | undefined
	readonly truncate?: boolean | undefined
	readonly numeric?: boolean | null | undefined
	readonly selectable?: boolean | undefined

	// Input / Media / Cursor / Transitions / Motion
	readonly caretColor?: StrictColor<Brand, S> | null | undefined
	readonly placeholderColor?: StrictColor<Brand, S> | null | undefined
	readonly selectionBackground?: StrictColor<Brand, S> | null | undefined
	readonly selectionColor?: StrictColor<Brand, S> | null | undefined
	readonly objectFit?: ObjectFitValue | undefined
	readonly objectPosition?: string | undefined
	readonly cursor?: CursorValue | undefined
	readonly transition?:
		| BrandedTokenRef<Brand, "duration", S["duration"]>
		| StrictTransitionSpec<Brand, S>
		| null
		| undefined
	readonly motion?: StrictMotionBindings<Brand, S> | undefined

	// Explicitly forbidden raw/escape properties (blocks variable indirection bypassing excess-property checks)
	readonly fontSize?: never
	readonly lineHeight?: never
	readonly letterSpacing?: never
	readonly rotate?: never
	readonly host?: never
	readonly light?: never
	readonly dark?: never
}

export interface StrictInteractionBlocks<Brand extends string, S extends TokenSchema, Sc extends ScaleSchema> {
	readonly hover?: StrictStyleDeclarations<Brand, S, Sc> | undefined
	readonly focus?: StrictStyleDeclarations<Brand, S, Sc> | undefined
	readonly focusWithin?: StrictStyleDeclarations<Brand, S, Sc> | undefined
	readonly focusVisible?: StrictStyleDeclarations<Brand, S, Sc> | undefined
	readonly press?: StrictStyleDeclarations<Brand, S, Sc> | undefined
}

export interface StrictGroupReactionBlock<Brand extends string, S extends TokenSchema, Sc extends ScaleSchema> {
	readonly hover?: StrictStyleDeclarations<Brand, S, Sc> | undefined
	readonly press?: StrictStyleDeclarations<Brand, S, Sc> | undefined
	readonly focusWithin?: StrictStyleDeclarations<Brand, S, Sc> | undefined
	readonly selected?:
		| (StrictStyleDeclarations<Brand, S, Sc> & { readonly hover?: StrictStyleDeclarations<Brand, S, Sc> | undefined })
		| undefined
}

export type StrictSelectedBlock<Brand extends string, S extends TokenSchema, Sc extends ScaleSchema> =
	StrictStyleDeclarations<Brand, S, Sc> & StrictInteractionBlocks<Brand, S, Sc>

export interface StrictEnvScopedBlock<Brand extends string, S extends TokenSchema, Sc extends ScaleSchema>
	extends StrictStyleDeclarations<Brand, S, Sc>,
		StrictInteractionBlocks<Brand, S, Sc> {
	readonly groupHover?: StrictStyleDeclarations<Brand, S, Sc> | undefined
	readonly groupPress?: StrictStyleDeclarations<Brand, S, Sc> | undefined
	readonly groupFocusWithin?: StrictStyleDeclarations<Brand, S, Sc> | undefined
	readonly groupSelected?: StrictStyleDeclarations<Brand, S, Sc> | undefined
	readonly groups?: Readonly<Record<string, StrictGroupReactionBlock<Brand, S, Sc> | undefined>> | undefined
	readonly selected?: StrictSelectedBlock<Brand, S, Sc> | undefined
	readonly disabled?: StrictStyleDeclarations<Brand, S, Sc> | undefined
}

export type StrictReducedMotionBlock<Brand extends string, S extends TokenSchema, Sc extends ScaleSchema> =
	StrictStyleDeclarations<Brand, S, Sc> & StrictInteractionBlocks<Brand, S, Sc>

/** Strict style definition: no inline `light`/`dark` overrides (themes/tokens own color scheme) and no `host` escape hatch. */
export interface StrictStyleDef<Brand extends string, S extends TokenSchema, Sc extends ScaleSchema>
	extends StrictEnvScopedBlock<Brand, S, Sc> {
	readonly compact?: StrictEnvScopedBlock<Brand, S, Sc> | undefined
	readonly regular?: StrictEnvScopedBlock<Brand, S, Sc> | undefined
	readonly reducedMotion?: StrictReducedMotionBlock<Brand, S, Sc> | undefined
}

export type StrictLayoutDef<Brand extends string, S extends TokenSchema, Sc extends ScaleSchema> =
	StrictLayoutDeclarations<Brand, S, Sc> & {
		readonly compact?: StrictLayoutDeclarations<Brand, S, Sc> | undefined
		readonly regular?: StrictLayoutDeclarations<Brand, S, Sc> | undefined
	}

/** Runtime geometry from content or user input, valid only in dynamic width and height. */
export class MeasuredLength {
	readonly #value: number

	constructor(value: number) {
		if (!Number.isFinite(value) || value < 0) {
			throw new StyleContractError({ reason: "Measured length must be finite and non-negative" })
		}
		this.#value = value
		Object.freeze(this)
	}

	get value(): number {
		return this.#value
	}
}

interface StrictDynamicBaseDeclarations<Brand extends string, S extends TokenSchema, Sc extends ScaleSchema> {
	readonly width?: StrictSize<Brand, S, Sc> | MeasuredLength | undefined
	readonly height?: StrictSize<Brand, S, Sc> | MeasuredLength | undefined
	readonly minWidth?: StrictSize<Brand, S, Sc> | null | undefined
	readonly maxWidth?: StrictMaxSize<Brand, S, Sc> | null | undefined
	readonly minHeight?: StrictSize<Brand, S, Sc> | null | undefined
	readonly maxHeight?: StrictMaxSize<Brand, S, Sc> | null | undefined
	readonly aspectRatio?: number | null | undefined
	readonly grow?: boolean | number | undefined
	readonly shrink?: boolean | number | undefined
	readonly translateX?: StrictMargin<Brand, S> | Percent | number | null | undefined
	readonly translateY?: StrictMargin<Brand, S> | Percent | number | null | undefined
	readonly rotate?: number | null | undefined
	readonly scale?: number | ScaleRef<Brand, "scale", Sc["scale"]> | null | undefined
	readonly opacity?: number | ScaleRef<Brand, "opacity", Sc["opacity"]> | undefined
	readonly zIndex?: ScaleRef<Brand, "zIndex", Sc["zIndex"]> | null | undefined
	readonly hidden?: boolean | undefined
	readonly pointerEvents?: "auto" | "none" | undefined
}

type DynamicForbiddenKey = Exclude<keyof StyleDef, keyof StrictDynamicBaseDeclarations<any, any, any>>

/**
 * Geometry-only runtime declarations for `ds.dynamic(...)`:
 * permits percentage sizing, transforms, and visibility — never raw colors, padding, radii, or fontSize.
 * Disallowed keys from `StyleDef` are explicitly `?: never` to block variable indirection.
 */
export type StrictDynamicDeclarations<Brand extends string, S extends TokenSchema, Sc extends ScaleSchema> =
	StrictDynamicBaseDeclarations<Brand, S, Sc> & ForbiddenKeys<DynamicForbiddenKey>

// ---------------------------------------------------------------------------
// Strict Variants, Dynamic, and Stylesheet Types
// ---------------------------------------------------------------------------

export type StrictStyleEntryInput<Brand extends string, S extends TokenSchema, Sc extends ScaleSchema> =
	| StrictStyleDef<Brand, S, Sc>
	| BrandedStyle<Brand>

export type StrictVariantMap<Brand extends string, S extends TokenSchema, Sc extends ScaleSchema> = Readonly<
	Record<string, Readonly<Record<string | number, StrictStyleEntryInput<Brand, S, Sc>>>>
>

type VariantOptionKey<T> = keyof T extends infer K
	? K extends string | number
		? `${K}` extends "true" | "false"
			? boolean
			: K | `${K}`
		: never
	: never

export type StrictVariantSelection<V extends Readonly<Record<string, Readonly<Record<string | number, unknown>>>>> = {
	readonly [K in keyof V]?: VariantOptionKey<V[K]> | undefined
}

export type StrictCompoundCondition<V extends Readonly<Record<string, Readonly<Record<string | number, unknown>>>>> = {
	readonly [K in keyof V]?: VariantOptionKey<V[K]> | readonly VariantOptionKey<V[K]>[] | undefined
}

export interface StrictCompoundVariant<
	Brand extends string,
	S extends TokenSchema,
	Sc extends ScaleSchema,
	V extends StrictVariantMap<Brand, S, Sc>,
> {
	readonly when: StrictCompoundCondition<V>
	readonly style: StrictStyleEntryInput<Brand, S, Sc>
}

export interface StrictVariantsDef<
	Brand extends string,
	S extends TokenSchema,
	Sc extends ScaleSchema,
	V extends StrictVariantMap<Brand, S, Sc>,
> {
	readonly base?: StrictStyleEntryInput<Brand, S, Sc> | undefined
	readonly variants: V
	readonly defaultVariants?: StrictVariantSelection<NoInfer<V>> | undefined
	readonly compoundVariants?: readonly StrictCompoundVariant<Brand, S, Sc, NoInfer<V>>[] | undefined
}

export interface BrandedVariantStyle<
	Brand extends string = string,
	V extends Readonly<Record<string, Readonly<Record<string | number, unknown>>>> = Readonly<
		Record<string, Readonly<Record<string | number, unknown>>>
	>,
> {
	(selection?: StrictVariantSelection<V>): BrandedStyle<Brand>
	readonly $variants: true
	readonly "~system": Brand
	readonly base: BrandedStyle<Brand>
	readonly defaultVariants: StrictVariantSelection<V>
	readonly allStyles: () => readonly BrandedStyle<Brand>[]
}

export interface BrandedDynamicStyle<
	Brand extends string = string,
	Args extends readonly unknown[] = readonly unknown[],
> {
	(...args: Args): BrandedStyle<Brand>
	readonly $dynamic: true
	readonly "~system": Brand
}

export type StrictStyleSheetEntry<Brand extends string, S extends TokenSchema, Sc extends ScaleSchema> =
	| StrictStyleDef<Brand, S, Sc>
	| BrandedStyle<Brand>
	| BrandedVariantStyle<Brand, any>
	| BrandedDynamicStyle<Brand, any>

export type StrictStyleSheetInput<Brand extends string, S extends TokenSchema, Sc extends ScaleSchema> = Readonly<
	Record<string, StrictStyleSheetEntry<Brand, S, Sc>>
>

export type CompiledBrandedStyleSheet<
	Brand extends string,
	M extends Readonly<Record<string, unknown>>,
> = {
	readonly [K in keyof M]: M[K] extends BrandedVariantStyle<Brand, infer V>
		? BrandedVariantStyle<Brand, V>
		: M[K] extends BrandedDynamicStyle<Brand, infer A>
			? BrandedDynamicStyle<Brand, A>
			: M[K] extends LayoutStyle<Brand>
				? LayoutStyle<Brand>
				: BrandedStyle<Brand>
}

// ---------------------------------------------------------------------------
// DesignSystem Config & Handle
// ---------------------------------------------------------------------------

export interface DesignSystemConfig<
	Brand extends string,
	S extends TokenSchema,
	ScIn extends DesignSystemScalesInput<S> | undefined = undefined,
> {
	/** Nominal system name (e.g. `"acme"`). Prevents mixing tokens/styles across design systems. */
	readonly name: Brand extends "" ? never : Brand
	/** Named scales (`size`, `opacity`, `scale`, `zIndex`, `focusRing`) replacing magic numbers. */
	readonly scales?: ScIn | undefined
}

export interface DesignSystem<
	Brand extends string = string,
	S extends TokenSchema = TokenSchema,
	Sc extends ScaleSchema = ScaleSchema,
> {
	readonly $designSystem: true
	readonly name: Brand
	readonly id: string
	readonly tokens: BrandedTokenSystem<Brand, S>
	readonly rawTokens: TokenSystem<S>
	readonly size: ScaleRefMap<Brand, "size", Sc["size"]>
	readonly opacity: ScaleRefMap<Brand, "opacity", Sc["opacity"]>
	readonly scale: ScaleRefMap<Brand, "scale", Sc["scale"]>
	readonly zIndex: ScaleRefMap<Brand, "zIndex", Sc["zIndex"]>
	readonly focusRing: ScaleRefMap<Brand, "focusRing", Sc["focusRing"]>

	readonly neg: <K extends S["space"]>(token: BrandedTokenRef<Brand, "space", K>) => BrandedNegLength<Brand, K>
	readonly linearGradient: (
		angle: number,
		...stops: readonly (StrictColor<Brand, S> | readonly [StrictColor<Brand, S>, number])[]
	) => BrandedLinearGradient<Brand>

	readonly style: (def: StrictStyleDef<Brand, S, Sc>) => BrandedStyle<Brand>
	readonly layout: (def: StrictLayoutDef<Brand, S, Sc>) => LayoutStyle<Brand>
	readonly variants: <const V extends StrictVariantMap<Brand, S, Sc>>(
		def: StrictVariantsDef<Brand, S, Sc, V>,
	) => BrandedVariantStyle<Brand, V>
	readonly dynamic: {
		<Args extends readonly unknown[]>(
			fn: (...args: Args) => StrictDynamicDeclarations<Brand, S, Sc>,
		): BrandedDynamicStyle<Brand, Args>
		<Args extends readonly unknown[]>(
			base: StrictStyleEntryInput<Brand, S, Sc>,
			fn: (...args: Args) => StrictDynamicDeclarations<Brand, S, Sc>,
		): BrandedDynamicStyle<Brand, Args>
	}
	readonly createStyles: <const M extends StrictStyleSheetInput<Brand, S, Sc>>(
		sheet: M,
	) => CompiledBrandedStyleSheet<Brand, M>
	readonly composeStyles: (...inputs: readonly BrandedStyleInput<Brand>[]) => BrandedStyle<Brand>
	readonly composeLayout: (...inputs: readonly LayoutStyleInput<Brand>[]) => LayoutStyle<Brand>
	readonly createTheme: <const Name extends string = string>(
		overrides: ThemeOverridesInput<S, Name>,
	) => BrandedTheme<Brand, S>
	readonly extendTheme: <const Name extends string = string>(
		base: BrandedTheme<Brand, S>,
		overrides: ThemeOverridesInput<S, Name>,
	) => BrandedTheme<Brand, S>

	readonly isStyle: (value: unknown) => value is BrandedStyle<Brand>
	readonly isLayoutStyle: (value: unknown) => value is LayoutStyle<Brand>
	readonly isTheme: (value: unknown) => value is BrandedTheme<Brand, S>
	readonly validateStyle: (value: unknown, path?: string) => readonly StyleIssue[]
	readonly assertStyle: (value: unknown, path?: string) => void
	readonly validateTheme: (value: unknown, path?: string) => readonly StyleIssue[]
	readonly assertTheme: (value: unknown, path?: string) => void
}

/** Structural runtime contract accepted by hosts (e.g. `WebHost.layer({ designSystem })`). */
export interface AnyDesignSystem {
	readonly $designSystem: true
	readonly name: string
	readonly id: string
	readonly isStyle: (value: unknown) => boolean
	readonly isLayoutStyle: (value: unknown) => boolean
	readonly isTheme: (value: unknown) => boolean
	readonly validateStyle: (value: unknown, path?: string) => readonly StyleIssue[]
	readonly assertStyle: (value: unknown, path?: string) => void
	readonly validateTheme: (value: unknown, path?: string) => readonly StyleIssue[]
	readonly assertTheme: (value: unknown, path?: string) => void
}
