/**
 * `@mapletechlabs/tessera/json` — Host-neutral JSON v4 artifact serializer & strict `effect/Schema` decoder.
 *
 * Format: `{ kind: "tessera.style", version: 4, root: WireTheme, themes: WireTheme[], styles: Record<string, Style> }`
 */
import { Effect, Result, Schema as S } from "effect"
import { ArtifactDecodeError, StyleValidationError, type StyleIssue } from "../src/style/errors.ts"
import type { Style } from "../src/style/style.ts"
import {
	getThemeData,
	rootToWireTheme,
	themeToWireTheme,
	validateThemeData,
	type AnyTheme,
	type RuntimeColorOverrides,
	type ThemeData,
	type WireTheme,
} from "../src/style/theme.ts"
import { getTokenData, validateTokenData, type TokenSystem } from "../src/style/tokens.ts"

export interface StyleArtifact {
	readonly kind: "tessera.style"
	readonly version: 4
	readonly root: WireTheme
	readonly themes: readonly WireTheme[]
	readonly styles: Readonly<Record<string, Style>>
}

export interface GenerateJsonOptions {
	readonly tokens: TokenSystem<any>
	readonly themes?: readonly AnyTheme[] | undefined
	readonly styles?: Readonly<Record<string, Style>> | undefined
	readonly overrides?: RuntimeColorOverrides | undefined
	readonly pretty?: boolean | undefined
}

const WireRgbaSchema = S.Tuple([S.Finite, S.Finite, S.Finite, S.Finite])
const WireThemedRgbaSchema = S.Struct({ light: WireRgbaSchema, dark: WireRgbaSchema })
const WireShadowLayerSchema = S.Struct({
	x: S.Finite,
	y: S.Finite,
	blur: S.Finite,
	spread: S.Finite,
	color: WireRgbaSchema,
	inset: S.optionalKey(S.Boolean),
})
const TypeMetricsSchema = S.Struct({
	size: S.Finite,
	lineHeight: S.Finite,
	tracking: S.optionalKey(S.Finite),
})
const WireTextTokenSchema = S.Struct({
	compact: TypeMetricsSchema,
	regular: TypeMetricsSchema,
	font: S.optionalKey(S.Literals(["sans", "mono"])),
	weight: S.optionalKey(S.Int),
	uppercase: S.optionalKey(S.Boolean),
	numeric: S.optionalKey(S.Boolean),
})
const WireMaterialSchema = S.Struct({
	variant: S.Literals(["regular", "clear", "tinted"]),
	fallback: WireThemedRgbaSchema,
	tint: S.optionalKey(WireThemedRgbaSchema),
})
const WireThemeSchema = S.Struct({
	id: S.String,
	name: S.optionalKey(S.String),
	parentId: S.optionalKey(S.String),
	colorScheme: S.optionalKey(S.Literals(["light", "dark"])),
	regularBreakpoint: S.optionalKey(S.Finite),
	radiusScale: S.optionalKey(S.Finite),
	color: S.optionalKey(S.Record(S.String, WireThemedRgbaSchema)),
	hostColor: S.optionalKey(S.Record(S.String, WireThemedRgbaSchema)),
	space: S.optionalKey(S.Record(S.String, S.Finite)),
	radius: S.optionalKey(S.Record(S.String, S.Finite)),
	duration: S.optionalKey(S.Record(S.String, S.Finite)),
	easing: S.optionalKey(S.Record(S.String, S.Tuple([S.Finite, S.Finite, S.Finite, S.Finite]))),
	weight: S.optionalKey(S.Record(S.String, S.Int)),
	text: S.optionalKey(S.Record(S.String, WireTextTokenSchema)),
	shadow: S.optionalKey(
		S.Record(
			S.String,
			S.Struct({ light: S.Array(WireShadowLayerSchema), dark: S.Array(WireShadowLayerSchema) }),
		),
	),
	material: S.optionalKey(S.Record(S.String, WireMaterialSchema)),
})

