/**
 * `@mapletechlabs/tessera/style` — Unified Tamagui + StyleX cross-platform styling engine.
 *
 * Public authoring surface (zero leaked compiler/wire internals):
 * - `defineTokens(defs)` + `.extend((t, p) => ...)` — typed `TokenRef`s
 * - `createTheme(base, overrides)`                  — sparse delta scoped themes
 * - `style(def)` / `variants(def)` / `dynamic(fn)` / `createStyles(map)` / `composeStyles(...)`
 * - `alpha`, `mix`, `offset`, `neg`, `linearGradient`, `spring`
 * - `createEngine(tokens, options?)` & `validateTokens` / `validateTokensResult`
 */

import { Schema } from "effect"
import { isStyle, isStyleInput, type Style, type StyleInput } from "./style.ts"
import { isTheme, type AnyTheme } from "./theme.ts"

/** Effect `Schema` for passing a composable `StyleInput` through `@effect/ui` component props. */
export const StyleInputSchema: Schema.declare<StyleInput> = Schema.declare(isStyleInput)

/** Effect `Schema` for passing a strict compiled `Style` through `@effect/ui` component props. */
export const StyleSchema: Schema.declare<Style> = Schema.declare(isStyle)

/** Effect `Schema` for passing a scoped `Theme` (`AnyTheme | false | null | undefined`) through `@effect/ui` props. */
export const ThemeInputSchema: Schema.declare<AnyTheme | false | null | undefined> = Schema.declare(
	(u): u is AnyTheme | false | null | undefined => u === undefined || u === false || u === null || isTheme(u),
)

/** Effect `Schema` for passing an interaction group (`string | boolean | null | undefined`) through `@effect/ui` props. */
export const GroupInputSchema: Schema.declare<string | boolean | null | undefined> = Schema.declare(
	(u): u is string | boolean | null | undefined =>
		u === undefined || u === null || typeof u === "boolean" || typeof u === "string",
)

/** Reusable `Schema.Struct` fields for universal `style`, `theme`, and `group` props on any `@effect/ui` component. */
export const stylePropsFields = {
	style: Schema.optional(StyleInputSchema),
	theme: Schema.optional(ThemeInputSchema),
	group: Schema.optional(GroupInputSchema),
} as const

// Color utilities
export { parseColor, toHex, type Rgba } from "./color.ts"

// Errors
export {
	ArtifactDecodeError,
	formatStyleIssue,
	StyleContractError,
	StyleValidationError,
	type StyleError,
	type StyleIssue,
} from "./errors.ts"

// Value expressions & types
export {
	alpha,
	isSpringSpec,
	isTokenRef,
	linearGradient,
	mix,
	neg,
	offset,
	sizeClasses,
	spring,
	type BorderEdgeDef,
	type ColorExpr,
	type ColorInput,
	type ColorLiteral,
	type ColorScheme,
	type FocusRingDef,
	type GlassVariant,
	type GradientStop,
	type GridColumnsDef,
	type HostColorDef,
	type HostDeclarations,
	type HostSchemeDef,
	type KeyframeStop,
	type Length,
	type LinearGradient,
	type MaterialDef,
	type MaxSizeLength,
	type MixSpace,
	type MotionDef,
	type NegLength,
	type OffsetLength,
	type OverlayAnchor,
	type Percent,
	type PinDef,
	type RadiusLength,
	type RingDef,
	type ShadowLayer,
	type SizeClass,
	type SizeLength,
	type SpringSpec,
	type StyleColor,
	type TextTokenDef,
	type ThemedColor,
	type ThemedShadow,
	type TokenCategory,
	type TokenRef,
	type TransitionProperty,
	type TransitionSpec,
	type TypeMetrics,
} from "./values.ts"

// Tokens
export {
	defineTokens,
	validateTokens,
	validateTokensResult,
	type FontInput,
	type TokenDefinitions,
	type TokenOverrides,
	type TokenSchema,
	type TokenSystem,
} from "./tokens.ts"

// Themes
export {
	createTheme,
	isTheme,
	type AnyTheme,
	type RuntimeColorOverrides,
	type Theme,
	type ThemeColorScheme,
	type ThemeOverrides,
	type ThemeOverridesInput,
} from "./theme.ts"

