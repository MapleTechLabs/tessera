/**
 * Tamagui + StyleX unified style authoring:
 *
 * - `style(def)`       → ALWAYS returns an immutable `Style` value (canonical longhands, made on first use).
 * - `variants(def)`    → ALWAYS returns a memoized callable `(props?) => Style` (Tamagui variants + compounds).
 * - `dynamic(fn)`      → ALWAYS returns a callable `(arg) => Style` for runtime values (zero CSS rule leaks).
 * - `createStyles(map)` → Co-located stylesheet accepting static style defs, `variants(...)`, and `dynamic(...)`.
 * - `composeStyles(...)` → Deterministic left-to-right longhand merge, interned via WeakMap trie (`===` hit!).
 */
import { Schema } from "effect"
import { getTokenRefOwner, type TokenSystemData } from "./tokens.ts"
import {
	hashString,
	isSpringSpec,
	isTokenRef,
	stableJson,
	type BorderEdgeDef,
	type ColorScheme,
	type FocusRingDef,
	type GridColumnsDef,
	type HostDeclarations,
	type Length,
	type LinearGradient,
	type MaxSizeLength,
	type PinDef,
	type RadiusLength,
	type RingDef,
	type ShadowLayer,
	type SizeClass,
	type SizeLength,
	type SpringSpec,
	type StyleColor,
	type TokenRef,
	type TransitionSpec,
} from "./values.ts"

// ---------------------------------------------------------------------------
// Authoring Declarations (ergonomic shorthands + canonical longhands)
// ---------------------------------------------------------------------------

export type LayoutMode = "row" | "column" | "inline-row" | "grid" | "contents"
export type AlignValue = "start" | "center" | "end" | "stretch" | "baseline"
export type JustifyValue = "start" | "center" | "end" | "between" | "around" | "evenly"
export type OverflowValue = "visible" | "clip" | "scrollX" | "scrollY" | "scroll"
export type BorderWidthValue = number | "none" | "hairline" | "thick"
export type BorderStyleValue = "solid" | "dashed"
export type CornerShapeValue = "round" | "continuous"
export type TextAlignValue = "start" | "center" | "end"
export type TextWrapValue = "wrap" | "nowrap" | "balance" | "pretty"
export type WhiteSpaceValue = "normal" | "nowrap" | "pre" | "pre-wrap"
export type OverflowWrapValue = "normal" | "anywhere" | "break-word"
export type ObjectFitValue = "cover" | "contain" | "fill" | "none"
export type CursorValue =
	| "auto"
	| "default"
	| "pointer"
	| "text"
	| "not-allowed"
	| "grab"
	| "grabbing"
	| "ew-resize"
	| "ns-resize"
	| "col-resize"
	| "row-resize"

/** `enter` plays once as the element appears, and `loop` for as long as it is there. */
export type MotionTrigger = "enter" | "loop"

export type MotionBindings = {
	readonly [K in MotionTrigger]?: TokenRef<"motion", string> | null | undefined
}

/**
 * Author-facing style declarations.
 * Optional keys accept `| undefined` so `exactOptionalPropertyTypes: true` works effortlessly.
 * `null` on a clearable property explicitly clears an earlier inherited/composed write.
 */
export interface StyleDeclarations {
	// Layout
	readonly layout?: LayoutMode | undefined
	readonly columns?: GridColumnsDef | null | undefined
	readonly wrap?: boolean | undefined
	readonly align?: AlignValue | undefined
	readonly alignSelf?: AlignValue | undefined
	readonly justify?: JustifyValue | undefined
	readonly gap?: Length | undefined
	readonly columnGap?: Length | undefined
	readonly rowGap?: Length | undefined
	readonly grow?: boolean | number | undefined
	readonly shrink?: boolean | number | undefined
	readonly hidden?: boolean | undefined

	// Sizing
	readonly size?: SizeLength | undefined
	readonly width?: SizeLength | undefined
	readonly height?: SizeLength | undefined
	readonly minWidth?: SizeLength | null | undefined
	readonly maxWidth?: MaxSizeLength | null | undefined
	readonly minHeight?: SizeLength | null | undefined
	readonly maxHeight?: MaxSizeLength | null | undefined
	readonly aspectRatio?: number | null | undefined

	// Spacing (shorthands expand to canonical logical edges)
	readonly padding?: Length | null | undefined
	readonly paddingX?: Length | null | undefined
	readonly paddingY?: Length | null | undefined
	readonly paddingTop?: Length | null | undefined
	readonly paddingBottom?: Length | null | undefined
	readonly paddingStart?: Length | null | undefined
	readonly paddingEnd?: Length | null | undefined

	readonly margin?: Length | null | undefined
	readonly marginX?: Length | null | undefined
	readonly marginY?: Length | null | undefined
	readonly marginTop?: Length | null | undefined
	readonly marginBottom?: Length | null | undefined
	readonly marginStart?: Length | null | undefined
	readonly marginEnd?: Length | null | undefined

	// Overflow, scroll & overlay positioning
	readonly overflow?: OverflowValue | undefined
	readonly scrollPadding?: Length | undefined
	readonly scrollbar?: "auto" | "hidden" | undefined
	readonly pin?: PinDef | null | undefined
	readonly zIndex?: number | null | undefined
	readonly pointerEvents?: "auto" | "none" | undefined

	// Paint, materials, borders, radii & effects
	readonly material?: TokenRef<"material", string> | null | undefined
	readonly background?: StyleColor | null | undefined
	readonly backgroundOverlay?: StyleColor | null | undefined
	readonly backgroundGradient?: LinearGradient | null | undefined
	readonly color?: StyleColor | null | undefined

	readonly borderColor?: StyleColor | null | undefined
	readonly borderWidth?: BorderWidthValue | undefined
	readonly borderStyle?: BorderStyleValue | undefined
	readonly borderTop?: StyleColor | BorderEdgeDef | null | undefined
	readonly borderBottom?: StyleColor | BorderEdgeDef | null | undefined
	readonly borderStart?: StyleColor | BorderEdgeDef | null | undefined
	readonly borderEnd?: StyleColor | BorderEdgeDef | null | undefined

	readonly divideColor?: StyleColor | null | undefined
	readonly divideInsetStart?: Length | undefined
	readonly divideInsetEnd?: Length | undefined

	readonly radius?: RadiusLength | null | undefined
	readonly radiusTop?: RadiusLength | null | undefined
	readonly radiusBottom?: RadiusLength | null | undefined
	readonly radiusStart?: RadiusLength | null | undefined
	readonly radiusEnd?: RadiusLength | null | undefined
	readonly radiusTopStart?: RadiusLength | null | undefined
	readonly radiusTopEnd?: RadiusLength | null | undefined
	readonly radiusBottomStart?: RadiusLength | null | undefined
	readonly radiusBottomEnd?: RadiusLength | null | undefined
	readonly cornerShape?: CornerShapeValue | undefined

	readonly ring?: RingDef | null | undefined
	readonly focusRing?: FocusRingDef | null | undefined
	readonly shadow?: TokenRef<"shadow", string> | readonly ShadowLayer<StyleColor>[] | null | undefined
	readonly opacity?: number | undefined

	// Transforms (composed on CSS `transform` so `@keyframes` individual `translate`/`scale` stay free)
	readonly scale?: number | null | undefined
	readonly rotate?: number | null | undefined
	readonly translateX?: Length | `${number}%` | null | undefined
	readonly translateY?: Length | `${number}%` | null | undefined

