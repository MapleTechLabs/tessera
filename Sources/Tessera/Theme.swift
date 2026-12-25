import SwiftUI

/// Pre-resolved RGBA color in extended sRGB.
struct WireRGBA: Sendable, Hashable {
    let r: Double
    let g: Double
    let b: Double
    let a: Double

    static let clear = WireRGBA(r: 0, g: 0, b: 0, a: 0)

    var color: Color {
        Color(Color.Resolved(colorSpace: .sRGB, red: Float(r), green: Float(g), blue: Float(b), opacity: Float(a)))
    }

    init(r: Double, g: Double, b: Double, a: Double) {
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

    func withAlpha(_ factor: Double) -> WireRGBA {
        WireRGBA(r: r, g: g, b: b, a: max(0, min(1, a * factor)))
    }

    static func mixSRGB(_ first: WireRGBA, _ second: WireRGBA, t: Double) -> WireRGBA {
        let p = 1.0 - t
        let alpha = first.a * p + second.a * t
        guard alpha > 0 else { return .clear }
        let ch: (Double, Double) -> Double = { ($0 * first.a * p + $1 * second.a * t) / alpha }
        return WireRGBA(r: ch(first.r, second.r), g: ch(first.g, second.g), b: ch(first.b, second.b), a: alpha)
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

    private static func toOklab(_ c: WireRGBA) -> (l: Double, a: Double, b: Double, alpha: Double) {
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

    private static func fromOklab(_ l: Double, _ a: Double, _ b: Double, _ alpha: Double) -> WireRGBA {
        let l_ = pow(l + 0.3963377774 * a + 0.2158037573 * b, 3)
        let m_ = pow(l - 0.1055613458 * a - 0.0638541728 * b, 3)
        let s_ = pow(l - 0.0894841775 * a - 1.291485548 * b, 3)
        return WireRGBA(
            r: encodeGamma(4.0767416621 * l_ - 3.3077115913 * m_ + 0.2309699292 * s_),
            g: encodeGamma(-1.2684380046 * l_ + 2.6097574011 * m_ - 0.3413193965 * s_),
            b: encodeGamma(-0.0041960863 * l_ - 0.7034186147 * m_ + 1.707614701 * s_),
            a: alpha
        )
    }

    static func mixOklab(_ first: WireRGBA, _ second: WireRGBA, t: Double) -> WireRGBA {
        let p = 1.0 - t
        let x = toOklab(first), y = toOklab(second)
        let alpha = x.alpha * p + y.alpha * t
        guard alpha > 0 else { return .clear }
        let ch: (Double, Double) -> Double = { ($0 * x.alpha * p + $1 * y.alpha * t) / alpha }
        return fromOklab(ch(x.l, y.l), ch(x.a, y.a), ch(x.b, y.b), alpha)
    }
}

struct WireThemedRGBA: Sendable, Hashable {
    let light: WireRGBA
    let dark: WireRGBA

    func resolve(for scheme: ColorScheme) -> WireRGBA {
        scheme == .dark ? dark : light
    }

    init?(value: Value) {
        guard case .object(let dict) = value,
              let lVal = dict["light"], let light = WireRGBA(value: lVal),
              let dVal = dict["dark"], let dark = WireRGBA(value: dVal) else { return nil }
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
    let color: WireRGBA
    let inset: Bool

    init?(value: Value) {
        guard case .object(let dict) = value,
              let cVal = dict["color"], let color = WireRGBA(value: cVal) else { return nil }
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

/// Scoped theme environment propagated down the SwiftUI view hierarchy via `@Environment(\.tesseraTheme)`.
struct TesseraThemeContext: Sendable {
    var tables: [String: WireThemeTable] = [:]
    var activeChain: [String] = []
    var rootId: String?

    func scoped(to themeId: String) -> TesseraThemeContext {
        var next = self
        next.activeChain.append(themeId)
        return next
    }

    private func lookup<T>(_ read: (WireThemeTable) -> T?) -> T? {
        for id in activeChain.reversed() {
            var current: String? = id
            var hops = 0
            while let cid = current, hops < 16, let table = tables[cid] {
                // Stop before entering the root table so enclosing themes in `activeChain`
                // are checked before falling back to root defaults!
                guard table.parentId != nil else { break }
                if let value = read(table) { return value }
                current = table.parentId
                hops += 1
            }
        }
        if let rootId, let root = tables[rootId], let value = read(root) { return value }
        for table in tables.values where table.parentId == nil {
            if let value = read(table) { return value }
        }
        return nil
    }

    var radiusScale: CGFloat {
        lookup { $0.radiusScale } ?? 1
    }

    var colorScheme: ColorScheme? {
        lookup { $0.colorScheme }
    }

    func color(_ name: String, scheme: ColorScheme) -> WireRGBA? {
        lookup { $0.colors[name] }?.resolve(for: scheme)
    }

    func hostColor(_ name: String, scheme: ColorScheme) -> WireRGBA? {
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

    func resolveColor(_ value: Value, scheme: ColorScheme) -> WireRGBA? {
        if let rgba = WireRGBA(value: value) { return rgba }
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
                    return WireRGBA.mixSRGB(a, b, t: t)
                }
                return WireRGBA.mixOklab(a, b, t: t)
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

    static func parseRegistry(from rootNode: Node) -> TesseraThemeContext {
        guard case .object(let raw) = rootNode.props["$themes"] else { return TesseraThemeContext() }
        var tables: [String: WireThemeTable] = [:]
        var rootIds: [String] = []
        for (id, val) in raw {
            if let table = WireThemeTable(value: val) {
                tables[id] = table
                if table.parentId == nil { rootIds.append(id) }
            }
        }
        return TesseraThemeContext(tables: tables, activeChain: [], rootId: rootIds.sorted().first)
    }
}

private struct TesseraThemeKey: EnvironmentKey {
    static let defaultValue = TesseraThemeContext()
}

private struct TesseraGroupsKey: EnvironmentKey {
    static let defaultValue: [String: Set<String>] = [:]
}

/// True inside the rows of a list that presents their modals itself.
private struct TesseraModalsInListKey: EnvironmentKey {
    static let defaultValue = false
}

extension EnvironmentValues {
    var tesseraTheme: TesseraThemeContext {
        get { self[TesseraThemeKey.self] }
        set { self[TesseraThemeKey.self] = newValue }
    }

    var tesseraGroups: [String: Set<String>] {
        get { self[TesseraGroupsKey.self] }
        set { self[TesseraGroupsKey.self] = newValue }
    }

    var tesseraModalsInList: Bool {
        get { self[TesseraModalsInListKey.self] }
        set { self[TesseraModalsInListKey.self] = newValue }
    }
}
