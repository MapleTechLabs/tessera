import SwiftUI

/// Context passed to registered native SwiftUI component renderers (`host.register(...)`).
@MainActor
public struct TesseraNodeContext {
    let host: TesseraHost
    let tree: Tree
    public let node: Node
    let theme: TesseraThemeContext
    let resolvedStyle: ResolvedSwiftStyle
    public let hasStyle: Bool
    public let colorScheme: ColorScheme
    public let isHovered: Bool
    let isRegular: Bool
    let reduceMotion: Bool
    let groups: [String: Set<String>]

    public var id: Int { node.id }
    public var tag: String { node.tag.rawValue }
    public var props: [String: Value] { node.props }
    public var isDisabled: Bool { node.flag("disabled") }
    public var isSelected: Bool { node.flag("selected") }

    public func string(_ key: String) -> String { node.string(key) }
    public func bool(_ key: String) -> Bool { node.flag(key) }
    public func number(_ key: String) -> Double? { node.number(key) }
    public func cgFloat(_ key: String) -> CGFloat? { node.number(key).map { CGFloat($0) } }
    public func int(_ key: String) -> Int? { node.int(key) }
    public func value(_ key: String) -> Value? { node.props[key] }

    /// Look up active scoped theme tokens inside custom SwiftUI renderers.
    public func color(_ name: String) -> Color? { theme.color(name, scheme: colorScheme)?.color }
    public func space(_ name: String) -> CGFloat? { theme.space(name) }
    public func radius(_ name: String) -> CGFloat? { theme.radius(name) }
    public func duration(_ name: String) -> Double? { theme.duration(name) }

    public func emit(_ event: String, _ payload: [String: Any] = [:]) {
        host.fire(node.id, event, payload, observed: tree.sequence)
    }

    /// Renders all direct non-slot children of this element.
    public var children: TesseraChildListView {
        let childIds = node.children.filter { id in
            guard let child = tree.nodes[id] else { return false }
            return child.tag != .custom("ts:slot")
        }
        return TesseraChildListView(host: host, tree: tree, ids: childIds)
    }

    /// Renders the children inside a named `ts:slot` child (if present).
    public func slot(_ name: String) -> TesseraChildListView {
        let slotIds: [Int] = node.children.flatMap { id -> [Int] in
            guard let child = tree.nodes[id],
                  child.tag == .custom("ts:slot"),
                  child.string("name") == name else { return [] }
            return child.children
        }
        return TesseraChildListView(host: host, tree: tree, ids: slotIds)
    }

    /// Returns true if a named `ts:slot` child exists AND has non-empty rendered content.
    public func hasSlot(_ name: String) -> Bool {
        for id in node.children {
            guard let child = tree.nodes[id],
                  child.tag == .custom("ts:slot"),
                  child.string("name") == name else { continue }
            for innerId in child.children {
                guard let inner = tree.nodes[innerId] else { continue }
                if inner.tag != .literal || !inner.text.isEmpty { return true }
            }
        }
        return false
    }

    /// Applies any Tessera `.style(...)` attached to this element onto a native SwiftUI view.
    public var styleModifier: TesseraAppliedStyleModifier {
        TesseraAppliedStyleModifier(hasStyle: hasStyle, style: resolvedStyle, scheme: colorScheme)
    }

    /// Exposes Tessera's 120fps `ButtonStyle` (including `press:` styles) for custom interactive controls.
    public var buttonStyle: TesseraButtonStyle {
        TesseraButtonStyle(
            node: node,
            theme: theme,
            scheme: colorScheme,
            isRegular: isRegular,
            reduceMotion: reduceMotion,
            isHovered: isHovered,
            groups: groups
        )
    }
}

/// Renders an ordered list of Tessera child node IDs inside a custom SwiftUI container.
public struct TesseraChildListView: View {
    let host: TesseraHost
    let tree: Tree
    let ids: [Int]

    public var body: some View {
        ForEach(ids, id: \.self) { id in
            if let child = tree.nodes[id] {
                Element(host: host, tree: tree, node: child)
            }
        }
    }
}

/// Public `ViewModifier` wrapper applying a node's resolved Tessera `.style(...)` onto a native SwiftUI view.
public struct TesseraAppliedStyleModifier: ViewModifier {
    let hasStyle: Bool
    let style: ResolvedSwiftStyle
    let scheme: ColorScheme

