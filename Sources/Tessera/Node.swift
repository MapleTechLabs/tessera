import Observation
import SwiftUI

/// One element of the script's view. Views read only what they draw, so a change redraws only those that show it.
///
/// A node that was removed keeps its children, so a page or a sheet on its way out can still be drawn.
@MainActor @Observable
public final class TesseraNode: Identifiable {
    public nonisolated let id: Int
    /// The element's name on the wire, such as `ts:box`. Text itself is `#text`.
    public nonisolated let tag: String
    /// Every prop but the style, which `TesseraElement` resolves.
    public internal(set) var props: [String: Value] = [:]
    /// The events the script listens to.
    public internal(set) var events: Set<String> = []
    /// The words of a `#text`.
    public internal(set) var text = ""
    public internal(set) var children: [TesseraNode] = []
    /// Whether this element or one inside it has the keyboard's focus.
    public internal(set) var holdsFocus = false
    var sheet: StyleSheet?
    /// Whether it may stand outside the line of its siblings. Its parent asks, and is drawn again for this alone and
    /// not for every other change of the style.
    fileprivate(set) var mayBePinned = false
    /// The first level headings inside of a page. To look for them while drawing would observe the whole page.
    fileprivate(set) var headings: [TesseraNode] = []
    /// Where each heading stands: itself and what it is in, up to the page.
    @ObservationIgnored private var headingPaths: [[Int]] = []
    /// Whether its style may put it over or under its siblings. It does not change with the states.
    var mayHaveDepth: Bool { sheet?.properties.isDisjoint(with: TesseraStyle.depths) == false }
    @ObservationIgnored public internal(set) weak var parent: TesseraNode?
    @ObservationIgnored weak var host: TesseraHost?
    /// Whether `autofocus` was done. A row that comes back into view must not take the focus again.
    @ObservationIgnored var wasFocused = false
    @ObservationIgnored var typed: Typed?

    init(id: Int, tag: String, host: TesseraHost?) {
        self.id = id
        self.tag = tag
        self.host = host
    }

    public func string(_ key: String) -> String { props[key]?.stringValue ?? "" }
    public func flag(_ key: String) -> Bool { props[key]?.boolValue == true }
    public func number(_ key: String) -> Double? { props[key]?.doubleValue }

    /// A size in points. Nil where there is none, which the script also says with 0.
    public func length(_ key: String) -> CGFloat? { number(key).flatMap { $0 > 0 ? CGFloat($0) : nil } }

    /// All the text inside this element, in reading order.
    public var words: String {
        if tag == "#text" { return text }
        return children.count == 1 ? children[0].words : children.map(\.words).joined()
    }

    /// The first match in reading order, starting with this node. Nothing inside what `skipping` matches is looked at.
    public func first(
        skipping: (TesseraNode) -> Bool = { _ in false }, where matches: (TesseraNode) -> Bool
    ) -> TesseraNode? {
        if skipping(self) { return nil }
        if matches(self) { return self }
        for child in children {
            if let found = child.first(skipping: skipping, where: matches) { return found }
        }
        return nil
    }

    /// Tells the script about an event it listens to. Others go nowhere.
    public func emit(_ event: String, _ payload: [String: Any] = [:]) { host?.fire(self, event, payload) }

    /// Marks this node and those around it. A field takes the focus before another gives it up, so what still
    /// holds it elsewhere is left alone.
    func setHoldsFocus(_ focused: Bool) {
        var node: TesseraNode? = self
        while let current = node {
            let holds = focused || current.children.contains(where: \.holdsFocus)
            if current.holdsFocus != holds { current.holdsFocus = holds }
            node = current.parent
        }
    }

    /// Forgets the focus inside of a node that leaves `parent`: its view is taken down, and tells nobody.
    fileprivate func dropFocus(from parent: TesseraNode?) {
        func forget(_ node: TesseraNode) {
            guard node.holdsFocus else { return }
            node.holdsFocus = false
            node.children.forEach(forget)
        }
        forget(self)
        parent?.setHoldsFocus(false)
    }
}

/// Works a batch out next to the tree, so that one that cannot be applied leaves the tree as it was.
@MainActor
struct Staging {
    /// What a batch makes of one node. Nil is left as it was.
    final class Draft {
        let tag: String
        let node: TesseraNode?
        var props: [String: Value]?
        var style = StyleChange.keep
        var text: String?
        var events: Set<String>?
        var children: [Int]
        var parent: Int?
        var movesChildren = false

        init(tag: String) {
            self.tag = tag
            node = nil
            children = []
        }

        @MainActor
        init(_ node: TesseraNode) {
            tag = node.tag
            self.node = node
            children = node.children.map(\.id)
            parent = node.parent?.id
        }
    }

    private let known: [Int: TesseraNode]
    private(set) var drafts: [Int: Draft] = [:]
    private(set) var removed: Set<Int> = []
    private(set) var commands: [Int] = []

    init(_ known: [Int: TesseraNode]) { self.known = known }

    mutating func draft(_ id: Int) throws -> Draft {
        guard !removed.contains(id) else { throw WireError.unknownNode(id) }
        if let draft = drafts[id] { return draft }
        guard let node = known[id] else { throw WireError.unknownNode(id) }
        let draft = Draft(node)
        drafts[id] = draft
        return draft
    }

    /// The parent, without making a draft of every ancestor on the way up.
    private func parent(of id: Int) throws -> Int? {
        guard !removed.contains(id) else { throw WireError.unknownNode(id) }
        if let draft = drafts[id] { return draft.parent }
        guard let node = known[id] else { throw WireError.unknownNode(id) }
        return node.parent?.id
    }

