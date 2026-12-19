/**
 * Tessera Styling Language — Core IR Schema (`docs/style-language.md`).
 *
 * Pure, product-agnostic, CSS-independent styling types that compile cleanly to CSS (Web),
 * SwiftUI (iOS / macOS), and Rune (Bark's Rust/Metal GPU renderer) — plus any future native/GPU host.
 */

// ---------------------------------------------------------------------------
// Feature inventory
// ---------------------------------------------------------------------------

export const recipeFeatures = [
	"token and exact-point declarations (Declarations -> CanonicalDeclarations)",
	"colour literals, semantic refs, host dynamic channels, oklab/srgb mix, alpha, inline themed pairs",
	"structured multi-layer shadows, linear gradients, rings, focus rings, and translucent overlays",
	"named parts, slots, direct children, structural overlay/underlay layers, and native control pseudo parts",
	"closed options, boolean flags, and compounds",
	"view/data states, interaction states (hover, pressed, focus, focusVisible, focusWithin, groupHover), inert suppression",
	"a part's own states (partStates) on it and parts inside it",
	"cascading Surfaces (token remappings with transitive re-evaluation + extend/replace recipe overrides)",
	"uniform targets: built-in primitives, app UI.extensions, and named semantic roles",
	"the size class (compact, regular)",
	"motion uses: a named motion per trigger on a part or modal backdrop",
	"typed per-host capability escape hatch (host.web / host.swift / host.rune / custom)",
] as const

export const rendererFeatures = [
	"pseudo-element hit areas (44pt targets on a coarse pointer)",
	"forced-colors rules",
	"selectors into children it does not own, subgrid, arbitrary ancestor combinators",
	"container queries and platform-specific viewport geometry",
	"when a motion plays (data-motion), staggers between siblings, keeping a panel until its exit ends",
] as const

// ---------------------------------------------------------------------------
// States & Size Classes
// ---------------------------------------------------------------------------

/** Boolean states a view or host sets (`data-<state>` on the web). */
export const dataStates = [
	"selected",
	"emphasized",
	"disabled",
	"loading",
	"destructive",
	"linked",
	"checked",
	"current",
	"open",
	"invalid",
] as const
export type DataState = (typeof dataStates)[number]

/** Interaction states derived by the host from pointer/keyboard input; views never set them. */
export const interactionStates = [
	"hover",
	"pressed",
	"focus",
	"focusVisible",
	"focusWithin",
	"groupHover",
] as const
export type InteractionState = (typeof interactionStates)[number]

export type State = DataState | InteractionState

export const sizeClasses = ["compact", "regular"] as const
export type SizeClass = (typeof sizeClasses)[number]

export type ColorScheme = "light" | "dark"

// ---------------------------------------------------------------------------
// Color Algebra & Tokens
// ---------------------------------------------------------------------------

export type MixSpace = "oklab" | "srgb"

/**
 * A colour expression: static literal, semantic token ref, host dynamic colour channel,
 * oklab/srgb mix (`percent` 0..100 weight of first arg), or alpha (`0..1`).
 */
export type ColorExpr<Ref extends string = string, Host extends string = never> =
	| { readonly literal: string }
	| { readonly ref: Ref }
	| { readonly host: Host }
	| {
			readonly mix: readonly [ColorExpr<Ref, Host>, number, ColorExpr<Ref, Host>]
			readonly space?: MixSpace
	  }
	| { readonly alpha: readonly [ColorExpr<Ref, Host>, number] }

/** Token definitions may additionally reference `palette.<step>`; recipes never do. */
export type TokenColorExpr<
	Color extends string = string,
	Palette extends string = string,
	Host extends string = never,
> = ColorExpr<Color | `palette.${Palette}`, Host>

export interface ThemedColor<Ref extends string = string, Host extends string = never> {
	readonly light: ColorExpr<Ref, Host>
	readonly dark: ColorExpr<Ref, Host>
}

/**
 * A colour value accepted in declarations, inline shadows, gradients, and rings.
 * Accepts a semantic colour token name, `"transparent"`, an inline `ColorExpr`, or an inline `ThemedColor`.
 */
export type ColorValue<C extends string = string, H extends string = never> =
	| C
	| "transparent"
	| ColorExpr<C, H>
	| ThemedColor<C, H>

/**
 * A runtime-bound host colour channel (e.g. Rune's root palette table `"ink-text"`, `"bar-text"`,
 * `"surface"`, or CSS `--bark-ink-text`). Preserved symbolically in `colorMode: "symbolic"` so
 * dynamic theme drags update one root table in O(1).
 */
export interface HostColorSpec {
	readonly fallback: ThemedColor<never, never>
	readonly cssVar?: string
}

/** A host-managed colour scheme channel (e.g. Bark's `"bar-scheme"` over a webpage). */
export interface HostSchemeSpec {
	readonly fallback: ColorScheme
	readonly cssVar?: string
}