    public func body(content: Content) -> some View {
        if hasStyle {
            content.modifier(TesseraStyleModifier(style: style, scheme: scheme))
        } else {
            content
        }
    }
}

/// Deliver each encoded native batch to apply. Route outgoing JSON back to native.receive.
@MainActor
public final class TesseraHost: ObservableObject {
    public typealias ComponentRenderer = @MainActor (TesseraNodeContext) -> AnyView

    @Published private(set) var tree = Tree()
    private(set) var themeRegistry = TesseraThemeContext()
    private var components: [String: ComponentRenderer] = [:]
    private let send: (String) -> Void

    /// Consume security-scoped file URLs while the app holds access to them.
    public var onFiles: (([URL]) -> Void)?

    public init(send: @escaping (String) -> Void) {
        self.send = send
    }

    /// Register a native SwiftUI view renderer for any element tag (e.g. `"nativeToggle"` or `"ts:nativeToggle"`).
    /// Can also override any built-in primitive tag (`"ts:input"`, `"ts:pressable"`, etc.).
    @discardableResult
    public func register<V: View>(
        _ tag: String,
        @ViewBuilder _ builder: @escaping @MainActor (TesseraNodeContext) -> V
    ) -> Self {
        let key = tag.contains(":") ? tag : "ts:\(tag)"
        components[key] = { ctx in AnyView(builder(ctx)) }
        return self
    }

    func renderer(for tag: String) -> ComponentRenderer? {
        components[tag]
    }

    public func apply(_ json: String) throws {
        let batch = try JSONDecoder().decode(Batch.self, from: Data(json.utf8))
        guard batch.v == 2, batch.seq > tree.sequence else { throw WireError.invalidBatch }
        if batch.reset != true && batch.seq != tree.sequence + 1 {
            post(["resync", tree.sequence])
            return
        }
        var next = batch.reset == true ? Tree() : tree
        let requests = try next.apply(batch)
        if let rootNode = next.nodes[0] {
            themeRegistry = TesseraThemeContext.parseRegistry(from: rootNode)
        }
        tree = next
        // The primitive host doesn't implement imperative ref commands.
        for request in requests { post(["reply", request, false, "unsupported"]) }
    }

    private func post(_ message: [Any]) {
        guard let data = try? JSONSerialization.data(withJSONObject: message) else { return }
        send(String(decoding: data, as: UTF8.self))
    }

    func fire(_ id: Int, _ event: String, _ payload: [String: Any], observed: Int) {
        guard let node = tree.nodes[id], node.events.contains(event), !node.flag("disabled") else { return }
        var current = node
        while let parent = current.parent, let next = tree.nodes[parent] { current = next }
        guard current.id == 0 else { return }
        post(["fire", id, event, payload, observed])
    }
}

/// The SwiftUI root for a shared Tessera screen.
public struct TesseraView: View {
    @ObservedObject private var host: TesseraHost

    public init(host: TesseraHost) {
        self.host = host
    }

    public var body: some View {
        Element(host: host, tree: host.tree, node: host.tree.nodes[0]!)
            .environment(\.tesseraTheme, host.themeRegistry)
    }
}

/// The theme inside a node.
private func innerTheme(_ node: Node, _ theme: TesseraThemeContext) -> TesseraThemeContext {
    if case .string(let themeId) = node.props["theme"] { return theme.scoped(to: themeId) }
    return theme
}

/// The group states inside a node.
private func innerGroups(_ node: Node, _ groups: [String: Set<String>], isHovered: Bool) -> [String: Set<String>] {
    let key: String
    switch node.props["group"] {
    case .string(let name): key = name
    case .bool(true): key = "*"
    default: return groups
    }
    var next = groups
    var states = Set<String>()
    if !node.flag("disabled") && isHovered { states.insert("hover") }
    if node.flag("selected") { states.insert("selected") }
    next[key] = states
    if key != "*" { next["*"] = states }
    return next
}

/// Whether a node takes no part in the layout.
private func isHidden(_ node: Node, _ style: ResolvedSwiftStyle?) -> Bool {
    style?.hidden ?? ((node.tag == .box || node.tag == .root) && node.flag("hidden"))
}

