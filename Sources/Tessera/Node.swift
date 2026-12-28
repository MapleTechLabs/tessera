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
    /// How many of the children are drawn, while the rest wait for their turn. Nil is all of them.
    var shownFirst: Int?
    /// The children that are drawn by now.
    var shown: [TesseraNode] { shownFirst.map { Array(children.prefix($0)) } ?? children }
    /// Whether this element or one inside it has the keyboard's focus.
    public internal(set) var holdsFocus = false
    var sheet: StyleSheet?
    /// What the script asked of it and its view has not done yet.
    var command: Command?
    /// Whether it may stand outside the line of its siblings. Its parent asks, and is drawn again for this alone and
    /// not for every other change of the style.
    fileprivate(set) var mayBePinned = false
    /// The first level headings inside of a page. To look for them while drawing would observe the whole page.
    fileprivate(set) var headings: [TesseraNode] = []
    /// Where each heading stands: itself and what it is in, up to the page.
    @ObservationIgnored private var headingPaths: [[Int]] = []
    /// The `bar`s inside of a page, in reading order.
    var bars: [TesseraNode] = []
    /// Where each bar stands, as with the headings.
    @ObservationIgnored var barHomes: [[Int]] = []
    /// Whether its style may put it over or under its siblings. It does not change with the states.
    var mayHaveDepth: Bool { sheet?.properties.isDisjoint(with: TesseraStyle.depths) == false }
    @ObservationIgnored public internal(set) weak var parent: TesseraNode?
    @ObservationIgnored weak var host: TesseraHost?
    /// Whether `autofocus` was done. A row that comes back into view must not take the focus again.
    @ObservationIgnored var wasFocused = false
    @ObservationIgnored var typed: Typed?
    /// What it opens addresses with, if a view of the app holds it.
    @ObservationIgnored var openURL: OpenURLAction?
    /// Whether it makes its children only as they come near the screen, once it has had enough of them to say.
    @ObservationIgnored var isLong: Bool?
    /// Whether it was too large to be one drawing.
    @ObservationIgnored private var isLarge = false
    /// The rows it told the script someone is near.
    @ObservationIgnored private var toldNear = IndexSet()

    init(id: Int, tag: String, host: TesseraHost?) {
        self.id = id
        self.tag = tag
        self.host = host
    }

    /// Whether it is few enough elements, and none that needs the room of a page, to be one drawing. It is asked
    /// without observing them, and a no stays: to change it later would make every view in it anew.
    func isSmall(_ most: Int) -> Bool {
        if isLarge { return false }
        var left = most
        if fits(&left), host?.hasField(inside: self) != true { return true }
        isLarge = true
        return false
    }

    private func fits(_ left: inout Int) -> Bool {
        left -= 1
        guard left >= 0, !_events.contains("near"), !["ts:tabs", "ts:stack", "ts:screen"].contains(tag), !isModal
        else { return false }
        // Many rows are made as they come into view, if they are more than words.
        if _children.count > TesseraNode.many, _children.contains(where: { !$0.isWords }) { return false }
        for child in _children where !child.fits(&left) { return false }
        return true
    }

    /// Its children, if they may be drawn one after another: all but those of a small drawing.
    var parts: [TesseraNode]? {
        guard ["ts:box", "ts:stack", "ts:screen", "ts:tabs", "#root"].contains(tag) || host?.isBox(tag) == false,
              !isSmall(Flattener.most)
        else { return nil }
        return children
    }

    /// Whether SwiftUI makes its rows only as they come into view.
    var isLazy: Bool {
        children.count > TesseraNode.many && sheet?.isRow != true && string("axis") != "horizontal" && !isStrip
            && (isLong ?? (host?.hasField(inside: self) != true)) && !children.contains(where: \.mayBePinned)
    }

    /// Does what pressing it does: tells the script, or goes where it leads.
    func press() {
        if events.contains("press") { return emit("press") }
        let address = string("href")
        if address.isEmpty || host?.onLink?(address) == true { return }
        if let url = URL(string: address) { nearestOpenURL?(url) }
    }

    /// Whether some of its children may be drawn later than others.
    var mayWait: Bool { tag == "ts:box" || host?.isBox(tag) == false }

    /// Whether it scrolls sideways, which its style or the element itself says.
    var isStrip: Bool { sheet?.isStrip == true || string("scroll") == "horizontal" }

    /// How many elements it is, as far as that is of interest.
    func count(upTo most: Int) -> Int {
        var count = 1
        // The others of a long list are not made yet.
        for child in _children.prefix(TesseraNode.many) where count < most { count += child.count(upTo: most - count) }
        return count
    }

    private var isWords: Bool { tag == "#text" || tag == "ts:text" }

    /// More children than this are made only once they are near the screen.
    static let many = 8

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

    /// How many rows beyond one on the screen count as near it. The script needs a moment to make them.
    private static let nearby = 12

    /// A row of a long list has just come into view.
    func cameIntoView(_ row: TesseraNode) {
        guard let index = children.firstIndex(where: { $0 === row }) else { return }
        // The rows after it have no views yet that would load their pictures.
        for next in children[index...].dropFirst().prefix(8) { next.loadPictures() }
        guard events.contains("near") else { return }
        let step = TesseraNode.nearby
        // In steps, or the rows of one screen would each send a message of their own.
        let last = (index + TesseraNode.nearby) / step * step + step - 1
        tellNear(max(index - TesseraNode.nearby, 0) / step * step...min(last, children.count - 1))
    }

    /// All of its rows are drawn, wherever they are. It is told while they are, so the script hears of it later.
    func isWhollyNear() {
        guard events.contains("near"), !children.isEmpty, !toldNear.contains(integersIn: children.indices) else { return }
        Task { tellNear(0...max(children.count - 1, 0)) }
    }

    private func loadPictures() {
        if tag == "ts:image" {
            let address = string("src")
            if !address.isEmpty, Pictures.ready(address) == nil { Task { await Pictures.shared.picture(address) } }
        }
        for child in children { child.loadPictures() }
    }

    /// Tells it once of each row, so that a scroll does not send a message for every row it passes.
    func tellNear(_ rows: ClosedRange<Int>) {
        guard events.contains("near"), !toldNear.contains(integersIn: rows) else { return }
        toldNear.insert(integersIn: rows)
        emit("near", ["first": rows.lowerBound, "last": rows.upperBound])
    }

    /// The script takes no event from before it moved the list, so it may not have heard of these rows.
    func tellNearAgain() {
        for rows in toldNear.rangeView { emit("near", ["first": rows.lowerBound, "last": rows.upperBound - 1]) }
        for child in _children { child.tellNearAgain() }
    }

    /// It stands in another view now. What a slot holds is noted on its children.
    func forgetOpenURL() {
        openURL = nil
        if tag == "ts:slot" { for child in _children { child.forgetOpenURL() } }
    }

    /// That of the nearest view of the app around it, or what the whole view has.
    var nearestOpenURL: OpenURLAction? {
        var next: TesseraNode? = self
        while let current = next {
            if let openURL = current.openURL { return openURL }
            next = current.parent
        }
        return host?.openURL
    }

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
        var isMoved = false
        var text: String?
        var events: Set<String>?
        var children: [Int]
        var parent: Int?
        let formerParent: Int?
        var movesChildren = false

        init(tag: String) {
            self.tag = tag
            node = nil
            children = []
            formerParent = nil
        }

        @MainActor
        init(_ node: TesseraNode) {
            tag = node.tag
            self.node = node
            children = node.children.map(\.id)
            formerParent = node.parent?.id
            parent = formerParent
        }
    }

    private let known: [Int: TesseraNode]
    private(set) var drafts: [Int: Draft] = [:]
    private(set) var removed: Set<Int> = []
    private(set) var commands: [(command: Command, node: Int)] = []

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
                let moved = try draft(child)
                moved.parent = parent
                moved.isMoved = moved.node != nil
            case .detach(let id): try detach(id)
            case .remove(let id):
                guard !batch.resets else { throw WireError.invalidOperation }
                try detach(id)
                forget(id)
            case let .command(command, id):
                _ = try draft(id)
                guard !commands.contains(where: { $0.command.request == command.request })
                else { throw WireError.invalidOperation }
                commands.append((command, id))
            }
        }
    }

    /// The new elements that stand in ones there were before.
    func tops(_ nodes: [Int: TesseraNode]) -> [TesseraNode] {
        drafts.filter { id, draft in
            draft.node == nil && !removed.contains(id) && draft.parent.map { drafts[$0]?.node != nil || drafts[$0] == nil } == true
        }.keys.sorted().compactMap { nodes[$0] }
    }

    /// The elements there were before that stand somewhere else now.
    func moved(_ nodes: [Int: TesseraNode]) -> [TesseraNode] {
        drafts.filter { $0.value.isMoved && !removed.contains($0.key) }.keys.sorted().compactMap { nodes[$0] }
    }

    /// Those of them that stand in another element. One inserted again where it was is not drawn again.
    func rehomed(_ nodes: [Int: TesseraNode]) -> [TesseraNode] {
        moved(nodes).filter { drafts[$0.id].map { $0.parent != $0.formerParent } == true }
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
                if !children.elementsEqual(node.children, by: ===) {
                    node.children = children
                    if node.shownFirst != nil { node.shownFirst = nil }
                }
            }
            node.parent = draft.parent.flatMap { nodes[$0] }
        }
        for (node, parent) in unfocused { node.dropFocus(from: parent) }
        return nodes
    }
}

extension TesseraNode {
    var isPage: Bool { tag == "ts:screen" || parent?.tag == "ts:stack" }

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