/** One size class's metrics for a text role, in px (pt on Apple / Rune). */
export interface TypeMetrics {
	readonly size: number
	readonly lineHeight: number
	readonly tracking?: number
}

export interface TypeRole {
	readonly compact: TypeMetrics
	readonly regular: TypeMetrics
	readonly font?: "sans" | "mono" | string
	readonly weight?: string | number
	readonly uppercase?: boolean
	readonly numeric?: boolean
}

export interface FontTokens {
	readonly sans: string
	readonly mono: string
	readonly sansFeatures?: string
	readonly monoFeatures?: string
	readonly weight: Readonly<Record<string, number>>
}

/** One structured shadow layer, referencing a token/host colour or literal. */
export interface ShadowLayer<Ref extends string = string, Host extends string = never> {
	readonly x: number
	readonly y: number
	readonly blur: number
	readonly spread?: number
	readonly color: ColorValue<Ref, Host>
	readonly inset?: boolean
}

/**
 * Structured multi-layer shadow per colour scheme.
 * Legacy CSS shadow strings (`{ light: string; dark: string }`) are also accepted for backward
 * compatibility and parsed lazily by backends when encountered.
 */
export type ShadowToken<Ref extends string = string, Host extends string = never> =
	| {
			readonly light: ReadonlyArray<ShadowLayer<Ref, Host>>
			readonly dark: ReadonlyArray<ShadowLayer<Ref, Host>>
	  }
	| {
			readonly light: string
			readonly dark: string
	  }

/** Legacy alias preserved for backward compatibility. */
export type Shadow = ShadowToken<string, string>

// ---------------------------------------------------------------------------
// Motion
// ---------------------------------------------------------------------------

/** A length a pose moves by: px, or a fraction of the element's own size (`"70%"`). */
export type Offset = number | `${number}%`

/** What a keyframe sets; a field it leaves out is at rest (opacity 1, no offset, scale 1). */
export interface Pose {
	readonly opacity?: number
	readonly x?: Offset
	readonly y?: Offset
	readonly scale?: number
}

/** A pose at a point of the motion (0 to 1), with the curve to the next keyframe if it has its own. */
export interface Keyframe {
	readonly at: number
	readonly pose: Pose
	readonly easing?: string
}

export interface Motion {
	readonly keyframes: string
	readonly duration: string
	readonly easing: string
	readonly delay?: string
	readonly repeat?: "forever"
}

export const motionTriggers = ["enter", "exit", "countUp", "countDown", "pop", "loop"] as const
export type MotionTrigger = (typeof motionTriggers)[number]

/** One motion a primitive plays: on its root or a part, or on a modal panel's `::backdrop`. */
export interface MotionUse<Part extends string = string, T extends TokenNames = TokenNames> {
	readonly motion: T["motion"]
	readonly part?: Part
	readonly backdrop?: true
	readonly regular?: T["motion"]
	readonly when?: Readonly<Record<string, string | undefined>>
	readonly stagger?: number
	readonly staggerAhead?: true
}

// ---------------------------------------------------------------------------
// Tokens & TokenNames
// ---------------------------------------------------------------------------

/** A semantic surface with an ordinary themed paint for hosts without glass. */
export interface MaterialToken<C extends string = string, H extends string = string> {
	readonly kind: "glass"
	readonly variant: "regular" | "clear"
	readonly fallback: ColorValue<C, H>
}

export interface Tokens {
	readonly palette: Readonly<Record<string, string>>
	readonly hostColor?: Readonly<Record<string, HostColorSpec>>
	readonly hostScheme?: Readonly<Record<string, HostSchemeSpec>>
	readonly color: Readonly<Record<string, ThemedColor<string, string>>>
	readonly font: FontTokens
	readonly text: Readonly<Record<string, TypeRole>>
	readonly space: Readonly<Record<string, number>>
	readonly radius: Readonly<Record<string, number>>
	readonly duration: Readonly<Record<string, number>>
	readonly easing: Readonly<Record<string, readonly [number, number, number, number]>>
	readonly material?: Readonly<Record<string, MaterialToken>>
	readonly shadow: Readonly<Record<string, ShadowToken<string, string>>>
	readonly keyframes: Readonly<Record<string, ReadonlyArray<Keyframe>>>
	readonly motion: Readonly<Record<string, Motion>>
	readonly reducedMotion: "instant"
	/** Responsive breakpoint in px for `regular` size class (default: 768 = 48rem). */
	readonly regularBreakpoint?: number
	/** Web host CSS prefix mappings for runtime palette overrides (e.g. Hazel brand/ink presets). */
	readonly hostPalette?: ReadonlyArray<{ readonly prefix: string; readonly cssPrefix: string }>
}

export interface TokenNames {
	readonly color: string
	readonly hostColor?: string
	readonly hostScheme?: string
	readonly text?: string
	readonly weight?: string
	readonly space: string
	readonly radius: string
	readonly material?: string
	readonly shadow: string
	readonly duration: string
	readonly easing: string
	readonly motion: string
}

