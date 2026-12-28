import SwiftUI

/// What is happening to an element, or to the group around it.
public struct TesseraStates: OptionSet, Hashable, Sendable {
    public let rawValue: Int
    public init(rawValue: Int) { self.rawValue = rawValue }

    public static let hover = TesseraStates(rawValue: 1)
    public static let press = TesseraStates(rawValue: 2)
    public static let focus = TesseraStates(rawValue: 4)
    public static let focusWithin = TesseraStates(rawValue: 8)
    public static let selected = TesseraStates(rawValue: 16)
    public static let disabled = TesseraStates(rawValue: 32)
    /// One this version does not know. No element is ever in it.
    static let unknown = TesseraStates(rawValue: 64)

    /// Focus shows on Apple platforms only where the keyboard put it, so `focusVisible` is `focus`.
    private static let names: [String: TesseraStates] = [
        "hover": .hover, "press": .press, "focus": .focus, "focusVisible": .focus, "focusWithin": .focusWithin,
        "selected": .selected, "disabled": .disabled,
    ]

    init(name: String) { self = TesseraStates.names[name] ?? .unknown }
}

/// A style as the script wrote it: declarations, each with the condition it holds under, weakest first.
final class StyleSheet: Sendable {
    struct Condition: Hashable, Sendable {
        var dark: Bool?
        var regular: Bool?
        var reducedMotion = false
        var states: TesseraStates = []
        /// Hover, press and focus, which a disabled element does not show.
        var isInteraction = false
        var group: String?
        var groupStates: TesseraStates = []

        init(_ value: Value?) {
            dark = value?["scheme"]?.stringValue.map { $0 == "dark" }
            regular = value?["sizeClass"]?.stringValue.map { $0 == "regular" }
            reducedMotion = value?["reducedMotion"]?.boolValue == true
            if let state = value?["state"]?.stringValue { states.insert(TesseraStates(name: state)) }
            if let interaction = value?["interaction"]?.stringValue {
                states.insert(TesseraStates(name: interaction))
                isInteraction = true
            }
            if let around = value?["group"] {
                group = around["name"]?.stringValue ?? StyleSheet.nearestGroup
                groupStates = around["state"]?.stringValue.map(TesseraStates.init) ?? []
                if around["selected"]?.boolValue == true { groupStates.insert(.selected) }
                isInteraction = isInteraction || groupStates != .selected
            }
        }

        var isEmpty: Bool {
            dark == nil && regular == nil && !reducedMotion && states.isEmpty && group == nil
        }

        func holds(in context: StyleContext) -> Bool {
            if let dark, dark != context.isDark { return false }
            if let regular, regular != context.isRegular { return false }
            if reducedMotion && !context.reducesMotion { return false }
            if isInteraction && context.states.contains(.disabled) { return false }
            if let group, context.groups[group]?.isSuperset(of: groupStates) != true { return false }
            return context.states.isSuperset(of: states)
        }
    }

    private struct Rule: Sendable {
        let condition: Condition
        let declarations: [String: Value]
    }

    /// The key a group without a name goes by.
    static let nearestGroup = "*"

    private let base: [String: Value]
    private let rules: [Rule]
    /// The states and groups this style asks about. Nothing else can change how it resolves.
    let states: TesseraStates
    let groups: Set<String>
    /// Every property it sets, under any condition.
    let properties: Set<String>
    /// What a view with this style has to be able to paint. It does not change with the states, so that a hover
    /// or a press never makes a view anew.
    let paints: Paints
    /// Whether it may be a row, and one that scrolls sideways.
    let isRow: Bool
    let isStrip: Bool
    /// Whether it scrolls in some state, either way.
    let mayScroll: Bool
    @MainActor private var resolved: [StyleContext: TesseraStyle] = [:]

    convenience init(_ style: Value) {
        var base: [String: Value] = [:]
        var rules: [Rule] = []
        for entry in style["e"]?.arrayValue ?? [] {
            let condition = Condition(entry["c"])
            var declarations = entry["d"]?.objectValue ?? [:]
            // Hiding what has the focus takes it away, which would show it again at once.
            if !condition.states.isDisjoint(with: [.focus, .focusWithin]) { declarations["hidden"] = nil }
            if condition.isEmpty { base.merge(declarations) { $1 } }
            else { rules.append(Rule(condition: condition, declarations: declarations)) }
        }
        self.init(base: base.merging(style["d"]?.objectValue ?? [:]) { $1 }, rules: rules)
    }

    /// `style` with values set while rendering, which beat the plain ones and lose to those with a condition.
    convenience init(_ style: StyleSheet, setting values: [String: Value]) {
        self.init(base: style.base.merging(values) { $1 }, rules: style.rules)
    }

