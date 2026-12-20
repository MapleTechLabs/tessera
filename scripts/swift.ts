/**
 * `@mapletechlabs/tessera/swift` — Self-contained Swift 6 / SwiftUI token & theme generator
 * targeting macOS 14+ and iOS 17+ (`Color.Resolved`, `ShapeStyle`, scoped `ThemeID`).
 */
import { Effect, Result } from "effect"
import { StyleValidationError, type StyleIssue } from "../src/style/errors.ts"
import {
	getThemeData,
	rootToWireTheme,
	themeToWireTheme,
	validateThemeData,
	type AnyTheme,
	type RuntimeColorOverrides,
	type ThemeData,
	type WireRgba,
	type WireTheme,
} from "../src/style/theme.ts"
import { getTokenData, validateTokenData, type TokenSystem } from "../src/style/tokens.ts"

export interface GenerateSwiftOptions {
	readonly tokens: TokenSystem<any>
	readonly themes?: readonly AnyTheme[] | undefined
	readonly namespace?: string | undefined
	readonly overrides?: RuntimeColorOverrides | undefined
}

const SWIFT_KEYWORDS = new Set([
	"associatedtype", "class", "deinit", "enum", "extension", "fileprivate", "func", "import",
	"init", "inout", "internal", "let", "open", "operator", "private", "precedencegroup",
	"protocol", "public", "rethrows", "static", "struct", "subscript", "typealias", "var",
	"break", "case", "catch", "continue", "default", "defer", "do", "else", "fallthrough",
	"for", "guard", "if", "in", "repeat", "return", "throw", "switch", "where", "while",
	"as", "false", "is", "nil", "self", "Self", "super", "throws", "true", "try", "Type",
	"none", "root",
])

const swiftIdent = (raw: string): string => {
	const cleaned = raw.replace(/[^a-zA-Z0-9_]/g, "_")
	const prefixed = /^[0-9]/.test(cleaned) || cleaned.length === 0 ? `_${cleaned}` : cleaned
	return SWIFT_KEYWORDS.has(prefixed) ? `\`${prefixed}\`` : prefixed
}

const swiftString = (s: string): string => JSON.stringify(s)

const swiftRgba = (c: WireRgba): string =>
	`RGBA(r: ${c[0]}, g: ${c[1]}, b: ${c[2]}, a: ${c[3]})`

const emitDict = <V>(
	rec: Readonly<Record<string, V>> | undefined,
	fmt: (v: V) => string,
	indent = "\t\t\t",
): string => {
	if (!rec || Object.keys(rec).length === 0) return "[:]"
	const lines = Object.entries(rec)
		.sort(([a], [b]) => a.localeCompare(b))
		.map(([k, v]) => `${indent}${swiftString(k)}: ${fmt(v)},`)
	return `[\n${lines.join("\n")}\n${indent.slice(0, -1)}]`
}

const emitWireThemeSwift = (t: WireTheme): string => {
	const colors = emitDict(
		t.color,
		(v) => `ThemedColor(light: ${swiftRgba(v.light)}, dark: ${swiftRgba(v.dark)})`,
	)
	const space = emitDict(t.space, (v) => String(v))
	const radius = emitDict(t.radius, (v) => String(v))
	const duration = emitDict(t.duration, (v) => String(v))
	const easing = emitDict(t.easing, (v) => `(${v[0]}, ${v[1]}, ${v[2]}, ${v[3]})`)
	const weight = emitDict(t.weight, (v) => String(v))
	const text = emitDict(
		t.text,
		(v) =>
			`TextRole(compactSize: ${v.compact.size}, compactLineHeight: ${v.compact.lineHeight}, compactTracking: ${v.compact.tracking ?? "nil"}, regularSize: ${v.regular.size}, regularLineHeight: ${v.regular.lineHeight}, regularTracking: ${v.regular.tracking ?? "nil"}, font: ${v.font ? swiftString(v.font) : "nil"}, weight: ${v.weight ?? "nil"}, uppercase: ${v.uppercase ?? false}, numeric: ${v.numeric ?? false})`,
	)
	const material = emitDict(
		t.material,
		(v) =>
			`MaterialSpec(variant: .${v.variant}, fallback: ThemedColor(light: ${swiftRgba(v.fallback.light)}, dark: ${swiftRgba(v.fallback.dark)}), tint: ${v.tint ? `ThemedColor(light: ${swiftRgba(v.tint.light)}, dark: ${swiftRgba(v.tint.dark)})` : "nil"})`,
	)
	const schemeLiteral = t.colorScheme === "dark" ? ".dark" : t.colorScheme === "light" ? ".light" : "nil"
	return [
		`ThemeTable(`,
		`\t\t\tid: ${swiftString(t.id)},`,
		`\t\t\tparentId: ${t.parentId ? swiftString(t.parentId) : "nil"},`,
		`\t\t\tcolorScheme: ${schemeLiteral},`,
		`\t\t\tcolors: ${colors},`,
		`\t\t\tspace: ${space},`,
		`\t\t\tradius: ${radius},`,
		`\t\t\tduration: ${duration},`,
		`\t\t\teasing: ${easing},`,
		`\t\t\tweight: ${weight},`,
		`\t\t\ttext: ${text},`,
		`\t\t\tmaterial: ${material}`,
		`\t\t)`,
	].join("\n")
}