const TokenRefSchema = S.Struct({ $token: S.String, name: S.String })
const LengthSchema = S.Union([
	S.Finite,
	TokenRefSchema,
	S.Struct({ $op: S.Literal("offset"), token: TokenRefSchema, px: S.Finite }),
	S.Struct({ $op: S.Literal("neg"), token: TokenRefSchema }),
])
const SizeLengthSchema = S.Union([LengthSchema, S.String])
const RadiusSchema = S.Union([S.Finite, TokenRefSchema])
const ColorValueSchema = S.Union([S.String, TokenRefSchema, S.Record(S.String, S.Unknown)])
const OpacitySchema = S.Finite.check(S.isGreaterThanOrEqualTo(0), S.isLessThanOrEqualTo(1))
const WeightSchema = S.Union([
	S.Int.check(S.isGreaterThanOrEqualTo(1), S.isLessThanOrEqualTo(1000)),
	TokenRefSchema,
])
const LineClampSchema = S.Int.check(S.isGreaterThanOrEqualTo(1))
const TierSchema = S.Int.check(S.isGreaterThanOrEqualTo(0), S.isLessThanOrEqualTo(8))
const SpecSchema = S.Int.check(S.isGreaterThanOrEqualTo(0))

const CanonicalDeclarationsSchema = S.Struct({
	layout: S.optionalKey(S.Literals(["row", "column", "inline-row", "grid", "contents"])),
	columns: S.optionalKey(S.NullOr(S.Union([S.Int, S.Struct({ minWidth: LengthSchema, mode: S.optionalKey(S.Literals(["fill", "fit"])) })]))),
	wrap: S.optionalKey(S.Boolean),
	align: S.optionalKey(S.Literals(["start", "center", "end", "stretch", "baseline"])),
	alignSelf: S.optionalKey(S.Literals(["start", "center", "end", "stretch", "baseline"])),
	justify: S.optionalKey(S.Literals(["start", "center", "end", "between", "around", "evenly"])),
	columnGap: S.optionalKey(LengthSchema),
	rowGap: S.optionalKey(LengthSchema),
	grow: S.optionalKey(S.Finite),
	shrink: S.optionalKey(S.Finite),
	hidden: S.optionalKey(S.Boolean),
	width: S.optionalKey(SizeLengthSchema),
	height: S.optionalKey(SizeLengthSchema),
	minWidth: S.optionalKey(S.NullOr(SizeLengthSchema)),
	maxWidth: S.optionalKey(S.NullOr(SizeLengthSchema)),
	minHeight: S.optionalKey(S.NullOr(SizeLengthSchema)),
	maxHeight: S.optionalKey(S.NullOr(SizeLengthSchema)),
	aspectRatio: S.optionalKey(S.NullOr(S.Finite)),
	paddingTop: S.optionalKey(S.NullOr(LengthSchema)),
	paddingBottom: S.optionalKey(S.NullOr(LengthSchema)),
	paddingStart: S.optionalKey(S.NullOr(LengthSchema)),
	paddingEnd: S.optionalKey(S.NullOr(LengthSchema)),
	marginTop: S.optionalKey(S.NullOr(LengthSchema)),
	marginBottom: S.optionalKey(S.NullOr(LengthSchema)),
	marginStart: S.optionalKey(S.NullOr(LengthSchema)),
	marginEnd: S.optionalKey(S.NullOr(LengthSchema)),
	overflow: S.optionalKey(S.Literals(["visible", "clip", "scrollX", "scrollY", "scroll"])),
	scrollPadding: S.optionalKey(LengthSchema),
	scrollbar: S.optionalKey(S.Literals(["auto", "hidden"])),
	pin: S.optionalKey(S.NullOr(S.Union([S.Literal("fill"), S.Record(S.String, S.Unknown)]))),
	zIndex: S.optionalKey(S.NullOr(S.Finite)),
	pointerEvents: S.optionalKey(S.Literals(["auto", "none"])),
	material: S.optionalKey(S.NullOr(TokenRefSchema)),
	background: S.optionalKey(S.NullOr(ColorValueSchema)),
	backgroundOverlay: S.optionalKey(S.NullOr(ColorValueSchema)),
	backgroundGradient: S.optionalKey(S.NullOr(S.Record(S.String, S.Unknown))),
	color: S.optionalKey(S.NullOr(ColorValueSchema)),
	borderColor: S.optionalKey(S.NullOr(ColorValueSchema)),
	borderWidth: S.optionalKey(S.Finite),
	borderStyle: S.optionalKey(S.Literals(["solid", "dashed"])),
	borderTop: S.optionalKey(S.NullOr(S.Record(S.String, S.Unknown))),
	borderBottom: S.optionalKey(S.NullOr(S.Record(S.String, S.Unknown))),
	borderStart: S.optionalKey(S.NullOr(S.Record(S.String, S.Unknown))),
	borderEnd: S.optionalKey(S.NullOr(S.Record(S.String, S.Unknown))),
	divideColor: S.optionalKey(S.NullOr(ColorValueSchema)),
	divideInsetStart: S.optionalKey(LengthSchema),
	divideInsetEnd: S.optionalKey(LengthSchema),
	radiusTopStart: S.optionalKey(S.NullOr(RadiusSchema)),
	radiusTopEnd: S.optionalKey(S.NullOr(RadiusSchema)),
	radiusBottomStart: S.optionalKey(S.NullOr(RadiusSchema)),
	radiusBottomEnd: S.optionalKey(S.NullOr(RadiusSchema)),
	cornerShape: S.optionalKey(S.Literals(["round", "continuous"])),
	ring: S.optionalKey(S.NullOr(S.Record(S.String, S.Unknown))),
	focusRing: S.optionalKey(S.NullOr(S.Record(S.String, S.Unknown))),
	shadow: S.optionalKey(S.NullOr(S.Union([TokenRefSchema, S.Array(S.Record(S.String, S.Unknown))]))),
	opacity: S.optionalKey(OpacitySchema),
	scale: S.optionalKey(S.NullOr(S.Finite)),
	rotate: S.optionalKey(S.NullOr(S.Finite)),
	translateX: S.optionalKey(S.NullOr(SizeLengthSchema)),
	translateY: S.optionalKey(S.NullOr(SizeLengthSchema)),
	text: S.optionalKey(TokenRefSchema),
	font: S.optionalKey(S.NullOr(S.Union([S.Literals(["sans", "mono"]), TokenRefSchema]))),
	fontSize: S.optionalKey(S.NullOr(S.Finite)),
	fontWeight: S.optionalKey(S.NullOr(WeightSchema)),
	lineHeight: S.optionalKey(S.NullOr(S.Union([S.Finite, S.Struct({ multiple: S.Finite })]))),
	letterSpacing: S.optionalKey(S.NullOr(S.Union([S.Finite, S.Literal("wider")]))),
	italic: S.optionalKey(S.Boolean),
	uppercase: S.optionalKey(S.NullOr(S.Boolean)),
	textAlign: S.optionalKey(S.Literals(["start", "center", "end"])),
	textWrap: S.optionalKey(S.Literals(["wrap", "nowrap", "balance", "pretty"])),
	whiteSpace: S.optionalKey(S.Literals(["normal", "nowrap", "pre", "pre-wrap"])),
	overflowWrap: S.optionalKey(S.Literals(["normal", "anywhere", "break-word"])),
	lineClamp: S.optionalKey(S.NullOr(LineClampSchema)),
	truncate: S.optionalKey(S.Boolean),
	numeric: S.optionalKey(S.NullOr(S.Boolean)),
	selectable: S.optionalKey(S.Boolean),
	caretColor: S.optionalKey(S.NullOr(ColorValueSchema)),
	placeholderColor: S.optionalKey(S.NullOr(ColorValueSchema)),
	selectionBackground: S.optionalKey(S.NullOr(ColorValueSchema)),
	selectionColor: S.optionalKey(S.NullOr(ColorValueSchema)),
	objectFit: S.optionalKey(S.Literals(["cover", "contain", "fill", "none"])),
	objectPosition: S.optionalKey(S.String),
	cursor: S.optionalKey(
		S.Literals([
			"auto", "default", "pointer", "text", "not-allowed", "grab", "grabbing",
			"ew-resize", "ns-resize", "col-resize", "row-resize",
		]),
	),
	transition: S.optionalKey(S.NullOr(S.Record(S.String, S.Unknown))),
	motion: S.optionalKey(S.Record(S.String, S.NullOr(TokenRefSchema))),
	host: S.optionalKey(S.Record(S.String, S.Unknown)),
})