private struct Element: View {
    let host: TesseraHost
    let tree: Tree
    let node: Node
    /// The nodes from here down to a modal. If set, only that modal is shown, in the surroundings these nodes give it.
    var path: ArraySlice<Int> = []

    private var children: some View {
        ForEach(node.children, id: \.self) { id in
            if let child = tree.nodes[id] { Element(host: host, tree: tree, node: child) }
        }
    }

    private func emit(_ event: String, _ payload: [String: Any] = [:]) {
        host.fire(node.id, event, payload, observed: tree.sequence)
    }

    @Environment(\.openURL) private var openURL
    @Environment(\.tesseraTheme) private var theme
    @Environment(\.tesseraGroups) private var groups
    @Environment(\.colorScheme) private var colorScheme
    @Environment(\.horizontalSizeClass) private var horizontalSizeClass
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @State private var isHovered = false

    private var isRegular: Bool {
        #if os(macOS)
        true
        #else
        horizontalSizeClass == .regular
        #endif
    }

    private var activeTheme: TesseraThemeContext { innerTheme(node, theme) }

    private var activeGroups: [String: Set<String>] { innerGroups(node, groups, isHovered: isHovered) }

    private var effectiveScheme: ColorScheme {
        activeTheme.colorScheme ?? colorScheme
    }

    private var hasStyle: Bool { node.props["style"] != nil }

    private var resolvedStyle: ResolvedSwiftStyle {
        resolveWireStyle(
            node.props["style"],
            theme: activeTheme,
            scheme: effectiveScheme,
            isRegular: isRegular,
            reduceMotion: reduceMotion,
            isDisabled: node.flag("disabled"),
            isSelected: node.flag("selected"),
            isHovered: isHovered,
            isPressed: false,
            isFocused: false,
            groups: groups
        )
    }

    @ViewBuilder private var contentView: some View {
        let style = hasStyle ? resolvedStyle : nil
        if let next = path.first {
            if !Tessera.isHidden(node, style), let child = tree.nodes[next] {
                let modal = Element(host: host, tree: tree, node: child, path: path.dropFirst())
                if let style { modal.modifier(TypographyModifier(style: style)) } else { modal }
            }
        } else if let customRenderer = host.renderer(for: node.tag.rawValue) {
            if style?.hidden == true {
                EmptyView()
            } else {
                customRenderer(TesseraNodeContext(
                    host: host,
                    tree: tree,
                    node: node,
                    theme: activeTheme,
                    resolvedStyle: resolvedStyle,
                    hasStyle: hasStyle,
                    colorScheme: effectiveScheme,
                    isHovered: isHovered,
                    isRegular: isRegular,
                    reduceMotion: reduceMotion,
                    groups: groups
                ))
                .environment(\.tesseraModalsInList, false)
            }
        } else if style?.hidden == true && node.tag != .box && node.tag != .root {
            EmptyView()
        } else {
            switch node.tag {
            case .root, .box:
                Box(host: host, tree: tree, node: node, style: style, hasStyle: hasStyle, scheme: effectiveScheme, content: children) { emit($0) }
            case .text:
                let literalChildren = node.children.compactMap { tree.nodes[$0] }
                let allLiterals = !literalChildren.isEmpty && literalChildren.allSatisfy { $0.tag == .literal }
                if allLiterals {
                    Text(verbatim: literalChildren.map(\.text).joined())
                        .modifier(LegacyTextModifier(node: node, hasStyle: hasStyle))
                        .accessibilityAddTraits(node.props["heading"] == nil ? [] : .isHeader)
                        .modifier(OptionalStyleModifier(hasStyle: hasStyle, style: resolvedStyle, scheme: effectiveScheme))
                } else {
                    HStack(spacing: 0) { children }
                        .modifier(LegacyTextModifier(node: node, hasStyle: hasStyle))
                        .accessibilityAddTraits(node.props["heading"] == nil ? [] : .isHeader)
                        .modifier(OptionalStyleModifier(hasStyle: hasStyle, style: resolvedStyle, scheme: effectiveScheme))
                }
            case .literal:
                if !node.text.isEmpty {
                    Text(verbatim: node.text)
                }
            case .pressable:
                let isHorizontal = style?.layout == "row" || style?.layout == "inline-row"
                let gap = (isHorizontal ? style?.columnGap : style?.rowGap) ?? style?.columnGap ?? style?.rowGap ?? 0
                let button = Button {
                    if node.events.contains("press") { emit("press") }
                    else if let url = URL(string: node.string("href")) { openURL(url) }
                } label: {
                    if isHorizontal {
                        HStack(spacing: gap) { children }
                    } else {
                        VStack(spacing: gap) { children }
                    }
                }
                .disabled(node.flag("disabled"))
                .accessibilityLabelIfPresent(node.string("label"))
                .accessibilityAddTraits(node.flag("selected") ? .isSelected : [])
                .modifier(PressableValue(node: node))
                .onHover { hovering in
                    isHovered = hovering
                    emit("hover", ["active": hovering])
                }
                .longPressIfPresent(node.events.contains("longPress")) { emit("longPress") }
                if hasStyle {
                    button.buttonStyle(TesseraButtonStyle(
                        node: node,
                        theme: activeTheme,
                        scheme: effectiveScheme,
                        isRegular: isRegular,
                        reduceMotion: reduceMotion,
                        isHovered: isHovered,
                        groups: groups
                    ))
                } else {
                    button
                }
            case .image:
                Picture(node: node)
                    .modifier(OptionalStyleModifier(hasStyle: hasStyle, style: resolvedStyle, scheme: effectiveScheme))
            case .input:
                Input(node: node, onFiles: host.onFiles, emit: emit)
                    .modifier(OptionalStyleModifier(hasStyle: hasStyle, style: resolvedStyle, scheme: effectiveScheme))
            case .custom:
                children
                    .modifier(OptionalStyleModifier(hasStyle: hasStyle, style: resolvedStyle, scheme: effectiveScheme))
            }
        }
    }

