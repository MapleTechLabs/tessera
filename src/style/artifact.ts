/** Runtime schema for the compiled format. Keep the decoder out of the evaluator's dependency graph. */
import * as S from "effect/Schema"
import {
	dataStates,
	interactionStates,
	sizeClasses,
	type CanonicalDeclarations,
	type ColorExpr,
} from "./schema.ts"

export const JSON_VERSION = 3
const {
	Struct: obj,
	Array: list,
	optionalKey: opt,
	NullOr: nullable,
	Union: union,
	Literals: oneOf,
	Literal: lit,
	String: str,
	Finite: num,
	Boolean: bool,
} = S
const dict = <V extends S.Constraint>(v: V) => S.Record(str, v)
const identifier = str.check(S.isPattern(/\S/))
const pair = <V extends S.Constraint>(v: V) => obj({ light: v, dark: v })
const expr: S.Codec<ColorExpr<string, string>> = S.suspend(() =>
	union([
		obj({ literal: str }),
		obj({ ref: identifier }),
		obj({ host: identifier }),
		obj({ mix: S.Tuple([expr, num, expr]), space: opt(oneOf(["oklab", "srgb"])) }),
		obj({ alpha: S.Tuple([expr, num]) }),
	]),
)
const fallback: S.Codec<ColorExpr<never, never>> = S.suspend(() =>
	union([
		obj({ literal: str }),
		obj({ mix: S.Tuple([fallback, num, fallback]), space: opt(oneOf(["oklab", "srgb"])) }),
		obj({ alpha: S.Tuple([fallback, num]) }),
	]),
)
const color = union([identifier, expr, pair(expr)])
const paint = opt(nullable(color))
const material = obj({ kind: lit("glass"), variant: oneOf(["regular", "clear"]), fallback: color })
const shadows = list(obj({ x: num, y: num, blur: num, spread: opt(num), color, inset: opt(bool) }))
const metrics = obj({ size: num, lineHeight: num, tracking: opt(num) })
const weight = union([str, S.Int])
const text = obj({
	compact: metrics,
	regular: metrics,
	font: opt(str),
	weight: opt(weight),
	uppercase: opt(bool),
	numeric: opt(bool),
})
const scheme = oneOf(["light", "dark"])
const hostColor = dict(obj({ fallback: pair(fallback), cssVar: opt(str) }))
const shadow = dict(union([pair(shadows), pair(str)]))
const offset = union([num, S.TemplateLiteral([S.Number, "%"])])
const pose = obj({ opacity: opt(num), x: opt(offset), y: opt(offset), scale: opt(num) })
const tokens = obj({
	palette: dict(str),
	color: dict(pair(expr)),
	hostColor: opt(hostColor),
	hostScheme: opt(dict(obj({ fallback: scheme, cssVar: opt(str) }))),
	font: obj({ sans: str, mono: str, sansFeatures: opt(str), monoFeatures: opt(str), weight: dict(S.Int) }),
	text: dict(text),
	space: dict(num),
	radius: dict(num),
	duration: dict(num),
	easing: dict(S.Tuple([num, num, num, num])),
	material: opt(dict(material)),
	shadow,
	keyframes: dict(list(obj({ at: num, pose, easing: opt(str) }))),
	motion: dict(
		obj({
			keyframes: identifier,
			duration: identifier,
			easing: identifier,
			delay: opt(str),
			repeat: opt(lit("forever")),
		}),
	),
	reducedMotion: lit("instant"),
	regularBreakpoint: opt(num),
	hostPalette: opt(list(obj({ prefix: str, cssPrefix: str }))),
})
const overrides = obj({
	color: opt(dict(union([expr, pair(expr)]))),
	hostColor: opt(hostColor),
	space: opt(dict(num)),
	radius: opt(dict(num)),
	text: opt(dict(text)),
	material: opt(dict(material)),
	shadow: opt(shadow),
	duration: opt(dict(num)),
})
const px = obj({ kind: lit("px"), px: num })
const length = union([px, obj({ kind: lit("step"), step: identifier, offset: opt(num), negate: opt(bool) })])
const dimension = union([length, obj({ kind: lit("pct"), pct: num })])
const full = obj({ kind: lit("full") })
const size = opt(nullable(union([dimension, full, obj({ kind: lit("auto") })])))
const max = opt(nullable(union([dimension, full, obj({ kind: lit("none") })])))
const radius = opt(union([px, obj({ kind: lit("token"), token: identifier })]))
const pin = union([
	obj({ at: lit("fill"), top: opt(length), bottom: opt(length), start: opt(length), end: opt(length) }),
	obj({
		at: oneOf([
			"topStart",
			"top",
			"topEnd",
			"start",
			"center",
			"end",
			"bottomStart",
			"bottom",
			"bottomEnd",
		]),
		offsetX: opt(length),
		offsetY: opt(length),
	}),
])
const columns = union([
	obj({ kind: lit("equal") }),
	obj({ kind: lit("fixed"), count: S.Int }),
	obj({ kind: lit("adaptive"), minWidth: length, fit: oneOf(["fill", "fit"]) }),
])
const host = obj({
	web: opt(dict(nullable(union([str, num])))),
	rune: opt(dict(nullable(union([str, num, bool])))),
	swift: opt(
		obj({
			material: opt(nullable(oneOf(["ultraThin", "thin", "regular", "thick", "chrome"]))),
			hoverEffect: opt(nullable(oneOf(["automatic", "highlight", "lift"]))),
			focusEffectDisabled: opt(nullable(bool)),
		}),
	),
})
const declarations = obj({
	layout: opt(oneOf(["row", "column", "inline-row", "grid", "contents"])),
	columns: opt(nullable(columns)),
	wrap: opt(bool),
	align: opt(oneOf(["start", "center", "end", "stretch", "baseline"])),
	alignSelf: opt(nullable(oneOf(["start", "center", "end", "stretch"]))),
	justify: opt(oneOf(["start", "center", "end", "between"])),
	columnGap: opt(length),
	rowGap: opt(length),
	grow: opt(bool),
	shrink: opt(bool),
	hidden: opt(bool),
	divideColor: paint,
	divideInsetStart: opt(nullable(length)),
	divideInsetEnd: opt(nullable(length)),
	width: size,
	height: size,
	minWidth: size,
	minHeight: size,
	maxWidth: max,
	maxHeight: max,
	aspectRatio: opt(nullable(num)),
	paddingTop: opt(length),
	paddingBottom: opt(length),
	paddingStart: opt(length),
	paddingEnd: opt(length),
	marginTop: opt(length),
	marginBottom: opt(length),
	marginStart: opt(length),
	marginEnd: opt(length),
	overflow: opt(oneOf(["visible", "clip", "scrollX", "scrollY", "scroll"])),
	scrollPadding: opt(nullable(length)),
	scrollbar: opt(oneOf(["auto", "hidden"])),
	pin: opt(nullable(pin)),
	zIndex: opt(nullable(num)),
	pointerEvents: opt(oneOf(["auto", "none"])),
	material: opt(nullable(identifier)),
	background: paint,
	backgroundOverlay: paint,
	backgroundGradient: opt(nullable(obj({ angle: num, stops: list(obj({ color, at: num })) }))),
	color: paint,
	borderColor: paint,
	borderWidth: opt(num),
	borderStyle: opt(union([oneOf(["solid", "dashed"]), obj({ dash: S.Tuple([num, num]) })])),
	ruleBottom: paint,
	ruleTop: paint,
	ruleStart: paint,
	radiusTopStart: radius,
	radiusTopEnd: radius,
	radiusBottomStart: radius,
	radiusBottomEnd: radius,
	cornerShape: opt(oneOf(["round", "continuous"])),
	ring: opt(nullable(obj({ color, width: opt(num), inset: opt(bool) }))),
	focusRing: opt(nullable(obj({ color, width: opt(num), offset: opt(num) }))),
	shadow: opt(nullable(union([identifier, shadows]))),
	opacity: opt(num),
	scale: opt(nullable(num)),
	rotate: opt(nullable(num)),
	translateX: opt(nullable(dimension)),
	translateY: opt(nullable(dimension)),
	text: opt(identifier),
	font: opt(str),
	fontSize: opt(nullable(num)),
	leading: opt(nullable(union([length, obj({ kind: lit("multiple"), multiple: num })]))),
	tracking: opt(nullable(union([num, lit("wider")]))),
	weight: opt(nullable(weight)),
	italic: opt(bool),
	uppercase: opt(bool),
	textAlign: opt(oneOf(["start", "center", "end"])),
	textWrap: opt(oneOf(["wrap", "balance", "pretty"])),
	whitespace: opt(oneOf(["normal", "nowrap", "pre", "pre-wrap", "pre-line"])),
	overflowWrap: opt(oneOf(["normal", "anywhere"])),
	lineClamp: opt(nullable(S.Int)),
	numeric: opt(bool),
	selectable: opt(bool),
	stroke: opt(bool),
	caretColor: paint,
	placeholderColor: paint,
	selectionBackground: paint,
	selectionColor: paint,
	objectFit: opt(oneOf(["cover", "contain", "fill"])),
	objectPosition: opt(oneOf(["center", "top", "bottom"])),
	cursor: opt(oneOf(["default", "pointer", "text", "grab", "grabbing", "not-allowed", "ew-resize"])),
	transition: opt(nullable(identifier)),
	transitionEase: opt(nullable(identifier)),
	host: opt(host),
} satisfies Record<keyof CanonicalDeclarations, S.Constraint>)
const states = list(oneOf([...dataStates, ...interactionStates]))
const when = obj({
	options: dict(identifier),
	flags: list(identifier),
	states,
	unless: states,
	sizeClass: opt(oneOf(sizeClasses)),
	owner: opt(obj({ part: identifier, all: states, none: states })),
})
const use = obj({
	motion: identifier,
	part: opt(identifier),
	backdrop: opt(lit(true)),
	regular: opt(identifier),
	when: opt(dict(identifier)),
	stagger: opt(num),
	staggerAhead: opt(lit(true)),
})
const table = obj({
	target: obj({ kind: oneOf(["primitive", "role", "extension"]), name: identifier }),
	control: opt(identifier),
	parts: dict(
		obj({
			kind: oneOf(["part", "slot", "children", "pseudo"]),
			in: opt(identifier),
			layer: opt(oneOf(["overlay", "underlay"])),
			hoverGroup: opt(lit(true)),
		}),
	),
	options: dict(obj({ default: identifier, values: list(identifier) })),
	flags: list(identifier),
	inert: list(oneOf(dataStates)),
	hoverGroupParts: list(identifier),
	rootTriggersChildHover: bool,
	layers: list(obj({ when, part: nullable(identifier), declarations })),
	// Trigger names are checked by the linker. A finite record schema would reorder the bindings.
	motion: opt(dict(list(use))),
})
const program = obj({
	kind: lit("tessera.styles"),
	version: lit(JSON_VERSION),
	name: identifier,
	tokens,
	recipes: list(table),
	surfaces: list(
		obj({
			name: identifier,
			extends: opt(identifier),
			colorScheme: opt(union([scheme, obj({ hostScheme: identifier, cssVar: opt(str) })])),
			tokens: opt(overrides),
			recipes: list(table),
		}),
	),
})
export const ArtifactSchema = program
export const decodeArtifactResult = S.decodeUnknownResult(program, { onExcessProperty: "error" })
export const decodeArtifact = S.decodeUnknownSync(program, { onExcessProperty: "error" })