const ConditionSchema = S.Struct({
	scheme: S.optionalKey(S.Literals(["light", "dark"])),
	sizeClass: S.optionalKey(S.Literals(["compact", "regular"])),
	reducedMotion: S.optionalKey(S.Literal(true)),
	group: S.optionalKey(
		S.Struct({
			name: S.NullOr(S.String),
			state: S.Literals(["hover", "press", "focusWithin", "selected"]),
			selected: S.optionalKey(S.Literal(true)),
		}),
	),
	state: S.optionalKey(S.Literals(["selected", "disabled"])),
	interaction: S.optionalKey(S.Literals(["hover", "focus", "focusWithin", "focusVisible", "press"])),
})

const StyleEntrySchema = S.Struct({
	condition: ConditionSchema,
	key: S.String,
	tier: TierSchema,
	specificity: SpecSchema,
	declarations: CanonicalDeclarationsSchema,
})

const StyleSchema = S.Struct({
	$style: S.Literal(true),
	hash: S.String,
	entries: S.Array(StyleEntrySchema),
	dynamic: S.optionalKey(CanonicalDeclarationsSchema),
})

const ArtifactSchema = S.Struct({
	kind: S.Literal("tessera.style"),
	version: S.Literal(4),
	root: WireThemeSchema,
	themes: S.Array(WireThemeSchema),
	styles: S.Record(S.String, StyleSchema),
})

