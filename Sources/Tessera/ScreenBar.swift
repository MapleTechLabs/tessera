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

/// The tools of a page's bars on one side.
struct BarTools: View {
    let tools: [TesseraNode]

    var body: some View {
        ForEach(tools) { tool in
            switch tool.tag {
            case "ts:action": BarAction(node: tool)
            case "ts:menu": BarMenu(node: tool)
            default: TesseraChildren([tool])
            }
        }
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
    let node: TesseraNode

    var body: some View {
        let isActive = node.flag("active")
        Menu {
            ForEach(node.children) { child in
                switch child.tag {
                case "ts:choices": ChoicePicker(node: child)
                case "ts:action": MenuAction(node: child)
                default: let _ = Undrawn.report(tag: child.tag)
                }
            }
        } label: {
            Named(words: node.string("label"), symbol: node.string("symbol"))
        }
        // As a button it takes a button's look, which a menu in a bar otherwise ignores.
        .menuStyle(.button)
        .tint(isActive ? nil : .primary)
        .modifier(Prominent(isOn: isActive))
        .accessibilityAddTraits(isActive ? .isSelected : [])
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