    var body: some View {
        let trackHover = (host.renderer(for: node.tag.rawValue) != nil || node.tag != .pressable) &&
            (node.props["group"] != nil || hasStyle)
        contentView
            .modifier(OptionalHoverTracker(active: trackHover, isHovered: $isHovered))
            .environment(\.tesseraTheme, activeTheme)
            .environment(\.tesseraGroups, activeGroups)
            .environment(\.colorScheme, effectiveScheme)
    }
}

extension View {
    @ViewBuilder func accessibilityLabelIfPresent(_ label: String) -> some View {
        if label.isEmpty { self }
        else { accessibilityLabel(Text(verbatim: label)) }
    }

    @ViewBuilder fileprivate func longPressIfPresent(_ enabled: Bool, perform: @escaping () -> Void) -> some View {
        if enabled { simultaneousGesture(LongPressGesture().onEnded { _ in perform() }) }
        else { self }
    }
}

private struct PressableValue: ViewModifier {
    let node: Node
    func body(content: Content) -> some View {
        if node.flag("mixed") { content.accessibilityValue("Mixed") }
        else if case .bool(let open) = node.props["expanded"] {
            content.accessibilityValue(open ? Text("Expanded") : Text("Collapsed"))
        } else { content }
    }
}

private struct OptionalHoverTracker: ViewModifier {
    let active: Bool
    @Binding var isHovered: Bool
    func body(content: Content) -> some View {
        if active { content.onHover { isHovered = $0 } } else { content }
    }
}

private struct LegacyTextModifier: ViewModifier {
    let node: Node
    let hasStyle: Bool
    func body(content: Content) -> some View {
        content
            .modifier(OptionalTextFont(size: node.length("size"), fallbackBody: !hasStyle))
            .modifier(OptionalTextMono(enabled: node.flag("mono")))
            .modifier(OptionalTextBold(enabled: node.flag("strong")))
            .modifier(OptionalTextItalic(enabled: node.flag("italic")))
            .modifier(OptionalTextStrike(enabled: node.flag("strike")))
            .modifier(OptionalTextTruncate(enabled: node.flag("truncate")))
    }
}

private struct OptionalTextFont: ViewModifier {
    let size: CGFloat?
    let fallbackBody: Bool
    func body(content: Content) -> some View {
        if let size { content.font(.system(size: size)) }
        else if fallbackBody { content.font(.body) }
        else { content }
    }
}

private struct OptionalTextMono: ViewModifier {
    let enabled: Bool
    func body(content: Content) -> some View {
        if enabled { content.monospaced(true) } else { content }
    }
}

