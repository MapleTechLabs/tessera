/**
 * Tessera SwiftUI compiler (`docs/style-language.md`):
 * Compiles any `StyleSystem` (or legacy Hazel `(tokens, recipes)`) into clean, self-contained Swift:
 * - Pre-resolved extended-sRGB colour tables for base + every Surface (transitive closure evaluated in TS).
 * - First-class `SurfaceID` + SwiftUI `@Environment(\.tesseraSurface)` + `.tesseraSurface(_:)` propagation.
 * - Cross-platform Apple colour support (`#if canImport(UIKit)` / `#elseif canImport(AppKit)` in `"compat"`
 *   mode, or zero-UIKit `Color.Resolved` + `ShapeStyle` in `"modern"` mode for iOS 17+/macOS 14+).
 * - Uniform `RecipeTarget` (`primitive`, `extension`, `role`), structured `Shadow`, `LinearGradientSpec`,
 *   `FocusRingSpec`, `OverlayPin`, and non-ambiguous `.cleared` sentinels (no Swift `Optional.none` clash!).
 * - Generic API with optional `namespace`, `vocabularyEnums`, and `defaultPalette` (Hazel overload supplies
 *   Hazel's defaults so existing Hazel Swift codegen and tests stay 100% compatible).
 */
import { parseColor, type Rgba, toHex } from "../src/style/color.ts"
import {
	isInteractionState,
	normalizeDeclarations,
	normalizeRecipe,
	normalizeShadowToken,
	resolveSurfaceGraph,
	targetKey,
	targetOf,
} from "../src/style/normalize.ts"
import type {
	AnyRecipe,
	CanonicalDeclarations,
	CanonicalLength,
	CanonicalRadius,
	ColorExpr,
	ColorValue,
	Keyframe,
	Layer,
	MotionTrigger,
	MotionUse,
	Offset,
	ShadowLayer,
	StyleSystem,
	TokenNames,
	Tokens,
	TypeMetrics,
} from "../src/style/schema.ts"
import { dataStates, interactionStates, motionTriggers } from "../src/style/schema.ts"
import { hazelVocabularyEnums } from "../src/style/hazel/index.ts"
import {
	colorResolver,
	DEFAULT_THEME_CUSTOMIZATION,
	type ResolvedTheme,
	resolveTheme,
} from "../src/theme.ts"
import { MONO_ROLE } from "./css.ts"

export interface SwiftGenerateOptions {
	/** Top-level generated Swift enum namespace (default: `"TesseraTheme"` for Hazel, else `${PascalName}Theme`). */
	readonly namespace?: string
	/** Optional vocabulary string enums to emit (e.g. `hazelVocabularyEnums`). */
	readonly vocabularyEnums?: Readonly<Record<string, ReadonlyArray<string>>>
	/** Optional pre-resolved default runtime palette customization (Hazel). */
	readonly defaultPalette?: ResolvedTheme
	/** `"compat"` compiles on iOS + macOS via UIKit/AppKit conditional import; `"modern"` uses iOS 17+/macOS 14+ `Color.Resolved` + `ShapeStyle`. */
	readonly appleTarget?: "compat" | "modern"
}

const num = (value: number) => {
	const rounded = Math.round(value * 1e6) / 1e6
	return Number.isInteger(rounded) ? `${rounded}` : `${rounded}`
}
const rgba = (c: Rgba) => `RGBA(${num(c.r)}, ${num(c.g)}, ${num(c.b)}, ${num(c.a)})`
const str = (value: string) => JSON.stringify(value)
const swiftKeywords = new Set([
	"default",
	"case",
	"class",
	"func",
	"init",
	"let",
	"var",
	"in",
	"is",
	"extension",
	"none",
	"open",
	"public",
	"internal",
	"static",
	"self",
])
const ident = (name: string) => {
	const camel = name
		.replace(/[-.:/](\w)/g, (_, c: string) => c.toUpperCase())
		.replace(/^(\d)/, "s$1")
	return swiftKeywords.has(camel) ? `\`${camel}\`` : camel
}
const pascal = (name: string) => {
	const camel = name.replace(/[-.:/](\w)/g, (_, c: string) => c.toUpperCase())
	return camel.charAt(0).toUpperCase() + camel.slice(1)
}

const enumOf = (name: string, values: ReadonlyArray<string>) =>
	`    public enum ${name}: String, CaseIterable, Sendable {\n${values.map((v) => `        case ${ident(v)} = ${str(v)}`).join("\n")}\n    }`

const isStyleSystem = (value: Tokens | StyleSystem<Tokens, any, any>): value is StyleSystem<Tokens, any, any> =>
	"tokens" in value && "recipes" in value

const resolveColorValueRgba = (
	resolve: (expr: ColorExpr<string, string>, scheme: "light" | "dark") => Rgba,
	value: ColorValue<string, string>,
	scheme: "light" | "dark",
): Rgba => {
	if (value === "transparent") return { r: 0, g: 0, b: 0, a: 0 }
	if (typeof value === "string") return resolve({ ref: value }, scheme)
	if ("light" in value && "dark" in value) return resolve(value[scheme], scheme)
	return resolve(value, scheme)
}

const shadowLayersSwift = (
	resolve: (expr: ColorExpr<string, string>, scheme: "light" | "dark") => Rgba,
	layers: ReadonlyArray<ShadowLayer<string, string>>,
	scheme: "light" | "dark",
): ReadonlyArray<string> =>
	layers.map((l) => {
		const c = resolveColorValueRgba(resolve, l.color, scheme)
		return `Shadow(inset: ${l.inset === true}, x: ${num(l.x)}, y: ${num(l.y)}, blur: ${num(l.blur)}, spread: ${num(l.spread ?? 0)}, color: ${rgba(c)})`
	})

const swiftTargetExpr = (recipe: AnyRecipe<any, any>): string => {
	const t = targetOf(recipe)
	if (t.kind === "primitive") return `.primitive(${str(t.name)})`
	if (t.kind === "extension") return `.\`extension\`(${str(t.name)})`
	return `.role(${str(t.name)})`
}

const STYLE_FIELD_ORDER: ReadonlyArray<string> = [
	"layout",
	"align",
	"justify",
	"background",
	"color",
	"borderColor",
	"borderWidth",
	"baseRadius",
	"ring",
	"divider",
	"ruleTop",
	"divideColor",
	"paddingX",
	"paddingY",
	"paddingStart",
	"paddingEnd",
	"paddingTop",
	"paddingBottom",
	"gap",
	"rowGap",
	"marginBottom",
	"marginTop",
	"marginX",
	"marginStart",
	"marginEnd",
	"bleedX",
	"minHeight",
	"maxHeight",
	"size",
	"height",
	"text",
	"fontSize",
	"leading",
	"strong",
	"numeric",
	"opacity",
	"shadow",
	"truncate",
	"nowrap",
	"wrap",
	"fill",
	"fillHeight",
	"grow",
	"shrink",
	"transition",
	"weight",
	"uppercase",
	"textAlign",
	"lineClamp",
	"overflow",
	"minWidth",
	"maxWidth",
	"transitionEase",
	"width",
	"hidden",
	"borderStyle",
	"tracking",
	"mono",
	"baseRadiusTop",
	"scale",
	"rotate",
	"focusRing",
	"backgroundOverlay",
	"backgroundGradient",
	"cornerShape",
	"aspectRatio",
	"zIndex",
	"allowsHitTesting",
	"objectFit",
	"objectPosition",
]
const STYLE_FIELD_RANK = new Map(STYLE_FIELD_ORDER.map((k, i) => [k, i]))