	// Typography
	readonly text?: TokenRef<"text", string> | undefined
	readonly font?: TokenRef<"font", string> | "sans" | "mono" | null | undefined
	readonly fontSize?: number | null | undefined
	readonly fontWeight?: TokenRef<"weight", string> | number | null | undefined
	readonly lineHeight?: number | { readonly multiple: number } | null | undefined
	readonly letterSpacing?: number | "wider" | null | undefined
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
	readonly caretColor?: StyleColor | null | undefined
	readonly placeholderColor?: StyleColor | null | undefined
	readonly selectionBackground?: StyleColor | null | undefined
	readonly selectionColor?: StyleColor | null | undefined
	readonly objectFit?: ObjectFitValue | undefined
	readonly objectPosition?: string | undefined
	readonly cursor?: CursorValue | undefined
	readonly transition?: TokenRef<"duration", string> | SpringSpec | TransitionSpec | null | undefined
	readonly motion?: MotionBindings | undefined

	// Typed per-host escape hatch
	readonly host?: HostDeclarations | undefined
}

// ---------------------------------------------------------------------------
// Structured State & Condition Model (real host/environment/primitive states only)
// ---------------------------------------------------------------------------

export type InteractionKey = "hover" | "focus" | "focusWithin" | "focusVisible" | "press"
export type GroupStateKey = "hover" | "press" | "focusWithin" | "selected"
export type PrimitiveStateKey = "selected" | "disabled"

/** Leaf interaction block (no further nesting). */
export type LeafBlock = StyleDeclarations

/** Interaction states allowed inside a data/environment block. */
export interface InteractionBlocks {
	readonly hover?: LeafBlock | undefined
	readonly focus?: LeafBlock | undefined
	readonly focusWithin?: LeafBlock | undefined
	readonly focusVisible?: LeafBlock | undefined
	readonly press?: LeafBlock | undefined
}

/** Named group reactions (e.g. `groups: { option: { hover: { ... }, selected: { ... } } }`). */
export interface GroupReactionBlock {
	readonly hover?: LeafBlock | undefined
	readonly press?: LeafBlock | undefined
	readonly focusWithin?: LeafBlock | undefined
	readonly selected?: (LeafBlock & { readonly hover?: LeafBlock | undefined }) | undefined
}

/** Selected block can refine interaction states (e.g. `selected: { bg: ..., hover: { ... } }`). */
export type SelectedBlock = StyleDeclarations & InteractionBlocks

/** Environment-scoped block (compact/regular/light/dark/reducedMotion) can hold interactions + selected/disabled. */
export interface EnvScopedBlock extends StyleDeclarations, InteractionBlocks {
	readonly groupHover?: LeafBlock | undefined
	readonly groupPress?: LeafBlock | undefined
	readonly groupFocusWithin?: LeafBlock | undefined
	readonly groupSelected?: LeafBlock | undefined
	readonly groups?: Readonly<Record<string, GroupReactionBlock | undefined>> | undefined
	readonly selected?: SelectedBlock | undefined
	readonly disabled?: LeafBlock | undefined
}

/** Size-class scoped block (may refine light/dark). */
export interface SizeClassBlock extends EnvScopedBlock {
	readonly light?: EnvScopedBlock | undefined
	readonly dark?: EnvScopedBlock | undefined
}

/** Color-scheme scoped block (may refine compact/regular). */
export interface SchemeBlock extends EnvScopedBlock {
	readonly compact?: EnvScopedBlock | undefined
	readonly regular?: EnvScopedBlock | undefined
}

/** Reduced-motion block can override base or interaction declarations (e.g. disabling press scale). */
export type ReducedMotionBlock = StyleDeclarations & InteractionBlocks

/** Top-level `style(...)` input: base declarations + flat state/environment/group blocks. */
export interface StyleDef extends EnvScopedBlock {
	readonly compact?: SizeClassBlock | undefined
	readonly regular?: SizeClassBlock | undefined
	readonly light?: SchemeBlock | undefined
	readonly dark?: SchemeBlock | undefined
	readonly reducedMotion?: ReducedMotionBlock | undefined
}

// ---------------------------------------------------------------------------
// Canonical Longhand Declarations & Condition Buckets
// ---------------------------------------------------------------------------

/**
 * Canonical normalized condition.
 * Global tier precedence (identical across Web, SwiftUI, JS, and Rune):
 *   0: base
 *   1: environment (compact/regular/light/dark/reducedMotion)
 *   2: group (groupHover / groupFocusWithin / groups[name].*)
 *   3: hover
 *   4: focus / focusWithin / focusVisible
 *   5: press
 *   6: selected
 *   7: selected + interaction (arity 2 beats both selected and hover!)
 *   8: disabled (highest tier; automatically suppresses all interaction states)
 */
export interface Condition {
	readonly scheme?: ColorScheme | undefined
	readonly sizeClass?: SizeClass | undefined
	readonly reducedMotion?: true | undefined
	readonly group?:
		| {
				readonly name: string | null
				readonly state: GroupStateKey
				readonly selected?: true | undefined
		  }
		| undefined
	readonly state?: PrimitiveStateKey | undefined
	readonly interaction?: InteractionKey | undefined
}

export const CONDITION_TIERS = 9

export const conditionTier = (c: Condition): number => {
	if (c.state === "disabled") return 8
	if (c.state === "selected") return c.interaction ? 7 : 6
	if (c.interaction === "press") return 5
	if (c.interaction === "focus" || c.interaction === "focusWithin" || c.interaction === "focusVisible") return 4
	if (c.interaction === "hover") return 3
	if (c.group) return 2
	if (c.scheme || c.sizeClass || c.reducedMotion) return 1
	return 0
}

/** Numeric sub-priority within a tier: more constrained conditions sort after less constrained ones. */
export const conditionSpecificity = (c: Condition): number => {
	let score = 0
	if (c.sizeClass) score += 1
	if (c.scheme) score += 2
	if (c.reducedMotion) score += 4
	if (c.group) {
		if (c.group.state === "hover") score += 1
		else if (c.group.state === "focusWithin") score += 2
		else if (c.group.state === "press") score += 3
		else if (c.group.state === "selected") score += 4
		if (c.group.selected) score += 8
	}
	if (c.interaction === "hover") score += 1
	else if (c.interaction === "focus") score += 2
	else if (c.interaction === "focusWithin") score += 3
	else if (c.interaction === "focusVisible") score += 4
	else if (c.interaction === "press") score += 5
	return score
}

export const conditionKey = (c: Condition): string => {
	const parts: string[] = []
	if (c.scheme) parts.push(`sc:${c.scheme}`)
	if (c.sizeClass) parts.push(`sz:${c.sizeClass}`)
	if (c.reducedMotion) parts.push("rm:1")
	if (c.group) parts.push(`g:${c.group.name ?? "*"}:${c.group.state}${c.group.selected ? "+sel" : ""}`)
	if (c.state) parts.push(`st:${c.state}`)
	if (c.interaction) parts.push(`in:${c.interaction}`)
	return parts.join("|")
}

/** Normalized canonical longhand declarations (no shorthands like `padding`, `paddingX`, `size`, `radius`, `gap`). */
export interface CanonicalDeclarations {
	readonly layout?: LayoutMode
	readonly columns?: GridColumnsDef | null
	readonly wrap?: boolean
	readonly align?: AlignValue
	readonly alignSelf?: AlignValue
	readonly justify?: JustifyValue
	readonly columnGap?: Length
	readonly rowGap?: Length
	readonly grow?: number
	readonly shrink?: number
	readonly hidden?: boolean

	readonly width?: SizeLength
	readonly height?: SizeLength
	readonly minWidth?: SizeLength | null
	readonly maxWidth?: MaxSizeLength | null
	readonly minHeight?: SizeLength | null
	readonly maxHeight?: MaxSizeLength | null
	readonly aspectRatio?: number | null

