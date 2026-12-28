import CoreText
import Observation
import SwiftUI

/// Holds one view of a script: gives it the batches the script writes, and sends back what someone does in it.
@MainActor @Observable
public final class TesseraHost {
    public typealias Renderer = @MainActor (TesseraElement) -> AnyView

    public private(set) var root: TesseraNode
    private(set) var themes = ThemeTables.none
    /// The sheets anywhere in the view.
    private(set) var modals: [TesseraNode] = []
    @ObservationIgnored private var fields: [TesseraNode] = []
    @ObservationIgnored private(set) var nodes: [Int: TesseraNode] = [:]
    @ObservationIgnored private(set) var sequence = 0
    @ObservationIgnored private var renderers = Controls.renderers
    /// The elements the app draws itself, also in place of a control of the system's.
    @ObservationIgnored private var registered: Set<String> = []
    @ObservationIgnored private var boxless: Set<String> = []
    /// Those that were asked something and may still have to answer.
    @ObservationIgnored var asked: [TesseraNode] = []
    @ObservationIgnored private let reveal = Reveal()
    @ObservationIgnored private let reader = TesseraBatchReader()
    @ObservationIgnored private let send: (String) -> Void

    /// Takes the files someone chose, while the app may read them. Set it before the first batch.
    @ObservationIgnored public var onFiles: (([URL]) -> Void)?

    /// The app's own faces, such as for the font tokens of its design system. It gets a style and the size to draw
    /// it at, which follows the text size someone set. The style has the size, weight and name of the font, and whether
    /// it is italic or has figures of one width. Nil leaves the style to the system's font. Set it before the
    /// first batch.
    @ObservationIgnored public var font: ((TesseraTextStyle, CGFloat) -> CTFont?)?
    @ObservationIgnored var cuts: [Typeface.Cut: CTFont] = [:]

    /// Gets the address of a link that was pressed, such as to hand the app's own pages to its router. True if it
    /// dealt with it. The system opens the others.
    @ObservationIgnored public var onLink: ((String) -> Bool)?

    /// Plays what someone feels as they press something or choose a tab. Set your own to change some of it, or nil for
    /// none.
    @ObservationIgnored public var feedback: (@MainActor (TesseraFeedback) -> Void)? = { $0.play() }

    /// What the view around it opens addresses with. A pressable that asked for it itself would be drawn twice, so
    /// a view of the app notes it for what it holds.
    @ObservationIgnored var openURL: OpenURLAction?

    /// Whether an element only stands in for content that is still loading. A `screen` takes no title from it.
    @ObservationIgnored public var isPlaceholder: ((TesseraNode) -> Bool)?

    /// Told of each element that is drawn, for tests.
    @ObservationIgnored var onDraw: ((Int) -> Void)?

    /// `send` gets each message for the script, for its `native.receive`.
    public init(send: @escaping (String) -> Void) {
        self.send = send
        root = TesseraNode(id: 0, tag: "#root", host: nil)
        root.host = self
        nodes = [0: root]
    }

    /// Draws every element named `tag` with `content`, also one of Tessera's own such as `box` or `button`. Call it before the
    /// first batch: what is on screen already is not drawn again for it.
    ///
    /// One that is not a box takes no part in the layout. Return its `element.passthrough` from `content`, and its
    /// children stand among its siblings, like `display: contents` on the web.
    @discardableResult
    public func register<Content: View>(
        _ tag: String, isBox: Bool = true, @ViewBuilder _ content: @escaping @MainActor (TesseraElement) -> Content
    ) -> Self {
        let tag = tag.contains(":") ? tag : "ts:\(tag)"
        renderers[tag] = { AnyView(content($0)) }
        registered.insert(tag)
        if isBox { boxless.remove(tag) } else { boxless.insert(tag) }
        return self
    }

    func renderer(for tag: String) -> Renderer? { renderers[tag] }
    func isRegistered(_ tag: String) -> Bool { registered.contains(tag) }
    func isBox(_ tag: String) -> Bool { !boxless.contains(tag) }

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
        fields = nodes.values.filter { $0.tag == "ts:input" }
        let modals = nodes.values.filter(\.isModal).sorted { $0.id < $1.id }
        if !modals.elementsEqual(self.modals, by: ===) { self.modals = modals }
        TesseraNode.noteHeadings(in: nodes.values)
        TesseraNode.noteBars(in: nodes.values)
        reveal.start(staging.tops(nodes))
        if batch.changesThemes || batch.resets { themes = ThemeTables(root.props["$themes"]) }
        for node in staging.rehomed(nodes) { node.forgetOpenURL() }
        for node in staging.moved(nodes) { node.tellNearAgain() }
        for node in asked where nodes[node.id] !== node { node.refuse("removed") }
        asked.removeAll { $0.command == nil }
        for (command, id) in staging.commands {
            if let node = nodes[id] { ask(command, of: node) } else { answer(command, "removed") }
        }
    }

    /// Whether a field stands somewhere inside of `node`.
    func hasField(inside node: TesseraNode) -> Bool {
        fields.contains { field in
            var next: TesseraNode? = field
            while let current = next, current !== node { next = current.parent }
            return next != nil
        }
    }

    /// Reports an event, unless the script does not listen to it or the node is not in the tree any more.
    func fire(_ node: TesseraNode, _ event: String, _ payload: [String: Any]) {
        guard nodes[node.id] === node, node.events.contains(event), !node.flag("disabled") else { return }
        var top = node
        while let parent = top.parent { top = parent }
        guard top === root else { return }
        post(["fire", node.id, event, payload, sequence])
    }

    func post(_ message: [Any]) {
        guard let data = try? JSONSerialization.data(withJSONObject: message) else { return }
        send(String(decoding: data, as: UTF8.self))
    }
}

/// Draws the script's view.
public struct TesseraView: View {
    private let host: TesseraHost
    @Environment(\.openURL) private var openURL

    public init(host: TesseraHost) { self.host = host }

    public var body: some View {
        let _ = host.openURL = openURL
        Group {
            // Tabs and stacks fill the window, under its bars too.
            if let top = host.root.children.first(where: \.isNavigation) { ElementView(node: top) }
            else { ElementView(node: host.root) }
        }
            .background { Modals(around: host.root) }
            .environment(\.presentsModals, false)
    }
}