type HostColorOf<T extends TokenNames> = Exclude<T["hostColor"], undefined>
type TextStepOf<T extends TokenNames> = [Exclude<T["text"], undefined>] extends [never]
	? string
	: Exclude<T["text"], undefined>
type WeightNameOf<T extends TokenNames> = [Exclude<T["weight"], undefined>] extends [never]
	? "regular" | "strong" | "semibold" | "bold"
	: Exclude<T["weight"], undefined>

// ---------------------------------------------------------------------------
// Typed Host Escape Hatch
// ---------------------------------------------------------------------------

export interface SwiftHostDeclarations {
	readonly material?: "ultraThin" | "thin" | "regular" | "thick" | "chrome" | null
	readonly hoverEffect?: "automatic" | "highlight" | "lift" | null
	readonly focusEffectDisabled?: boolean | null
}

export interface HostDeclarations {
	readonly web?: Readonly<Record<string, string | number | null>>
	readonly swift?: SwiftHostDeclarations
	readonly rune?: Readonly<Record<string, string | number | boolean | null>>
}

// ---------------------------------------------------------------------------
// Disciplined Declaration Value Types
// ---------------------------------------------------------------------------

/** True if `Space` contains numeric-looking string keys like `"4"` (e.g. Hazel's Tailwind steps). */
type HasNumericSpaceKey<Space extends string> = [Extract<Space, `${number}`>] extends [never] ? false : true

/**
 * A length value:
 * - space token key (`Space`)
 * - `{ px: number }` (explicit points/px)
 * - `{ step: Space; lessBorder: true }` (step minus 1px border)
 * - `{ step: Space; offset?: number; negate?: boolean }`
 * - bare `number` ONLY when `Space` has no numeric-looking keys (prevents `"4"` vs `4` footguns in Hazel
 *   while letting semantic/off-grid systems like Bark write `padding: 9` cleanly).
 */
export type Length<Space extends string = string> =
	| Space
	| { readonly px: number }
	| { readonly step: Space; readonly lessBorder: true }
	| { readonly step: Space; readonly offset?: number; readonly negate?: boolean }
	| (HasNumericSpaceKey<Space> extends true ? never : number)

export type SizeLength<Space extends string = string> =
	| Length<Space>
	| { readonly pct: number }
	| "full"
	| "auto"

export type MaxSizeLength<Space extends string = string> =
	| Length<Space>
	| { readonly pct: number }
	| "full"
	| "none"

export type TransformOffset<Space extends string = string> = Length<Space> | { readonly pct: number }

export type RadiusValue<Radius extends string = string> = Radius | { readonly px: number }

export interface GradientStop<C extends string = string, H extends string = never> {
	readonly color: ColorValue<C, H>
	readonly at: number // 0..1
}

export interface LinearGradient<C extends string = string, H extends string = never> {
	/** CSS degrees: 0 = to top, 90 = to right, 180 = to bottom. */
	readonly angle: number
	readonly stops: ReadonlyArray<GradientStop<C, H>>
}

export interface FocusRing<C extends string = string, H extends string = never> {
	readonly color: ColorValue<C, H>
	readonly width?: number
	readonly offset?: number
}