	readonly paddingTop?: Length | null
	readonly paddingBottom?: Length | null
	readonly paddingStart?: Length | null
	readonly paddingEnd?: Length | null

	readonly marginTop?: Length | null
	readonly marginBottom?: Length | null
	readonly marginStart?: Length | null
	readonly marginEnd?: Length | null

	readonly overflow?: OverflowValue
	readonly scrollPadding?: Length
	readonly scrollbar?: "auto" | "hidden"
	readonly pin?: PinDef | null
	readonly zIndex?: number | null
	readonly pointerEvents?: "auto" | "none"

	readonly material?: TokenRef<"material", string> | null
	readonly background?: StyleColor | null
	readonly backgroundOverlay?: StyleColor | null
	readonly backgroundGradient?: LinearGradient | null
	readonly color?: StyleColor | null

	readonly borderColor?: StyleColor | null
	readonly borderWidth?: number
	readonly borderStyle?: BorderStyleValue
	readonly borderTop?: BorderEdgeDef | null
	readonly borderBottom?: BorderEdgeDef | null
	readonly borderStart?: BorderEdgeDef | null
	readonly borderEnd?: BorderEdgeDef | null

	readonly divideColor?: StyleColor | null
	readonly divideInsetStart?: Length
	readonly divideInsetEnd?: Length

	readonly radiusTopStart?: RadiusLength | null
	readonly radiusTopEnd?: RadiusLength | null
	readonly radiusBottomStart?: RadiusLength | null
	readonly radiusBottomEnd?: RadiusLength | null
	readonly cornerShape?: CornerShapeValue

	readonly ring?: RingDef | null
	readonly focusRing?: FocusRingDef | null
	readonly shadow?: TokenRef<"shadow", string> | readonly ShadowLayer<StyleColor>[] | null
	readonly opacity?: number

	readonly scale?: number | null
	readonly rotate?: number | null
	readonly translateX?: Length | `${number}%` | null
	readonly translateY?: Length | `${number}%` | null

	readonly text?: TokenRef<"text", string>
	readonly font?: TokenRef<"font", string> | "sans" | "mono" | null
	readonly fontSize?: number | null
	readonly fontWeight?: TokenRef<"weight", string> | number | null
	readonly lineHeight?: number | { readonly multiple: number } | null
	readonly letterSpacing?: number | "wider" | null
	readonly italic?: boolean
	readonly uppercase?: boolean | null
	readonly textAlign?: TextAlignValue
	readonly textWrap?: TextWrapValue
	readonly whiteSpace?: WhiteSpaceValue
	readonly overflowWrap?: OverflowWrapValue
	readonly lineClamp?: number | null
	readonly truncate?: boolean
	readonly numeric?: boolean | null
	readonly selectable?: boolean

	readonly caretColor?: StyleColor | null
	readonly placeholderColor?: StyleColor | null
	readonly selectionBackground?: StyleColor | null
	readonly selectionColor?: StyleColor | null
	readonly objectFit?: ObjectFitValue
	readonly objectPosition?: string
	readonly cursor?: CursorValue
	readonly transition?: TransitionSpec | null
	readonly motion?: MotionBindings

	readonly host?: HostDeclarations
}

export interface StyleEntry {
	readonly condition: Condition
	readonly key: string
	readonly tier: number
	readonly specificity: number
	readonly declarations: CanonicalDeclarations
}

/** An immutable, normalized cross-platform Style value. Its entries and hash are made on first use. */
export interface Style {
	readonly $style: true
	readonly hash: string
	readonly entries: readonly StyleEntry[]
	/** Runtime-computed values from `dynamic(...)` (applied via inline CSS vars on Web, directly on Native). */
	readonly dynamic?: CanonicalDeclarations | undefined
}

export type StyleInput = Style | false | null | undefined | readonly StyleInput[]

export const isStyle = (value: unknown): value is Style =>
	typeof value === "object" && value !== null && "$style" in value && (value as Style).$style === true

export const isStyleInput = (value: unknown): value is StyleInput =>
	value === false ||
	value === null ||
	value === undefined ||
	isStyle(value) ||
	(Array.isArray(value) && value.every(isStyleInput))

/** Internal WeakMap storing discovered owning `TokenSystemData` sets for a `Style` (used by lazy hosts). */
const styleOwnersMap = new WeakMap<Style, ReadonlySet<TokenSystemData>>()

/** Internal WeakMap storing the owning `DesignSystem` runtime id (opaque object) for strict styles. */
const styleSystemMap = new WeakMap<Style, object>()

/** Internal WeakSet marking styles created exclusively as layout-only overrides (`ds.layout(...)`). */
const layoutStyleSet = new WeakSet<Style>()

/** Effect `Schema` for passing a strict compiled `Style` through `effect/ui` component props. */
export const Style: Schema.declare<Style> = Schema.declare(isStyle)

/** Effect `Schema` for passing a composable `StyleInput` through `effect/ui` component props. */
export const StyleInput: Schema.declare<StyleInput> = Schema.declare(isStyleInput)

/** What a `group` prop takes. */
export type GroupInput = string | boolean | null | undefined
/** Effect `Schema` for passing an interaction group through `effect/ui` component props. */
export const GroupInput: Schema.declare<GroupInput> = Schema.declare(
	(u): u is GroupInput => u === undefined || u === null || typeof u === "boolean" || typeof u === "string",
)

export const registerStyleSystem = (s: Style, systemTag: object): void => {
	styleSystemMap.set(s, systemTag)
}

export const getStyleSystem = (s: Style): object | undefined => styleSystemMap.get(s)

export const registerLayoutStyle = (s: Style): void => {
	layoutStyleSet.add(s)
}

export const isRegisteredLayoutStyle = (s: Style): boolean => layoutStyleSet.has(s)

export const getStyleTokenOwners = (s: Style): ReadonlySet<TokenSystemData> => {
	let owners = styleOwnersMap.get(s)
	if (owners === undefined) {
		const found = new Set<TokenSystemData>()
		for (const e of s.entries) collectOwners(e.declarations, found)
		collectOwners(s.dynamic, found)
		styleOwnersMap.set(s, (owners = found))
	}
	return owners
}

const collectOwners = (value: unknown, out: Set<TokenSystemData>): void => {
	if (value === null || value === undefined || typeof value !== "object") return
	if (isTokenRef(value)) {
		const owner = getTokenRefOwner(value)
		if (owner) out.add(owner)
		return
	}
	if (Array.isArray(value)) {
		for (const item of value) collectOwners(item, out)
		return
	}
	for (const v of Object.values(value as Record<string, unknown>)) {
		collectOwners(v, out)
	}
}

// ---------------------------------------------------------------------------
// Normalization: Shorthands → Canonical Longhands + Numeric Validation
// ---------------------------------------------------------------------------

const checkFinite = (name: string, value: unknown): void => {
	if (typeof value === "number" && !Number.isFinite(value)) {
		throw new RangeError(`Style property "${name}" must be a finite number, received ${value}`)
	}
}

const checkNonNeg = (name: string, value: unknown): void => {
	checkFinite(name, value)
	if (typeof value === "number" && value < 0) {
		throw new RangeError(`Style property "${name}" must be >= 0, received ${value}`)
	}
}

const normalizeBorderWidth = (v: BorderWidthValue): number => {
	if (v === "none") return 0
	if (v === "hairline") return 1
	if (v === "thick") return 2
	checkNonNeg("borderWidth", v)
	return v
}

