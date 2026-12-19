import SwiftUI

/// Deliver each encoded native batch to apply. Route outgoing JSON back to native.receive.
@MainActor
public final class TesseraHost: ObservableObject {
    @Published private(set) var tree = Tree()
    private let send: (String) -> Void

    /// Consume security-scoped file URLs while the app holds access to them.
    public var onFiles: (([URL]) -> Void)?

    public init(send: @escaping (String) -> Void) {
        self.send = send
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
    }
}

private struct Element: View {
    let host: TesseraHost
    let tree: Tree
    let node: Node

    private var children: some View {
        ForEach(node.children, id: \.self) { id in
            if let child = tree.nodes[id] { Element(host: host, tree: tree, node: child) }
        }
    }

    private func emit(_ event: String, _ payload: [String: Any] = [:]) {
        host.fire(node.id, event, payload, observed: tree.sequence)
    }

    @Environment(\.openURL) private var openURL

    var body: some View {
        switch node.tag {
        case .root, .box:
            Box(node: node, content: children) { emit($0) }
        case .text:
            HStack(spacing: 0) { children }
                .font(node.length("size").map { .system(size: $0) } ?? .body)
                .monospaced(node.flag("mono"))
                .bold(node.flag("strong"))
                .italic(node.flag("italic"))
                .strikethrough(node.flag("strike"))
                .lineLimit(node.flag("truncate") ? 1 : nil)
        case .literal:
            Text(verbatim: node.text)
        case .pressable:
            Button {
                if node.events.contains("press") { emit("press") }
                else if let url = URL(string: node.string("href")) { openURL(url) }
            } label: {
                VStack(spacing: 0) { children }
            }
            .disabled(node.flag("disabled"))
            .accessibilityLabelIfPresent(node.string("label"))
            .accessibilityAddTraits(node.flag("selected") ? .isSelected : [])
            .onHover { emit("hover", ["active": $0]) }
            .longPressIfPresent(node.events.contains("longPress")) { emit("longPress") }
        case .image:
            Picture(node: node)
        case .input:
            Input(node: node, onFiles: host.onFiles, emit: emit)
        }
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

private struct Box<Content: View>: View {
    let node: Node
    let content: Content
    let emit: (String) -> Void

    @ViewBuilder private var layout: some View {
        let gap = node.length("gap") ?? 0
        let align = node.string("align")
        if let columns = node.length("columns") {
            LazyVGrid(columns: Array(repeating: GridItem(.flexible(), spacing: gap),
                                     count: max(1, Int(min(columns, 1024)))), spacing: gap) { content }
        } else if node.string("axis") == "horizontal" {
            HStack(alignment: align == "start" ? .top : align == "end" ? .bottom : .center,
                   spacing: gap) { content }
        } else {
            VStack(alignment: align == "end" ? .trailing : align == "center" ? .center : .leading,
                   spacing: gap) { content }
        }
    }

    @ViewBuilder private var panel: some View {
        let scroll = node.string("scroll")
        if !node.string("disclosure").isEmpty {
            DisclosureGroup(node.string("disclosure")) { layout }
        } else if scroll == "horizontal" || scroll == "vertical" {
            ScrollView(scroll == "horizontal" ? .horizontal : .vertical) {
                if scroll == "vertical" {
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
        panel.padding(node.length("padding") ?? 0)
            .frame(width: node.length("width"), height: node.length("height"))
            .frame(maxWidth: node.flag("grow") ? .infinity : nil, alignment: .leading)
            .background(node.flag("fill") ? Color.accentColor : Color.clear)
            .accessibilityLabelIfPresent(node.string("label"))
            .accessibilityHint(Text(verbatim: node.string("hint")))
    }

    var body: some View {
        if node.flag("modal") {
            Color.clear.frame(width: 0, height: 0).sheet(isPresented: Binding(
                get: { !node.flag("hidden") },
                set: { if !$0 && !node.flag("persistent") { emit("dismiss") } }
            )) {
                styled.interactiveDismissDisabled(node.flag("persistent"))
            }
        } else if !node.flag("hidden") { styled }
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