    private mutating func detach(_ id: Int) throws {
        guard id != 0 else { throw WireError.invalidOperation }
        let child = try draft(id)
        guard let parent = child.parent else { return }
        let list = try draft(parent)
        list.children.removeAll { $0 == id }
        list.movesChildren = true
        child.parent = nil
    }

    private mutating func forget(_ id: Int) {
        let children = drafts[id]?.children ?? known[id]?.children.map(\.id) ?? []
        removed.insert(id)
        for child in children { forget(child) }
    }

    mutating func apply(_ batch: TesseraBatch) throws {
        for operation in batch.operations {
            switch operation {
            case let .create(id, tag):
                guard id > 0, tag != "#root" else { throw WireError.unsupportedElement(tag) }
                guard drafts[id] == nil || removed.contains(id), known[id] == nil || removed.contains(id)
                else { throw WireError.invalidOperation }
                removed.remove(id)
                drafts[id] = Draft(tag: tag)
            case let .text(id, text):
                let draft = try draft(id)
                guard draft.tag == "#text" else { throw WireError.invalidOperation }
                draft.text = text
            case let .props(id, changed, style):
                let draft = try draft(id)
                if case .set = style { draft.style = style }
                guard !changed.isEmpty else { continue }
                var props = draft.props ?? draft.node?.props ?? [:]
                for (key, value) in changed { props[key] = value == .null ? nil : value }
                draft.props = props
            case let .events(id, events): try draft(id).events = events
            case let .insert(parent, child, before):
                var ancestor: Int? = parent
                while let current = ancestor {
                    guard current != child else { throw WireError.invalidOperation }
                    ancestor = try self.parent(of: current)
                }
                try detach(child)
                let list = try draft(parent)
                if let before {
                    guard let index = list.children.firstIndex(of: before) else { throw WireError.invalidOperation }
                    list.children.insert(child, at: index)
                } else {
                    list.children.append(child)
                }
                list.movesChildren = true
                try draft(child).parent = parent
            case .detach(let id): try detach(id)
            case .remove(let id):
                guard !batch.resets else { throw WireError.invalidOperation }
                try detach(id)
                forget(id)
            case let .command(request, id):
                _ = try draft(id)
                guard !commands.contains(request) else { throw WireError.invalidOperation }
                commands.append(request)
            }
        }
    }

    /// Writes the drafts to the nodes, each property once and only where it changed.
    func commit(host: TesseraHost) -> [Int: TesseraNode] {
        var nodes = known
        // A node made and removed in one batch was never seen by anyone.
        for id in removed { nodes[id] = nil }
        for (id, draft) in drafts where draft.node == nil && !removed.contains(id) {
            nodes[id] = TesseraNode(id: id, tag: draft.tag, host: host)
        }
        let unfocused = drafts.values.compactMap { draft -> (node: TesseraNode, parent: TesseraNode?)? in
            guard let node = draft.node, node.holdsFocus, node.parent?.id != draft.parent else { return nil }
            return (node, node.parent)
        }
        for (id, draft) in drafts {
            // What was removed keeps all it had, but is nobody's child any more.
            if removed.contains(id) {
                if draft.parent == nil { draft.node?.parent = nil }
                continue
            }
            guard let node = nodes[id] else { continue }
            if let props = draft.props, props != node.props { node.props = props }
            if case .set(let sheet) = draft.style, sheet !== node.sheet {
                node.sheet = sheet
                let mayBePinned = sheet?.properties.contains("pin") == true
                if node.mayBePinned != mayBePinned { node.mayBePinned = mayBePinned }
            }
            if let text = draft.text, text != node.text { node.text = text }
            if let events = draft.events, events != node.events { node.events = events }
            if draft.movesChildren {
                let children = draft.children.compactMap { nodes[$0] }
                if !children.elementsEqual(node.children, by: ===) { node.children = children }
            }
            node.parent = draft.parent.flatMap { nodes[$0] }
        }
        for (node, parent) in unfocused { node.dropFocus(from: parent) }
        return nodes
    }
}

extension TesseraNode {
    private var isPage: Bool { tag == "ts:screen" || parent?.tag == "ts:stack" }

    /// Tells each page of its headings, and only those where they changed or moved.
    static func noteHeadings(in nodes: some Collection<TesseraNode>) {
        var found: [Int: [(node: TesseraNode, path: [Int])]] = [:]
        for node in nodes where node.string("heading") == "1" {
            var page = node.parent
            var path = [node.id]
            while let current = page, !current.isPage {
                path.append(current.id)
                page = current.parent
            }
            if let page { found[page.id, default: []].append((node, path)) }
        }
        for page in nodes where page.isPage {
            let headings = found[page.id, default: []].sorted { $0.node.id < $1.node.id }
            let paths = headings.map(\.path)
            guard paths != page.headingPaths else { continue }
            page.headingPaths = paths
            page.headings = headings.map(\.node)
        }
    }

    /// The words of the page's first heading that does not only stand in for content that is still loading.
    var pageHeading: String {
        let isPlaceholder = host?.isPlaceholder ?? { _ in false }
        let ready = headings.filter { heading in
            var next: TesseraNode? = heading
            while let current = next, !isPlaceholder(current) {
                if current === self { return true }
                next = current.parent
            }
            return false
        }
        if ready.count < 2 { return ready.first?.words ?? "" }
        return first(skipping: isPlaceholder) { node in ready.contains { $0 === node } }?.words ?? ""
    }
}
