import SwiftUI

/// Deliver each encoded native batch to apply. Route outgoing JSON back to native.receive.
@MainActor
public final class TesseraHost: ObservableObject {
    @Published private(set) var tree = Tree()
    private let send: (String) -> Void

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

    func fire(_ id: Int, _ event: String, _ payload: [String: String], observed: Int) {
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

    var body: some View {
        switch node.tag {
        case .root, .box:
            let gap = node.length("gap") ?? 0
            let layout = node.string("axis") == "horizontal"
                ? AnyLayout(HStackLayout(spacing: gap)) : AnyLayout(VStackLayout(spacing: gap))
            layout { children }.padding(node.length("padding") ?? 0)
        case .text:
            HStack(spacing: 0) { children }.bold(node.flag("strong"))
        case .literal:
            Text(verbatim: node.text)
        case .pressable:
            Button {
                host.fire(node.id, "press", [:], observed: tree.sequence)
            } label: {
                VStack(spacing: 0) { children }
            }
            .disabled(node.flag("disabled"))
            .accessibilityLabelIfPresent(node.string("label"))
        case .image:
            AsyncImage(url: URL(string: node.string("src"))) { image in
                image.resizable().scaledToFit()
            } placeholder: { Color.clear }
            .frame(width: node.length("width"), height: node.length("height"))
            .accessibilityLabel(Text(verbatim: node.string("alt")))
            .accessibilityHidden(node.string("alt").isEmpty)
        case .input:
            Input(node: node) { event, value in
                host.fire(node.id, event, ["value": value], observed: tree.sequence)
            }
        }
    }
}

private extension View {
    @ViewBuilder func accessibilityLabelIfPresent(_ label: String) -> some View {
        if label.isEmpty { self }
        else { accessibilityLabel(Text(verbatim: label)) }
    }
}

private struct Input: View {
    let node: Node
    let emit: (String, String) -> Void
    @State private var draft: String

    init(node: Node, emit: @escaping (String, String) -> Void) {
        self.node = node
        self.emit = emit
        _draft = State(initialValue: node.string("value"))
    }

    var body: some View {
        TextField(node.string("placeholder"), text: Binding(
            get: { draft },
            set: { draft = $0; emit("change", $0) }
        ))
        .onChange(of: node.string("value")) { _, value in draft = value }
        .onSubmit { emit("submit", draft) }
        .disabled(node.flag("disabled"))
        .accessibilityLabelIfPresent(node.string("label"))
    }
}