const normalizeBorderEdge = (v: StyleColor | BorderEdgeDef | null): BorderEdgeDef | null => {
	if (v === null) return null
	if (typeof v === "object" && "color" in v && !("$token" in v) && !("$op" in v) && !("light" in v)) {
		const edge = v as BorderEdgeDef
		const width = edge.width === undefined ? 1 : normalizeBorderWidth(edge.width)
		return { color: edge.color, width, style: edge.style ?? "solid" }
	}
	return { color: v as StyleColor, width: 1, style: "solid" }
}

export const normalizeDeclarations = (input: StyleDeclarations): CanonicalDeclarations => {
	const out: Record<string, unknown> = {}

	// Layout
	if (input.layout !== undefined) out.layout = input.layout
	if (input.columns !== undefined) {
		if (typeof input.columns === "number") {
			if (!Number.isInteger(input.columns) || input.columns < 1) {
				throw new RangeError(`columns must be a positive integer, received ${input.columns}`)
			}
		} else if (input.columns !== null) {
			checkNonNeg("columns.minWidth", input.columns.minWidth)
		}
		out.columns = input.columns
	}
	if (input.wrap !== undefined) out.wrap = input.wrap
	if (input.align !== undefined) out.align = input.align
	if (input.alignSelf !== undefined) out.alignSelf = input.alignSelf
	if (input.justify !== undefined) out.justify = input.justify
	if (input.gap !== undefined) {
		checkFinite("gap", input.gap)
		out.columnGap = input.gap
		out.rowGap = input.gap
	}
	if (input.columnGap !== undefined) {
		checkFinite("columnGap", input.columnGap)
		out.columnGap = input.columnGap
	}
	if (input.rowGap !== undefined) {
		checkFinite("rowGap", input.rowGap)
		out.rowGap = input.rowGap
	}
	if (input.grow !== undefined) {
		const n = typeof input.grow === "boolean" ? (input.grow ? 1 : 0) : input.grow
		checkFinite("grow", n)
		out.grow = n
	}
	if (input.shrink !== undefined) {
		const n = typeof input.shrink === "boolean" ? (input.shrink ? 1 : 0) : input.shrink
		checkFinite("shrink", n)
		out.shrink = n
	}
	if (input.hidden !== undefined) out.hidden = input.hidden

	// Sizing: width/height > size
	if (input.size !== undefined) {
		checkFinite("size", input.size)
		out.width = input.size
		out.height = input.size
	}
	if (input.width !== undefined) {
		checkFinite("width", input.width)
		out.width = input.width
	}
	if (input.height !== undefined) {
		checkFinite("height", input.height)
		out.height = input.height
	}
	if (input.minWidth !== undefined) {
		checkFinite("minWidth", input.minWidth)
		out.minWidth = input.minWidth
	}
	if (input.maxWidth !== undefined) {
		checkFinite("maxWidth", input.maxWidth)
		out.maxWidth = input.maxWidth
	}
	if (input.minHeight !== undefined) {
		checkFinite("minHeight", input.minHeight)
		out.minHeight = input.minHeight
	}
	if (input.maxHeight !== undefined) {
		checkFinite("maxHeight", input.maxHeight)
		out.maxHeight = input.maxHeight
	}
	if (input.aspectRatio !== undefined) {
		checkFinite("aspectRatio", input.aspectRatio)
		if (typeof input.aspectRatio === "number" && input.aspectRatio <= 0) {
			throw new RangeError(`aspectRatio must be > 0, received ${input.aspectRatio}`)
		}
		out.aspectRatio = input.aspectRatio
	}

	// Padding: edge > axis > all
	if (input.padding !== undefined) {
		checkFinite("padding", input.padding)
		out.paddingTop = input.padding
		out.paddingBottom = input.padding
		out.paddingStart = input.padding
		out.paddingEnd = input.padding
	}
	if (input.paddingX !== undefined) {
		checkFinite("paddingX", input.paddingX)
		out.paddingStart = input.paddingX
		out.paddingEnd = input.paddingX
	}
	if (input.paddingY !== undefined) {
		checkFinite("paddingY", input.paddingY)
		out.paddingTop = input.paddingY
		out.paddingBottom = input.paddingY
	}
	if (input.paddingTop !== undefined) {
		checkFinite("paddingTop", input.paddingTop)
		out.paddingTop = input.paddingTop
	}
	if (input.paddingBottom !== undefined) {
		checkFinite("paddingBottom", input.paddingBottom)
		out.paddingBottom = input.paddingBottom
	}
	if (input.paddingStart !== undefined) {
		checkFinite("paddingStart", input.paddingStart)
		out.paddingStart = input.paddingStart
	}
	if (input.paddingEnd !== undefined) {
		checkFinite("paddingEnd", input.paddingEnd)
		out.paddingEnd = input.paddingEnd
	}

	// Margin: edge > axis > all
	if (input.margin !== undefined) {
		checkFinite("margin", input.margin)
		out.marginTop = input.margin
		out.marginBottom = input.margin
		out.marginStart = input.margin
		out.marginEnd = input.margin
	}
	if (input.marginX !== undefined) {
		checkFinite("marginX", input.marginX)
		out.marginStart = input.marginX
		out.marginEnd = input.marginX
	}
	if (input.marginY !== undefined) {
		checkFinite("marginY", input.marginY)
		out.marginTop = input.marginY
		out.marginBottom = input.marginY
	}
	if (input.marginTop !== undefined) {
		checkFinite("marginTop", input.marginTop)
		out.marginTop = input.marginTop
	}
	if (input.marginBottom !== undefined) {
		checkFinite("marginBottom", input.marginBottom)
		out.marginBottom = input.marginBottom
	}
	if (input.marginStart !== undefined) {
		checkFinite("marginStart", input.marginStart)
		out.marginStart = input.marginStart
	}
	if (input.marginEnd !== undefined) {
		checkFinite("marginEnd", input.marginEnd)
		out.marginEnd = input.marginEnd
	}

	// Overflow / Scroll / Overlay
	if (input.overflow !== undefined) out.overflow = input.overflow
	if (input.scrollPadding !== undefined) {
		checkFinite("scrollPadding", input.scrollPadding)
		out.scrollPadding = input.scrollPadding
	}
	if (input.scrollbar !== undefined) out.scrollbar = input.scrollbar
	if (input.pin !== undefined) out.pin = input.pin
	if (input.zIndex !== undefined) {
		checkFinite("zIndex", input.zIndex)
		out.zIndex = input.zIndex
	}
	if (input.pointerEvents !== undefined) out.pointerEvents = input.pointerEvents

	// Paint & Borders
	if (input.material !== undefined) out.material = input.material
	if (input.background !== undefined) out.background = input.background
	if (input.backgroundOverlay !== undefined) out.backgroundOverlay = input.backgroundOverlay
	if (input.backgroundGradient !== undefined) out.backgroundGradient = input.backgroundGradient
	if (input.color !== undefined) out.color = input.color

	if (input.borderColor !== undefined) out.borderColor = input.borderColor
	if (input.borderWidth !== undefined) out.borderWidth = normalizeBorderWidth(input.borderWidth)
	if (input.borderStyle !== undefined) out.borderStyle = input.borderStyle
	if (input.borderTop !== undefined) out.borderTop = normalizeBorderEdge(input.borderTop)
	if (input.borderBottom !== undefined) out.borderBottom = normalizeBorderEdge(input.borderBottom)
	if (input.borderStart !== undefined) out.borderStart = normalizeBorderEdge(input.borderStart)
	if (input.borderEnd !== undefined) out.borderEnd = normalizeBorderEdge(input.borderEnd)

	if (input.divideColor !== undefined) out.divideColor = input.divideColor
	if (input.divideInsetStart !== undefined) {
		checkFinite("divideInsetStart", input.divideInsetStart)
		out.divideInsetStart = input.divideInsetStart
	}
	if (input.divideInsetEnd !== undefined) {
		checkFinite("divideInsetEnd", input.divideInsetEnd)
		out.divideInsetEnd = input.divideInsetEnd
	}

	// Radius: corner > side > all
	if (input.radius !== undefined) {
		checkNonNeg("radius", input.radius)
		out.radiusTopStart = input.radius
		out.radiusTopEnd = input.radius
		out.radiusBottomStart = input.radius
		out.radiusBottomEnd = input.radius
	}
	if (input.radiusTop !== undefined) {
		checkNonNeg("radiusTop", input.radiusTop)
		out.radiusTopStart = input.radiusTop
		out.radiusTopEnd = input.radiusTop
	}
	if (input.radiusBottom !== undefined) {
		checkNonNeg("radiusBottom", input.radiusBottom)
		out.radiusBottomStart = input.radiusBottom
		out.radiusBottomEnd = input.radiusBottom
	}
	if (input.radiusStart !== undefined) {
		checkNonNeg("radiusStart", input.radiusStart)
		out.radiusTopStart = input.radiusStart
		out.radiusBottomStart = input.radiusStart
	}
	if (input.radiusEnd !== undefined) {
		checkNonNeg("radiusEnd", input.radiusEnd)
		out.radiusTopEnd = input.radiusEnd
		out.radiusBottomEnd = input.radiusEnd
	}
	if (input.radiusTopStart !== undefined) {
		checkNonNeg("radiusTopStart", input.radiusTopStart)
		out.radiusTopStart = input.radiusTopStart
	}
	if (input.radiusTopEnd !== undefined) {
		checkNonNeg("radiusTopEnd", input.radiusTopEnd)
		out.radiusTopEnd = input.radiusTopEnd
	}
	if (input.radiusBottomStart !== undefined) {
		checkNonNeg("radiusBottomStart", input.radiusBottomStart)
		out.radiusBottomStart = input.radiusBottomStart
	}
	if (input.radiusBottomEnd !== undefined) {
		checkNonNeg("radiusBottomEnd", input.radiusBottomEnd)
		out.radiusBottomEnd = input.radiusBottomEnd
	}
	if (input.cornerShape !== undefined) out.cornerShape = input.cornerShape

	if (input.ring !== undefined) {
		if (input.ring !== null && input.ring.width !== undefined) checkNonNeg("ring.width", input.ring.width)
		out.ring = input.ring
	}
	if (input.focusRing !== undefined) {
		if (input.focusRing !== null) {
			if (input.focusRing.width !== undefined) checkNonNeg("focusRing.width", input.focusRing.width)
			if (input.focusRing.offset !== undefined) checkFinite("focusRing.offset", input.focusRing.offset)
		}
		out.focusRing = input.focusRing
	}
	if (input.shadow !== undefined) {
		if (Array.isArray(input.shadow)) {
			for (const layer of input.shadow) {
				checkFinite("shadow.x", layer.x)
				checkFinite("shadow.y", layer.y)
				checkNonNeg("shadow.blur", layer.blur)
				checkFinite("shadow.spread", layer.spread)
			}
		}
		out.shadow = input.shadow
	}
	if (input.opacity !== undefined) {
		checkFinite("opacity", input.opacity)
		if (input.opacity < 0 || input.opacity > 1) {
			throw new RangeError(`opacity must be between 0 and 1, received ${input.opacity}`)
		}
		out.opacity = input.opacity
	}

	// Transforms
	if (input.scale !== undefined) {
		checkFinite("scale", input.scale)
		out.scale = input.scale
	}
	if (input.rotate !== undefined) {
		checkFinite("rotate", input.rotate)
		out.rotate = input.rotate
	}
	if (input.translateX !== undefined) {
		checkFinite("translateX", input.translateX)
		out.translateX = input.translateX
	}
	if (input.translateY !== undefined) {
		checkFinite("translateY", input.translateY)
		out.translateY = input.translateY
	}

	// Typography
	if (input.text !== undefined) out.text = input.text
	if (input.font !== undefined) out.font = input.font
	if (input.fontSize !== undefined) {
		checkNonNeg("fontSize", input.fontSize)
		out.fontSize = input.fontSize
	}
	if (input.fontWeight !== undefined) {
		if (typeof input.fontWeight === "number") {
			if (!Number.isInteger(input.fontWeight) || input.fontWeight < 1 || input.fontWeight > 1000) {
				throw new RangeError(`fontWeight must be an integer in 1..1000, received ${input.fontWeight}`)
			}
		}
		out.fontWeight = input.fontWeight
	}
	if (input.lineHeight !== undefined) {
		if (typeof input.lineHeight === "number") checkFinite("lineHeight", input.lineHeight)
		else if (input.lineHeight !== null) checkFinite("lineHeight.multiple", input.lineHeight.multiple)
		out.lineHeight = input.lineHeight
	}
	if (input.letterSpacing !== undefined) {
		if (typeof input.letterSpacing === "number") checkFinite("letterSpacing", input.letterSpacing)
		out.letterSpacing = input.letterSpacing
	}
	if (input.italic !== undefined) out.italic = input.italic
	if (input.uppercase !== undefined) out.uppercase = input.uppercase
	if (input.textAlign !== undefined) out.textAlign = input.textAlign
	if (input.textWrap !== undefined) out.textWrap = input.textWrap
	if (input.whiteSpace !== undefined) out.whiteSpace = input.whiteSpace
	if (input.overflowWrap !== undefined) out.overflowWrap = input.overflowWrap
	if (input.lineClamp !== undefined) {
		if (input.lineClamp !== null && (!Number.isInteger(input.lineClamp) || input.lineClamp < 1)) {
			throw new RangeError(`lineClamp must be a positive integer or null, received ${input.lineClamp}`)
		}
		out.lineClamp = input.lineClamp
	}
	if (input.truncate !== undefined) {
		out.truncate = input.truncate
	}
	if (input.numeric !== undefined) out.numeric = input.numeric
	if (input.selectable !== undefined) out.selectable = input.selectable

	// Input / Media / Cursor / Transitions / Motion
	if (input.caretColor !== undefined) out.caretColor = input.caretColor
	if (input.placeholderColor !== undefined) out.placeholderColor = input.placeholderColor
	if (input.selectionBackground !== undefined) out.selectionBackground = input.selectionBackground
	if (input.selectionColor !== undefined) out.selectionColor = input.selectionColor
	if (input.objectFit !== undefined) out.objectFit = input.objectFit
	if (input.objectPosition !== undefined) out.objectPosition = input.objectPosition
	if (input.cursor !== undefined) out.cursor = input.cursor
	if (input.transition !== undefined) {
		if (input.transition === null) {
			out.transition = null
		} else if (isTokenRef(input.transition, "duration")) {
			out.transition = { duration: input.transition }
		} else if (isSpringSpec(input.transition)) {
			out.transition = { easing: input.transition }
		} else {
			if (typeof input.transition.duration === "number") {
				checkNonNeg("transition.duration", input.transition.duration)
			}
			out.transition = input.transition
		}
	}
	if (input.motion !== undefined) out.motion = input.motion
	if (input.host !== undefined) out.host = input.host

	return out as CanonicalDeclarations
}