export interface RingStyle<C extends string = string, H extends string = never> {
	readonly color: ColorValue<C, H>
	readonly width?: number
	readonly inset?: boolean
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

/** Declarative placement for structural `layer: "overlay" | "underlay"` parts. */
export type OverlayPin<Space extends string = string> =
	| {
			readonly at: "fill"
			readonly inset?: Length<Space>
			readonly top?: Length<Space>
			readonly bottom?: Length<Space>
			readonly start?: Length<Space>
			readonly end?: Length<Space>
	  }
	| {
			readonly at: OverlayAnchor
			readonly offsetX?: Length<Space>
			readonly offsetY?: Length<Space>
	  }

export type GridColumnSpec<Space extends string = string> =
	| number
	| "equal"
	| { readonly minWidth: Length<Space>; readonly fit?: "fill" | "fit" }

export type BorderStyleValue = "solid" | "dashed" | { readonly dash: readonly [number, number] }

export type CursorValue =
	| "default"
	| "pointer"
	| "text"
	| "grab"
	| "grabbing"
	| "not-allowed"
	| "ew-resize"
	| "ns-resize"

// ---------------------------------------------------------------------------
// Declarations (Author-facing with ergonomic sugar) & CanonicalDeclarations
// ---------------------------------------------------------------------------

/** Author-facing declarations. Normalized to `CanonicalDeclarations` before compilation/resolution. */
export interface Declarations<
	T extends TokenNames = TokenNames,
	Host extends HostDeclarations = HostDeclarations,
> {
	// --- Layout ---
	readonly layout?: "row" | "column" | "inline-row" | "grid" | "contents"
	readonly columns?: GridColumnSpec<T["space"]> | null
	readonly wrap?: boolean
	readonly align?: "start" | "center" | "end" | "stretch" | "baseline"
	readonly alignSelf?: "start" | "center" | "end" | "stretch" | null
	readonly justify?: "start" | "center" | "end" | "between"
	readonly gap?: Length<T["space"]>
	readonly columnGap?: Length<T["space"]>
	readonly rowGap?: Length<T["space"]>
	readonly grow?: boolean
	readonly shrink?: boolean
	readonly hidden?: boolean

	// --- Container Dividers (between participating children of a linear container) ---
	readonly divideColor?: ColorValue<T["color"], HostColorOf<T>> | "none" | null
	readonly divideInset?: Length<T["space"]> | null
	readonly divideInsetStart?: Length<T["space"]> | null
	readonly divideInsetEnd?: Length<T["space"]> | null

	// --- Sizing ---
	/** Sugar for `width: "full"`. */
	readonly fill?: boolean
	/** Sugar for `height: "full"`. */
	readonly fillHeight?: boolean
	/** Sugar for equal `width` and `height`. */
	readonly size?: SizeLength<T["space"]> | null
	readonly width?: SizeLength<T["space"]> | null
	readonly height?: SizeLength<T["space"]> | null
	readonly minWidth?: SizeLength<T["space"]> | null
	readonly maxWidth?: MaxSizeLength<T["space"]> | null
	readonly minHeight?: SizeLength<T["space"]> | null
	readonly maxHeight?: MaxSizeLength<T["space"]> | null
	readonly aspectRatio?: number | null

	// --- Spacing (4-edge logical) ---
	readonly padding?: Length<T["space"]>
	readonly paddingX?: Length<T["space"]>
	readonly paddingY?: Length<T["space"]>
	readonly paddingTop?: Length<T["space"]>
	readonly paddingBottom?: Length<T["space"]>
	readonly paddingStart?: Length<T["space"]>
	readonly paddingEnd?: Length<T["space"]>
	readonly margin?: Length<T["space"]>
	readonly marginX?: Length<T["space"]>
	readonly marginY?: Length<T["space"]>
	readonly marginTop?: Length<T["space"]>
	readonly marginBottom?: Length<T["space"]>
	readonly marginStart?: Length<T["space"]>
	readonly marginEnd?: Length<T["space"]>
	/** Negative inline margin sugar (`-marginStart`/`-marginEnd`). */
	readonly bleedX?: Length<T["space"]>

	// --- Overflow, Scroll & Structural Overlay Placement ---
	readonly overflow?: "visible" | "clip" | "scrollX" | "scrollY" | "scroll"
	readonly scrollPadding?: Length<T["space"]> | null
	readonly scrollbar?: "auto" | "hidden"
	/** Declarative placement for structural `layer: "overlay" | "underlay"` parts. */
	readonly pin?: OverlayPin<T["space"]> | null
	readonly zIndex?: number | null
	readonly pointerEvents?: "auto" | "none"

	// --- Surface, Fill, Borders, Rules, Radii, Elevation ---
	/** Replaces the solid fill. Clear with null to reveal the cascaded background. */
	readonly material?: Exclude<T["material"], undefined> | null
	readonly background?: ColorValue<T["color"], HostColorOf<T>> | null
	/** Translucent wash composited over `background` (e.g. subtle hover/press tint). */
	readonly backgroundOverlay?: ColorValue<T["color"], HostColorOf<T>> | "none" | null
	readonly backgroundGradient?: LinearGradient<T["color"], HostColorOf<T>> | "none" | null
	readonly color?: ColorValue<T["color"], HostColorOf<T>> | null
	readonly borderColor?: ColorValue<T["color"], HostColorOf<T>> | null
	readonly borderWidth?: "none" | "hairline" | "thick" | number
	readonly borderStyle?: BorderStyleValue
	/** Edge hairlines (`divider` is sugar for `ruleBottom`; `dividerTop`/`dividerStart` for `ruleTop`/`ruleStart`). */
	readonly divider?: ColorValue<T["color"], HostColorOf<T>> | "none" | null
	readonly dividerTop?: ColorValue<T["color"], HostColorOf<T>> | "none" | null
	readonly dividerStart?: ColorValue<T["color"], HostColorOf<T>> | "none" | null
	readonly ruleBottom?: ColorValue<T["color"], HostColorOf<T>> | "none" | null
	readonly ruleTop?: ColorValue<T["color"], HostColorOf<T>> | "none" | null
	readonly ruleStart?: ColorValue<T["color"], HostColorOf<T>> | "none" | null
	readonly radius?: RadiusValue<T["radius"]>
	readonly radiusTop?: RadiusValue<T["radius"]>
	readonly radiusBottom?: RadiusValue<T["radius"]>
	readonly radiusCorners?: readonly [
		RadiusValue<T["radius"]>,
		RadiusValue<T["radius"]>,
		RadiusValue<T["radius"]>,
		RadiusValue<T["radius"]>,
	]
	readonly radiusTopStart?: RadiusValue<T["radius"]>
	readonly radiusTopEnd?: RadiusValue<T["radius"]>
	readonly radiusBottomEnd?: RadiusValue<T["radius"]>
	readonly radiusBottomStart?: RadiusValue<T["radius"]>
	readonly cornerShape?: "round" | "continuous"
	/** Inset or outset hairline ring; composes cleanly with `shadow`. */
	readonly ring?:
		| ColorValue<T["color"], HostColorOf<T>>
		| RingStyle<T["color"], HostColorOf<T>>
		| "none"
		| null
	/** Keyboard focus ring (declared inside `states.focusVisible` / `states.focusWithin`). */
	readonly focusRing?: FocusRing<T["color"], HostColorOf<T>> | "none" | null
	readonly shadow?: T["shadow"] | ReadonlyArray<ShadowLayer<T["color"], HostColorOf<T>>> | "none" | null
	readonly opacity?: number

	// --- Transforms ---
	readonly scale?: number | null
	readonly rotate?: number | null
	readonly translateX?: TransformOffset<T["space"]> | null
	readonly translateY?: TransformOffset<T["space"]> | null

	// --- Typography ---
	readonly text?: TextStepOf<T>
	readonly font?: "sans" | "mono" | string
	readonly fontSize?: number | null
	readonly leading?: Length<T["space"]> | { readonly multiple: number } | null
	readonly tracking?: "wider" | number | null
	readonly strong?: boolean
	readonly weight?: WeightNameOf<T> | number | null
	readonly italic?: boolean
	readonly uppercase?: boolean
	readonly mono?: boolean
	readonly textAlign?: "start" | "center" | "end"
	readonly textWrap?: "wrap" | "balance" | "pretty"
	readonly whitespace?: "normal" | "nowrap" | "pre" | "pre-wrap" | "pre-line"
	readonly overflowWrap?: "normal" | "anywhere"
	readonly lineClamp?: number | null
	readonly truncate?: boolean
	readonly nowrap?: boolean
	readonly numeric?: boolean
	readonly selectable?: boolean
	/** Web-only faux-medium hairline text stroke; ignored on SwiftUI and Rune. */
	readonly stroke?: boolean

	// --- Text Input Chrome ---
	readonly caretColor?: ColorValue<T["color"], HostColorOf<T>> | null
	readonly placeholderColor?: ColorValue<T["color"], HostColorOf<T>> | null
	readonly selectionBackground?: ColorValue<T["color"], HostColorOf<T>> | null
	readonly selectionColor?: ColorValue<T["color"], HostColorOf<T>> | null

	// --- Media & Pointer ---
	readonly objectFit?: "cover" | "contain" | "fill"
	readonly objectPosition?: "center" | "top" | "bottom"
	readonly cursor?: CursorValue

	// --- Transitions ---
	readonly transition?: T["duration"] | "none" | null
	readonly transitionEase?: T["easing"] | null

	// --- Typed Host Escape Hatch ---
	readonly host?: Host
}

/**
 * Canonical normalized length (no bare numbers; `lessBorder: true` normalized to `offset: -1`).
 */
export type CanonicalLength =
	| { readonly kind: "step"; readonly step: string; readonly offset?: number; readonly negate?: boolean }
	| { readonly kind: "px"; readonly px: number }

export type CanonicalSizeLength =
	| CanonicalLength
	| { readonly kind: "pct"; readonly pct: number }
	| { readonly kind: "full" }
	| { readonly kind: "auto" }

export type CanonicalMaxSizeLength =
	| CanonicalLength
	| { readonly kind: "pct"; readonly pct: number }
	| { readonly kind: "full" }
	| { readonly kind: "none" }

export type CanonicalRadius =
	| { readonly kind: "token"; readonly token: string }
	| { readonly kind: "px"; readonly px: number }

export type CanonicalTransformOffset = CanonicalLength | { readonly kind: "pct"; readonly pct: number }

export type CanonicalOverlayPin =
	| {
			readonly at: "fill"
			readonly top?: CanonicalLength
			readonly bottom?: CanonicalLength
			readonly start?: CanonicalLength
			readonly end?: CanonicalLength
	  }
	| {
			readonly at: OverlayAnchor
			readonly offsetX?: CanonicalLength
			readonly offsetY?: CanonicalLength
	  }

export type CanonicalGridColumns =
	| { readonly kind: "fixed"; readonly count: number }
	| { readonly kind: "equal" }
	| { readonly kind: "adaptive"; readonly minWidth: CanonicalLength; readonly fit: "fill" | "fit" }

/**
 * Canonical longhand declarations produced by `normalizeDeclarations`:
 * every shorthand/alias is expanded into one unambiguous field so CSS, SwiftUI, and Rune
 * share identical cross-layer override semantics. `null` represents an explicit clear.
 */
export interface CanonicalDeclarations {
	readonly layout?: "row" | "column" | "inline-row" | "grid" | "contents"
	readonly columns?: CanonicalGridColumns | null
	readonly wrap?: boolean
	readonly align?: "start" | "center" | "end" | "stretch" | "baseline"
	readonly alignSelf?: "start" | "center" | "end" | "stretch" | null
	readonly justify?: "start" | "center" | "end" | "between"
	readonly columnGap?: CanonicalLength
	readonly rowGap?: CanonicalLength
	readonly grow?: boolean
	readonly shrink?: boolean
	readonly hidden?: boolean