    private init(base: [String: Value], rules: [Rule]) {
        self.base = base
        self.rules = rules
        states = rules.reduce(into: TesseraStates()) { $0.formUnion($1.condition.states) }
            .union(rules.contains(where: \.condition.isInteraction) ? .disabled : [])
        groups = Set(rules.compactMap(\.condition.group))
        properties = rules.reduce(into: Set(base.keys)) { $0.formUnion($1.declarations.keys) }
        paints = Paints(properties)
        let all = [base] + rules.map(\.declarations)
        isRow = all.contains { ["row", "inline-row"].contains($0["layout"]?.stringValue) }
        isStrip = all.contains { $0["overflow"]?.stringValue == "scrollX" }
        mayScroll = all.contains { ["scrollX", "scrollY", "scroll"].contains($0["overflow"]?.stringValue) }
        Undrawn.report(properties: properties)
    }

    /// Resolves the style, or remembers how it did: most elements of a page share theirs with others.
    @MainActor
    func resolve(_ context: StyleContext) -> TesseraStyle {
        var context = context
        context.states.formIntersection(states)
        context.groups = context.groups.filter { groups.contains($0.key) }
        if let known = resolved[context] { return known }
        // Styles of a theme that was replaced are not asked for again.
        if let old = resolved.first?.key.theme.tables, old !== context.theme.tables { resolved = [:] }
        var values = base
        for rule in rules where rule.condition.holds(in: context) { values.merge(rule.declarations) { $1 } }
        let style = TesseraStyle(Declarations(values: values, context: context))
        resolved[context] = style
        return style
    }
}

/// Everything that decides how a style resolves.
struct StyleContext: Hashable, Sendable {
    var theme = TesseraTheme(tables: .none)
    var isDark = false
    var isRegular = false
    var reducesMotion = false
    var states: TesseraStates = []
    var groups: [String: TesseraStates] = [:]
}

/// The values that hold in one context, read against its theme.
struct Declarations {
    let values: [String: Value]
    let context: StyleContext

    var scheme: ColorScheme { context.isDark ? .dark : .light }
    /// A null clears what an earlier style set, so it counts as nothing.
    subscript(key: String) -> Value? { values[key].flatMap { $0 == .null ? nil : $0 } }

    func string(_ key: String) -> String? { self[key]?.stringValue }
    func bool(_ key: String) -> Bool? { self[key]?.boolValue }
    func number(_ key: String) -> CGFloat? { self[key]?.cgFloatValue }
    func points(_ key: String) -> CGFloat? { self[key].flatMap(context.theme.resolveLength) }
    func radius(_ key: String) -> CGFloat { self[key].flatMap(context.theme.resolveRadius) ?? 0 }
    func color(_ key: String) -> TesseraColor? { self[key].flatMap(color) }
    func color(_ value: Value) -> TesseraColor? { context.theme.resolveColor(value, scheme: scheme) }

    func length(_ key: String) -> TesseraLength? {
        guard let value = self[key] else { return nil }
        guard let text = value.stringValue else { return context.theme.resolveLength(value).map(TesseraLength.points) }
        if text == "full" { return .fraction(1) }
        guard text.hasSuffix("%"), let percent = Double(text.dropLast()) else { return nil }
        return .fraction(percent / 100)
    }

    func line(_ key: String) -> TesseraLine? {
        guard let value = self[key], let color = value["color"].flatMap(color) else { return nil }
        return TesseraLine(
            color: color, width: value["width"]?.cgFloatValue ?? 1, isDashed: value["style"]?.stringValue == "dashed"
        )
    }
}

/// The groups of modifiers a style may need.
struct Paints: OptionSet, Sendable {
    let rawValue: Int
    static let behind = Paints(rawValue: 1)
    static let outline = Paints(rawValue: 2)
    static let clip = Paints(rawValue: 4)
    static let transform = Paints(rawValue: 8)
    static let transition = Paints(rawValue: 16)

    private static let groups: [(Paints, Set<String>)] = [
        (.behind, ["background", "backgroundOverlay", "backgroundGradient", "material", "shadow"]),
        (.outline, [
            "borderColor", "borderWidth", "borderTop", "borderBottom", "borderStart", "borderEnd", "ring", "focusRing",
        ]),
        (.clip, ["overflow"]),
        (.transform, ["opacity", "scale", "rotate", "translateX", "translateY"]),
        (.transition, ["transition"]),
    ]

    init(rawValue: Int) { self.rawValue = rawValue }

    init(_ properties: Set<String>) {
        self = Paints.groups.reduce(into: []) { if !properties.isDisjoint(with: $1.1) { $0.insert($1.0) } }
    }
}