const mergeCanonical = (a: CanonicalDeclarations, b: CanonicalDeclarations): CanonicalDeclarations => {
	const out: Record<string, unknown> = { ...a }
	for (const [k, v] of Object.entries(b)) {
		if (v === undefined) continue
		if (k === "host" && a.host && v && typeof v === "object") {
			const hb = v as HostDeclarations
			out.host = {
				...(a.host.web || hb.web ? { web: { ...a.host.web, ...hb.web } } : {}),
				...(a.host.swift || hb.swift ? { swift: { ...a.host.swift, ...hb.swift } } : {}),
				...(a.host.rune || hb.rune ? { rune: { ...a.host.rune, ...hb.rune } } : {}),
			}
		} else if (k === "motion" && a.motion && v && typeof v === "object") {
			out.motion = { ...a.motion, ...(v as MotionBindings) }
		} else {
			out[k] = v
		}
	}
	return out as CanonicalDeclarations
}

const addEntry = (map: Map<string, StyleEntry>, condition: Condition, decls: StyleDeclarations): void => {
	const canonical = normalizeDeclarations(decls)
	if (Object.keys(canonical).length === 0) return
	const key = conditionKey(condition)
	const existing = map.get(key)
	if (existing) {
		map.set(key, {
			...existing,
			declarations: mergeCanonical(existing.declarations, canonical),
		})
	} else {
		map.set(key, {
			condition,
			key,
			tier: conditionTier(condition),
			specificity: conditionSpecificity(condition),
			declarations: canonical,
		})
	}
}

