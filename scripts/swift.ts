/** Compile a linked style program to self-contained SwiftUI types and ordered writes. */
import { type Rgba, toHex } from "../src/style/color.ts"
import { Effect } from "effect"
import { StyleContractError, type StyleValidationError } from "../src/style/errors.ts"
import { linkSheets, StyleProgram, type LinkedSheets, type SheetSource } from "../src/style/link.ts"
import { normalizeShadowToken, targetKey, targetOf } from "../src/style/normalize.ts"
import type {
	AnyRecipe,
	CanonicalDeclarations,
	CanonicalLength,
	CanonicalRadius,
	ColorValue,
	Offset,
	ShadowLayer,
	Tokens,
	TypeMetrics,
} from "../src/style/schema.ts"
import { dataStates, interactionStates, motionTriggers } from "../src/style/schema.ts"
import { colorResolver } from "../src/style/resolve.ts"
import type { ResolvedTheme } from "../src/theme.ts"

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
	if (!Number.isFinite(value)) throw Error("Expected a finite Swift number")
	if (Number.isInteger(value)) return String(value)
	const rounded = Math.round(value * 1e6) / 1e6
	return String(rounded)
}
const rgba = (c: Rgba) => `RGBA(${num(c.r)}, ${num(c.g)}, ${num(c.b)}, ${num(c.a)})`
const str = (value: string) => JSON.stringify(value)
const swiftKeywords = new Set(
	"Self Type actor any as associatedtype async await break case catch class continue default defer deinit do else enum extension fallthrough false fileprivate final for func guard if import in indirect infix init inout internal is let nil none nonisolated open operator precedencegroup private protocol public repeat rethrows return self some static struct subscript super switch throw throws true try typealias var where while".split(
		" ",
	),
)
const ident = (name: string) => {
	const camel = name.replace(/[-.:/](\w)/g, (_, c: string) => c.toUpperCase()).replace(/^(\d)/, "s$1")
	if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(camel) || camel === "_")
		throw Error("Invalid Swift identifier " + name)
	return swiftKeywords.has(camel) ? `\`${camel}\`` : camel
}
const pascal = (name: string) => {
	const camel = name.replace(/[-.:/](\w)/g, (_, c: string) => c.toUpperCase())
	return camel.charAt(0).toUpperCase() + camel.slice(1)
}

function checkNames(scope: string, values: readonly string[]) {
	const used = new Map<string, string>()
	for (const name of values) {
		const key = ident(name)
		if (used.has(key)) throw Error(`Swift ${scope} collision: ${used.get(key)} and ${name} map to ${key}`)
		used.set(key, name)
	}
}
const enumOf = (name: string, values: ReadonlyArray<string>) => {
	checkNames(name, values)
	if (!values.length) return `    public enum ${name}: Sendable {}`
	return `    public enum ${name}: String, CaseIterable, Sendable {\n${values.map((v) => `        case ${ident(v)} = ${str(v)}`).join("\n")}\n    }`
}
const shadowLayersSwift = (
	resolve: ReturnType<typeof colorResolver>,
	layers: ReadonlyArray<ShadowLayer<string, string>>,
	scheme: "light" | "dark",
): ReadonlyArray<string> =>
	layers.map((l) => {
		const c = resolve(l.color, scheme)
		return `Shadow(inset: ${l.inset === true}, x: ${num(l.x)}, y: ${num(l.y)}, blur: ${num(l.blur)}, spread: ${num(l.spread ?? 0)}, color: ${rgba(c)})`
	})

const swiftTargetExpr = (recipe: AnyRecipe): string => {
	const t = targetOf(recipe)
	if (t.kind === "primitive") return `.primitive(${str(t.name)})`
	if (t.kind === "extension") return `.\`extension\`(${str(t.name)})`
	return `.role(${str(t.name)})`
}

