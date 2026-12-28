import SwiftUI

/// What a page puts in the bar over it: a `bar` anywhere inside the page, with its `action`s and `menu`s.
extension TesseraNode {
    /// Whether it is drawn in the bar and not where it stands.
    var isBar: Bool { tag == "ts:bar" && host?.renderer(for: tag) == nil }

    /// Tells each page of the `bar`s in it, in reading order, and only the pages where they changed or moved.
    ///
    /// They are known once a batch is applied, so a page has its bar the first time it is drawn.
    static func noteBars(in nodes: some Collection<TesseraNode>) {
        var found: [Int: [(node: TesseraNode, path: [Int], home: [Int])]] = [:]
        for node in nodes where node.isBar {
            var (path, home) = ([Int](), [node.id])
            var current = node
            while !current.isPage, !current.isModal, let parent = current.parent {
                path.append(parent.children.firstIndex { $0 === current } ?? 0)
                home.append(parent.id)
                current = parent
            }
            if current.isPage { found[current.id, default: []].append((node, path.reversed(), home)) }
        }
        for page in nodes where page.isPage {
            let bars = found[page.id, default: []].sorted { $0.path.lexicographicallyPrecedes($1.path) }
            let homes = bars.map(\.home)
            guard homes != page.barHomes else { continue }
            page.barHomes = homes
            page.bars = bars.map(\.node)
        }
    }

    /// The `bar`s that do not only stand in for content that is still loading.
    var readyBars: [TesseraNode] {
        guard let isPlaceholder = host?.isPlaceholder else { return bars }
        return bars.filter { bar in
            var next: TesseraNode? = bar
            while let current = next, current !== self {
                if isPlaceholder(current) { return false }
                next = current.parent
            }
            return true
        }
    }

    /// Whether the page has a large title. One that is still loading says so too, or the page would move for it.
    var hasLargeTitle: Bool { bars.contains { $0.string("titleSize") == "large" } }
}

/// An element of a bar, with what it takes over from the boxes around it, which are not drawn themselves.
struct BarTool {
    let node: TesseraNode
    let inherited: TesseraInherited
}

extension TesseraNode {
    /// Whether the app draws this one itself, instead of the system.
    fileprivate var isRegistered: Bool { host?.isRegistered(tag) == true }
    private var isSearch: Bool { tag == "ts:search" && !isRegistered }

    /// What a `bar` holds for the system's bar, also where boxes stand around it. A bar in a bar has its own.
    func tools(in inherited: TesseraInherited, _ resolver: TesseraResolver) -> [BarTool] {
        children.flatMap { child -> [BarTool] in
            if child.isBar || child.isSearch { return [] }
            let element = resolver.element(child, in: inherited)
            if element.style.isHidden == true { return [] }
            return child.tag == "ts:box" && !child.isModal && !child.isRegistered
                ? child.tools(in: element.passedDown, resolver) : [BarTool(node: child, inherited: inherited)]
        }
    }

    /// What a `menu` holds that is not hidden.
    func menuParts(in inherited: TesseraInherited, _ resolver: TesseraResolver) -> [TesseraNode] {
        children.filter { resolver.element($0, in: inherited).style.isHidden != true }
    }

    private func search(in inherited: TesseraInherited, _ resolver: TesseraResolver) -> TesseraNode? {
        let element = resolver.element(self, in: inherited)
        if isModal || element.style.isHidden == true { return nil }
        if isSearch { return self }
        let passed = element.passedDown
        // A bar in this one is asked by itself, once it is ready.
        return children.lazy.filter { !$0.isBar }.compactMap { $0.search(in: passed, resolver) }.first
    }

    /// The page's search field, which there can be only one of.
    func searchField(in inherited: TesseraInherited, _ resolver: TesseraResolver) -> TesseraNode? {
        func field(in bars: [TesseraNode]) -> TesseraNode? {
            bars.lazy.compactMap { $0.search(in: inherited, resolver) }.first
        }
        // One that is still loading keeps the place of the real one.
        return field(in: readyBars) ?? field(in: bars)
    }

    /// The pickers of a `menu`, and whether one of them leaves something out.
    fileprivate var isNarrowed: Bool {
        flag("active") || children.contains { $0.tag == "ts:picker" && $0.flag("narrows") && ($0.chosen ?? 0) > 0 }
    }
}

/// The tools of a page's bars on one side.
struct BarTools: View {
    /// One button of the bar. Menus of the same name are one, wherever in the page their parts stand.
    private struct Tool: Identifiable {
        let inherited: TesseraInherited
        var nodes: [TesseraNode]
        var id: Int { nodes[0].id }
    }

    private let tools: [Tool]

    init(tools: [BarTool]) {
        var joined: [Tool] = []
        for tool in tools {
            let node = tool.node, name = node.string("label")
            if node.tag == "ts:menu", !name.isEmpty, !node.isRegistered,
               let index = joined.firstIndex(where: { $0.nodes[0].tag == "ts:menu" && $0.nodes[0].string("label") == name }) {
                joined[index].nodes.append(node)
            } else {
                joined.append(Tool(inherited: tool.inherited, nodes: [node]))
            }
        }
        self.tools = joined
    }