const collectInteractions = (
	map: Map<string, StyleEntry>,
	base: Condition,
	block: InteractionBlocks,
): void => {
	const keys: readonly InteractionKey[] = ["hover", "focus", "focusWithin", "focusVisible", "press"]
	for (const k of keys) {
		const sub = block[k]
		if (sub) addEntry(map, { ...base, interaction: k }, sub)
	}
}

const collectEnvScoped = (map: Map<string, StyleEntry>, base: Condition, block: EnvScopedBlock): void => {
	addEntry(map, base, block)
	collectInteractions(map, base, block)
	if (block.groupHover) addEntry(map, { ...base, group: { name: null, state: "hover" } }, block.groupHover)
	if (block.groupPress) addEntry(map, { ...base, group: { name: null, state: "press" } }, block.groupPress)
	if (block.groupFocusWithin) {
		addEntry(map, { ...base, group: { name: null, state: "focusWithin" } }, block.groupFocusWithin)
	}
	if (block.groupSelected) addEntry(map, { ...base, group: { name: null, state: "selected" } }, block.groupSelected)
	if (block.groups) {
		for (const [name, reaction] of Object.entries(block.groups)) {
			if (!reaction) continue
			if (reaction.hover) addEntry(map, { ...base, group: { name, state: "hover" } }, reaction.hover)
			if (reaction.press) addEntry(map, { ...base, group: { name, state: "press" } }, reaction.press)
			if (reaction.focusWithin) {
				addEntry(map, { ...base, group: { name, state: "focusWithin" } }, reaction.focusWithin)
			}
			if (reaction.selected) {
				addEntry(map, { ...base, group: { name, state: "selected" } }, reaction.selected)
				if (reaction.selected.hover) {
					addEntry(
						map,
						{ ...base, group: { name, state: "hover", selected: true } },
						reaction.selected.hover,
					)
				}
			}
		}
	}
	if (block.selected) {
		const selCond: Condition = { ...base, state: "selected" }
		addEntry(map, selCond, block.selected)
		collectInteractions(map, selCond, block.selected)
	}
	if (block.disabled) {
		addEntry(map, { ...base, state: "disabled" }, block.disabled)
	}
}

const sortEntries = (entries: Iterable<StyleEntry>): StyleEntry[] =>
	[...entries].sort((a, b) => a.tier - b.tier || a.specificity - b.specificity || a.key.localeCompare(b.key))

// Bundlers put the value in here. An app may have no types for Node.
declare const process: { readonly env: { readonly NODE_ENV?: string } }

/** Whether mistakes in a style are looked for as it is defined. In production that waits until it is used. */
const checksAtOnce = ((): boolean => {
	try {
		return process.env.NODE_ENV !== "production"
	} catch {
		return true
	}
})()

/**
 * A style whose content is made once something asks for it. An app defines all its styles as it starts and shows a
 * few of them, and without a JIT, as on an iPhone, making them all takes a third of that start.
 */
const lazyStyle = (make: () => readonly StyleEntry[], dynamicDecls?: CanonicalDeclarations): Style => {
	let sorted: readonly StyleEntry[] | undefined
	let hash: string | undefined
	// Own properties, so that two styles are equal to whoever compares values only where these are.
	const out: Style = {
		$style: true,
		get hash() {
			return (hash ??= hashString(
				stableJson(dynamicDecls ? { e: this.entries, d: dynamicDecls } : this.entries),
			))
		},
		get entries() {
			return (sorted ??= Object.freeze(sortEntries(make())))
		},
		...(dynamicDecls && Object.keys(dynamicDecls).length > 0 ? { dynamic: dynamicDecls } : {}),
	}
	return Object.freeze(out)
}

/** `lazyStyle` of a definition, which may turn out to be wrong. */
export const defineStyle = (make: () => StyleDef): Style => {
	const out = lazyStyle(() => entriesOf(make()))
	if (checksAtOnce) void out.entries
	return out
}

export const EMPTY_STYLE: Style = lazyStyle(() => [])

/**
 * Define an immutable, canonicalized, cross-platform `Style` value.
 * Always returns a `Style` (never a function). Use `variants(...)` for parameterized styles.
 * `def` may be read later on, so it must not change.
 */
export function style(def: StyleDef): Style {
	return defineStyle(() => def)
}

const entriesOf = (def: StyleDef): readonly StyleEntry[] => {
	const map = new Map<string, StyleEntry>()
	collectEnvScoped(map, {}, def)
	if (def.compact) {
		collectEnvScoped(map, { sizeClass: "compact" }, def.compact)
		if (def.compact.light) collectEnvScoped(map, { sizeClass: "compact", scheme: "light" }, def.compact.light)
		if (def.compact.dark) collectEnvScoped(map, { sizeClass: "compact", scheme: "dark" }, def.compact.dark)
	}
	if (def.regular) {
		collectEnvScoped(map, { sizeClass: "regular" }, def.regular)
		if (def.regular.light) collectEnvScoped(map, { sizeClass: "regular", scheme: "light" }, def.regular.light)
		if (def.regular.dark) collectEnvScoped(map, { sizeClass: "regular", scheme: "dark" }, def.regular.dark)
	}
	if (def.light) {
		collectEnvScoped(map, { scheme: "light" }, def.light)
		if (def.light.compact) collectEnvScoped(map, { scheme: "light", sizeClass: "compact" }, def.light.compact)
		if (def.light.regular) collectEnvScoped(map, { scheme: "light", sizeClass: "regular" }, def.light.regular)
	}
	if (def.dark) {
		collectEnvScoped(map, { scheme: "dark" }, def.dark)
		if (def.dark.compact) collectEnvScoped(map, { scheme: "dark", sizeClass: "compact" }, def.dark.compact)
		if (def.dark.regular) collectEnvScoped(map, { scheme: "dark", sizeClass: "regular" }, def.dark.regular)
	}
	if (def.reducedMotion) {
		addEntry(map, { reducedMotion: true }, def.reducedMotion)
		collectInteractions(map, { reducedMotion: true }, def.reducedMotion)
	}
	return [...map.values()]
}

// ---------------------------------------------------------------------------
// Composition (WeakMap Trie Interned for Zero-Diff Renders!)
// ---------------------------------------------------------------------------

const mergeTwoCache = new WeakMap<Style, WeakMap<Style, Style>>()