// The same table drives the Swift record, write enum and interpreter. Every new
// canonical field must declare its destination type before TypeScript will build.
const fieldTypes = {
	material: "MaterialSpec",
	layout: "Layout",
	columns: "Columns",
	wrap: "Bool",
	align: "Align",
	alignSelf: "Align",
	justify: "Justify",
	columnGap: "CGFloat",
	rowGap: "CGFloat",
	grow: "Bool",
	shrink: "Bool",
	hidden: "Bool",
	divideColor: "ThemedColor",
	divideInsetStart: "CGFloat",
	divideInsetEnd: "CGFloat",
	width: "Dimension",
	height: "Dimension",
	minWidth: "Dimension",
	maxWidth: "Dimension",
	minHeight: "Dimension",
	maxHeight: "Dimension",
	aspectRatio: "CGFloat",
	paddingTop: "CGFloat",
	paddingBottom: "CGFloat",
	paddingStart: "CGFloat",
	paddingEnd: "CGFloat",
	marginTop: "CGFloat",
	marginBottom: "CGFloat",
	marginStart: "CGFloat",
	marginEnd: "CGFloat",
	overflow: "Overflow",
	scrollPadding: "CGFloat",
	scrollbar: "String",
	pin: "Pin",
	zIndex: "Double",
	pointerEvents: "String",
	background: "ThemedColor",
	backgroundOverlay: "ThemedColor",
	backgroundGradient: "LinearGradientSpec",
	color: "ThemedColor",
	borderColor: "ThemedColor",
	borderWidth: "CGFloat",
	borderStyle: "BorderStyle",
	ruleBottom: "ThemedColor",
	ruleTop: "ThemedColor",
	ruleStart: "ThemedColor",
	radiusTopStart: "CGFloat",
	radiusTopEnd: "CGFloat",
	radiusBottomStart: "CGFloat",
	radiusBottomEnd: "CGFloat",
	cornerShape: "CornerShape",
	ring: "Ring",
	focusRing: "FocusRingSpec",
	shadow: "ShadowPair",
	opacity: "Double",
	scale: "CGFloat",
	rotate: "Double",
	translateX: "Dimension",
	translateY: "Dimension",
	text: "TextStep",
	font: "String",
	fontSize: "CGFloat",
	leading: "Leading",
	tracking: "Tracking",
	weight: "Int",
	italic: "Bool",
	uppercase: "Bool",
	textAlign: "TextAlign",
	textWrap: "String",
	whitespace: "String",
	overflowWrap: "String",
	lineClamp: "Int",
	numeric: "Bool",
	selectable: "Bool",
	stroke: "Bool",
	caretColor: "ThemedColor",
	placeholderColor: "ThemedColor",
	selectionBackground: "ThemedColor",
	selectionColor: "ThemedColor",
	objectFit: "ObjectFit",
	objectPosition: "ObjectPosition",
	cursor: "String",
	transition: "Double",
	transitionEase: "String",
} as const satisfies Record<Exclude<keyof CanonicalDeclarations, "host">, string>
const fields = { ...fieldTypes, hostMaterial: "String", hoverEffect: "String", focusEffectDisabled: "Bool" }

