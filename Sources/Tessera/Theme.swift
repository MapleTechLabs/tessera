import SwiftUI

/// A colour in extended sRGB, with its tokens looked up.
public struct TesseraColor: Sendable, Hashable {
    public let r: Double
    public let g: Double
    public let b: Double
    public let a: Double

    public static let clear = TesseraColor(r: 0, g: 0, b: 0, a: 0)

    public var color: Color {
        Color(Color.Resolved(colorSpace: .sRGB, red: Float(r), green: Float(g), blue: Float(b), opacity: Float(a)))
    }

    public init(r: Double, g: Double, b: Double, a: Double) {
        self.r = r; self.g = g; self.b = b; self.a = a
    }

    init?(value: Value) {
        guard case .array(let parts) = value, parts.count == 4,
              case .number(let r) = parts[0],
              case .number(let g) = parts[1],
              case .number(let b) = parts[2],
              case .number(let a) = parts[3] else { return nil }
        self.r = r; self.g = g; self.b = b; self.a = a
    }

    func withAlpha(_ factor: Double) -> TesseraColor {
        TesseraColor(r: r, g: g, b: b, a: max(0, min(1, a * factor)))
    }

    static func mixSRGB(_ first: TesseraColor, _ second: TesseraColor, t: Double) -> TesseraColor {
        let p = 1.0 - t
        let alpha = first.a * p + second.a * t
        guard alpha > 0 else { return .clear }
        let ch: (Double, Double) -> Double = { ($0 * first.a * p + $1 * second.a * t) / alpha }
        return TesseraColor(r: ch(first.r, second.r), g: ch(first.g, second.g), b: ch(first.b, second.b), a: alpha)
    }

    private static func decodeLinear(_ c: Double) -> Double {
        let sign = c < 0 ? -1.0 : 1.0
        let v = abs(c)
        return sign * (v <= 0.04045 ? v / 12.92 : pow((v + 0.055) / 1.055, 2.4))
    }

    private static func encodeGamma(_ c: Double) -> Double {
        let sign = c < 0 ? -1.0 : 1.0
        let v = abs(c)
        return sign * (v <= 0.0031308 ? 12.92 * v : 1.055 * pow(v, 1.0 / 2.4) - 0.055)
    }

    private static func toOklab(_ c: TesseraColor) -> (l: Double, a: Double, b: Double, alpha: Double) {
        let lr = decodeLinear(c.r), lg = decodeLinear(c.g), lb = decodeLinear(c.b)
        let l = cbrt(0.4122214708 * lr + 0.5363325363 * lg + 0.0514459929 * lb)
        let m = cbrt(0.2119034982 * lr + 0.6806995451 * lg + 0.1073969566 * lb)
        let s = cbrt(0.0883024619 * lr + 0.2817188376 * lg + 0.6299787005 * lb)
        return (
            0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
            1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
            0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
            c.a
        )
    }

    private static func fromOklab(_ l: Double, _ a: Double, _ b: Double, _ alpha: Double) -> TesseraColor {
        let l_ = pow(l + 0.3963377774 * a + 0.2158037573 * b, 3)
        let m_ = pow(l - 0.1055613458 * a - 0.0638541728 * b, 3)
        let s_ = pow(l - 0.0894841775 * a - 1.291485548 * b, 3)
        return TesseraColor(
            r: encodeGamma(4.0767416621 * l_ - 3.3077115913 * m_ + 0.2309699292 * s_),
            g: encodeGamma(-1.2684380046 * l_ + 2.6097574011 * m_ - 0.3413193965 * s_),
            b: encodeGamma(-0.0041960863 * l_ - 0.7034186147 * m_ + 1.707614701 * s_),
            a: alpha
        )
    }

    static func mixOklab(_ first: TesseraColor, _ second: TesseraColor, t: Double) -> TesseraColor {
        let p = 1.0 - t
        let x = toOklab(first), y = toOklab(second)
        let alpha = x.alpha * p + y.alpha * t
        guard alpha > 0 else { return .clear }
        let ch: (Double, Double) -> Double = { ($0 * x.alpha * p + $1 * y.alpha * t) / alpha }
        return fromOklab(ch(x.l, y.l), ch(x.a, y.a), ch(x.b, y.b), alpha)
    }
}

struct WireThemedRGBA: Sendable, Hashable {
    let light: TesseraColor
    let dark: TesseraColor

    func resolve(for scheme: ColorScheme) -> TesseraColor {
        scheme == .dark ? dark : light
    }

    init?(value: Value) {
        guard case .object(let dict) = value,
              let lVal = dict["light"], let light = TesseraColor(value: lVal),
              let dVal = dict["dark"], let dark = TesseraColor(value: dVal) else { return nil }
        self.light = light
        self.dark = dark
    }
}

struct WireMaterialSpec: Sendable, Hashable {
    let variant: String
    let fallback: WireThemedRGBA
    let tint: WireThemedRGBA?

    init?(value: Value) {
        guard case .object(let dict) = value,
              case .string(let variant) = dict["variant"],
              let fbVal = dict["fallback"], let fallback = WireThemedRGBA(value: fbVal) else { return nil }
        self.variant = variant
        self.fallback = fallback
        self.tint = dict["tint"].flatMap(WireThemedRGBA.init)
    }
}