private struct OptionalTextBold: ViewModifier {
    let enabled: Bool
    func body(content: Content) -> some View {
        if enabled { content.bold(true) } else { content }
    }
}

private struct OptionalTextItalic: ViewModifier {
    let enabled: Bool
    func body(content: Content) -> some View {
        if enabled { content.italic(true) } else { content }
    }
}

private struct OptionalTextStrike: ViewModifier {
    let enabled: Bool
    func body(content: Content) -> some View {
        if enabled { content.strikethrough(true) } else { content }
    }
}

private struct OptionalTextTruncate: ViewModifier {
    let enabled: Bool
    func body(content: Content) -> some View {
        if enabled { content.lineLimit(1) } else { content }
    }
}

private struct OptionalStyleModifier: ViewModifier {
    let hasStyle: Bool
    let style: ResolvedSwiftStyle
    let scheme: ColorScheme

    func body(content: Content) -> some View {
        if hasStyle {
            content.modifier(TesseraStyleModifier(style: style, scheme: scheme))
        } else {
            content
        }
    }
}

private struct Box<Content: View>: View {
    let host: TesseraHost
    let tree: Tree
    let node: Node
    let style: ResolvedSwiftStyle?
    let hasStyle: Bool
    let scheme: ColorScheme
    let content: Content
    let emit: (String) -> Void

    private var visibleChildIds: [Int] {
        node.children.filter { id in
            guard let child = tree.nodes[id] else { return false }
            return child.tag != .literal || !child.text.isEmpty
        }
    }

    private var isHorizontal: Bool {
        style?.layout == "row" || style?.layout == "inline-row" ||
            (style?.layout == nil && node.string("axis") == "horizontal")
    }

    @ViewBuilder private var layout: some View {
        let colGap = style?.columnGap ?? node.length("gap") ?? 0
        let rGap = style?.rowGap ?? node.length("gap") ?? 0
        let align = style?.align ?? node.string("align")
        let justify = style?.justify
        if let columns = node.length("columns") {
            LazyVGrid(columns: Array(repeating: GridItem(.flexible(), spacing: colGap),
                                     count: max(1, Int(min(columns, 1024)))), spacing: rGap) { content }
        } else if isHorizontal {
            let vAlign: VerticalAlignment = align == "start" ? .top : align == "end" ? .bottom : .center
            if justify == "between" {
                let ids = visibleChildIds
                HStack(alignment: vAlign, spacing: colGap) {
                    ForEach(Array(ids.enumerated()), id: \.element) { idx, id in
                        if idx > 0 { Spacer(minLength: 0) }
                        if let child = tree.nodes[id] { Element(host: host, tree: tree, node: child) }
                    }
                }
            } else if justify == "end" {
                HStack(alignment: vAlign, spacing: colGap) { Spacer(minLength: 0); content }
            } else if justify == "center" {
                HStack(alignment: vAlign, spacing: colGap) { Spacer(minLength: 0); content; Spacer(minLength: 0) }
            } else {
                HStack(alignment: vAlign, spacing: colGap) { content }
            }
        } else {
            let hAlign: HorizontalAlignment = align == "end" ? .trailing : align == "center" ? .center : .leading
            if justify == "between" {
                let ids = visibleChildIds
                VStack(alignment: hAlign, spacing: rGap) {
                    ForEach(Array(ids.enumerated()), id: \.element) { idx, id in
                        if idx > 0 { Spacer(minLength: 0) }
                        if let child = tree.nodes[id] { Element(host: host, tree: tree, node: child) }
                    }
                }
            } else if justify == "end" {
                VStack(alignment: hAlign, spacing: rGap) { Spacer(minLength: 0); content }
            } else if justify == "center" {
                VStack(alignment: hAlign, spacing: rGap) { Spacer(minLength: 0); content; Spacer(minLength: 0) }
            } else {
                VStack(alignment: hAlign, spacing: rGap) { content }
            }
        }
    }