const mergeTwoStyles = (a: Style, b: Style): Style => {
	if (a === EMPTY_STYLE) return b
	if (b === EMPTY_STYLE) return a
	if (a === b) return a
	let inner = mergeTwoCache.get(a)
	const cached = inner?.get(b)
	if (cached) return cached

	const map = new Map<string, StyleEntry>()
	for (const entry of a.entries) map.set(entry.key, entry)
	for (const entry of b.entries) {
		const prev = map.get(entry.key)
		if (prev) {
			const merged = mergeCanonical(prev.declarations, entry.declarations)
			// In the base bucket (tier 0), explicit `null` clears an earlier same-bucket write completely
			if (entry.tier === 0) {
				const cleaned: Record<string, unknown> = {}
				for (const [k, v] of Object.entries(merged)) {
					if (v !== null) cleaned[k] = v
				}
				if (Object.keys(cleaned).length === 0) {
					map.delete(entry.key)
				} else {
					map.set(entry.key, { ...prev, declarations: cleaned as CanonicalDeclarations })
				}
			} else {
				map.set(entry.key, { ...prev, declarations: merged })
			}
		} else {
			map.set(entry.key, entry)
		}
	}

	// Exact left-to-right precedence between static base (tier 0) and `dynamic`:
	// If `b` writes static tier-0 properties, they override any earlier `a.dynamic` keys!
	// If `b` writes `b.dynamic` properties, they override any earlier static tier-0 keys!
	const bBase = b.entries.find((e) => e.tier === 0)
	let mergedDyn: Record<string, unknown> | undefined = a.dynamic ? { ...a.dynamic } : undefined
	if (mergedDyn && bBase) {
		for (const k of Object.keys(bBase.declarations)) delete mergedDyn[k]
	}
	if (b.dynamic) {
		mergedDyn = mergedDyn ? { ...mergedDyn, ...b.dynamic } : { ...b.dynamic }
		// Remove shadowed keys from base entry so static bucket never conflicts with dynamic
		const baseEntry = map.get("")
		if (baseEntry) {
			const remaining: Record<string, unknown> = { ...baseEntry.declarations }
			for (const k of Object.keys(b.dynamic)) delete remaining[k]
			if (Object.keys(remaining).length === 0) map.delete("")
			else map.set("", { ...baseEntry, declarations: remaining as CanonicalDeclarations })
		}
	}
	if (mergedDyn) {
		// Explicit `null` in dynamic removes the property cleanly when no earlier tier-0 value remains
		for (const [k, v] of Object.entries(mergedDyn)) {
			if (v === null) delete mergedDyn[k]
		}
		if (Object.keys(mergedDyn).length === 0) mergedDyn = undefined
	}

	const result = lazyStyle(() => [...map.values()], mergedDyn as CanonicalDeclarations | undefined)
	const sysA = styleSystemMap.get(a)
	const sysB = styleSystemMap.get(b)
	if (sysA !== undefined && sysA === sysB) {
		styleSystemMap.set(result, sysA)
		if (layoutStyleSet.has(a) && layoutStyleSet.has(b)) {
			layoutStyleSet.add(result)
		}
	}
	if (!inner) {
		inner = new WeakMap()
		mergeTwoCache.set(a, inner)
	}
	inner.set(b, result)
	return result
}

/**
 * Compose any number of `Style` values left-to-right (last property wins per condition bucket).
 * Falsy values (`false`, `null`, `undefined`) are ignored. Interned via WeakMap so repeated
 * compositions in `view(h, model)` return the exact same object reference (`===`).
 */
export function composeStyles(...inputs: readonly StyleInput[]): Style {
	let acc: Style = EMPTY_STYLE
	const walk = (item: StyleInput) => {
		if (!item) return
		if (Array.isArray(item)) {
			for (const child of item) walk(child)
		} else {
			acc = mergeTwoStyles(acc, item as Style)
		}
	}
	for (const item of inputs) walk(item)
	return acc
}

// ---------------------------------------------------------------------------
// Tamagui-Style Variants (`variants(...)`) — ALWAYS Returns a Callable
// ---------------------------------------------------------------------------

export type StyleEntryInput = StyleDef | Style
export type VariantMap = Readonly<Record<string, Readonly<Record<string | number, StyleEntryInput>>>>

type VariantOptionKey<T> = keyof T extends infer K
	? K extends string | number
		? `${K}` extends "true" | "false"
			? boolean
			: K | `${K}`
		: never
	: never

export type VariantSelection<V extends VariantMap> = {
	readonly [K in keyof V]?: VariantOptionKey<V[K]> | undefined
}

export type CompoundCondition<V extends VariantMap> = {
	readonly [K in keyof V]?: VariantOptionKey<V[K]> | readonly VariantOptionKey<V[K]>[] | undefined
}

export interface CompoundVariant<V extends VariantMap> {
	readonly when: CompoundCondition<V>
	readonly style: StyleEntryInput
}

export interface VariantsDef<V extends VariantMap> {
	readonly base?: StyleEntryInput | undefined
	readonly variants: V
	readonly defaultVariants?: VariantSelection<NoInfer<V>> | undefined
	readonly compoundVariants?: readonly CompoundVariant<NoInfer<V>>[] | undefined
}

export interface VariantStyle<V extends VariantMap = VariantMap> {
	(selection?: VariantSelection<V>): Style
	readonly $variants: true
	readonly base: Style
	readonly defaultVariants: VariantSelection<V>
	/** All compiled static fragments (for static CSS/Swift/JSON extraction). */
	readonly allStyles: () => readonly Style[]
}

/** Extract the typed variant props accepted by a `variants(...)` or `ds.variants(...)` function. */
export type VariantProps<T> = T extends VariantStyle<infer V>
	? VariantSelection<V>
	: T extends { readonly $variants: true; (selection?: infer P): Style }
		? NonNullable<P>
		: never

export const isVariantStyle = (value: unknown): value is VariantStyle =>
	typeof value === "function" && "$variants" in value && (value as VariantStyle).$variants === true

const toStyle = (entry: StyleEntryInput): Style => (isStyle(entry) ? entry : style(entry))

/**
 * Define a parameterized style with typed variants, defaults, and compound variants.
 * Always returns a memoized callable `(props?) => Style`.
 */