function writes(d: CanonicalDeclarations, tokens: Tokens, radiusScale: number) {
	const resolve = colorResolver(tokens)
	const length = (l: CanonicalLength) =>
		l.kind === "px" ? num(l.px) : num((l.negate ? -1 : 1) * tokens.space[l.step]! + (l.offset ?? 0))
	const color = (value: ColorValue<string, string>) => {
		if (value === "transparent") return "Colors.clear"
		if (typeof value === "string") return "Colors." + ident(value)
		return `ThemedColor(light: ${rgba(resolve(value, "light"))}, dark: ${rgba(resolve(value, "dark"))})`
	}
	const result: string[] = []
	function put(key: string, value: string) {
		result.push(`.${key}(${value})`)
	}
	for (const k of Object.keys(fieldTypes) as Array<keyof typeof fieldTypes>) {
		const value = d[k]
		if (value === undefined) continue
		if (value === null) {
			put(k, "nil")
			continue
		}
		switch (fieldTypes[k]) {
			case "MaterialSpec": {
				const m = tokens.material?.[d.material!]
				if (!m) throw Error("Unknown material " + d.material)
				put(
					k,
					`MaterialSpec(token: ${str(d.material!)}, variant: .${m.variant}, fallback: ${color(m.fallback)})`,
				)
				break
			}
			case "Dimension": {
				const v = value as NonNullable<
					CanonicalDeclarations["width"] | CanonicalDeclarations["maxWidth"]
				>
				put(
					k,
					v.kind === "pct"
						? `.percent(${num(v.pct)})`
						: v.kind === "full"
							? ".full"
							: v.kind === "auto"
								? ".auto"
								: v.kind === "none"
									? ".unbounded"
									: `.points(${length(v)})`,
				)
				break
			}
			case "ThemedColor":
				put(k, color(value as ColorValue<string, string>))
				break
			case "CGFloat": {
				const v = value as number | CanonicalLength
				if (k.startsWith("radius")) {
					const r = value as CanonicalRadius
					const points = r.kind === "token" ? tokens.radius[r.token]! : r.px
					put(k, num(points >= 9999 ? points : points * radiusScale))
					break
				}
				put(k, typeof v === "number" ? num(v) : length(v))
				break
			}
			case "String":
				put(k, str(String(value)))
				break
			case "Int":
				put(
					k,
					k === "weight" && typeof value === "string"
						? num(tokens.font.weight[value]!)
						: String(value),
				)
				break
			case "Bool":
				put(k, String(value))
				break
			case "Double":
				put(
					k,
					k === "transition" ? num(tokens.duration[value as string]! / 1000) : num(value as number),
				)
				break
			case "Leading": {
				const v = d.leading!
				put(k, v.kind === "multiple" ? `.multiple(${num(v.multiple)})` : `.points(${length(v)})`)
				break
			}
			case "Tracking":
				put(k, value === "wider" ? ".wider" : `.points(${num(value as number)})`)
				break
			case "BorderStyle":
				put(
					k,
					typeof value === "string"
						? "." + value
						: `.dash(${(value as { dash: readonly number[] }).dash.join(", ")})`,
				)
				break
			case "Ring": {
				const v = d.ring!
				put(k, `Ring(color: ${color(v.color)}, width: ${v.width ?? 1}, inset: ${v.inset ?? true})`)
				break
			}
			case "FocusRingSpec": {
				const v = d.focusRing!
				put(
					k,
					`FocusRingSpec(color: ${color(v.color)}, width: ${v.width ?? 2}, offset: ${v.offset ?? 2})`,
				)
				break
			}
			case "LinearGradientSpec": {
				const v = d.backgroundGradient!
				put(
					k,
					`LinearGradientSpec(angle: ${num(v.angle)}, stops: [${v.stops.map((s) => `GradientStop(color: ${color(s.color)}, at: ${num(s.at)})`).join(", ")}])`,
				)
				break
			}
			case "Columns": {
				const v = d.columns!
				put(
					k,
					v.kind === "equal"
						? ".equal"
						: v.kind === "fixed"
							? `.fixed(${v.count})`
							: `.adaptive(${length(v.minWidth)}, fit: ${v.fit === "fit"})`,
				)
				break
			}
			case "Pin": {
				const v = d.pin!
				const point = (l?: CanonicalLength) => (l ? length(l) : "nil")
				put(
					k,
					v.at === "fill"
						? `.fill(top: ${point(v.top)}, bottom: ${point(v.bottom)}, start: ${point(v.start)}, end: ${point(v.end)})`
						: `.anchor(${str(v.at)}, x: ${point(v.offsetX)}, y: ${point(v.offsetY)})`,
				)
				break
			}
			case "ShadowPair": {
				const v = d.shadow!
				const pair =
					typeof v === "string" ? normalizeShadowToken(tokens.shadow[v]!) : { light: v, dark: v }
				put(
					k,
					`ShadowPair(light: [${shadowLayersSwift(resolve, pair.light, "light").join(", ")}], dark: [${shadowLayersSwift(resolve, pair.dark, "dark").join(", ")}])`,
				)
				break
			}
			default:
				put(k, "." + ident(String(value)))
		}
	}
	for (const [k, v] of Object.entries(d.host?.swift ?? {}))
		if (v !== undefined)
			put(
				k === "material" ? "hostMaterial" : k,
				v === null ? "nil" : typeof v === "string" ? str(v) : String(v),
			)
	return "[" + result.join(", ") + "]"
}
export const generateSwift: (
	source: SheetSource,
	options?: SwiftGenerateOptions,
) => Effect.Effect<string, StyleValidationError | StyleContractError> = Effect.fn("tessera.swift.generate")(
	function* (source: SheetSource, options: SwiftGenerateOptions = {}) {
		const program = yield* linkSheets(source)
		return yield* emitProgramSwift(program, options)
	},
)

/** Emit Swift from the `StyleProgram` service in `Context`. */
export const emitSwift = (
	options: SwiftGenerateOptions = {},
): Effect.Effect<string, StyleContractError, StyleProgram> =>
	Effect.flatMap(StyleProgram, (program) => emitProgramSwift(program, options))