/** Pure synchronous Swift 6 codegen returning `Result<string, StyleValidationError>`. */
export const compileSwiftResult = (
	options: GenerateSwiftOptions,
): Result.Result<string, StyleValidationError> => {
	const data = getTokenData(options.tokens)
	const issues: StyleIssue[] = [...validateTokenData(data)]

	// Collect all themes including parent chains (deduped) and validate each!
	const orderedThemes: ThemeData[] = []
	const seenThemeIds = new Set<string>()
	const collectTheme = (td: ThemeData) => {
		if (td.parent) collectTheme(td.parent)
		if (seenThemeIds.has(td.id)) return
		seenThemeIds.add(td.id)
		issues.push(...validateThemeData(td))
		orderedThemes.push(td)
	}
	for (const t of options.themes ?? []) collectTheme(getThemeData(t))
	if (issues.length > 0) return Result.fail(new StyleValidationError({ issues }))

	const ns = swiftIdent(options.namespace ?? "TesseraTokens")
	const rootWire = rootToWireTheme(data, options.overrides)
	const themeWires = orderedThemes.map((td) => themeToWireTheme(td, options.overrides))
	const allTables = [rootWire, ...themeWires]

	// Deduplicate theme case names (checking unquoted name so `"root"` never collides with `ThemeID.root`!)
	const usedCaseNames = new Set<string>(["root"])
	const themeCases: string[] = []
	for (const t of themeWires) {
		const rawName = t.name ?? t.id
		const normalized = rawName.replace(/[^A-Za-z0-9_]/g, "_")
		const unquoted = /^[A-Za-z_]/.test(normalized) ? normalized : `_${normalized}`
		if (usedCaseNames.has(unquoted)) continue
		usedCaseNames.add(unquoted)
		themeCases.push(`\t\tpublic static let ${swiftIdent(unquoted)} = ThemeID(${swiftString(t.id)})`)
	}

	const tableEntries = allTables
		.map((t) => `\t\t${swiftString(t.id)}: ${emitWireThemeSwift(t)},`)
		.join("\n")

	const emitKeyEnum = (keys: readonly string[]) =>
		[...keys]
			.sort()
			.map((k) => `\t\tpublic static let ${swiftIdent(k)} = ${swiftString(k)}`)
			.join("\n")

	const code = `// Generated by @mapletechlabs/tessera/swift — do not edit by hand.
import SwiftUI

public enum ${ns} {
	public struct RGBA: Sendable, Hashable {
		public let r: Float
		public let g: Float
		public let b: Float
		public let a: Float
		public init(r: Float, g: Float, b: Float, a: Float) {
			self.r = r; self.g = g; self.b = b; self.a = a
		}
		public var color: Color {
			Color(Color.Resolved(colorSpace: .sRGB, red: r, green: g, blue: b, opacity: a))
		}
	}

	public struct ThemedColor: Sendable, Hashable, ShapeStyle {
		public let light: RGBA
		public let dark: RGBA
		public init(light: RGBA, dark: RGBA) { self.light = light; self.dark = dark }
		public func resolved(for scheme: ColorScheme) -> RGBA { scheme == .dark ? dark : light }
		public func resolve(in environment: EnvironmentValues) -> Color.Resolved {
			let c = resolved(for: environment.colorScheme)
			return Color.Resolved(colorSpace: .sRGB, red: c.r, green: c.g, blue: c.b, opacity: c.a)
		}
	}

	public enum GlassVariant: String, Sendable, Hashable { case regular, clear, tinted }

	public struct MaterialSpec: Sendable, Hashable {
		public let variant: GlassVariant
		public let fallback: ThemedColor
		public let tint: ThemedColor?
		public init(variant: GlassVariant, fallback: ThemedColor, tint: ThemedColor? = nil) {
			self.variant = variant; self.fallback = fallback; self.tint = tint
		}
	}

	public enum SizeClass: String, Sendable, Hashable { case compact, regular }

	public struct TextRole: Sendable, Hashable {
		public let compactSize: CGFloat
		public let compactLineHeight: CGFloat
		public let compactTracking: CGFloat?
		public let regularSize: CGFloat
		public let regularLineHeight: CGFloat
		public let regularTracking: CGFloat?
		public let font: String?
		public let weight: Int?
		public let uppercase: Bool
		public let numeric: Bool
		public func size(for sizeClass: SizeClass) -> CGFloat {
			sizeClass == .regular ? regularSize : compactSize
		}
		public func lineHeight(for sizeClass: SizeClass) -> CGFloat {
			sizeClass == .regular ? regularLineHeight : compactLineHeight
		}
		public func tracking(for sizeClass: SizeClass) -> CGFloat? {
			sizeClass == .regular ? regularTracking : compactTracking
		}
	}

	public struct ThemeID: Sendable, Hashable {
		public let rawValue: String
		public init(_ rawValue: String) { self.rawValue = rawValue }
		public static let root = ThemeID(${swiftString(rootWire.id)})
${themeCases.join("\n")}
	}

	public struct ThemeTable: Sendable {
		public let id: String
		public let parentId: String?
		public let colorScheme: ColorScheme?
		public let colors: [String: ThemedColor]
		public let space: [String: CGFloat]
		public let radius: [String: CGFloat]
		public let duration: [String: Double]
		public let easing: [String: (Double, Double, Double, Double)]
		public let weight: [String: Int]
		public let text: [String: TextRole]
		public let material: [String: MaterialSpec]
	}

	public static let tables: [String: ThemeTable] = [
${tableEntries}
	]

	private static func lookup<T>(_ theme: ThemeID, _ read: (ThemeTable) -> T?) -> T? {
		var current: String? = theme.rawValue
		var hops = 0
		while let id = current, hops < 16, let table = tables[id] {
			if let value = read(table) { return value }
			current = table.parentId
			hops += 1
		}
		return tables[ThemeID.root.rawValue].flatMap(read)
	}

	public static func color(_ name: String, theme: ThemeID = .root) -> ThemedColor {
		lookup(theme) { $0.colors[name] } ?? ThemedColor(light: RGBA(r: 0, g: 0, b: 0, a: 0), dark: RGBA(r: 0, g: 0, b: 0, a: 0))
	}

	public static func space(_ name: String, theme: ThemeID = .root) -> CGFloat {
		lookup(theme) { $0.space[name] } ?? 0
	}

	public static func radius(_ name: String, theme: ThemeID = .root, scale: CGFloat = 1) -> CGFloat {
		let raw = lookup(theme) { $0.radius[name] } ?? 0
		return raw >= 9999 ? raw : raw * scale
	}

	public static func duration(_ name: String, theme: ThemeID = .root) -> Double {
		lookup(theme) { $0.duration[name] } ?? 0
	}

	public static func easing(_ name: String, theme: ThemeID = .root) -> (Double, Double, Double, Double)? {
		lookup(theme) { $0.easing[name] }
	}

	public static func weight(_ name: String, theme: ThemeID = .root) -> Int? {
		lookup(theme) { $0.weight[name] }
	}

	public static func colorScheme(for theme: ThemeID = .root) -> ColorScheme? {
		lookup(theme) { $0.colorScheme }
	}

	public static func text(_ name: String, theme: ThemeID = .root) -> TextRole? {
		lookup(theme) { $0.text[name] }
	}

	public static func material(_ name: String, theme: ThemeID = .root) -> MaterialSpec? {
		lookup(theme) { $0.material[name] }
	}

	public enum Colors {
${emitKeyEnum(Object.keys(data.color))}
	}

	public enum Space {
${emitKeyEnum(Object.keys(data.space))}
	}

	public enum Radius {
${emitKeyEnum(Object.keys(data.radius))}
	}

	public enum Duration {
${emitKeyEnum(Object.keys(data.duration))}
	}
}
`
	return Result.succeed(code)
}

/** Effect-wrapped Swift 6 code generator. */
export const generateSwift = (
	options: GenerateSwiftOptions,
): Effect.Effect<string, StyleValidationError> => Effect.fromResult(compileSwiftResult(options))
