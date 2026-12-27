import SwiftUI

/// What an element takes over from the ones around it.
public struct TesseraInherited: Equatable, Sendable {
    /// The type of the words around it, which its own style changes only in part.
    public var text = TesseraTextStyle()
    /// Whether a pressable is somewhere around it.
    public var isInPressable = false
    /// Whether touches go through what is drawn here, unless its own style says otherwise.
    public var ignoresTouches = false
    /// Changes to the styles of everything drawn here, the outermost first.
    public var restyles: [TesseraRestyle] = []
    /// The themes set around it, outermost first.
    var themes: [String] = []
    /// The states of the groups around it, by name. The nearest one also goes by `*`.
    var groups: [String: TesseraStates] = [:]

    public init(text: TesseraTextStyle = TesseraTextStyle()) { self.text = text }
}

/// A change to the style of every element in a part of the view, such as to draw it as blanks while it loads.
public struct TesseraRestyle: Equatable, Sendable {
    /// Two with the same name count as the same change. Name one by all that it depends on.
    public let name: String
    let change: @MainActor @Sendable (TesseraNode, inout TesseraStyle) -> Void

    public init(_ name: String, change: @escaping @MainActor @Sendable (TesseraNode, inout TesseraStyle) -> Void) {
        (self.name, self.change) = (name, change)
    }

    public static func == (one: TesseraRestyle, other: TesseraRestyle) -> Bool { one.name == other.name }
}

extension EnvironmentValues {
    /// What the elements around this place pass down. Set it to change what is drawn inside a view.
    @Entry public var tesseraInherited = TesseraInherited()
}

/// One element as it is drawn: its node, its resolved style and what it inherits.
///
/// This is what a view registered with `TesseraHost.register` gets, and all that Tessera's own elements use.
@MainActor
public struct TesseraElement {
    public let node: TesseraNode
    /// The style with its tokens looked up and its conditions decided.
    public var style: TesseraStyle
    /// Whether the script gave it a style at all.
    public let hasStyle: Bool
    public internal(set) var inherited: TesseraInherited
    public let theme: TesseraTheme
    public let colorScheme: ColorScheme
    /// What is happening to it now, as its style sees it.
    public let states: TesseraStates

    public var id: Int { node.id }
    public var tag: String { node.tag }
    public var props: [String: Value] { node.props }
    public var isDisabled: Bool { node.flag("disabled") }
    public var isSelected: Bool { node.flag("selected") }

    public func string(_ key: String) -> String { node.string(key) }
    public func bool(_ key: String) -> Bool { node.flag(key) }
    public func number(_ key: String) -> Double? { node.number(key) }
    public func cgFloat(_ key: String) -> CGFloat? { node.number(key).map { CGFloat($0) } }
    public func int(_ key: String) -> Int? { node.props[key]?.intValue }
    public func value(_ key: String) -> Value? { node.props[key] }

    /// The tokens of the themes in force here.
    public func color(_ name: String) -> Color? { theme.color(name, scheme: colorScheme)?.color }
    public func space(_ name: String) -> CGFloat? { theme.space(name) }
    public func radius(_ name: String) -> CGFloat? { theme.radius(name) }
    public func duration(_ name: String) -> Double? { theme.duration(name) }

    /// The type its own words are set in.
    public var textStyle: TesseraTextStyle { style.text.over(inherited.text) }

    /// Whether touches go through it: `pointerEvents`, its own or that of the elements around it.
    public var ignoresTouches: Bool { style.ignoresTouches ?? inherited.ignoresTouches }

    /// Tells the script about an event it listens to.
    public func emit(_ event: String, _ payload: [String: Any] = [:]) { node.emit(event, payload) }

    /// What its children inherit.
    public var passedDown: TesseraInherited {
        var inner = inherited
        inner.text = textStyle
        // A web button centres its words, whatever is around it. A link does not.
        if node.tag == "ts:pressable", style.text.alignment == nil, node.string("href").isEmpty {
            inner.text.alignment = .center
        }
        inner.themes = theme.chain
        inner.ignoresTouches = ignoresTouches
        if node.tag == "ts:pressable" { inner.isInPressable = true }
        if let name = groupName {
            let shown: TesseraStates = isDisabled ? .selected : [.hover, .press, .focusWithin, .selected]
            inner.groups[StyleSheet.nearestGroup] = states.intersection(shown)
            inner.groups[name] = states.intersection(shown)
        }
        return inner
    }