export function variants<const V extends VariantMap>(def: VariantsDef<V>): VariantStyle<V> {
	const baseStyle = def.base ? toStyle(def.base) : EMPTY_STYLE
	const compiledVariants: Record<string, Record<string, Style>> = {}
	const isBooleanAxis = new Set<string>()
	const axisNames = Object.keys(def.variants)

	for (const axis of axisNames) {
		const options = def.variants[axis]!
		const compiledAxis: Record<string, Style> = {}
		const optKeys = Object.keys(options)
		if (optKeys.length > 0 && optKeys.every((k) => k === "true" || k === "false")) {
			isBooleanAxis.add(axis)
		}
		for (const [opt, optDef] of Object.entries(options)) {
			compiledAxis[opt] = toStyle(optDef)
		}
		compiledVariants[axis] = compiledAxis
	}

	const defaults = (def.defaultVariants ?? {}) as Readonly<Record<string, string | number | boolean | undefined>>
	for (const [axis, val] of Object.entries(defaults)) {
		if (val === undefined) continue
		if (!Object.hasOwn(compiledVariants, axis)) throw new Error(`Unknown defaultVariant axis "${axis}"`)
		const key = String(val)
		if (!isBooleanAxis.has(axis) && !Object.hasOwn(compiledVariants[axis]!, key)) {
			throw new Error(`Unknown defaultVariant "${axis}: ${key}"`)
		}
	}

	const compiledCompounds = (def.compoundVariants ?? []).map((c) => {
		const when = c.when as Readonly<Record<string, unknown>>
		for (const [axis, expected] of Object.entries(when)) {
			if (expected === undefined) continue
			if (!Object.hasOwn(compiledVariants, axis)) throw new Error(`Unknown compoundVariant axis "${axis}"`)
		}
		return { when, style: toStyle(c.style) }
	})

	const cache = new Map<string, Style>()
	const UNSET = "\x01"

	const fn = ((selection?: VariantSelection<V>): Style => {
		const sel = (selection ?? {}) as Readonly<Record<string, string | number | boolean | undefined>>
		const resolved: Record<string, string | undefined> = {}
		const keyParts: string[] = []
		for (const axis of axisNames) {
			const raw = sel[axis] !== undefined ? sel[axis] : defaults[axis]
			const str = raw === undefined ? (isBooleanAxis.has(axis) ? "false" : undefined) : String(raw)
			resolved[axis] = str
			keyParts.push(str ?? UNSET)
		}
		const cacheKey = keyParts.join("\0")
		const hit = cache.get(cacheKey)
		if (hit) return hit

		const chain: Style[] = [baseStyle]
		for (const axis of axisNames) {
			const val = resolved[axis]
			if (val !== undefined) {
				const s = compiledVariants[axis]?.[val]
				if (s) chain.push(s)
			}
		}
		for (const compound of compiledCompounds) {
			let matches = true
			for (const [axis, expected] of Object.entries(compound.when)) {
				if (expected === undefined) continue
				const actual = resolved[axis] ?? (isBooleanAxis.has(axis) ? "false" : undefined)
				if (Array.isArray(expected)) {
					if (!expected.some((v) => actual === String(v))) {
						matches = false
						break
					}
				} else if (actual !== String(expected)) {
					matches = false
					break
				}
			}
			if (matches) chain.push(compound.style)
		}

		const composed = composeStyles(...chain)
		cache.set(cacheKey, composed)
		return composed
	}) as VariantStyle<V>

	const allStyles = (): readonly Style[] => {
		const out: Style[] = []
		if (baseStyle !== EMPTY_STYLE) out.push(baseStyle)
		for (const axis of Object.values(compiledVariants)) {
			for (const s of Object.values(axis)) out.push(s)
		}
		for (const c of compiledCompounds) out.push(c.style)
		return out
	}

	return Object.assign(fn, {
		$variants: true as const,
		base: baseStyle,
		defaultVariants: (def.defaultVariants ?? {}) as VariantSelection<V>,
		allStyles,
	})
}

// ---------------------------------------------------------------------------
// Dynamic Runtime Styles (`dynamic(fn)`) — Zero CSS Rule Leaks!
// ---------------------------------------------------------------------------

/** Subset of `StyleDeclarations` supported dynamically at runtime with 100% Web/SwiftUI/JS parity. */
export type DynamicStyleDeclarations = Pick<
	StyleDeclarations,
	| "width"
	| "height"
	| "minWidth"
	| "maxWidth"
	| "minHeight"
	| "maxHeight"
	| "size"
	| "aspectRatio"
	| "padding"
	| "paddingX"
	| "paddingY"
	| "paddingTop"
	| "paddingBottom"
	| "paddingStart"
	| "paddingEnd"
	| "margin"
	| "marginX"
	| "marginY"
	| "marginTop"
	| "marginBottom"
	| "marginStart"
	| "marginEnd"
	| "gap"
	| "columnGap"
	| "rowGap"
	| "grow"
	| "shrink"
	| "radius"
	| "radiusTop"
	| "radiusBottom"
	| "radiusStart"
	| "radiusEnd"
	| "radiusTopStart"
	| "radiusTopEnd"
	| "radiusBottomStart"
	| "radiusBottomEnd"
	| "background"
	| "backgroundOverlay"
	| "color"
	| "borderColor"
	| "borderWidth"
	| "opacity"
	| "scale"
	| "rotate"
	| "translateX"
	| "translateY"
	| "fontSize"
	| "lineHeight"
	| "letterSpacing"
	| "zIndex"
	| "hidden"
	| "pointerEvents"
>

export interface DynamicStyle<Args extends readonly unknown[] = readonly unknown[]> {
	(...args: Args): Style
	readonly $dynamic: true
}

export const isDynamicStyle = (value: unknown): value is DynamicStyle =>
	typeof value === "function" && "$dynamic" in value && (value as DynamicStyle).$dynamic === true

/**
 * Define a runtime-computed style (e.g. progress bar width, virtual scroll translateY, user hex).
 * Values are applied via inline CSS variables on Web (zero CSS rule leaks) and directly on Native.
 */
export function dynamic<Args extends readonly unknown[]>(
	fn: (...args: Args) => DynamicStyleDeclarations,
): DynamicStyle<Args> {
	const wrapped = ((...args: Args): Style => {
		const canonical = normalizeDeclarations(fn(...args))
		return lazyStyle(() => [], canonical)
	}) as DynamicStyle<Args>
	return Object.assign(wrapped, { $dynamic: true as const })
}

// ---------------------------------------------------------------------------
// Co-located Stylesheets (`createStyles(...)`) — StyleX `stylex.create`
// ---------------------------------------------------------------------------

export type StyleSheetEntry = StyleDef | Style | VariantStyle<any> | DynamicStyle<any>
export type StyleSheetInput = Readonly<Record<string, StyleSheetEntry>>

export type CompiledStyleSheet<M extends StyleSheetInput> = {
	readonly [K in keyof M]: M[K] extends VariantStyle<infer V>
		? VariantStyle<V>
		: M[K] extends DynamicStyle<infer A>
			? DynamicStyle<A>
			: Style
}

/**
 * Define a co-located map of static styles, `variants(...)`, and `dynamic(...)` helpers.
 * Plain objects compile to `Style` values; `variants(...)` and `dynamic(...)` remain callables.
 */
export function createStyles<const M extends StyleSheetInput>(sheet: M): CompiledStyleSheet<M> {
	const out: Record<string, unknown> = {}
	for (const [k, v] of Object.entries(sheet)) {
		if (isStyle(v) || isVariantStyle(v) || isDynamicStyle(v)) {
			out[k] = v
		} else {
			out[k] = style(v as StyleDef)
		}
	}
	return Object.freeze(out) as CompiledStyleSheet<M>
}

type StyleCollectionEntry =
	| Style
	| { readonly $variants: true; readonly allStyles: () => readonly Style[] }
	| { readonly $dynamic: true; readonly base?: Style | undefined }

/** Collect every static `Style` from a list of `Style`, `VariantStyle`, or `createStyles` maps (for static extraction). */
export type StyleCollectionItem = StyleCollectionEntry | Readonly<Record<string, StyleCollectionEntry>>

export const collectStaticStyles = (items: readonly StyleCollectionItem[] | undefined): Style[] => {
	if (!items) return []
	const out: Style[] = []
	const seen = new Set<string>()
	const push = (s: Style) => {
		if (seen.has(s.hash)) return
		seen.add(s.hash)
		out.push(s)
	}
	for (const item of items) {
		if (isStyle(item)) push(item)
		else if (isVariantStyle(item)) {
			for (const s of item.allStyles()) push(s)
		} else if (isDynamicStyle(item)) {
			const base = (item as { readonly base?: unknown }).base
			if (isStyle(base)) push(base)
		} else if (item && typeof item === "object") {
			for (const v of Object.values(item)) {
				if (isStyle(v)) push(v)
				else if (isVariantStyle(v)) {
					for (const s of v.allStyles()) push(s)
				} else if (isDynamicStyle(v)) {
					const base = (v as { readonly base?: unknown }).base
					if (isStyle(base)) push(base)
				}
			}
		}
	}
	return out
}
