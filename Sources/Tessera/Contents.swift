import SwiftUI

/// The children of an element, arranged as its style says.
struct Contents: View {
    let element: TesseraElement
    var nodes: [TesseraNode]?

    var body: some View {
        let style = element.style
        // A long list would keep a row for a bar, which is not drawn here.
        let nodes = (nodes ?? element.node.shown).filter { !$0.isBar }
        Group {
            switch style.overflow {
            case .visible, .clip: Arranged(element: element, style: style, nodes: nodes)
            case .scrollX: Scrolling(element: element, nodes: nodes, axes: .horizontal)
            case .scrollY: Scrolling(element: element, nodes: nodes, axes: .vertical)
            case .scroll: Scrolling(element: element, nodes: nodes, axes: [.horizontal, .vertical])
            }
        }
        .environment(\.tesseraInherited, element.passedDown)
        .environment(\.colorScheme, element.colorScheme)
    }
}

private struct Scrolling: View {
    private struct Ends: Equatable {
        let isAtStart: Bool
        let isAtEnd: Bool
    }

    let element: TesseraElement
    let nodes: [TesseraNode]
    let axes: Axis.Set
    /// Asks for a new layout when the room changes.
    @State private var viewport: TesseraLayout.Viewport?
    @State private var window: TesseraLayout.Window

    init(element: TesseraElement, nodes: [TesseraNode], axes: Axis.Set) {
        (self.element, self.nodes, self.axes) = (element, nodes, axes)
        _window = State(initialValue: TesseraLayout.Window(axes))
    }

    var body: some View {
        var style = element.style
        let borders = style.arrangement.borders
        // Borders stay where they are while the content moves.
        let _ = style.arrangement.inset = EdgeInsets(
            top: style.arrangement.inset.top - borders.top, leading: style.arrangement.inset.leading - borders.leading,
            bottom: style.arrangement.inset.bottom - borders.bottom,
            trailing: style.arrangement.inset.trailing - borders.trailing
        )
        let _ = style.arrangement.borders = EdgeInsets()
        ScrollRoom(window: window) { scroller(style) }.padding(borders)
    }

    private func scroller(_ style: TesseraStyle) -> some View {
        let node = element.node
        return ScrollView(axes) { Arranged(element: element, style: style, nodes: nodes, viewport: viewport, window: window) }
            .modifier(Scrolled(node: node, axes: axes))
            .scrollIndicators(style.hidesScrollIndicators ? .hidden : .automatic)
            .scrollClipDisabled(axes == .horizontal)
            .scrollBounceBehavior(.basedOnSize, axes: axes)
            .onGeometryChange(for: CGSize.self, of: \.size) { _ in viewport = window.room }
            .onScrollGeometryChange(for: Ends.self) { geometry in
                Ends(
                    isAtStart: geometry.visibleRect.minY <= 0,
                    isAtEnd: geometry.visibleRect.maxY >= geometry.contentSize.height - 1
                )
            } action: { old, new in
                if new.isAtStart, !old.isAtStart { node.emit("reachStart") }
                if new.isAtEnd, !old.isAtEnd { node.emit("reachEnd") }
            }
    }
}

private struct Arranged: View {
    let element: TesseraElement
    let style: TesseraStyle
    let nodes: [TesseraNode]
    var viewport: TesseraLayout.Viewport?
    var window: TesseraLayout.Window?
    private let flattener = Flattener()

    init(
        element: TesseraElement, style: TesseraStyle, nodes: [TesseraNode], viewport: TesseraLayout.Viewport? = nil,
        window: TesseraLayout.Window? = nil
    ) {
        (self.element, self.style, self.nodes, self.viewport, self.window) = (element, style, nodes, viewport, window)
    }

    var body: some View {
        // What is pinned stands over all of the list, which no cell can give it.
        let isLong = isLong && !nodes.contains(where: \.mayBePinned)
        let arrangement = style.arrangement
        // Without cells that come and go, all of it is drawn at once.
        let _ = isLong && arrangement.direction != .row ? () : nodes.first?.parent?.isWhollyNear()
        Group {
            if isLong, arrangement.direction == .grid {
                LongGrid(arrangement: arrangement, nodes: nodes)
            } else if isLong, arrangement.direction == .column {
                LongColumn(style: style, nodes: nodes, viewport: viewport)
            } else if window == nil, let flat = flattener.view(element, children: nodes) {
                flat
            } else {
                TesseraLayout(arrangement, viewport: viewport, window: window) {
                    Nodes(nodes: nodes)
                    if let line = style.divider, arrangement.direction == .column, nodes.count > 1 {
                        ForEach(1..<nodes.count, id: \.self) {
                            Divider(line: line, start: style.dividerInsetStart, end: style.dividerInsetEnd)
                                .divider(above: $0)
                        }
                    }
                }
            }
        }
    }