	readonly divideColor?: ColorValue<string, string> | null
	readonly divideInsetStart?: CanonicalLength | null
	readonly divideInsetEnd?: CanonicalLength | null

	readonly width?: CanonicalSizeLength | null
	readonly height?: CanonicalSizeLength | null
	readonly minWidth?: CanonicalSizeLength | null
	readonly maxWidth?: CanonicalMaxSizeLength | null
	readonly minHeight?: CanonicalSizeLength | null
	readonly maxHeight?: CanonicalMaxSizeLength | null
	readonly aspectRatio?: number | null

	readonly paddingTop?: CanonicalLength
	readonly paddingBottom?: CanonicalLength
	readonly paddingStart?: CanonicalLength
	readonly paddingEnd?: CanonicalLength
	readonly marginTop?: CanonicalLength
	readonly marginBottom?: CanonicalLength
	readonly marginStart?: CanonicalLength
	readonly marginEnd?: CanonicalLength

	readonly overflow?: "visible" | "clip" | "scrollX" | "scrollY" | "scroll"
	readonly scrollPadding?: CanonicalLength | null
	readonly scrollbar?: "auto" | "hidden"
	readonly pin?: CanonicalOverlayPin | null
	readonly zIndex?: number | null
	readonly pointerEvents?: "auto" | "none"