    @ViewBuilder private var panel: some View {
        let scroll = node.string("scroll")
        if !node.string("disclosure").isEmpty {
            DisclosureGroup(node.string("disclosure")) { layout.environment(\.tesseraModalsInList, false) }
        } else if scroll == "horizontal" || scroll == "vertical" {
            ScrollView(scroll == "horizontal" ? .horizontal : .vertical) {
                if scroll == "vertical" && !isHorizontal && node.length("columns") == nil && style?.justify == nil {
                    let align = style?.align ?? node.string("align")
                    LazyRows(host: host, tree: tree, list: node.id, ids: visibleChildIds, gap: style?.rowGap ?? node.length("gap") ?? 0,
                             alignment: align == "end" ? .trailing : align == "center" ? .center : .leading, emit: emit) { layout }
                } else if scroll == "vertical" {
                    LazyVStack(spacing: 0) {
                        Color.clear.frame(height: 1).onAppear { emit("reachStart") }
                        layout
                        Color.clear.frame(height: 1).onAppear { emit("reachEnd") }
                    }
                } else { layout }
            }
        } else if node.flag("grow") && node.children.isEmpty {
            Spacer(minLength: 0)
        } else { layout }
    }

    private var styled: some View {
        let legacyPad = (style?.hasAnyPadding == true) ? 0 : (node.length("padding") ?? 0)
        let legacyW = (style?.width != nil || style?.widthFull == true) ? nil : node.length("width")
        let legacyH = (style?.height != nil || style?.heightFull == true) ? nil : node.length("height")
        let legacyGrow = (style?.grow != nil || style?.widthFull == true) ? false : node.flag("grow")
        let legacyBg = (style?.background != nil || style?.material != nil)
            ? Color.clear
            : (node.flag("fill") ? Color.accentColor : Color.clear)
        return panel.padding(legacyPad)
            .frame(width: legacyW, height: legacyH)
            .frame(maxWidth: legacyGrow ? .infinity : nil, alignment: .leading)
            .background(legacyBg)
            .modifier(OptionalStyleModifier(hasStyle: hasStyle, style: style ?? ResolvedSwiftStyle(), scheme: scheme))
            .accessibilityLabelIfPresent(node.string("label"))
            .accessibilityHint(Text(verbatim: node.string("hint")))
    }

    var body: some View {
        let isHidden = Tessera.isHidden(node, style)
        if node.flag("modal") {
            ModalPlace {
                Color.clear.frame(width: 0, height: 0).sheet(isPresented: Binding(
                    get: { !isHidden },
                    set: { if !$0 && !node.flag("persistent") { emit("dismiss") } }
                )) {
                    styled.interactiveDismissDisabled(node.flag("persistent"))
                }
            }
        } else if !isHidden { styled }
    }
}

/// Presents a modal here, unless the list around it does.
private struct ModalPlace<Content: View>: View {
    @ViewBuilder let content: Content
    @Environment(\.tesseraModalsInList) private var isInList

    var body: some View {
        if isInList { Color.clear.frame(width: 0, height: 0) } else { content }
    }
}

/// What the nodes around a node give it. Hover isn't known outside a built row and counts as off.
private struct Surroundings {
    var theme: TesseraThemeContext
    var scheme: ColorScheme
    var groups: [String: Set<String>]
    let isRegular: Bool
    let reduceMotion: Bool

    func inside(_ node: Node) -> Surroundings {
        var next = self
        next.theme = innerTheme(node, theme)
        next.scheme = next.theme.colorScheme ?? scheme
        next.groups = innerGroups(node, groups, isHovered: false)
        return next
    }

    func style(of node: Node) -> ResolvedSwiftStyle? {
        guard node.props["style"] != nil else { return nil }
        let inner = inside(node)
        return resolveWireStyle(
            node.props["style"], theme: inner.theme, scheme: inner.scheme, isRegular: isRegular, reduceMotion: reduceMotion,
            isDisabled: node.flag("disabled"), isSelected: node.flag("selected"), isHovered: false, isPressed: false,
            isFocused: false, groups: groups
        )
    }
}

/// A vertical list that builds each row when it first scrolls into view, and presents the modals inside its rows itself.
/// It builds all rows at once, as `allRows`, if its first rows
/// - are not known to fill its width: the column is as wide as its widest row, so placing it takes all of them,
/// - hold an input, which would lose focus when its lazy row leaves the screen, or
/// - hold a modal that only a component or disclosure can present.
private struct LazyRows<AllRows: View>: View {
    let host: TesseraHost
    let tree: Tree
    let list: Int
    let ids: [Int]
    let gap: CGFloat
    let alignment: HorizontalAlignment
    let emit: (String) -> Void
    @ViewBuilder let allRows: AllRows