    /// A field that scrolls out of a long list would lose the focus, so a list with one is not long.
    private var isLong: Bool {
        let node = nodes.first?.parent
        // What it was when it first had many children. To change that later would make all of them anew.
        if let decided = node?.isLong { return decided }
        guard max(nodes.count, node?.shownFirst == nil ? 0 : node?.children.count ?? 0) > TesseraNode.many else { return false }
        guard let node, let host = node.host else { return true }
        let isLong = !host.hasField(inside: node)
        node.isLong = isLong
        return isLong
    }
}

private struct Divider: View {
    let line: TesseraLine
    let start: CGFloat
    let end: CGFloat

    var body: some View {
        Rectangle().fill(line.color.color).frame(height: 1).padding(.leading, start).padding(.trailing, end)
            .allowsHitTesting(false).accessibilityHidden(true)
    }
}

/// A grid that makes its cells as they come into view.
private struct LongGrid: View {
    let arrangement: TesseraArrangement
    let nodes: [TesseraNode]

    var body: some View {
        LazyVGrid(columns: columns, spacing: arrangement.rowGap) {
            ForEach(nodes) { node in
                Cell(node: node, arrangement: TesseraArrangement(.grid, align: arrangement.align), line: nil)
            }
        }
        .padding(arrangement.inset)
    }

    private var columns: [GridItem] {
        let gap = arrangement.columnGap
        return switch arrangement.columns {
        case .count(let count):
            Array(repeating: GridItem(.flexible(minimum: 0), spacing: gap, alignment: .top), count: count)
        case let .atLeast(least, _): [GridItem(.adaptive(minimum: max(least, 1)), spacing: gap, alignment: .top)]
        }
    }
}

/// A column that makes its children as they come into view.
private struct LongColumn: View {
    let style: TesseraStyle
    let nodes: [TesseraNode]
    let viewport: TesseraLayout.Viewport?

    var body: some View {
        let arrangement = style.arrangement
        let height = viewport?.height.map { max($0 - arrangement.inset.top - arrangement.inset.bottom, 0) }
        LazyVStack(spacing: arrangement.rowGap) {
            ForEach(nodes) { node in
                Cell(
                    node: node, arrangement: TesseraArrangement(.column, align: arrangement.align),
                    line: node === nodes.first ? nil : style.divider.map {
                        Divider(line: $0, start: style.dividerInsetStart, end: style.dividerInsetEnd)
                    },
                    viewport: height.map { TesseraLayout.Viewport(height: $0) }
                )
            }
        }
        .padding(arrangement.inset)
    }
}

private struct Cell: View {
    let node: TesseraNode
    let arrangement: TesseraArrangement
    let line: Divider?
    let viewport: TesseraLayout.Viewport?
    private let resolver = TesseraResolver()

    init(node: TesseraNode, arrangement: TesseraArrangement, line: Divider?, viewport: TesseraLayout.Viewport? = nil) {
        (self.node, self.arrangement, self.line, self.viewport) = (node, arrangement, line, viewport)
    }

    var body: some View {
        if resolver.element(node).style.isHidden != true {
            // No `VStack` of the two: on macOS 15, what is in one loses its state once the row is far out of view.
            TesseraLayout(arrangement, viewport: viewport, fills: false) { ElementView(node: node) }
                .padding(.top, line == nil ? 0 : 1)
                .overlay(alignment: .top) { line }
                // Cells of a row are as high as the highest of them.
                .frame(maxHeight: .infinity, alignment: .top)
                .onAppear { node.parent?.cameIntoView(node) }
        }
    }
}

/// Draws nodes inside a `TesseraLayout`, which places them by their styles.
struct Nodes: View {
    let nodes: [TesseraNode]

    var body: some View { ForEach(nodes) { ElementView(node: $0) } }
}

/// Draws nodes one after another, each by the view registered for its tag or by Tessera's own.
///
/// They may stand in any SwiftUI container, where each is as large as its style says, or as its content.
public struct TesseraChildren: View {
    private let nodes: [TesseraNode]

    public init(_ nodes: [TesseraNode]) { self.nodes = nodes }

    public var body: some View { Held(nodes, ForEach(nodes) { Alone(node: $0) }) }

    private struct Alone: View {
        let node: TesseraNode
        private let resolver = TesseraResolver()

        init(node: TesseraNode) { self.node = node }

        var body: some View {
            // A container would leave a gap for one that is there but empty.
            if node.tag == "#text" ? !node.text.isEmpty : resolver.element(node).style.isHidden != true {
                TesseraLayout(TesseraArrangement(align: .start), hugs: true) { ElementView(node: node) }
            }
        }
    }
}