/** Pure synchronous JSON v4 serialization returning `Result<string, StyleValidationError>`. */
export const compileJsonResult = (
	options: GenerateJsonOptions,
): Result.Result<string, StyleValidationError> => {
	const data = getTokenData(options.tokens)
	const issues: StyleIssue[] = [...validateTokenData(data)]
	const orderedThemes: ThemeData[] = []
	const seenIds = new Set<string>()
	const collectTheme = (td: ThemeData) => {
		if (td.parent) collectTheme(td.parent)
		if (seenIds.has(td.id)) return
		seenIds.add(td.id)
		issues.push(...validateThemeData(td))
		orderedThemes.push(td)
	}
	for (const t of options.themes ?? []) collectTheme(getThemeData(t))
	if (issues.length > 0) return Result.fail(new StyleValidationError({ issues }))

	const artifact: StyleArtifact = {
		kind: "tessera.style",
		version: 4,
		root: rootToWireTheme(data, options.overrides),
		themes: orderedThemes.map((td) => themeToWireTheme(td, options.overrides)),
		styles: options.styles ?? {},
	}
	return Result.succeed(JSON.stringify(artifact, null, options.pretty ? 2 : undefined))
}

/** Effect-wrapped JSON v4 serializer. */
export const generateJson = (
	options: GenerateJsonOptions,
): Effect.Effect<string, StyleValidationError> => Effect.fromResult(compileJsonResult(options))

/** Pure synchronous JSON v4 decoder with strict `effect/Schema` validation (`onExcessProperty: "error"`). */
export const readJsonResult = (text: string): Result.Result<StyleArtifact, ArtifactDecodeError> => {
	let parsed: unknown
	try {
		parsed = JSON.parse(text)
	} catch (e) {
		return Result.fail(new ArtifactDecodeError({ reason: `Invalid JSON: ${(e as Error).message}` }))
	}
	const decoded = S.decodeUnknownResult(ArtifactSchema)(parsed, { onExcessProperty: "error" })
	if (Result.isFailure(decoded)) {
		return Result.fail(new ArtifactDecodeError({ reason: String(decoded.failure) }))
	}
	return Result.succeed(decoded.success as unknown as StyleArtifact)
}

/** Effect-wrapped JSON v4 decoder. */
export const readJson = (text: string): Effect.Effect<StyleArtifact, ArtifactDecodeError> =>
	Effect.fromResult(readJsonResult(text))