    @State private var mode = LazyRowsMode()

    @Environment(\.tesseraTheme) private var theme
    @Environment(\.tesseraGroups) private var groups
    @Environment(\.colorScheme) private var colorScheme
    @Environment(\.horizontalSizeClass) private var horizontalSizeClass
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @Environment(\.tesseraModalsInList) private var isInList

    private var surroundings: Surroundings {
        #if os(macOS)
        let isRegular = true
        #else
        let isRegular = horizontalSizeClass == .regular
        #endif
        return Surroundings(theme: theme, scheme: colorScheme, groups: groups, isRegular: isRegular, reduceMotion: reduceMotion)
    }

    private var isLazy: Bool {
        guard !ids.isEmpty else { mode.isLazy = nil; return false }
        if let known = mode.isLazy { return known }
        let outer = surroundings
        let isLazy = ids.contains { fillsWidth($0, in: outer) } && !ids.contains(where: hasInput) &&
            !tree.modals.contains { path(to: $0)?.isOpaque == true }
        mode.isLazy = isLazy
        return isLazy
    }

    private func hasInput(_ id: Int) -> Bool {
        guard let node = tree.nodes[id], !isModal(node) else { return false }
        return node.tag == .input || node.children.contains(where: hasInput)
    }

    /// Whether a node is sure to be as wide as the space it gets.
    private func fillsWidth(_ id: Int, in outer: Surroundings) -> Bool {
        guard let node = tree.nodes[id], node.tag != .literal, !isModal(node), host.renderer(for: node.tag.rawValue) == nil
        else { return false }
        let style = outer.style(of: node)
        if isHidden(node, style) || style?.width != nil || style?.widthPercent != nil || style?.aspectRatio != nil { return false }
        if let style, style.widthFull || style.maxWidthFull || (style.grow ?? 0) > 0 { return true }
        if style?.maxWidth != nil { return false }
        let inner = outer.inside(node)
        let childFills = { node.children.contains { fillsWidth($0, in: inner) } }
        switch node.tag {
        case .box:
            if style?.grow == nil && node.flag("grow") { return true }
            if node.length("width") != nil || !node.string("disclosure").isEmpty { return false }
            if ["vertical", "horizontal"].contains(node.string("scroll")) || node.length("columns") != nil { return false }
            return childFills()
        case .pressable: return style != nil && childFills()
        case .custom: return childFills()
        default: return false
        }
    }

    private func isModal(_ node: Node) -> Bool {
        node.isModal && host.renderer(for: node.tag.rawValue) == nil
    }

    /// The nodes from a row down to a modal in it. It is opaque if a component or disclosure decides whether to show it.
    private func path(to modal: Int) -> (nodes: [Int], isOpaque: Bool)? {
        guard let node = tree.nodes[modal], isModal(node) else { return nil }
        var nodes = [modal], isOpaque = false, next = node.parent
        while let id = next, id != list, let node = tree.nodes[id] {
            // A modal shows the ones inside it, and images and inputs show no children.
            if isModal(node) || node.tag == .image || node.tag == .input { return nil }
            if host.renderer(for: node.tag.rawValue) != nil || !node.string("disclosure").isEmpty { isOpaque = true }
            nodes.append(id)
            next = node.parent
        }
        return next == list ? (nodes.reversed(), isOpaque) : nil
    }

    /// The modals to present: those that are open, may be opened by their style, or were open before.
    private var modals: [[Int]] {
        tree.modals.sorted().compactMap { id in
            guard let node = tree.nodes[id] else { return nil }
            if !mode.opened.contains(id) {
                let style = node.props["style"]?.objectValue
                let isStyled = style?["d"]?.objectValue?["hidden"] != nil ||
                    style?["e"]?.arrayValue?.contains { $0.objectValue?["d"]?.objectValue?["hidden"] != nil } == true
                guard isStyled || !node.flag("hidden") else { return nil }
            }
            guard let path = path(to: id), !path.isOpaque else { return nil }
            mode.opened.insert(id)
            return path.nodes
        }
    }