export function generateSwift(system: StyleSystem<Tokens, any, any>, options?: SwiftGenerateOptions): string
export function generateSwift(
	tokens: Tokens,
	recipes: ReadonlyArray<AnyRecipe<any, any>>,
	options?: SwiftGenerateOptions,
): string
export function generateSwift(
	first: StyleSystem<Tokens, any, any> | Tokens,
	second?: ReadonlyArray<AnyRecipe<any, any>> | SwiftGenerateOptions,
	third?: SwiftGenerateOptions,
): string {
	const legacyCall = !isStyleSystem(first)
	const system: StyleSystem<Tokens, any, any> = legacyCall
		? { name: "tessera", tokens: first, recipes: (second as ReadonlyArray<AnyRecipe<any, any>>) ?? [] }
		: first
	const options: SwiftGenerateOptions = legacyCall
		? (third ?? {})
		: ((second as SwiftGenerateOptions | undefined) ?? {})

	const namespace =
		options.namespace ?? (legacyCall ? "TesseraTheme" : `${pascal(system.name)}Theme`)
	const appleTarget = options.appleTarget ?? "compat"
	const vocabEnums = options.vocabularyEnums ?? (legacyCall ? hazelVocabularyEnums : {})
	const tokens = system.tokens
	const graph = resolveSurfaceGraph(system)
	const resolve = colorResolver(tokens)

	const spacePx = (step: string) => {
		const px = tokens.space[step]
		if (px === undefined) throw new Error(`Unknown space step ${step}`)
		return px
	}
	const canonicalLengthPx = (len: CanonicalLength): number => {
		if (len.kind === "px") return len.px
		const base = spacePx(len.step)
		return (len.negate ? -base : base) + (len.offset ?? 0)
	}
	const canonicalRadiusPx = (rad: CanonicalRadius): number => {
		if (rad.kind === "px") return rad.px
		return tokens.radius[rad.token] ?? 0
	}

	const colorExprSwift = (value: ColorValue<string, string>): string => {
		if (value === "transparent") return "Colors.clear"
		if (typeof value === "string") return `Colors.${ident(value)}`
		const light = resolveColorValueRgba(resolve, value, "light")
		const dark = resolveColorValueRgba(resolve, value, "dark")
		return `ThemedColor(light: ${rgba(light)}, dark: ${rgba(dark)})`
	}

	const style = (raw: Parameters<typeof normalizeDeclarations>[0]): string => {
		const d: CanonicalDeclarations = normalizeDeclarations(raw)
		const entries: Array<[string, string]> = []
		const add = (field: string, value: string) => entries.push([field, value])

		if (d.layout !== undefined) add("layout", `.${ident(d.layout)}`)
		if (d.align !== undefined) add("align", `.${d.align}`)
		if (d.justify !== undefined) add("justify", `.${d.justify}`)
		if (d.background !== undefined)
			add("background", d.background === null ? "Colors.clear" : colorExprSwift(d.background))
		if (d.color !== undefined && d.color !== null) add("color", colorExprSwift(d.color))
		if (d.borderColor !== undefined)
			add("borderColor", d.borderColor === null ? "Colors.clear" : colorExprSwift(d.borderColor))
		if (d.borderWidth !== undefined) add("borderWidth", num(d.borderWidth))

		const r0 = d.radiusTopStart
		const r1 = d.radiusTopEnd
		const r2 = d.radiusBottomEnd
		const r3 = d.radiusBottomStart
		if (
			r0 !== undefined &&
			JSON.stringify(r0) === JSON.stringify(r1) &&
			JSON.stringify(r0) === JSON.stringify(r2) &&
			JSON.stringify(r0) === JSON.stringify(r3)
		) {
			add("baseRadius", num(canonicalRadiusPx(r0)))
		} else if (r0 !== undefined && JSON.stringify(r0) === JSON.stringify(r1) && r2 === undefined && r3 === undefined) {
			add("baseRadiusTop", num(canonicalRadiusPx(r0)))
		} else if (r0 !== undefined) {
			add("baseRadius", num(canonicalRadiusPx(r0)))
		}

		if (d.ring !== undefined)
			add("ring", d.ring === null ? "Colors.clear" : colorExprSwift(d.ring.color))
		if (d.ruleBottom !== undefined)
			add("divider", d.ruleBottom === null ? "Colors.clear" : colorExprSwift(d.ruleBottom))
		if (d.ruleTop !== undefined)
			add("ruleTop", d.ruleTop === null ? "Colors.clear" : colorExprSwift(d.ruleTop))
		if (d.divideColor !== undefined)
			add("divideColor", d.divideColor === null ? "Colors.clear" : colorExprSwift(d.divideColor))

		// Padding (recompress symmetric edges cleanly into paddingX/Y for compact Style literals)
		const pStart = d.paddingStart !== undefined ? canonicalLengthPx(d.paddingStart) : undefined
		const pEnd = d.paddingEnd !== undefined ? canonicalLengthPx(d.paddingEnd) : undefined
		const pTop = d.paddingTop !== undefined ? canonicalLengthPx(d.paddingTop) : undefined
		const pBottom = d.paddingBottom !== undefined ? canonicalLengthPx(d.paddingBottom) : undefined
		if (pStart !== undefined && pStart === pEnd) add("paddingX", num(pStart))
		else {
			if (pStart !== undefined) add("paddingStart", num(pStart))
			if (pEnd !== undefined) add("paddingEnd", num(pEnd))
		}
		if (pTop !== undefined && pTop === pBottom) add("paddingY", num(pTop))
		else {
			if (pTop !== undefined) add("paddingTop", num(pTop))
			if (pBottom !== undefined) add("paddingBottom", num(pBottom))
		}

		if (d.columnGap !== undefined) add("gap", num(canonicalLengthPx(d.columnGap)))
		if (d.rowGap !== undefined) add("rowGap", num(canonicalLengthPx(d.rowGap)))

		const mStart = d.marginStart !== undefined ? canonicalLengthPx(d.marginStart) : undefined
		const mEnd = d.marginEnd !== undefined ? canonicalLengthPx(d.marginEnd) : undefined
		const mTop = d.marginTop !== undefined ? canonicalLengthPx(d.marginTop) : undefined
		const mBottom = d.marginBottom !== undefined ? canonicalLengthPx(d.marginBottom) : undefined
		if (mBottom !== undefined) add("marginBottom", num(mBottom))
		if (mTop !== undefined) add("marginTop", num(mTop))
		if (mStart !== undefined && mStart === mEnd) {
			if (mStart < 0) add("bleedX", num(-mStart))
			else add("marginX", num(mStart))
		} else {
			if (mStart !== undefined) add("marginStart", num(mStart))
			if (mEnd !== undefined) add("marginEnd", num(mEnd))
		}

		if (d.minHeight !== undefined && d.minHeight !== null && (d.minHeight.kind === "px" || d.minHeight.kind === "step"))
			add("minHeight", num(canonicalLengthPx(d.minHeight)))
		if (d.maxHeight !== undefined && d.maxHeight !== null && (d.maxHeight.kind === "px" || d.maxHeight.kind === "step"))
			add("maxHeight", num(canonicalLengthPx(d.maxHeight)))
		if (
			d.width !== undefined &&
			d.width !== null &&
			d.height !== undefined &&
			d.height !== null &&
			JSON.stringify(d.width) === JSON.stringify(d.height) &&
			(d.width.kind === "px" || d.width.kind === "step")
		) {
			add("size", num(canonicalLengthPx(d.width)))
		} else {
			if (d.width !== undefined && d.width !== null) {
				if (d.width.kind === "full") add("fill", "true")
				else if (d.width.kind === "px" || d.width.kind === "step") add("width", num(canonicalLengthPx(d.width)))
			}
			if (d.height !== undefined && d.height !== null) {
				if (d.height.kind === "full") add("fillHeight", "true")
				else if (d.height.kind === "px" || d.height.kind === "step")
					add("height", num(canonicalLengthPx(d.height)))
			}
		}

		if (d.text !== undefined) add("text", `.${ident(d.text)}`)
		if (d.fontSize !== undefined && d.fontSize !== null) add("fontSize", num(d.fontSize))
		if (d.leading !== undefined && d.leading !== null && d.leading.kind !== "multiple")
			add("leading", num(canonicalLengthPx(d.leading)))
		if (d.weight !== undefined && d.weight !== null) {
			if (d.weight === "strong") add("strong", "true")
			else if (d.weight === "regular") add("strong", "false")
			else if (typeof d.weight === "number") add("weight", String(d.weight))
			else add("weight", String(tokens.font.weight[d.weight] ?? 400))
		}
		if (d.numeric !== undefined) add("numeric", String(d.numeric))
		if (d.opacity !== undefined) add("opacity", num(d.opacity))
		if (d.shadow !== undefined) {
			if (d.shadow === null) add("shadow", str(""))
			else if (typeof d.shadow === "string") add("shadow", str(d.shadow))
		}
		if (d.lineClamp === 1) add("truncate", "true")
		else if (d.lineClamp !== undefined && d.lineClamp !== null && d.lineClamp > 1)
			add("lineClamp", String(d.lineClamp))
		if (d.whitespace === "nowrap") add("nowrap", "true")
		if (d.wrap !== undefined) add("wrap", String(d.wrap))
		if (d.grow !== undefined) add("grow", String(d.grow))
		if (d.shrink !== undefined) add("shrink", String(d.shrink))
		if (d.transition !== undefined) {
			add("transition", d.transition === null ? "0" : num((tokens.duration[d.transition] ?? 0) / 1000))
		}
		if (d.uppercase !== undefined) add("uppercase", String(d.uppercase))
		if (d.textAlign !== undefined) add("textAlign", `.${d.textAlign}`)
		if (d.overflow !== undefined) add("overflow", `.${d.overflow}`)
		if (d.minWidth !== undefined && d.minWidth !== null && (d.minWidth.kind === "px" || d.minWidth.kind === "step"))
			add("minWidth", num(canonicalLengthPx(d.minWidth)))
		if (d.maxWidth !== undefined && d.maxWidth !== null && (d.maxWidth.kind === "px" || d.maxWidth.kind === "step"))
			add("maxWidth", num(canonicalLengthPx(d.maxWidth)))
		if (d.transitionEase !== undefined && d.transitionEase !== null)
			add("transitionEase", str(d.transitionEase))
		if (d.hidden !== undefined) add("hidden", String(d.hidden))
		if (d.borderStyle !== undefined)
			add("borderStyle", typeof d.borderStyle === "string" ? `.${d.borderStyle}` : ".dashed")
		if (d.tracking === "wider") add("tracking", ".wider")
		if (d.font === "mono") add("mono", "true")
		if (d.scale !== undefined && d.scale !== null) add("scale", num(d.scale))
		if (d.rotate !== undefined && d.rotate !== null) add("rotate", num(d.rotate))
		if (d.focusRing !== undefined && d.focusRing !== null) {
			add(
				"focusRing",
				`FocusRingSpec(color: ${colorExprSwift(d.focusRing.color)}, width: ${num(d.focusRing.width ?? 2)}, offset: ${num(d.focusRing.offset ?? 2)})`,
			)
		}
		if (d.backgroundOverlay !== undefined && d.backgroundOverlay !== null)
			add("backgroundOverlay", colorExprSwift(d.backgroundOverlay))
		if (d.backgroundGradient !== undefined && d.backgroundGradient !== null) {
			const stops = d.backgroundGradient.stops
				.map((s) => `GradientStop(color: ${colorExprSwift(s.color)}, at: ${num(s.at)})`)
				.join(", ")
			add("backgroundGradient", `LinearGradientSpec(angle: ${num(d.backgroundGradient.angle)}, stops: [${stops}])`)
		}
		if (d.cornerShape !== undefined) add("cornerShape", `.${d.cornerShape}`)
		if (d.aspectRatio !== undefined && d.aspectRatio !== null) add("aspectRatio", num(d.aspectRatio))
		if (d.zIndex !== undefined && d.zIndex !== null) add("zIndex", num(d.zIndex))
		if (d.pointerEvents !== undefined) add("allowsHitTesting", String(d.pointerEvents !== "none"))
		if (d.objectFit !== undefined) add("objectFit", `.${d.objectFit}`)
		if (d.objectPosition !== undefined) add("objectPosition", `.${d.objectPosition}`)

		entries.sort((a, b) => {
			const ra = STYLE_FIELD_RANK.get(a[0])
			const rb = STYLE_FIELD_RANK.get(b[0])
			if (ra === undefined || rb === undefined)
				throw new Error(`Unknown Swift Style field: ${ra === undefined ? a[0] : b[0]}`)
			return ra - rb
		})
		return `Style(${entries.map(([k, v]) => `${k}: ${v}`).join(", ")})`
	}

	const layers = (rawRecipe: AnyRecipe<any, any>): string[] => {
		const recipe = normalizeRecipe(rawRecipe)
		const out: string[] = []
		const stops = (state: string, beside: ReadonlyArray<string>): ReadonlyArray<string> =>
			(state === "hover" || state === "pressed" || state === "groupHover") &&
			beside.includes("selected") &&
			!(recipe.inert ?? []).includes("selected")
				? ["selected"]
				: []
		const emit = (
			when: {
				options?: Record<string, string>
				flags?: ReadonlyArray<string>
				states?: ReadonlyArray<string>
				unless?: ReadonlyArray<string>
			},
			layer: Layer<string, any, any>,
		) => {
			const condition = (sizeClass: string | null, states: ReadonlyArray<string>) =>
				`When(options: [${
					Object.entries(when.options ?? {})
						.map(([k, v]) => `${str(k)}: ${str(v)}`)
						.join(", ") || ":"
				}], flags: [${(when.flags ?? []).map(str).join(", ")}], states: [${states
					.map((s) => `.${ident(s)}`)
					.join(", ")}], sizeClass: ${sizeClass === null ? "nil" : `.${sizeClass}`})`
			const unless = (states: ReadonlyArray<string>) =>
				states.length === 0 ? "" : `, unless: [${states.map((s) => `.${ident(s)}`).join(", ")}]`
			const parts = (
				styles: Layer<string, any, any>,
				sizeClass: string | null,
				states: ReadonlyArray<string>,
				stopped: ReadonlyArray<string>,
			) => {
				if (styles.root !== undefined)
					out.push(
						`Layer(when: ${condition(sizeClass, states)}, part: nil, style: ${style(styles.root)}${unless(stopped)})`,
					)
				for (const [part, decls] of Object.entries(styles.parts ?? {}))
					if (decls !== undefined)
						out.push(
							`Layer(when: ${condition(sizeClass, states)}, part: ${str(part)}, style: ${style(decls)}${unless(stopped)})`,
						)
			}
			const base = when.states ?? []
			const outer = when.unless ?? []
			parts(layer, null, base, outer)
			if (layer.regular !== undefined) parts(layer.regular, "regular", base, outer)
			for (const [owner, ownStates] of Object.entries(layer.partStates ?? {}))
				for (const [state, styles] of Object.entries(ownStates ?? {})) {
					if (styles === undefined) continue
					const tag = `partState: PartState(part: ${str(owner)}, state: .${ident(state)})${unless(outer)}`
					if (styles.root !== undefined)
						out.push(
							`Layer(when: ${condition(null, base)}, part: ${str(owner)}, style: ${style(styles.root)}, ${tag})`,
						)
					for (const [inner, decls] of Object.entries(styles.parts ?? {}))
						if (decls !== undefined)
							out.push(
								`Layer(when: ${condition(null, base)}, part: ${str(inner)}, style: ${style(decls)}, ${tag})`,
							)
				}
			const beside = Object.keys(layer.states ?? {})
			for (const [state, styles] of Object.entries(layer.states ?? {})) {
				if (styles === undefined) continue
				const stopped = [...new Set([...outer, ...stops(state, beside)])]
				parts(styles, null, [...base, state], stopped)
				if (styles.regular !== undefined) parts(styles.regular, "regular", [...base, state], stopped)
				for (const [nestedSt, nestedStyles] of Object.entries(styles.states ?? {})) {
					if (nestedStyles === undefined) continue
					parts(nestedStyles, null, [...base, state, nestedSt], outer)
					if (nestedStyles.regular !== undefined)
						parts(nestedStyles.regular, "regular", [...base, state, nestedSt], outer)
				}
			}
		}
		emit({}, recipe.base)
		for (const [option, spec] of Object.entries(recipe.options))
			for (const [value, layer] of Object.entries(spec.values))
				emit({ options: { [option]: value } }, layer as Layer<string, any, any>)
		for (const [flag, layer] of Object.entries(recipe.flags ?? {}))
			emit({ flags: [flag] }, layer as Layer<string, any, any>)
		for (const compound of recipe.compounds ?? []) {
			const options: Record<string, string> = {}
			const flags: string[] = []
			for (const [key, value] of Object.entries(compound.when))
				if (value === true) flags.push(key)
				else if (typeof value === "string") options[key] = value
			emit({ options, flags }, compound.style as Layer<string, any, any>)
		}
		const states = Object.entries(recipe.states ?? {})
		const beside = states.map(([s]) => s)
		for (const [state, layer] of [
			...states.filter(([s]) => !isInteractionState(s as never)),
			...states.filter(([s]) => isInteractionState(s as never)),
		])
			if (layer !== undefined)
				emit({ states: [state], unless: stops(state, beside) }, layer as Layer<string, any, any>)
		return out
	}

	const defaultTheme =
		options.defaultPalette ??
		(legacyCall ? resolveTheme(DEFAULT_THEME_CUSTOMIZATION, tokens) : { colors: {}, radiusScale: 1 })
	const defaultPaletteEntries = Object.entries(defaultTheme.colors).map(
		([name, c]) => `        ${str(name)}: Palette.Pair(light: ${rgba(c.light)}, dark: ${rgba(c.dark)}),`,
	)
	const defaultPaletteColors =
		defaultPaletteEntries.length === 0 ? "[:]" : `[\n${defaultPaletteEntries.join("\n")}\n    ]`

	const colorLines = Object.entries(tokens.color).map(([name, value]) => {
		const light = resolve(value.light, "light")
		const dark = resolve(value.dark, "dark")
		return `        /// \`${name}\`: ${toHex(light)} / ${toHex(dark)}\n        public static let ${ident(name)} = ThemedColor(${str(name)}, light: ${rgba(light)}, dark: ${rgba(dark)})`
	})

	// Pre-resolved surface colour overrides (transitive closure computed in TS!)
	const surfaceIds = ["base", ...[...graph.surfaces.keys()]]
	const surfaceColorEntries: string[] = []
	for (const surf of graph.surfaces.values()) {
		const surfResolve = colorResolver(surf.tokens)
		const pairs: string[] = []
		for (const cName of surf.affectedColors) {
			const cExpr = surf.tokens.color[cName]
			if (cExpr === undefined) continue
			const l = surfResolve(cExpr.light, "light")
			const d = surfResolve(cExpr.dark, "dark")
			pairs.push(`                ${str(cName)}: (light: ${rgba(l)}, dark: ${rgba(d)}),`)
		}
		if (pairs.length > 0) {
			surfaceColorEntries.push(`            .${ident(surf.name)}: [\n${pairs.join("\n")}\n            ],`)
		}
	}

	const emitRecipeDecl = (propName: string, recipe: AnyRecipe<any, any>): string => {
		const t = targetOf(recipe)
		const defaults = Object.entries(recipe.options)
			.map(([k, spec]) => `${str(k)}: ${str(spec.default)}`)
			.join(", ")
		return `        public static let ${propName} = Recipe(\n            primitive: ${str(t.name)},\n            target: ${swiftTargetExpr(recipe)},\n            defaults: [${defaults || ":"}],\n            inert: [${(recipe.inert ?? []).map((s) => `.${ident(s)}`).join(", ")}],\n            layers: [\n${layers(
			recipe,
		)
			.map((line) => `                ${line},`)
			.join("\n")}\n            ]\n        )`
	}

	const recipeLines: string[] = []
	const rootLookupEntries: string[] = []
	for (const recipe of graph.rootRecipes.values()) {
		const t = targetOf(recipe)
		const propName =
			t.kind === "primitive"
				? ident(t.name)
				: ident(`${t.kind}_${t.name}`)
		recipeLines.push(emitRecipeDecl(propName, recipe))
		rootLookupEntries.push(`            ${swiftTargetExpr(recipe)}: ${propName},`)
	}

	const surfaceRecipeDecls: string[] = []
	const surfaceRecipeLookup: string[] = []
	for (const surf of graph.surfaces.values()) {
		const entries: string[] = []
		for (const key of surf.overriddenRecipeKeys) {
			const rec = surf.recipes.get(key)
			if (rec === undefined) continue
			const t = targetOf(rec)
			const propName = ident(`surface_${surf.name}_${t.kind}_${t.name}`)
			surfaceRecipeDecls.push(emitRecipeDecl(propName, rec))
			entries.push(`                ${swiftTargetExpr(rec)}: ${propName},`)
		}
		if (entries.length > 0) {
			surfaceRecipeLookup.push(`            .${ident(surf.name)}: [\n${entries.join("\n")}\n            ],`)
		}
	}

	const metrics = (m: TypeMetrics) =>
		`TypeMetrics(size: ${m.size}, lineHeight: ${m.lineHeight}, tracking: ${num(m.tracking ?? 0)})`
	const textKeys = Object.keys(tokens.text)
	const textLines = Object.entries(tokens.text).map(
		([role, m]) =>
			`        case .${ident(role)}: sizeClass == .compact ? ${metrics(m.compact)} : ${metrics(m.regular)}`,
	)

	const vocabEnumBlocks = Object.entries(vocabEnums).map(([name, values]) => enumOf(name, values))
	const hasTextStepEnum = "TextStep" in vocabEnums
	const hasTextRoleEnum = "TextRole" in vocabEnums
	const monoStepKey =
		Object.entries(tokens.text).find(([, r]) => r.font === "mono")?.[0] ??
		(MONO_ROLE in tokens.text ? MONO_ROLE : textKeys[0] ?? "code")

	const importsBlock =
		appleTarget === "modern"
			? `import SwiftUI`
			: `import SwiftUI\n#if canImport(UIKit)\nimport UIKit\n#elseif canImport(AppKit)\nimport AppKit\n#endif`

	const rgbaPlatformBody =
		appleTarget === "modern"
			? `        public var colorResolved: Color.Resolved { Color.Resolved(colorSpace: .sRGB, red: Float(r), green: Float(g), blue: Float(b), opacity: Float(a)) }\n        public var swiftUIColor: Color { Color(colorResolved) }`
			: `#if canImport(UIKit)\n        public var uiColor: UIColor { UIColor(red: r, green: g, blue: b, alpha: a) }\n#elseif canImport(AppKit)\n        public var nsColor: NSColor { NSColor(srgbRed: r, green: g, blue: b, alpha: a) }\n#endif`

	const themedColorBody =
		appleTarget === "modern"
			? `    public struct ThemedColor: ShapeStyle, Sendable, Equatable {
        public let name: String?
        public let baseLight: RGBA, baseDark: RGBA
        public init(light: RGBA, dark: RGBA) {
            name = nil; baseLight = light; baseDark = dark
        }
        public init(_ name: String, light: RGBA, dark: RGBA) {
            self.name = name; baseLight = light; baseDark = dark
        }
        public func resolved(for surface: SurfaceID = .base) -> (light: RGBA, dark: RGBA) {
            if let name, let surfacePair = Surfaces.color(name, surface: surface) { return surfacePair }
            guard let name, let themed = Runtime.color(name) else { return (baseLight, baseDark) }
            return (themed.light, themed.dark)
        }
        public var resolved: (light: RGBA, dark: RGBA) { resolved(for: .base) }
        public var light: RGBA { resolved.light }
        public var dark: RGBA { resolved.dark }
        public func resolve(in environment: EnvironmentValues) -> Color.Resolved {
            let pair = resolved(for: environment.tesseraSurface)
            return (environment.colorScheme == .dark ? pair.dark : pair.light).colorResolved
        }
        public func color(in environment: EnvironmentValues) -> Color {
            Color(resolve(in: environment))
        }
    }`
			: `    public struct ThemedColor: Sendable, Equatable {
        public let name: String?
        public let baseLight: RGBA, baseDark: RGBA
        public init(light: RGBA, dark: RGBA) {
            name = nil; baseLight = light; baseDark = dark
        }
        public init(_ name: String, light: RGBA, dark: RGBA) {
            self.name = name; baseLight = light; baseDark = dark
        }
        public func resolved(for surface: SurfaceID = .base) -> (light: RGBA, dark: RGBA) {
            if let name, let surfacePair = Surfaces.color(name, surface: surface) { return surfacePair }
            guard let name, let themed = Runtime.color(name) else { return (baseLight, baseDark) }
            return (themed.light, themed.dark)
        }
        public var resolved: (light: RGBA, dark: RGBA) { resolved(for: .base) }
        public var light: RGBA { resolved.light }
        public var dark: RGBA { resolved.dark }
        public func color(for surface: SurfaceID = .base) -> Color {
            let pair = resolved(for: surface)
#if canImport(UIKit)
            let light = pair.light.uiColor, dark = pair.dark.uiColor
            return Color(uiColor: UIColor { $0.userInterfaceStyle == .dark ? dark : light })
#elseif canImport(AppKit)
            let light = pair.light.nsColor, dark = pair.dark.nsColor
            return Color(nsColor: NSColor(name: nil) { $0.bestMatch(from: [.darkAqua, .aqua]) == .darkAqua ? dark : light })
#else
            return Color(red: pair.light.r, green: pair.light.g, blue: pair.light.b, opacity: pair.light.a)
#endif
        }
        public var color: Color { color(for: .base) }
    }`

	return `// Generated by Tessera SwiftUI compiler (${system.name}). Do not edit.
// Colours are extended sRGB: a wide-gamut token (oklch outside sRGB) keeps components outside 0...1.

${importsBlock}

public enum ${namespace} {
${vocabEnumBlocks.join("\n\n")}${vocabEnumBlocks.length > 0 ? "\n\n" : ""}${hasTextStepEnum ? "" : `${enumOf("TextStep", textKeys)}\n\n`}${enumOf("State", [...dataStates, ...interactionStates])}

    public enum SizeClass: Sendable { case compact, regular }

${enumOf("SurfaceID", surfaceIds)}

    public enum RecipeTarget: Hashable, Sendable {
        case primitive(String)
        case \`extension\`(String)
        case role(String)
    }

    public struct RGBA: Sendable, Equatable {
        public let r: Double, g: Double, b: Double, a: Double
        public init(_ r: Double, _ g: Double, _ b: Double, _ a: Double) {
            self.r = r; self.g = g; self.b = b; self.a = a
        }
${rgbaPlatformBody}
    }

${themedColorBody}

    /// Points; \`tracking\` is the kern between glyphs (SwiftUI \`.tracking\`).
    public struct TypeMetrics: Sendable, Equatable {
        public let size: CGFloat, lineHeight: CGFloat, tracking: CGFloat
    }

    public struct Shadow: Sendable, Equatable {
        public let inset: Bool, x: CGFloat, y: CGFloat, blur: CGFloat, spread: CGFloat, color: RGBA
    }

    public struct GradientStop: Sendable, Equatable {
        public let color: ThemedColor, at: Double
    }

    public struct LinearGradientSpec: Sendable, Equatable {
        public let angle: Double, stops: [GradientStop]
    }

    public struct FocusRingSpec: Sendable, Equatable {
        public let color: ThemedColor, width: CGFloat, offset: CGFloat
    }

    public enum Colors {
        public static let clear = ThemedColor(light: RGBA(0, 0, 0, 0), dark: RGBA(0, 0, 0, 0))
${colorLines.join("\n")}
    }

    public enum Surfaces {
        public static let colors: [SurfaceID: [String: (light: RGBA, dark: RGBA)]] = ${surfaceColorEntries.length === 0 ? "[:]" : `[\n${surfaceColorEntries.join("\n")}\n        ]`}
        public static func color(_ name: String, surface: SurfaceID) -> (light: RGBA, dark: RGBA)? {
            colors[surface]?[name]
        }
    }

    public enum Font {
        public static let sans = ${str(tokens.font.sans)}
        public static let mono = ${str(tokens.font.mono)}
        /// The text step drawn in the monospaced system font.
        public static let monoStep: TextStep = .${ident(monoStepKey)}
        public static let weightRegular = ${tokens.font.weight.regular ?? 400}
        public static let weightStrong = ${tokens.font.weight.strong ?? 500}
        public static let weightSemibold = ${tokens.font.weight.semibold ?? 600}
        public static let weightBold = ${tokens.font.weight.bold ?? 700}
        public static let weights: [String: Int] = [${Object.entries(tokens.font.weight)
		.map(([k, v]) => `${str(k)}: ${v}`)
		.join(", ")}]
    }

${hasTextRoleEnum ? `    public static func text(_ role: TextRole, _ sizeClass: SizeClass) -> TypeMetrics {\n        text(TextStep(rawValue: role.rawValue)!, sizeClass)\n    }\n\n` : ""}    public static func text(_ step: TextStep, _ sizeClass: SizeClass) -> TypeMetrics {
        switch step {
${textLines.join("\n")}
        }
    }

    public static let space: [String: CGFloat] = [${Object.entries(tokens.space)
		.map(([k, v]) => `${str(k)}: ${v}`)
		.join(", ")}]
    /// The radii at the default preset; \`radius\` scales them by the theme's (\`Runtime\`).
    public static let baseRadius: [String: CGFloat] = [${Object.entries(tokens.radius)
		.map(([k, v]) => `${str(k)}: ${v}`)
		.join(", ")}]
    public static var radius: [String: CGFloat] { Runtime.radii }
    /// The default theme, resolved in TypeScript: the roles it changes.
    public static let defaultPalette = Palette(radiusScale: ${num(defaultTheme.radiusScale)}, colors: ${defaultPaletteColors})
    /// Seconds.
    public static let duration: [String: Double] = [${Object.entries(tokens.duration)
		.map(([k, v]) => `${str(k)}: ${num(v / 1000)}`)
		.join(", ")}]
    public static let easing: [String: (Double, Double, Double, Double)] = [${Object.entries(tokens.easing)
		.map(([k, v]) => `${str(k)}: (${v.join(", ")})`)
		.join(", ")}]
    public static let shadows: [String: (light: [Shadow], dark: [Shadow])] = [
${Object.entries(tokens.shadow)
	.map(([name, s]) => {
		const norm = normalizeShadowToken(s)
		return `        ${str(name)}: (light: [${shadowLayersSwift(resolve, norm.light, "light").join(", ")}], dark: [${shadowLayersSwift(resolve, norm.dark, "dark").join(", ")}]),`
	})
	.join("\n")}
    ]

    public enum Layout: Sendable { case row, column, inlineRow, grid, contents }
    public enum Align: Sendable { case center, start, end, stretch, baseline }
    public enum Justify: Sendable { case start, center, end, between }
    public enum TextAlign: Sendable { case center, start, end }
    public enum Overflow: Sendable { case visible, clip, scrollX, scrollY, scroll }
    public enum BorderStyle: Sendable { case solid, dashed }
    public enum CornerShape: Sendable { case round, continuous }
    public enum ObjectFit: Sendable { case cover, contain, fill }
    public enum ObjectPosition: Sendable { case center, top, bottom }
    public enum Tracking: Sendable { case wider }

    /// A recipe's declarations, resolved to values; \`nil\` leaves the field to earlier layers.
    public struct Style: Sendable {
        public var layout: Layout? = nil, align: Align? = nil, justify: Justify? = nil
        public var background: ThemedColor? = nil, color: ThemedColor? = nil, borderColor: ThemedColor? = nil
        public var borderWidth: CGFloat? = nil, baseRadius: CGFloat? = nil
        public var ring: ThemedColor? = nil, divider: ThemedColor? = nil, ruleTop: ThemedColor? = nil, divideColor: ThemedColor? = nil
        public var paddingX: CGFloat? = nil, paddingY: CGFloat? = nil, paddingStart: CGFloat? = nil, paddingEnd: CGFloat? = nil
        public var paddingTop: CGFloat? = nil, paddingBottom: CGFloat? = nil
        public var gap: CGFloat? = nil, rowGap: CGFloat? = nil, marginBottom: CGFloat? = nil, marginTop: CGFloat? = nil
        public var marginX: CGFloat? = nil, marginStart: CGFloat? = nil, marginEnd: CGFloat? = nil, bleedX: CGFloat? = nil
        public var minHeight: CGFloat? = nil, maxHeight: CGFloat? = nil, size: CGFloat? = nil, height: CGFloat? = nil
        public var text: TextStep? = nil, fontSize: CGFloat? = nil, leading: CGFloat? = nil, strong: Bool? = nil
        public var numeric: Bool? = nil, opacity: Double? = nil, shadow: String? = nil
        public var truncate: Bool? = nil, nowrap: Bool? = nil, wrap: Bool? = nil, fill: Bool? = nil, fillHeight: Bool? = nil
        public var grow: Bool? = nil, shrink: Bool? = nil
        public var transition: Double? = nil
        public var weight: Int? = nil, uppercase: Bool? = nil, textAlign: TextAlign? = nil
        public var lineClamp: Int? = nil, overflow: Overflow? = nil
        public var minWidth: CGFloat? = nil, maxWidth: CGFloat? = nil, transitionEase: String? = nil
        public var width: CGFloat? = nil, hidden: Bool? = nil
        public var borderStyle: BorderStyle? = nil, tracking: Tracking? = nil
        public var mono: Bool? = nil
        public var baseRadiusTop: CGFloat? = nil
        public var scale: CGFloat? = nil, rotate: Double? = nil
        public var focusRing: FocusRingSpec? = nil
        public var backgroundOverlay: ThemedColor? = nil
        public var backgroundGradient: LinearGradientSpec? = nil
        public var cornerShape: CornerShape? = nil
        public var aspectRatio: CGFloat? = nil, zIndex: Double? = nil, allowsHitTesting: Bool? = nil
        public var objectFit: ObjectFit? = nil, objectPosition: ObjectPosition? = nil

        public var radius: CGFloat? {
            get { baseRadius.map(${namespace}.scaledRadius) }
            set { baseRadius = newValue.map(${namespace}.unscaledRadius) }
        }
        public var radiusTop: CGFloat? {
            get { baseRadiusTop.map(${namespace}.scaledRadius) }
            set { baseRadiusTop = newValue.map(${namespace}.unscaledRadius) }
        }

        public func merged(_ other: Style) -> Style {
            var out = self
            out.layout = other.layout ?? layout; out.align = other.align ?? align; out.justify = other.justify ?? justify
            out.background = other.background ?? background; out.color = other.color ?? color
            out.borderColor = other.borderColor ?? borderColor; out.borderWidth = other.borderWidth ?? borderWidth
            out.baseRadius = other.baseRadius ?? baseRadius; out.paddingX = other.paddingX ?? paddingX
            out.ring = other.ring ?? ring; out.divider = other.divider ?? divider; out.ruleTop = other.ruleTop ?? ruleTop
            out.divideColor = other.divideColor ?? divideColor
            out.marginX = other.marginX ?? marginX; out.marginStart = other.marginStart ?? marginStart; out.marginEnd = other.marginEnd ?? marginEnd
            out.wrap = other.wrap ?? wrap; out.fill = other.fill ?? fill; out.fillHeight = other.fillHeight ?? fillHeight
            out.numeric = other.numeric ?? numeric
            out.paddingY = other.paddingY ?? paddingY; out.paddingStart = other.paddingStart ?? paddingStart; out.paddingEnd = other.paddingEnd ?? paddingEnd
            out.paddingTop = other.paddingTop ?? paddingTop; out.paddingBottom = other.paddingBottom ?? paddingBottom
            out.gap = other.gap ?? gap; out.rowGap = other.rowGap ?? rowGap
            out.marginBottom = other.marginBottom ?? marginBottom; out.marginTop = other.marginTop ?? marginTop; out.bleedX = other.bleedX ?? bleedX
            out.minHeight = other.minHeight ?? minHeight; out.maxHeight = other.maxHeight ?? maxHeight
            out.size = other.size ?? size; out.height = other.height ?? height
            out.text = other.text ?? text; out.fontSize = other.fontSize ?? fontSize; out.leading = other.leading ?? leading; out.strong = other.strong ?? strong
            out.opacity = other.opacity ?? opacity; out.shadow = other.shadow ?? shadow
            out.truncate = other.truncate ?? truncate; out.nowrap = other.nowrap ?? nowrap
            out.grow = other.grow ?? grow; out.shrink = other.shrink ?? shrink; out.transition = other.transition ?? transition
            out.weight = other.weight ?? weight; out.uppercase = other.uppercase ?? uppercase
            out.textAlign = other.textAlign ?? textAlign; out.lineClamp = other.lineClamp ?? lineClamp
            out.overflow = other.overflow ?? overflow
            out.minWidth = other.minWidth ?? minWidth; out.maxWidth = other.maxWidth ?? maxWidth; out.transitionEase = other.transitionEase ?? transitionEase
            out.width = other.width ?? width; out.hidden = other.hidden ?? hidden
            out.borderStyle = other.borderStyle ?? borderStyle; out.tracking = other.tracking ?? tracking
            out.mono = other.mono ?? mono; out.baseRadiusTop = other.baseRadiusTop ?? baseRadiusTop
            out.scale = other.scale ?? scale; out.rotate = other.rotate ?? rotate
            out.focusRing = other.focusRing ?? focusRing
            out.backgroundOverlay = other.backgroundOverlay ?? backgroundOverlay
            out.backgroundGradient = other.backgroundGradient ?? backgroundGradient
            out.cornerShape = other.cornerShape ?? cornerShape
            out.aspectRatio = other.aspectRatio ?? aspectRatio; out.zIndex = other.zIndex ?? zIndex
            out.allowsHitTesting = other.allowsHitTesting ?? allowsHitTesting
            out.objectFit = other.objectFit ?? objectFit; out.objectPosition = other.objectPosition ?? objectPosition
            return out
        }
    }

    public struct When: Sendable {
        public let options: [String: String], flags: Set<String>, states: Set<State>, sizeClass: SizeClass?
    }

    public struct PartState: Sendable {
        public let part: String, state: State
    }

    public struct Layer: Sendable {
        public let when: When, part: String?, style: Style
        public var partState: PartState? = nil
        public var unless: Set<State> = []
    }

    public struct Recipe: Sendable {
        public let primitive: String, target: RecipeTarget, defaults: [String: String], inert: Set<State>, layers: [Layer]

        public func style(
            part: String? = nil, options: [String: String] = [:], flags: Set<String> = [],
            states: Set<State> = [], partStates: [String: Set<State>] = [:], sizeClass: SizeClass
        ) -> Style {
            let chosen = defaults.merging(options) { _, new in new }
            let interactions: Set<State> = [.hover, .pressed, .focus, .focusVisible, .focusWithin, .groupHover]
            let active = inert.isDisjoint(with: states) ? states : states.subtracting(interactions)
            let holds = { (owner: PartState) -> Bool in
                let own = partStates[owner.part] ?? []
                let still = own.isDisjoint(with: [.selected, .disabled]) ? own : own.subtracting(interactions)
                return still.contains(owner.state)
            }
            return layers.reduce(Style()) { style, layer in
                let when = layer.when
                guard layer.part == part,
                      layer.partState.map(holds) ?? true,
                      when.options.allSatisfy({ chosen[$0.key] == $0.value }),
                      when.flags.isSubset(of: flags),
                      when.states.isSubset(of: active),
                      layer.unless.isDisjoint(with: states),
                      when.sizeClass == nil || when.sizeClass == sizeClass
                else { return style }
                return style.merged(layer.style)
            }
        }
    }

    public enum Recipes {
${recipeLines.join("\n\n")}${surfaceRecipeDecls.length > 0 ? `\n\n${surfaceRecipeDecls.join("\n\n")}` : ""}

        public static let root: [RecipeTarget: Recipe] = [
${rootLookupEntries.join("\n")}
        ]

        public static let bySurface: [SurfaceID: [RecipeTarget: Recipe]] = ${surfaceRecipeLookup.length === 0 ? "[:]" : `[\n${surfaceRecipeLookup.join("\n")}\n        ]`}

        /// Looks up the effective recipe for \`target\` within \`surface\` (falling back to \`root\`).
        public static func resolve(_ target: RecipeTarget, surface: SurfaceID = .base) -> Recipe? {
            bySurface[surface]?[target] ?? root[target]
        }

        /// Resolves a primitive/extension style layered with an optional semantic \`role\` in \`surface\`.
        public static func style(
            _ target: RecipeTarget, role: String? = nil, surface: SurfaceID = .base,
            part: String? = nil, options: [String: String] = [:], flags: Set<String> = [],
            states: Set<State> = [], partStates: [String: Set<State>] = [:], sizeClass: SizeClass
        ) -> Style {
            let base = resolve(target, surface: surface)?.style(
                part: part, options: options, flags: flags, states: states, partStates: partStates, sizeClass: sizeClass
            ) ?? Style()
            guard let role, let roleStyle = resolve(.role(role), surface: surface)?.style(
                part: part, options: options, flags: flags, states: states, partStates: partStates, sizeClass: sizeClass
            ) else { return base }
            return base.merged(roleStyle)
        }
    }

${motionBlock(tokens, [...graph.rootRecipes.values()])}
}

private struct ${namespace}SurfaceKey: EnvironmentKey {
    static let defaultValue: ${namespace}.SurfaceID = .base
}

private struct ${namespace}GroupHoveredKey: EnvironmentKey {
    static let defaultValue: Bool = false
}

public extension EnvironmentValues {
    var tesseraSurface: ${namespace}.SurfaceID {
        get { self[${namespace}SurfaceKey.self] }
        set { self[${namespace}SurfaceKey.self] = newValue }
    }
    var tesseraGroupHovered: Bool {
        get { self[${namespace}GroupHoveredKey.self] }
        set { self[${namespace}GroupHoveredKey.self] = newValue }
    }
}

public extension View {
    /// Scopes this SwiftUI subtree to a Tessera \`SurfaceID\`.
    func tesseraSurface(_ surface: ${namespace}.SurfaceID) -> some View {
        environment(\\.tesseraSurface, surface)
    }
}
`
}