const emitProgramSwift = (
	program: LinkedSheets,
	options: SwiftGenerateOptions = {},
): Effect.Effect<string, StyleContractError> =>
	Effect.try({
		try: () => renderSwiftProgram(program, options),
		catch: (error) =>
			error instanceof StyleContractError
				? error
				: new StyleContractError({
						target: program.name,
						reason: error instanceof Error ? error.message : String(error),
					}),
	})

function renderSwiftProgram(program: LinkedSheets, options: SwiftGenerateOptions = {}): string {
	const { graph } = program
	const namespace = options.namespace ?? `${pascal(program.name)}Theme`
	const appleTarget = options.appleTarget ?? "compat"
	const vocabEnums = options.vocabularyEnums ?? {}
	const tokens = graph.rootTokens
	const resolve = colorResolver(tokens)
	if (ident(namespace) !== namespace) throw Error("Invalid Swift namespace " + namespace)
	checkNames("Colors", ["clear", ...Object.keys(tokens.color)])
	checkNames("Motion", ["reduceMotion", "uses", "scoped", "binding", ...Object.keys(tokens.motion)])
	const properties = new Map<string, string>()
	for (const key of ["root", "bySurface", "style", "resolve"]) properties.set(key, key)

	const layers = (recipe: AnyRecipe, effective: Tokens) =>
		program.sheet(recipe).layers.map(({ when, part, declarations }) => {
			const options =
				Object.entries(when.options)
					.map(([k, v]) => `${str(k)}: ${str(v)}`)
					.join(", ") || ":"
			const states = (names: readonly string[]) => names.map((s) => `.${ident(s)}`).join(", ")
			const size = when.sizeClass === undefined ? "nil" : `.${when.sizeClass}`
			const condition = `When(options: [${options}], flags: [${when.flags.map(str).join(", ")}], states: [${states(when.states)}], sizeClass: ${size})`
			const own = when.owner
			const tag = own
				? `, partState: PartState(part: ${str(own.part)}, all: [${states(own.all)}], none: [${states(own.none)}])`
				: ""
			const unless = when.unless.length ? `, unless: [${states(when.unless)}]` : ""
			return `Layer(when: ${condition}, part: ${part === null ? "nil" : str(part)}, writes: ${writes(declarations, effective, defaultTheme.radiusScale)}${tag}${unless})`
		})

	const defaultTheme: ResolvedTheme = options.defaultPalette ?? { colors: {}, radiusScale: 1 }
	if (!Number.isFinite(defaultTheme.radiusScale) || defaultTheme.radiusScale < 0)
		throw Error("Invalid radius scale")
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
			surfaceColorEntries.push(
				`            .${ident(surf.name)}: [\n${pairs.join("\n")}\n            ],`,
			)
		}
	}

	const emitRecipeDecl = (propName: string, recipe: AnyRecipe, effective = tokens): string => {
		const t = targetOf(recipe)
		if (properties.has(propName))
			throw Error(
				"Swift Recipes collision: " +
					properties.get(propName) +
					" and " +
					targetKey(t) +
					" map to " +
					propName,
			)
		properties.set(propName, targetKey(t))
		const defaults = Object.entries(recipe.options)
			.map(([k, spec]) => `${str(k)}: ${str(spec.default)}`)
			.join(", ")
		return `        public static let ${propName} = Recipe(\n            primitive: ${str(t.name)},\n            target: ${swiftTargetExpr(recipe)},\n            control: ${recipe.control ? str(recipe.control) : "nil"},\n            defaults: [${defaults || ":"}],\n            inert: [${(recipe.inert ?? []).map((s) => `.${ident(s)}`).join(", ")}],\n            layers: [\n${layers(
			recipe,
			effective,
		)
			.map((line) => `                ${line},`)
			.join("\n")}\n            ]\n        )`
	}

	const recipeLines: string[] = []
	const rootLookupEntries: string[] = []
	for (const recipe of graph.rootRecipes.values()) {
		const t = targetOf(recipe)
		const propName = t.kind === "primitive" ? ident(t.name) : ident(`${t.kind}_${t.name}`)
		recipeLines.push(emitRecipeDecl(propName, recipe))
		rootLookupEntries.push(`            ${swiftTargetExpr(recipe)}: ${propName},`)
	}

	const surfaceRecipeDecls: string[] = []
	const surfaceRecipeLookup: string[] = []
	for (const surf of graph.surfaces.values()) {
		const entries: string[] = []
		for (const key of surf.recipes.keys()) {
			const rec = surf.recipes.get(key)
			if (rec === undefined) continue
			const t = targetOf(rec)
			const propName = ident(`surface_${surf.name}_${t.kind}_${t.name}`)
			if (
				!surf.overriddenRecipeKeys.has(key) &&
				layers(rec, surf.tokens).join() === layers(rec, tokens).join()
			)
				continue
			surfaceRecipeDecls.push(emitRecipeDecl(propName, rec, surf.tokens))
			entries.push(`                ${swiftTargetExpr(rec)}: ${propName},`)
		}
		if (entries.length > 0) {
			surfaceRecipeLookup.push(
				`            .${ident(surf.name)}: [\n${entries.join("\n")}\n            ],`,
			)
		}
	}

	const metrics = (m: TypeMetrics, role: Tokens["text"][string]) =>
		`TypeMetrics(size: ${m.size}, lineHeight: ${m.lineHeight}, tracking: ${num(m.tracking ?? 0)}, font: ${role.font === undefined ? "nil" : str(role.font)}, weight: ${role.weight === undefined ? "nil" : typeof role.weight === "string" ? tokens.font.weight[role.weight] : role.weight}, uppercase: ${role.uppercase ?? "nil"}, numeric: ${role.numeric ?? "nil"})`
	const textKeys = Object.keys(tokens.text)
	const textLines = Object.entries(tokens.text).map(
		([role, m]) =>
			`        case .${ident(role)}: sizeClass == .compact ? ${metrics(m.compact, m)} : ${metrics(m.regular, m)}`,
	)

	const vocabEnumBlocks = Object.entries(vocabEnums).map(([name, values]) => enumOf(name, values))
	const hasTextStepEnum = "TextStep" in vocabEnums
	const hasTextRoleEnum = "TextRole" in vocabEnums
	const monoStepKey = Object.entries(tokens.text).find(([, r]) => r.font === "mono")?.[0] ?? textKeys[0]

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
            guard let name, let themed = defaultPalette.colors[name] else { return (baseLight, baseDark) }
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
            guard let name, let themed = defaultPalette.colors[name] else { return (baseLight, baseDark) }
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

	return `// Generated by Tessera SwiftUI compiler (${program.name}). Do not edit.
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
        public let font: String?, weight: Int?, uppercase: Bool?, numeric: Bool?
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
${monoStepKey ? `        public static let monoStep: TextStep = .${ident(monoStepKey)}` : ""}
        public static let weightRegular = ${tokens.font.weight.regular ?? 400}
        public static let weightStrong = ${tokens.font.weight.strong ?? 500}
        public static let weightSemibold = ${tokens.font.weight.semibold ?? 600}
        public static let weightBold = ${tokens.font.weight.bold ?? 700}
        public static let weights: [String: Int] = [${
			Object.entries(tokens.font.weight)
				.map(([k, v]) => `${str(k)}: ${v}`)
				.join(", ") || ":"
		}]
    }

${hasTextRoleEnum ? `    public static func text(_ role: TextRole, _ sizeClass: SizeClass, surface: SurfaceID = .base) -> TypeMetrics {\n        text(TextStep(rawValue: role.rawValue)!, sizeClass, surface: surface)\n    }\n\n` : ""}    public static func text(_ step: TextStep, _ sizeClass: SizeClass, surface: SurfaceID = .base) -> TypeMetrics {
${[...graph.surfaces.values()]
	.flatMap((s) =>
		[...s.overriddenText].map((key) => {
			const m = s.tokens.text[key]!
			return `        if surface == .${ident(s.name)}, step == .${ident(key)} { return sizeClass == .compact ? ${metrics(m.compact, m)} : ${metrics(m.regular, m)} }`
		}),
	)
	.join("\n")}
        ${textKeys.length ? "return " : ""}switch step {
${textLines.join("\n")}
        }
    }

    public static let space: [String: CGFloat] = [${
		Object.entries(tokens.space)
			.map(([k, v]) => `${str(k)}: ${v}`)
			.join(", ") || ":"
	}]
    /// Unscaled token values. Resolved styles include the palette radius scale.
    public static let baseRadius: [String: CGFloat] = [${
		Object.entries(tokens.radius)
			.map(([k, v]) => `${str(k)}: ${v}`)
			.join(", ") || ":"
	}]
    public struct Palette: Sendable {
        public struct Pair: Sendable { public let light: RGBA, dark: RGBA }
        public let radiusScale: CGFloat, colors: [String: Pair]
    }
    /// The default theme, resolved in TypeScript: the roles it changes.
    public static let defaultPalette = Palette(radiusScale: ${num(defaultTheme.radiusScale)}, colors: ${defaultPaletteColors})
    /// Seconds.
    public static let duration: [String: Double] = [${
		Object.entries(tokens.duration)
			.map(([k, v]) => `${str(k)}: ${num(v / 1000)}`)
			.join(", ") || ":"
	}]
    public static let easing: [String: (Double, Double, Double, Double)] = [${
		Object.entries(tokens.easing)
			.map(([k, v]) => `${str(k)}: (${v.join(", ")})`)
			.join(", ") || ":"
	}]
    public static let shadows: [String: (light: [Shadow], dark: [Shadow])] = [
${
	Object.entries(tokens.shadow)
		.map(([name, s]) => {
			const norm = normalizeShadowToken(s)
			return `        ${str(name)}: (light: [${shadowLayersSwift(resolve, norm.light, "light").join(", ")}], dark: [${shadowLayersSwift(resolve, norm.dark, "dark").join(", ")}]),`
		})
		.join("\n") || ":"
}
    ]

    public enum Layout: Sendable { case row, column, inlineRow, grid, contents }
    public enum Align: Sendable { case center, start, end, stretch, baseline }
    public enum Justify: Sendable { case start, center, end, between }
    public enum TextAlign: Sendable { case center, start, end }
    public enum Overflow: Sendable { case visible, clip, scrollX, scrollY, scroll }
    public enum BorderStyle: Sendable { case solid, dashed, dash(CGFloat, CGFloat) }
    public enum CornerShape: Sendable { case round, continuous }
    public enum ObjectFit: Sendable { case cover, contain, fill }
    public enum ObjectPosition: Sendable { case center, top, bottom }
    public enum Tracking: Sendable { case wider, points(CGFloat) }

    public struct MaterialSpec: Sendable {
        public enum Kind: Sendable { case glass }
        public var kind: Kind { .glass }
        public enum Variant: Sendable { case regular, clear }
        public let token: String, variant: Variant, fallback: ThemedColor
        public func useGlass(supported: Bool, reduceTransparency: Bool) -> Bool {
            supported && !reduceTransparency
        }
    }

    public enum Dimension: Sendable, Equatable {
        case points(CGFloat), percent(CGFloat), full, auto, unbounded
        public func resolve(in available: CGFloat) -> CGFloat? {
            switch self {
            case .points(let n): return n
            case .percent(let n): return available * n / 100
            case .full: return available
            case .auto, .unbounded: return nil
            }
        }
    }
    public enum Leading: Sendable { case points(CGFloat), multiple(Double) }
    public enum Columns: Sendable { case fixed(Int), equal, adaptive(CGFloat, fit: Bool) }
    public enum Pin: Sendable {
        case fill(top: CGFloat?, bottom: CGFloat?, start: CGFloat?, end: CGFloat?)
        case anchor(String, x: CGFloat?, y: CGFloat?)
    }
    public struct Ring: Sendable { public let color: ThemedColor, width: CGFloat, inset: Bool }
    public struct ShadowPair: Sendable { public let light: [Shadow], dark: [Shadow] }
    public enum Write: Sendable {
${Object.entries(fields)
	.map(([k, t]) => "        case " + k + "(" + t + "?)")
	.join("\n")}
    }
    public struct Style: Sendable {
${Object.entries(fields)
	.map(([k, t]) =>
		k === "background"
			? "        fileprivate var solid: ThemedColor?\n        public var background: ThemedColor? { material == nil ? solid : nil }"
			: "        public var " + k + ": " + t + "?",
	)
	.join("\n")}
        public init() {}
        mutating func apply(_ write: Write) {
            switch write {
${Object.keys(fields)
	.map((k) => "            case ." + k + "(let v): " + (k === "background" ? "solid" : k) + " = v")
	.join("\n")}
            }
        }
    }

    public struct When: Sendable {
        public let options: [String: String], flags: Set<String>, states: Set<State>, sizeClass: SizeClass?
    }

    public struct PartState: Sendable {
        public let part: String, all: Set<State>, none: Set<State>
    }

    public struct Layer: Sendable {
        public let when: When, part: String?, writes: [Write]
        public var partState: PartState? = nil
        public var unless: Set<State> = []
    }

    public struct Recipe: Sendable {
        public let primitive: String, target: RecipeTarget, control: String?, defaults: [String: String], inert: Set<State>, layers: [Layer]

        public func style(
            part: String? = nil, options: [String: String] = [:], flags: Set<String> = [],
            states: Set<State> = [], partStates: [String: Set<State>] = [:], sizeClass: SizeClass, initial: Style = Style(), blocked: Set<State> = []
        ) -> Style {
            let chosen = defaults.merging(options) { _, new in new }
            let interactions: Set<State> = [.hover, .pressed, .focus, .focusVisible, .focusWithin, .groupHover]
            let isInert = !inert.union(blocked).isDisjoint(with: states)
            let active = isInert ? states.subtracting(interactions) : states
            let holds = { (owner: PartState) -> Bool in
                let own = partStates[owner.part] ?? []
                if (isInert || own.contains(.disabled)) && !owner.all.isDisjoint(with: interactions) { return false }
                return owner.all.isSubset(of: own) && owner.none.isDisjoint(with: own)
            }
            var style = initial
            for layer in layers {
                let when = layer.when
                guard layer.part == part,
                      layer.partState.map(holds) ?? true,
                      when.options.allSatisfy({ chosen[$0.key] == $0.value }),
                      when.flags.isSubset(of: flags),
                      when.states.isSubset(of: active),
                      layer.unless.isDisjoint(with: states),
                      when.sizeClass == nil || when.sizeClass == sizeClass
                else { continue }
                for write in layer.writes { style.apply(write) }
            }
            return style
        }
    }

    public enum Recipes {
${recipeLines.join("\n\n")}${surfaceRecipeDecls.length > 0 ? `\n\n${surfaceRecipeDecls.join("\n\n")}` : ""}

        public static let root: [RecipeTarget: Recipe] = [
${rootLookupEntries.join("\n") || ":"}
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
            let control = resolve(target, surface: surface)
            let overlay = role.flatMap { resolve(.role($0), surface: surface) }
            if let expected = overlay?.control { precondition(target == .primitive(expected), "Wrong style target") }
            let blocked = (control?.inert ?? []).union(overlay?.inert ?? [])
            let base = control?.style(part: part, options: options, flags: flags, states: states,
                partStates: partStates, sizeClass: sizeClass, blocked: blocked) ?? Style()
            return overlay?.style(part: part, options: options, flags: flags, states: states,
                partStates: partStates, sizeClass: sizeClass, initial: base, blocked: blocked) ?? base
        }
    }

${motionBlock(program)}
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

private struct ${namespace}Paint<S: Shape>: ViewModifier {
    let style: ${namespace}.Style
    let shape: S
    let nativeGlass: Bool
    @Environment(\\.accessibilityReduceTransparency) private var reduceTransparency
    @Environment(\\.tesseraSurface) private var surface
    @Environment(\\.colorScheme) private var scheme

    private func color(_ paint: ${namespace}.ThemedColor) -> Color {
        let pair = paint.resolved(for: surface)
        let value = scheme == .dark ? pair.dark : pair.light
        return Color(.sRGB, red: value.r, green: value.g, blue: value.b, opacity: value.a)
    }

    @ViewBuilder func body(content: Content) -> some View {
        if let material = style.material {
#if compiler(>=6.2) && (os(macOS) || os(iOS))
            if #available(macOS 26, iOS 26, *), material.useGlass(supported: nativeGlass, reduceTransparency: reduceTransparency) {
                content.glassEffect(material.variant == .clear ? .clear : .regular, in: shape)
            } else {
                content.background(color(material.fallback), in: shape)
            }
#else
            content.background(color(material.fallback), in: shape)
#endif
        } else if let background = style.background {
            content.background(color(background), in: shape)
        } else {
            content
        }
    }
}

public extension View {
    /// Apply once to the view that also owns clipping, opacity and removal.
    func tesseraPaint<S: Shape>(_ style: ${namespace}.Style, in shape: S, nativeGlass: Bool = true) -> some View {
        modifier(${namespace}Paint(style: style, shape: shape, nativeGlass: nativeGlass))
    }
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

const motionBlock = (program: LinkedSheets) => {
	const tokens = program.graph.rootTokens
	const specLines = [...program.tracks.values()].map((m) => {
		const keyframes = m.frames.map(
			(f) =>
				`Keyframe(at: ${num(f.at)}, pose: Pose(opacity: ${num(f.pose.opacity ?? 1)}, x: ${swiftOffset(f.pose.x)}, y: ${swiftOffset(f.pose.y)}, scale: ${num(f.pose.scale ?? 1)}), curve: ${f.easing === undefined ? "nil" : curveOf(tokens, f.easing)})`,
		)
		return `        public static let ${ident(m.name)} = Spec(name: ${str(m.name)}, keyframes: [${keyframes.join(", ")}], duration: ${num(m.milliseconds / 1000)}, curve: ${curveOf(tokens, m.easing)}, delay: ${num(m.delayMs / 1000)}, repeats: ${m.repeat === "forever"})`
	})
	const usesFor = (recipes: Iterable<AnyRecipe>, scope?: Tokens) => {
		const spec = (name: string) => {
			const track = program.tracks.get(name)!
			if (!scope) return ident(name)
			const duration = scope.duration[track.duration]!
			const delay = track.delay === undefined ? 0 : scope.duration[track.delay]!
			return duration === track.milliseconds && delay === track.delayMs
				? ident(name)
				: `${ident(name)}.timed(${num(duration / 1000)}, ${num(delay / 1000)})`
		}
		const lines = [...recipes].flatMap((recipe) => {
			const uses = program.sheet(recipe).bindings.map(
				({ trigger, use }) =>
					`Use(trigger: .${trigger}, motion: ${spec(use.motion)}, part: ${use.part === undefined ? "nil" : str(use.part)}, backdrop: ${use.backdrop === true}, regular: ${use.regular === undefined ? "nil" : spec(use.regular)}${use.stagger === undefined ? "" : `, stagger: ${num(use.stagger)}, staggerAhead: ${use.staggerAhead === true}`}${
						use.when === undefined
							? ""
							: `, when: [${
									Object.entries(use.when)
										.filter((e): e is [string, string] => e[1] !== undefined)
										.map(([name, value]) => `${str(name)}: ${str(value)}`)
										.join(", ") || ":"
								}]`
					})`,
			)
			return uses.length === 0 ? [] : [`            ${swiftTargetExpr(recipe)}: [${uses.join(", ")}],`]
		})
		return lines.length ? "[\n" + lines.join("\n") + "\n        ]" : "[:]"
	}
	const bySurface = [...program.graph.surfaces.values()]
		.filter((s) => s.overriddenRecipeKeys.size || s.overriddenDuration.size)
		.map((s) => `.${ident(s.name)}: ${usesFor(s.recipes.values(), s.tokens)}`)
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
            func timed(_ duration: Double, _ delay: Double) -> Spec {
                Spec(name: name, keyframes: keyframes, duration: duration, curve: curve, delay: delay, repeats: repeats)
            }
        }

${enumOf("Trigger", motionTriggers).replace(/^    /gm, "        ")}

        public struct Use: Sendable, Equatable {
            public let trigger: Trigger, motion: Spec, part: String?, backdrop: Bool, regular: Spec?
            public var stagger: Double = 0, staggerAhead: Bool = false
            public var when: [String: String] = [:]
        }

${specLines.join("\n")}

        public static let uses: [RecipeTarget: [Use]] = ${usesFor(program.graph.rootRecipes.values())}
        static let scoped: [SurfaceID: [RecipeTarget: [Use]]] = ${bySurface.length ? "[" + bySurface.join(",\n") + "]" : "[:]"}

        public static func binding(
            _ target: RecipeTarget, _ trigger: Trigger, part: String? = nil, backdrop: Bool = false,
            options: [String: String] = [:], surface: SurfaceID = .base
        ) -> Use? {
            guard let candidates = (scoped[surface] ?? uses)[target] else { return nil }
            let defaults = Recipes.resolve(target, surface: surface)?.defaults ?? [:]
            var winner: Use?
            for use in candidates where use.trigger == trigger && use.part == part && use.backdrop == backdrop {
                guard use.when.allSatisfy({ (options[$0.key] ?? defaults[$0.key]) == $0.value }) else { continue }
                if use.when.count >= (winner?.when.count ?? 0) { winner = use }
            }
            return winner
        }
    }`
}