struct WireTextMetrics: Sendable, Hashable {
    let size: CGFloat
    let lineHeight: CGFloat
    let tracking: CGFloat?

    init?(value: Value) {
        guard case .object(let dict) = value,
              case .number(let size) = dict["size"],
              case .number(let lh) = dict["lineHeight"] else { return nil }
        self.size = CGFloat(size)
        self.lineHeight = CGFloat(lh)
        if case .number(let tr) = dict["tracking"] { self.tracking = CGFloat(tr) }
        else { self.tracking = nil }
    }
}

struct WireTextRole: Sendable, Hashable {
    let compact: WireTextMetrics
    let regular: WireTextMetrics
    let font: String?
    let weight: Int?
    let uppercase: Bool
    let numeric: Bool

    init?(value: Value) {
        guard case .object(let dict) = value,
              let cVal = dict["compact"], let compact = WireTextMetrics(value: cVal),
              let rVal = dict["regular"], let regular = WireTextMetrics(value: rVal) else { return nil }
        self.compact = compact
        self.regular = regular
        if case .string(let f) = dict["font"] { self.font = f } else { self.font = nil }
        if case .number(let w) = dict["weight"] { self.weight = Int(w) } else { self.weight = nil }
        if case .bool(let u) = dict["uppercase"] { self.uppercase = u } else { self.uppercase = false }
        if case .bool(let n) = dict["numeric"] { self.numeric = n } else { self.numeric = false }
    }
}

struct WireShadowLayerSpec: Sendable, Hashable {
    let x: CGFloat
    let y: CGFloat
    let blur: CGFloat
    let spread: CGFloat
    let color: TesseraColor
    let inset: Bool

    init?(value: Value) {
        guard case .object(let dict) = value,
              let cVal = dict["color"], let color = TesseraColor(value: cVal) else { return nil }
        self.x = (dict["x"]?.cgFloatValue) ?? 0
        self.y = (dict["y"]?.cgFloatValue) ?? 0
        self.blur = (dict["blur"]?.cgFloatValue) ?? 0
        self.spread = (dict["spread"]?.cgFloatValue) ?? 0
        self.color = color
        if case .bool(true) = dict["inset"] { self.inset = true } else { self.inset = false }
    }
}

struct WireThemeTable: Sendable {
    let id: String
    let parentId: String?
    let colorScheme: ColorScheme?
    let radiusScale: CGFloat?
    let colors: [String: WireThemedRGBA]
    let hostColors: [String: WireThemedRGBA]
    let space: [String: CGFloat]
    let radius: [String: CGFloat]
    let duration: [String: Double]
    let weight: [String: Int]
    let text: [String: WireTextRole]
    let material: [String: WireMaterialSpec]
    let shadowLight: [String: [WireShadowLayerSpec]]
    let shadowDark: [String: [WireShadowLayerSpec]]

    init?(value: Value) {
        guard case .object(let dict) = value,
              case .string(let id) = dict["id"] else { return nil }
        self.id = id
        if case .string(let p) = dict["parentId"] { self.parentId = p } else { self.parentId = nil }
        if case .string(let cs) = dict["colorScheme"] {
            self.colorScheme = cs == "dark" ? .dark : cs == "light" ? .light : nil
        } else { self.colorScheme = nil }
        self.radiusScale = dict["radiusScale"]?.cgFloatValue

        func mapDict<T>(_ key: String, _ transform: (Value) -> T?) -> [String: T] {
            guard case .object(let raw) = dict[key] else { return [:] }
            var out: [String: T] = [:]
            for (k, v) in raw { if let mapped = transform(v) { out[k] = mapped } }
            return out
        }

        self.colors = mapDict("color", WireThemedRGBA.init)
        self.hostColors = mapDict("hostColor", WireThemedRGBA.init)
        self.space = mapDict("space") { $0.cgFloatValue }
        self.radius = mapDict("radius") { $0.cgFloatValue }
        self.duration = mapDict("duration") { $0.doubleValue }
        self.weight = mapDict("weight") { $0.doubleValue.map(Int.init) }
        self.text = mapDict("text", WireTextRole.init)
        self.material = mapDict("material", WireMaterialSpec.init)

        var sl: [String: [WireShadowLayerSpec]] = [:]
        var sd: [String: [WireShadowLayerSpec]] = [:]
        if case .object(let rawShadows) = dict["shadow"] {
            for (k, v) in rawShadows {
                if case .object(let pair) = v {
                    if case .array(let arr) = pair["light"] { sl[k] = arr.compactMap(WireShadowLayerSpec.init) }
                    if case .array(let arr) = pair["dark"] { sd[k] = arr.compactMap(WireShadowLayerSpec.init) }
                }
            }
        }
        self.shadowLight = sl
        self.shadowDark = sd
    }
}

/// The theme tables of one view. A new set is a new object, so what was resolved against an old one is not reused.
final class ThemeTables: Sendable {
    let tables: [String: WireThemeTable]
    /// The tables every other one falls back to: one for each design system in the view.
    let roots: [WireThemeTable]