    var body: some View {
        ForEach(tools) { tool in
            let node = tool.nodes[0]
            Group {
                switch node.isRegistered ? "" : node.tag {
                case "ts:action": BarAction(node: node)
                case "ts:button": BarButton(node: node)
                case "ts:menu": BarMenu(nodes: tool.nodes)
                default: TesseraChildren([node])
                }
            }
            .environment(\.tesseraInherited, tool.inherited)
        }
    }
}

/// A `button` of the page that stands in the bar, which has a look of its own for it.
private struct BarButton: View {
    let node: TesseraNode

    var body: some View {
        let isDestructive = node.string("role") == "destructive", symbol = node.string("symbol")
        let label = node.string("label"), words = node.string("words")
        Button(role: isDestructive ? .destructive : nil) { node.pressFelt() } label: {
            if node.flag("busy") { ProgressView().controlSize(.small) }
            else if symbol.isEmpty { Text(verbatim: words) }
            else { Image(systemName: symbol) }
        }
        .tint(isDestructive ? .red : .primary)
        .disabled(node.flag("disabled"))
        .accessibilityLabelIfPresent(label.isEmpty ? words : label)
    }
}

private struct BarAction: View {
    let node: TesseraNode

    var body: some View {
        let role = node.string("role")
        Button(role: role == "destructive" ? .destructive : nil) { node.press() } label: {
            Named(words: node.string("label"), symbol: node.string("symbol"))
        }
        .tint(role == "destructive" ? .red : role == "prominent" ? nil : .primary)
        .modifier(Prominent(isOn: role == "prominent"))
        .disabled(node.flag("disabled"))
    }
}

private struct BarMenu: View {
    let nodes: [TesseraNode]
    @Environment(\.tesseraInherited) private var inherited
    private let resolver = TesseraResolver()

    init(nodes: [TesseraNode]) { self.nodes = nodes }

    var body: some View {
        let isActive = nodes.contains(where: \.isNarrowed)
        Menu {
            ForEach(nodes.flatMap { $0.menuParts(in: inherited, resolver) }) { child in
                switch child.tag {
                case _ where child.isRegistered: TesseraChildren([child])
                case "ts:choices": ChoicePicker(node: child)
                case "ts:picker": MenuPicker(node: child)
                case "ts:action": MenuAction(node: child)
                default: let _ = Undrawn.report(tag: child.tag)
                }
            }
        } label: {
            Named(words: nodes[0].string("label"), symbol: nodes[0].string("symbol"))
        }
        // As a button it takes a button's look, which a menu in a bar otherwise ignores.
        .menuStyle(.button)
        .tint(isActive ? nil : .primary)
        .modifier(Prominent(isOn: isActive))
        .accessibilityAddTraits(isActive ? .isSelected : [])
    }
}

/// A `picker` in a menu. More than a few choices are a menu of their own.
private struct MenuPicker: View {
    let node: TesseraNode

    var body: some View {
        Group {
            if node.choices.count > 3 { OptionPicker(node: node).pickerStyle(.menu) }
            else { OptionPicker(node: node).pickerStyle(.inline) }
        }
        .disabled(node.flag("disabled"))
    }
}

private struct MenuAction: View {
    let node: TesseraNode

    var body: some View {
        Button(role: node.string("role") == "destructive" ? .destructive : nil) { node.press() } label: {
            Named(words: node.string("label"), symbol: node.string("symbol"))
        }
        .disabled(node.flag("disabled"))
    }
}

private struct ChoicePicker: View {
    let node: TesseraNode

    var body: some View {
        if node.flag("folded") { picker.pickerStyle(.menu) } else { picker.pickerStyle(.inline) }
    }

    private var picker: some View {
        let options = (node.props["options"]?.arrayValue ?? []).map { option in
            { key in option[key]?.stringValue ?? "" } as (String) -> String
        }
        return Picker(selection: Binding { node.string("value") } set: { node.choose($0) }) {
            ForEach(options.indices, id: \.self) { index in
                Named(words: options[index]("label"), symbol: options[index]("symbol")).tag(options[index]("value"))
            }
        } label: {
            Text(verbatim: node.string("label"))
        }
    }
}

extension TesseraNode {
    /// Tells the script of another choice. The one that is on already is no news.
    func choose(_ value: String) {
        if value != string("value") { emit("select", ["value": value]) }
    }
}

/// The symbol, which a bar shows alone and a menu beside the words, or only the words.
private struct Named: View {
    let words: String
    let symbol: String

    var body: some View {
        if symbol.isEmpty {
            Text(verbatim: words)
        } else {
            Label { Text(verbatim: words) } icon: { Image(systemName: symbol) }
        }
    }
}

/// Filled with the accent. iOS 27 leaves a menu in a bar plain with `.glassProminent`, and draws this one as glass too.
private struct Prominent: ViewModifier {
    let isOn: Bool

    func body(content: Content) -> some View {
        if isOn { content.buttonStyle(.borderedProminent) } else { content }
    }
}