    /// Whether a row takes no space at all.
    private func isEmpty(_ id: Int, in outer: Surroundings) -> Bool {
        guard let node = tree.nodes[id] else { return true }
        if node.tag == .literal { return node.text.isEmpty }
        if isModal(node) { return false }
        if isHidden(node, outer.style(of: node)) { return true }
        guard case .custom = node.tag, host.renderer(for: node.tag.rawValue) == nil else { return false }
        let inner = outer.inside(node)
        return node.children.allSatisfy { isEmpty($0, in: inner) }
    }

    private var rows: some View {
        let outer = surroundings
        let first = ids.first { !isEmpty($0, in: outer) }
        return ForEach(ids, id: \.self) { id in
            // Always one view per row, even for a hidden one, so the stack can count rows without building them.
            LazyRow(gap: gap, isFirst: id == first, alignment: alignment) {
                if let child = tree.nodes[id] { Element(host: host, tree: tree, node: child) }
            }
        }
    }

    var body: some View {
        // `allRows` is placed as a block, in the middle if a row is wider than the list.
        LazyVStack(alignment: isLazy ? alignment : .center, spacing: 0) {
            Color.clear.frame(height: 1).onAppear { emit("reachStart") }
            if isLazy { rows } else { allRows }
            Color.clear.frame(height: 1).onAppear { emit("reachEnd") }
        }
        .environment(\.tesseraModalsInList, isInList || isLazy)
        .background {
            // A modal can open while its row is out of view or not built yet, so it lives outside the rows.
            if isLazy && !isInList {
                ForEach(modals, id: \.last) { path in
                    if let row = tree.nodes[path[0]] { Element(host: host, tree: tree, node: row, path: path.dropFirst()) }
                }
            }
        }
    }
}

/// Decided when an empty list gets rows: switching later would rebuild every row and lose its state.
private final class LazyRowsMode {
    var isLazy: Bool?
    /// Modals stay in place once opened, so that closing them is a change and not a removal.
    var opened = Set<Int>()
}

/// One list row with the gap above it. A hidden row has no subviews and takes no space, gap included.
private struct LazyRow: Layout {
    let gap: CGFloat
    let isFirst: Bool
    let alignment: HorizontalAlignment

    func sizeThatFits(proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) -> CGSize {
        guard !subviews.isEmpty else { return .zero }
        let sizes = subviews.map { $0.sizeThatFits(ProposedViewSize(width: proposal.width, height: nil)) }
        return CGSize(width: sizes.map(\.width).max() ?? 0,
                      height: sizes.map(\.height).reduce(0, +) + gap * CGFloat(sizes.count - (isFirst ? 1 : 0)))
    }

    func placeSubviews(in bounds: CGRect, proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) {
        let offer = ProposedViewSize(width: proposal.width, height: nil)
        let x = alignment == .trailing ? bounds.maxX : alignment == .center ? bounds.midX : bounds.minX
        let anchor: UnitPoint = alignment == .trailing ? .topTrailing : alignment == .center ? .top : .topLeading
        var y = bounds.minY + (isFirst ? 0 : gap)
        for (index, view) in subviews.enumerated() {
            view.place(at: CGPoint(x: x, y: y), anchor: anchor, proposal: offer)
            if index < subviews.count - 1 { y += view.sizeThatFits(offer).height + gap }
        }
    }
}

private struct Picture: View {
    let node: Node

    private var inline: Image? {
        let src = node.string("src")
        let prefix = "data:image/png;base64,"
        guard src.hasPrefix(prefix), let data = Data(base64Encoded: String(src.dropFirst(prefix.count)))
        else { return nil }
        #if os(macOS)
        return NSImage(data: data).map { Image(nsImage: $0) }
        #else
        return UIImage(data: data).map { Image(uiImage: $0) }
        #endif
    }

    private func picture(_ image: Image) -> some View {
        image.renderingMode(node.flag("template") ? .template : .original).resizable().scaledToFit()
    }

    var body: some View {
        Group {
            if let inline { picture(inline) }
            else {
                AsyncImage(url: URL(string: node.string("src"))) { image in
                    picture(image)
                } placeholder: { Color.clear }
            }
        }
        .frame(width: node.length("width"), height: node.length("height"))
        .accessibilityLabel(Text(verbatim: node.string("alt")))
        .accessibilityHidden(node.string("alt").isEmpty)
    }
}