    private var groupName: String? {
        switch node.props["group"] {
        case .string(let name): name
        case .bool(true): StyleSheet.nearestGroup
        default: nil
        }
    }

    /// Draws the element as Tessera draws a box: its own children, or `nodes`, laid out and painted by its style.
    public func box(_ nodes: [TesseraNode]? = nil) -> some View {
        Held(nodes ?? node.shown, Contents(element: self, nodes: nodes)).modifier(paint)
    }

    /// This element with a change to what everything inside of it inherits.
    public func passingDown(_ change: (inout TesseraInherited) -> Void) -> TesseraElement {
        var element = self
        change(&element.inherited)
        return element
    }

    /// Its children as if they stood in its place, for an element registered as no box.
    public var passthrough: some View {
        Held(node.shown, Nodes(nodes: node.shown))
            .environment(\.tesseraInherited, passedDown).environment(\.colorScheme, colorScheme)
    }

    /// Its children, without those in a slot.
    public var children: some View {
        held(node.shown.filter { $0.tag != "ts:slot" })
    }

    /// The children in the slot `name`.
    public func slot(_ name: String) -> some View {
        held(slots(name, of: node.shown).flatMap(\.children))
    }

    private func held(_ nodes: [TesseraNode]) -> some View {
        TesseraChildren(nodes).environment(\.tesseraInherited, passedDown)
    }

    /// Whether the slot `name` holds anything to draw.
    public func hasSlot(_ name: String) -> Bool {
        slots(name, of: node.children).contains { $0.children.contains { $0.tag != "#text" || !$0.text.isEmpty } }
    }

    private func slots(_ name: String, of children: [TesseraNode]) -> [TesseraNode] {
        children.filter { $0.tag == "ts:slot" && $0.string("name") == name }
    }
}

/// The nodes a view of the app holds. Notes for them what addresses are opened with in there.
struct Held<Content: View>: View {
    let nodes: [TesseraNode]
    let content: Content
    @Environment(\.openURL) private var openURL

    init(_ nodes: [TesseraNode], _ content: Content) { (self.nodes, self.content) = (nodes, content) }

    var body: some View {
        let _ = nodes.forEach { $0.openURL = openURL }
        content
    }
}

/// Resolves elements where a view stands. Declare one in a view of your own to draw nodes by hand.
@MainActor
public struct TesseraResolver: DynamicProperty {
    @Environment(\.tesseraInherited) public var inherited
    @Environment(\.colorScheme) private var scheme
    @Environment(\.horizontalSizeClass) private var sizeClass
    @Environment(\.accessibilityReduceMotion) private var reducesMotion

    public init() {}

    /// `states` are those only the view knows of: hover, press, and a focus of its own.
    public func element(_ node: TesseraNode, states: TesseraStates = []) -> TesseraElement {
        element(node, states: states, in: inherited)
    }

    /// The same for a node that stands somewhere else than this view, inside of what `inherited` comes from.
    func element(_ node: TesseraNode, states: TesseraStates = [], in inherited: TesseraInherited) -> TesseraElement {
        var theme = TesseraTheme(tables: node.host?.themes ?? .none, chain: inherited.themes)
        if let own = node.props["theme"]?.stringValue { theme = theme.scoped(to: own) }
        let sheet = node.sheet
        let hasGroup = node.props["group"] != nil
        var states = states
        if node.flag("selected") { states.insert(.selected) }
        if node.flag("disabled") { states.insert(.disabled) }
        if node.tag == "ts:input", node.host?.renderer(for: node.tag) == nil, sheet?.states.contains(.focus) == true,
           node.holdsFocus { states.insert(.focus) }
        // Asked only where it matters, or every element around a field would be drawn again with it.
        if hasGroup || sheet?.states.contains(.focusWithin) == true, node.holdsFocus { states.insert(.focusWithin) }
        // A theme may be for one scheme only, such as a picture of the dark one in some settings.
        let scheme = theme.colorScheme ?? scheme
        var style = sheet?.resolve(StyleContext(
            theme: theme, isDark: scheme == .dark, isRegular: isRegular, reducesMotion: reducesMotion,
            states: states, groups: inherited.groups
        )) ?? TesseraStyle()
        style.read(node)
        for restyle in inherited.restyles { restyle.change(node, &style) }
        return TesseraElement(
            node: node, style: style, hasStyle: sheet != nil, inherited: inherited,
            theme: theme, colorScheme: scheme, states: states
        )
    }

    private var isRegular: Bool {
        #if os(macOS)
        true
        #else
        sizeClass == .regular
        #endif
    }
}