    static let none = ThemeTables(nil)

    init(_ themes: Value?) {
        tables = (themes?.objectValue ?? [:]).compactMapValues(WireThemeTable.init)
        roots = tables.values.filter { $0.parentId == nil }.sorted { $0.id < $1.id }
    }
}

/// The themes in force somewhere in the view: the innermost one's values first, then those around it.
public struct TesseraTheme: Hashable, Sendable {
    let tables: ThemeTables
    /// The themes set by the elements around this one, outermost first.
    var chain: [String] = []

    public static func == (one: TesseraTheme, other: TesseraTheme) -> Bool {
        one.tables === other.tables && one.chain == other.chain
    }

    public func hash(into hasher: inout Hasher) {
        hasher.combine(ObjectIdentifier(tables))
        hasher.combine(chain)
    }

    func scoped(to theme: String) -> TesseraTheme {
        var next = self
        if next.chain.last != theme { next.chain.append(theme) }
        return next
    }

    private func lookup<T>(_ read: (WireThemeTable) -> T?) -> T? {
        for id in chain.reversed() {
            var current: String? = id
            var hops = 0
            while let cid = current, hops < 16, let table = tables.tables[cid] {
                // The root tables come last, after the themes around this one.
                guard table.parentId != nil else { break }
                if let value = read(table) { return value }
                current = table.parentId
                hops += 1
            }
        }
        for root in tables.roots { if let value = read(root) { return value } }
        return nil
    }

    var radiusScale: CGFloat {
        lookup { $0.radiusScale } ?? 1
    }

    var colorScheme: ColorScheme? {
        lookup { $0.colorScheme }
    }

    public func color(_ name: String, scheme: ColorScheme) -> TesseraColor? {
        lookup { $0.colors[name] }?.resolve(for: scheme)
    }

    func hostColor(_ name: String, scheme: ColorScheme) -> TesseraColor? {
        lookup { $0.hostColors[name] }?.resolve(for: scheme)
    }

    func space(_ name: String) -> CGFloat? {
        lookup { $0.space[name] }
    }

    func radius(_ name: String) -> CGFloat? {
        guard let raw = lookup({ $0.radius[name] }) else { return nil }
        return raw >= 9999 ? raw : raw * radiusScale
    }

    func duration(_ name: String) -> Double? {
        lookup { $0.duration[name] }
    }

    func weight(_ name: String) -> Int? {
        lookup { $0.weight[name] }
    }

    func textRole(_ name: String) -> WireTextRole? {
        lookup { $0.text[name] }
    }

    func material(_ name: String) -> WireMaterialSpec? {
        lookup { $0.material[name] }
    }

    func shadow(_ name: String, scheme: ColorScheme) -> [WireShadowLayerSpec]? {
        lookup { scheme == .dark ? $0.shadowDark[name] : $0.shadowLight[name] }
    }

    func resolveColor(_ value: Value, scheme: ColorScheme) -> TesseraColor? {
        if let rgba = TesseraColor(value: value) { return rgba }
        guard case .object(let dict) = value else { return nil }
        if case .string(let cat) = dict["$token"], case .string(let name) = dict["name"] {
            if cat == "color" { return color(name, scheme: scheme) }
            if cat == "hostColor" { return hostColor(name, scheme: scheme) }
            return nil
        }
        if let light = dict["light"], let dark = dict["dark"] {
            return resolveColor(scheme == .dark ? dark : light, scheme: scheme)
        }
        if case .string(let op) = dict["$op"] {
            if op == "alpha", let ofVal = dict["of"], let factor = dict["alpha"]?.doubleValue,
               let base = resolveColor(ofVal, scheme: scheme) {
                return base.withAlpha(factor)
            }
            if op == "mix", let aVal = dict["a"], let bVal = dict["b"], let t = dict["t"]?.doubleValue,
               let a = resolveColor(aVal, scheme: scheme), let b = resolveColor(bVal, scheme: scheme) {
                if dict["space"]?.stringValue == "srgb" {
                    return TesseraColor.mixSRGB(a, b, t: t)
                }
                return TesseraColor.mixOklab(a, b, t: t)
            }
        }
        return nil
    }

    func resolveLength(_ value: Value) -> CGFloat? {
        if let n = value.cgFloatValue { return n }
        guard case .object(let dict) = value else { return nil }
        if case .string("space") = dict["$token"], case .string(let name) = dict["name"] {
            return space(name)
        }
        if case .string("offset") = dict["$op"],
           let tok = dict["token"], let base = resolveLength(tok),
           let delta = dict["px"]?.cgFloatValue {
            return base + delta
        }
        if case .string("neg") = dict["$op"],
           let tok = dict["token"], let base = resolveLength(tok) {
            return -base
        }
        return nil
    }

    func resolveRadius(_ value: Value) -> CGFloat? {
        if let n = value.cgFloatValue { return n >= 9999 ? n : n * radiusScale }
        guard case .object(let dict) = value,
              case .string("radius") = dict["$token"],
              case .string(let name) = dict["name"] else { return nil }
        return radius(name)
    }
}