	readonly material?: string | null
	readonly background?: ColorValue<string, string> | null
	readonly backgroundOverlay?: ColorValue<string, string> | null
	readonly backgroundGradient?: LinearGradient<string, string> | null
	readonly color?: ColorValue<string, string> | null
	readonly borderColor?: ColorValue<string, string> | null
	readonly borderWidth?: number // 0 = none, 1 = hairline, 2 = thick, or exact px
	readonly borderStyle?: BorderStyleValue
	readonly ruleBottom?: ColorValue<string, string> | null
	readonly ruleTop?: ColorValue<string, string> | null
	readonly ruleStart?: ColorValue<string, string> | null
	readonly radiusTopStart?: CanonicalRadius
	readonly radiusTopEnd?: CanonicalRadius
	readonly radiusBottomEnd?: CanonicalRadius
	readonly radiusBottomStart?: CanonicalRadius
	readonly cornerShape?: "round" | "continuous"
	readonly ring?: RingStyle<string, string> | null
	readonly focusRing?: FocusRing<string, string> | null
	readonly shadow?: string | ReadonlyArray<ShadowLayer<string, string>> | null
	readonly opacity?: number

	readonly scale?: number | null
	readonly rotate?: number | null
	readonly translateX?: CanonicalTransformOffset | null
	readonly translateY?: CanonicalTransformOffset | null

	readonly text?: string
	readonly font?: string
	readonly fontSize?: number | null
	readonly leading?: CanonicalLength | { readonly kind: "multiple"; readonly multiple: number } | null
	readonly tracking?: "wider" | number | null
	readonly weight?: string | number | null
	readonly italic?: boolean
	readonly uppercase?: boolean
	readonly textAlign?: "start" | "center" | "end"
	readonly textWrap?: "wrap" | "balance" | "pretty"
	readonly whitespace?: "normal" | "nowrap" | "pre" | "pre-wrap" | "pre-line"
	readonly overflowWrap?: "normal" | "anywhere"
	readonly lineClamp?: number | null
	readonly numeric?: boolean
	readonly selectable?: boolean
	readonly stroke?: boolean

	readonly caretColor?: ColorValue<string, string> | null
	readonly placeholderColor?: ColorValue<string, string> | null
	readonly selectionBackground?: ColorValue<string, string> | null
	readonly selectionColor?: ColorValue<string, string> | null

	readonly objectFit?: "cover" | "contain" | "fill"
	readonly objectPosition?: "center" | "top" | "bottom"
	readonly cursor?: CursorValue

	readonly transition?: string | null
	readonly transitionEase?: string | null

