import Observation
import SwiftUI

/// Holds one view of a script: gives it the batches the script writes, and sends back what someone does in it.
@MainActor @Observable
public final class TesseraHost {
    public typealias Renderer = @MainActor (TesseraElement) -> AnyView

    public private(set) var root: TesseraNode
    private(set) var themes = ThemeTables.none
    @ObservationIgnored private(set) var nodes: [Int: TesseraNode] = [:]
    @ObservationIgnored private(set) var sequence = 0
    @ObservationIgnored private var renderers: [String: Renderer] = [:]
    @ObservationIgnored private let reader = TesseraBatchReader()
    @ObservationIgnored private let send: (String) -> Void

    /// Takes the files someone chose, while the app may read them. Set it before the first batch.
    @ObservationIgnored public var onFiles: (([URL]) -> Void)?

    /// The app's own faces, such as for the font tokens of its design system. It gets a style and the size to draw
    /// it at, which follows the text size someone set. Nil leaves the style to the system's font.
    @ObservationIgnored public var font: ((TesseraTextStyle, CGFloat) -> Font?)?

    /// Told of each element that is drawn, for tests.
    @ObservationIgnored var onDraw: ((Int) -> Void)?

    /// `send` gets each message for the script, for its `native.receive`.
    public init(send: @escaping (String) -> Void) {
        self.send = send
        root = TesseraNode(id: 0, tag: "#root", host: nil)
        root.host = self
        nodes = [0: root]
    }

    /// Draws every element named `tag` with `content`, also one of Tessera's own such as `box`. Call it before the
    /// first batch: what is on screen already is not drawn again for it.
    @discardableResult
    public func register<Content: View>(
        _ tag: String, @ViewBuilder _ content: @escaping @MainActor (TesseraElement) -> Content
    ) -> Self {
        renderers[tag.contains(":") ? tag : "ts:\(tag)"] = { AnyView(content($0)) }
        return self
    }

    func renderer(for tag: String) -> Renderer? { renderers[tag] }

    /// The node with this id, while it is in the tree.
    public func node(_ id: Int) -> TesseraNode? { nodes[id] }

    /// Reads and applies one batch. One that cannot be applied throws and changes nothing.
    public func apply(_ json: String) throws { try apply(reader.read(json)) }

    /// Applies a batch that was read before, such as on the script's own thread.
    public func apply(_ batch: TesseraBatch) throws {
        guard batch.sequence > sequence else { throw WireError.invalidBatch }
        guard batch.resets || batch.sequence == sequence + 1 else { return post(["resync", sequence]) }
        let start = batch.resets ? [0: TesseraNode(id: 0, tag: "#root", host: self)] : nodes
        var staging = Staging(start)
        try staging.apply(batch)
        nodes = staging.commit(host: self)
        sequence = batch.sequence
        if batch.resets { root = nodes[0]! }
        if batch.changesThemes || batch.resets { themes = ThemeTables(root.props["$themes"]) }
        for request in staging.commands { post(["reply", request, false, "unsupported"]) }
    }

    /// Reports an event, unless the script does not listen to it or the node is not in the tree any more.
    func fire(_ node: TesseraNode, _ event: String, _ payload: [String: Any]) {
        guard nodes[node.id] === node, node.events.contains(event), !node.flag("disabled") else { return }
        var top = node
        while let parent = top.parent { top = parent }
        guard top === root else { return }
        post(["fire", node.id, event, payload, sequence])
    }

    private func post(_ message: [Any]) {
        guard let data = try? JSONSerialization.data(withJSONObject: message) else { return }
        send(String(decoding: data, as: UTF8.self))
    }
}

/// Draws the script's view.
public struct TesseraView: View {
    private let host: TesseraHost

    public init(host: TesseraHost) { self.host = host }

    public var body: some View { ElementView(node: host.root) }
}