// Motion

const swiftOffset = (value: Offset | undefined) =>
	value === undefined
		? ".points(0)"
		: typeof value === "number"
			? `.points(${num(value)})`
			: `.fraction(${num(Number.parseFloat(value) / 100)})`

const curveOf = (tokens: Tokens, name: string) => {
	const curve = tokens.easing[name]
	if (curve === undefined) throw new Error(`Unknown easing ${name}`)
	return `Curve(${curve.join(", ")})`
}

const fullFrames = (frames: ReadonlyArray<Keyframe>): ReadonlyArray<Keyframe> => [
	...(frames.some((f) => f.at === 0) ? [] : [{ at: 0, pose: {} }]),
	...frames,
	...(frames.some((f) => f.at === 1) ? [] : [{ at: 1, pose: {} }]),
]

const motionBlock = (tokens: Tokens, recipes: ReadonlyArray<AnyRecipe<any, any>>) => {
	const spec = (name: string) => {
		const m = tokens.motion[name]
		if (m === undefined) throw new Error(`Unknown motion ${name}`)
		const frames = tokens.keyframes[m.keyframes]
		if (frames === undefined) throw new Error(`Unknown keyframes ${m.keyframes}`)
		const keyframes = fullFrames(frames).map(
			(f) =>
				`Keyframe(at: ${num(f.at)}, pose: Pose(opacity: ${num(f.pose.opacity ?? 1)}, x: ${swiftOffset(f.pose.x)}, y: ${swiftOffset(f.pose.y)}, scale: ${num(f.pose.scale ?? 1)}), curve: ${f.easing === undefined ? "nil" : curveOf(tokens, f.easing)})`,
		)
		return `Spec(name: ${str(name)}, keyframes: [${keyframes.join(", ")}], duration: ${num((tokens.duration[m.duration] ?? 0) / 1000)}, curve: ${curveOf(tokens, m.easing)}, delay: ${num(m.delay === undefined ? 0 : (tokens.duration[m.delay] ?? 0) / 1000)}, repeats: ${m.repeat === "forever"})`
	}
	const specLines = Object.keys(tokens.motion).map(
		(name) => `        public static let ${ident(name)} = ${spec(name)}`,
	)
	const useLines = recipes.flatMap((recipe) => {
		const t = targetOf(recipe)
		const entries = Object.entries(recipe.motion ?? {}) as ReadonlyArray<
			[MotionTrigger, ReadonlyArray<MotionUse<string, TokenNames>> | undefined]
		>
		const uses = entries.flatMap(([trigger, list]) =>
			(list ?? []).map(
				(use) =>
					`Use(trigger: .${trigger}, motion: ${ident(use.motion)}, part: ${use.part === undefined ? "nil" : str(use.part)}, backdrop: ${use.backdrop === true}, regular: ${use.regular === undefined ? "nil" : ident(use.regular)}${use.stagger === undefined ? "" : `, stagger: ${num(use.stagger)}, staggerAhead: ${use.staggerAhead === true}`}${use.when === undefined ? "" : `, when: [${Object.entries(use.when).filter((e): e is [string, string] => e[1] !== undefined).map(([name, value]) => `${str(name)}: ${str(value)}`).join(", ")}]`})`,
			),
		)
		return uses.length === 0 ? [] : [`            ${str(t.name)}: [${uses.join(", ")}],`]
	})
	return `    /// Motion: the closed set of named motions and which primitive plays which.
    public enum Motion {
        public static let reduceMotion = ${str(tokens.reducedMotion ?? "instant")}

        public enum Offset: Sendable, Equatable { case points(CGFloat), fraction(CGFloat) }

        public struct Curve: Sendable, Equatable {
            public let x1: Double, y1: Double, x2: Double, y2: Double
            public init(_ x1: Double, _ y1: Double, _ x2: Double, _ y2: Double) {
                self.x1 = x1; self.y1 = y1; self.x2 = x2; self.y2 = y2
            }
        }

        public struct Pose: Sendable, Equatable {
            public let opacity: Double, x: Offset, y: Offset, scale: Double
        }

        public struct Keyframe: Sendable, Equatable {
            public let at: Double, pose: Pose, curve: Curve?
        }

        public struct Spec: Sendable, Equatable {
            public let name: String, keyframes: [Keyframe], duration: Double, curve: Curve, delay: Double
            public let repeats: Bool
        }

${enumOf("Trigger", motionTriggers).replace(/^    /gm, "        ")}

        public struct Use: Sendable, Equatable {
            public let trigger: Trigger, motion: Spec, part: String?, backdrop: Bool, regular: Spec?
            public var stagger: Double = 0, staggerAhead: Bool = false
            public var when: [String: String] = [:]
        }

${specLines.join("\n")}

        public static let uses: [String: [Use]] = ${useLines.length === 0 ? "[:]" : `[\n${useLines.join("\n")}\n        ]`}
    }`
}