// Styles, Variants, Dynamic, Composition
export {
	composeStyles,
	createStyles,
	dynamic,
	EMPTY_STYLE,
	isDynamicStyle,
	isStyle,
	isStyleInput,
	isVariantStyle,
	style,
	variants,
	type AlignValue,
	type BorderStyleValue,
	type BorderWidthValue,
	type CompiledStyleSheet,
	type CompoundCondition,
	type CompoundVariant,
	type Condition,
	type CornerShapeValue,
	type CursorValue,
	type DynamicStyle,
	type DynamicStyleDeclarations,
	type EnvScopedBlock,
	type GroupReactionBlock,
	type GroupStateKey,
	type InteractionBlocks,
	type InteractionKey,
	type JustifyValue,
	type LayoutMode,
	type LeafBlock,
	type MotionBindings,
	type MotionTrigger,
	type ObjectFitValue,
	type OverflowValue,
	type OverflowWrapValue,
	type PrimitiveStateKey,
	type ReducedMotionBlock,
	type SchemeBlock,
	type SelectedBlock,
	type SizeClassBlock,
	type Style,
	type StyleDeclarations,
	type StyleDef,
	type StyleEntryInput,
	type StyleInput,
	type StyleSheetEntry,
	type StyleSheetInput,
	type TextAlignValue,
	type TextWrapValue,
	type VariantMap,
	type VariantProps,
	type VariantsDef,
	type VariantSelection,
	type VariantStyle,
	type WhiteSpaceValue,
} from "./style.ts"

// Runtime Engine & Inspector
export {
	createEngine,
	type ColorMode,
	type CreateEngineOptions,
	type InspectionEntry,
	type ResolveContext,
	type ResolvedBorderEdge,
	type ResolvedColor,
	type ResolvedFocusRing,
	type ResolvedGradient,
	type ResolvedInteractive,
	type ResolvedMaterial,
	type ResolvedRing,
	type ResolvedShadowLayer,
	type ResolvedSize,
	type ResolvedStyle,
	type ResolvedTransition,
	type StyleEngine,
	type StyleInspection,
	type StylePatch,
	type SymbolicColor,
} from "./engine.ts"

// Strict Token-Closed Design Systems
export {
	createDesignSystem,
	MeasuredLength,
	type AnyDesignSystem,
	type BrandedDynamicStyle,
	type BrandedLinearGradient,
	type BrandedNegLength,
	type BrandedRefMap,
	type BrandedStyle,
	type BrandedStyleInput,
	type BrandedTheme,
	type BrandedThemeInput,
	type BrandedTokenRef,
	type BrandedTokenSystem,
	type BrandedVariantStyle,
	type CompiledBrandedStyleSheet,
	type DesignSystem,
	type DesignSystemConfig,
	type DesignSystemScalesInput,
	type ExtractScaleSchema,
	type FocusRingScaleDef,
	type LayoutStyle,
	type LayoutStyleInput,
	type ScaleCategory,
	type ScaleRef,
	type ScaleRefMap,
	type ScaleSchema,
	type StrictBorderEdgeDef,
	type StrictBorderWidth,
	type StrictColor,
	type StrictCompoundCondition,
	type StrictCompoundVariant,
	type StrictDynamicDeclarations,
	type StrictEnvScopedBlock,
	type StrictGridColumnsDef,
	type StrictGroupReactionBlock,
	type StrictInteractionBlocks,
	type StrictLayoutBaseDeclarations,
	type StrictLayoutDeclarations,
	type StrictLayoutDef,
	type StrictMargin,
	type StrictMaxSize,
	type StrictMotionBindings,
	type StrictPinDef,
	type StrictRadius,
	type StrictReducedMotionBlock,
	type StrictRingDef,
	type StrictSelectedBlock,
	type StrictSize,
	type StrictSpace,
	type StrictStyleDeclarations,
	type StrictStyleDef,
	type StrictStyleEntryInput,
	type StrictStyleSheetEntry,
	type StrictStyleSheetInput,
	type StrictTransitionSpec,
	type StrictVariantMap,
	type StrictVariantSelection,
	type StrictVariantsDef,
} from "./designSystem.ts"