	readonly host?: HostDeclarations
}

// ---------------------------------------------------------------------------
// Parts, Layers, Recipes, Surfaces, and StyleSystems
// ---------------------------------------------------------------------------

/**
 * - `part`: host-built structural element (`[data-ts-part="<name>"]`)
 * - `slot`: view-provided slot (`[data-ts-slot="<name>"]`)
 * - `children`: direct renderer children (`> [data-ts]`)
 * - `pseudo`: virtual sub-part of a native control (e.g. slider's `track`, `fill`, `thumb`)
 */
export type PartKind = "part" | "slot" | "children" | "pseudo"

export interface PartDescriptor<Part extends string = string> {
	readonly kind: PartKind
	readonly in?: Part
	/** Structural overlay/underlay layer; only parts with `layer` may declare `pin`. */
	readonly layer?: "overlay" | "underlay"
	/** Marks this part statically as a hover/focus-within group boundary. */
	readonly hoverGroup?: true
}

export type PartSpec<Part extends string = string> = PartKind | PartDescriptor<Part>

export interface PartStyles<
	Part extends string = string,
	T extends TokenNames = TokenNames,
	Host extends HostDeclarations = HostDeclarations,
> {
	/** Writes preceding this block under the same predicate, including surface edits. */
	readonly before?: readonly Pick<PartStyles<Part, T, Host>, "root" | "parts">[]
	readonly root?: Declarations<T, Host>
	readonly parts?: [Part] extends [never] ? never : Partial<Record<Part, Declarations<T, Host>>>
}

/** One state's declarations, with optional `regular` size class and 1-level nested interaction states. */
export interface StateLayer<
	Part extends string = string,
	T extends TokenNames = TokenNames,
	Host extends HostDeclarations = HostDeclarations,
> extends PartStyles<Part, T, Host> {
	readonly regular?: PartStyles<Part, T, Host>
	readonly states?: Partial<
		Record<InteractionState, PartStyles<Part, T, Host> & { readonly regular?: PartStyles<Part, T, Host> }>
	>
}

export type PartStates<
	Part extends string = string,
	T extends TokenNames = TokenNames,
	Host extends HostDeclarations = HostDeclarations,
> = Partial<Record<Part, Partial<Record<State, PartStyles<Part, T, Host>>>>>

export interface Layer<
	Part extends string = string,
	T extends TokenNames = TokenNames,
	Host extends HostDeclarations = HostDeclarations,
> extends PartStyles<Part, T, Host> {
	readonly regular?: PartStyles<Part, T, Host>
	readonly states?: Partial<Record<State, StateLayer<Part, T, Host>>>
	readonly partStates?: [Part] extends [never] ? never : PartStates<Part, T, Host>
}

export interface Option<
	Value extends string = string,
	Part extends string = string,
	T extends TokenNames = TokenNames,
	Host extends HostDeclarations = HostDeclarations,
> {
	readonly default: Value
	readonly values: Readonly<Record<Value, Layer<Part, T, Host>>>
}

export type RecipeTarget =
	| { readonly kind: "primitive"; readonly name: string }
	| { readonly kind: "extension"; readonly name: string }
	| { readonly kind: "role"; readonly name: string }

export type OptionMap = Readonly<Record<string, string>>

export type OptionCondition<O extends OptionMap> = [keyof O] extends [never] ? never : Readonly<Partial<O>>
export type BoundMotion<P extends string, T extends TokenNames, O extends OptionMap> = Omit<
	MotionUse<P, T>,
	"when"
> & { readonly when?: [keyof O] extends [never] ? Readonly<Record<string, never>> : OptionCondition<O> }

/** An ordered conditional write. The state owner must contain every destination. */
export type StyleRule<
	P extends string,
	T extends TokenNames,
	H extends HostDeclarations,
	O extends OptionMap = OptionMap,
	F extends string = string,
> = PartStyles<P, T, H> & {
	readonly when?: {
		readonly options?: OptionCondition<O>
		readonly flags?: readonly F[]
		readonly self?: readonly State[]
		readonly without?: readonly State[]
		readonly sizeClass?: SizeClass
	} & (
		| { readonly part: P; readonly all?: readonly State[]; readonly none?: readonly State[] }
		| { readonly part?: never; readonly all?: never; readonly none?: never }
	)
}

export interface Recipe<
	Options extends OptionMap = OptionMap,
	Flags extends string = string,
	Part extends string = string,
	T extends TokenNames = TokenNames,
	Host extends HostDeclarations = HostDeclarations,
> {
	readonly rules?: readonly StyleRule<Part, T, Host, Options, Flags>[]
	readonly control?: string
	/** Canonical target: built-in primitive, app UI.extension, or semantic style role. */
	readonly target?: RecipeTarget
	/**
	 * For primitive recipes (and legacy inline literals): the `data-ts` tag key.
	 * Canonical recipes created by `defineRecipe` always populate `target` (and `primitive` for primitive targets).
	 */
	readonly primitive?: string
	/** Marks the recipe root statically as a hover/focus-within group boundary. */
	readonly hoverGroup?: true
	readonly parts: Readonly<Record<Part, PartSpec<Part>>>
	readonly base: Layer<Part, T, Host>
	readonly options: { readonly [K in keyof Options]: Option<Options[K], Part, T, Host> }
	readonly flags?: Readonly<Record<Flags, Layer<Part, T, Host>>>
	readonly states?: Partial<Record<State, Layer<Part, T, Host>>>
	readonly compounds?: ReadonlyArray<{
		readonly when: string extends keyof Options
			? Readonly<Record<string, string | true | undefined>>
			: Partial<Options> & Partial<Record<Flags, true>>
		readonly style: Layer<Part, T, Host>
	}>
	readonly inert?: ReadonlyArray<DataState>
	readonly motion?: Partial<Record<MotionTrigger, ReadonlyArray<BoundMotion<Part, T, Options>>>>
}

/** Existential/widened recipe type — zero `any`. */
export type AnyRecipe<
	T extends TokenNames = TokenNames,
	Host extends HostDeclarations = HostDeclarations,
> = Recipe<OptionMap, string, string, T, Host>

/** Deep-partial patch used by `extendRecipe` inside a Surface or `extendSystem`. */
export interface RecipePatch<
	Options extends OptionMap = OptionMap,
	Flags extends string = string,
	Part extends string = string,
	T extends TokenNames = TokenNames,
	Host extends HostDeclarations = HostDeclarations,
> {
	readonly hoverGroup?: true
	readonly rules?: readonly StyleRule<Part, T, Host, Options, Flags>[]
	readonly parts?: Readonly<Record<string, PartSpec<Part>>>
	readonly base?: Layer<Part, T, Host>
	readonly options?: [keyof Options] extends [never]
		? never
		: {
				readonly [K in keyof Options]?: {
					readonly default?: Options[K]
					readonly values?: Partial<Record<Options[K], Layer<Part, T, Host>>>
				}
			}
	readonly flags?: [Flags] extends [never] ? never : Partial<Record<Flags, Layer<Part, T, Host>>>
	readonly states?: Partial<Record<State, Layer<Part, T, Host>>>
	readonly compounds?: ReadonlyArray<{
		readonly when: string extends keyof Options
			? Readonly<Record<string, string | true | undefined>>
			: Partial<Options> & Partial<Record<Flags, true>>
		readonly style: Layer<Part, T, Host>
	}>
	readonly inert?: ReadonlyArray<DataState>
	readonly motion?: Partial<Record<MotionTrigger, ReadonlyArray<BoundMotion<Part, T, Options>>>>
}

export type RecipeOverride<
	T extends TokenNames = TokenNames,
	Host extends HostDeclarations = HostDeclarations,
> =
	| {
			readonly mode: "extend"
			readonly target: RecipeTarget
			readonly patch: RecipePatch<OptionMap, string, string, T, Host>
	  }
	| {
			readonly mode: "replace"
			readonly target: RecipeTarget
			readonly recipe: AnyRecipe<T, Host>
	  }

export type SurfaceColorScheme<HostScheme extends string = string> =
	| ColorScheme
	| { readonly hostScheme: HostScheme; readonly cssVar?: string }

export interface TokenOverrides<T extends TokenNames = TokenNames> {
	readonly color?: Partial<
		Record<
			T["color"],
			| ThemedColor<T["color"] | `palette.${string}`, HostColorOf<T>>
			| ColorExpr<T["color"] | `palette.${string}`, HostColorOf<T>>
		>
	>
	readonly hostColor?: Partial<Record<HostColorOf<T>, HostColorSpec>>
	readonly space?: Partial<Record<T["space"], number>>
	readonly radius?: Partial<Record<T["radius"], number>>
	readonly text?: Partial<Record<TextStepOf<T>, TypeRole>>
	readonly material?: Partial<
		Record<Exclude<T["material"], undefined>, MaterialToken<T["color"], HostColorOf<T>>>
	>
	readonly shadow?: Partial<Record<T["shadow"], ShadowToken<T["color"], HostColorOf<T>>>>
	readonly duration?: Partial<Record<T["duration"], number>>
}

/** A named scoped theme environment inherited down a subtree. */
export interface Surface<
	T extends TokenNames = TokenNames,
	Host extends HostDeclarations = HostDeclarations,
> {
	readonly name: string
	readonly extends?: string
	readonly colorScheme?: SurfaceColorScheme<T["hostScheme"] extends string ? T["hostScheme"] : string>
	readonly tokens?: TokenOverrides<T>
	readonly recipes?: ReadonlyArray<RecipeOverride<T, Host>>
}

/** A complete design pack / style system: tokens, recipes (primitives/extensions/roles), and surfaces. */
export interface StyleSystem<
	Tok extends Tokens = Tokens,
	T extends TokenNames = TokenNames,
	Host extends HostDeclarations = HostDeclarations,
> {
	readonly name: string
	readonly tokens: Tok
	readonly recipes: ReadonlyArray<AnyRecipe<T, Host>>
	readonly surfaces?: ReadonlyArray<Surface<T, Host>>
}
