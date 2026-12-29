import SwiftUI
import Synchronization

private struct OwnPlacement: LayoutValueKey {
    static let defaultValue: TesseraPlacement? = nil
}

/// What the style says, for a view that does not say it itself.
private struct StylePlacement: LayoutValueKey {
    static let defaultValue = TesseraPlacement()
}

/// The line above child `index`, which is no child itself.
private struct DividerIndex: LayoutValueKey {
    static let defaultValue: Int? = nil
}

extension View {
    /// Tells the Tessera element around this view how to size and place it, in place of its element's style.
    public func tesseraPlacement(_ placement: TesseraPlacement) -> some View {
        layoutValue(key: OwnPlacement.self, value: placement)
    }

    func stylePlacement(_ placement: TesseraPlacement) -> some View {
        layoutValue(key: StylePlacement.self, value: placement)
    }

    func divider(above index: Int) -> some View { layoutValue(key: DividerIndex.self, value: index) }
}

/// Lays views out by the web's flex and grid rules, so a page written once reads the same everywhere.
///
/// It takes exactly the size it is offered, and offered none it is as big as its content. Offered a width of 0,
/// it answers with the narrowest it can be, as the web's `min-content` does.
public struct TesseraLayout: Layout {
    private let arrangement: TesseraArrangement
    /// The room a scrolling box shows at once, along the axes it scrolls: percentages are of it, and the content
    /// fills at least that much.
    private var viewport: Viewport?
    /// Knows the same before SwiftUI has told `viewport`, which is after everything was laid out once without it.
    private var window: Window?
    /// Whether it is no bigger than its content where it is offered more, as a SwiftUI view is.
    private var hugs = false
    /// Whether the content fills the viewport. One cell of a long list only takes its percentages from it.
    private var fills = true

    public init(_ arrangement: TesseraArrangement = TesseraArrangement()) { self.arrangement = arrangement }

    init(
        _ arrangement: TesseraArrangement, viewport: Viewport? = nil, window: Window? = nil, hugs: Bool = false,
        fills: Bool = true
    ) {
        (self.arrangement, self.viewport, self.window) = (arrangement, viewport, window)
        (self.hugs, self.fills) = (hugs, fills)
    }

    typealias Viewport = Offer

    /// The room of a scrolling box, noted while it is laid out.
    final class Window: Sendable {
        private let noted = Mutex<Viewport?>(nil)
        private let axes: Axis.Set
        var room: Viewport? { noted.withLock { $0 } }

        init(_ axes: Axis.Set) { self.axes = axes }

        func note(_ size: CGSize) {
            let room = Viewport(
                width: axes.contains(.horizontal) ? size.width : nil, height: axes.contains(.vertical) ? size.height : nil
            )
            noted.withLock { $0 = room }
        }
    }

    struct Offer: Hashable {
        var width: CGFloat?
        var height: CGFloat?
    }

    /// One of the things to lay out: a view, or a part of a drawing that is no view of its own.
    enum Child {
        case view(LayoutSubview)
        case drawn(Flat)

        var divider: Int? {
            switch self {
            case .view(let view): view[DividerIndex.self]
            case .drawn(let flat): flat.divider
            }
        }

        var placement: TesseraPlacement {
            switch self {
            case .view(let view): view[OwnPlacement.self] ?? view[StylePlacement.self]
            case .drawn(let flat): flat.placement
            }
        }

        func sizeThatFits(_ proposal: ProposedViewSize) -> CGSize {
            switch self {
            case .view(let view): view.sizeThatFits(proposal)
            case .drawn(let flat): flat.size(offered: TesseraLayout.offer(proposal.width, proposal.height))
            }
        }

        /// How far its first line of text is down at a size. It is the bottom of what has no text.
        func baseline(_ size: CGSize) -> CGFloat {
            switch self {
            case .view(let view): view.dimensions(in: ProposedViewSize(size))[.firstTextBaseline]
            case .drawn(let flat): flat.baseline(size) ?? size.height
            }
        }
    }

    public struct Frames {
        var size = CGSize.zero
        var frames: [CGRect] = []
    }

    public struct Cache {
        var frames: [Offer: Frames] = [:]
        fileprivate var viewport: Viewport?
    }

    private struct Item {
        let index: Int
        let view: Child
        var place: TesseraPlacement
        var size = CGSize.zero
        var origin = CGPoint.zero
        /// Whether the height came from the style and must not be stretched.
        var hasHeight = false
        /// The height before its own limits, which is what it shrinks and grows from.
        var fullHeight: CGFloat = 0

        var marginX: CGFloat { place.margin.leading + place.margin.trailing }
        var marginY: CGFloat { place.margin.top + place.margin.bottom }
        var outerWidth: CGFloat { size.width + marginX }
        var outerHeight: CGFloat { size.height + marginY }
    }

    public func makeCache(subviews: Subviews) -> Cache { Cache() }
    public func updateCache(_ cache: inout Cache, subviews: Subviews) { cache = Cache() }

    public func sizeThatFits(proposal: ProposedViewSize, subviews: Subviews, cache: inout Cache) -> CGSize {
        let offer = TesseraLayout.offer(proposal.width, proposal.height)
        let children = subviews.map(Child.view)
        let size = frames(offer, children, &cache).size
        guard hugs, let only = children.first else { return size }
        let place = only.placement
        if place.grow > 0 { return size }
        // Only the item's own size counts, not the room it was offered.
        let content = frames(Offer(width: offer.width, height: nil), children, &cache)
        var isRelative = false
        if case .fraction = place.height { isRelative = true }
        return CGSize(
            width: offer.width == 0 ? content.size.width : (content.frames.first?.maxX ?? 0) + place.margin.trailing,
            height: isRelative ? size.height : content.size.height
        )
    }

    public func placeSubviews(
        in bounds: CGRect, proposal: ProposedViewSize, subviews: Subviews, cache: inout Cache
    ) {
        let found = placed(bounds.size, subviews.map(Child.view), &cache)
        for (view, frame) in zip(subviews, found.frames) {
            view.place(
                at: CGPoint(x: bounds.minX + frame.minX, y: bounds.minY + frame.minY),
                // A width of 0 would ask how narrow the view may get.
                proposal: ProposedViewSize(width: max(frame.width, 0.01), height: frame.height)
            )
        }
    }

    public func explicitAlignment(
        of guide: VerticalAlignment, in bounds: CGRect, proposal: ProposedViewSize, subviews: Subviews,
        cache: inout Cache
    ) -> CGFloat? {
        guard guide == .firstTextBaseline else { return nil }
        return baseline(bounds.size, subviews.map(Child.view), &cache).map { bounds.minY + $0 }
    }

    /// Looked for only when asked: every box around it would otherwise look through all that is in it.
    func baseline(_ size: CGSize, _ children: [Child], _ cache: inout Cache) -> CGFloat? {
        guard let first = children.indices.first(where: {
            children[$0].divider == nil && children[$0].placement.pin == nil
        }) else { return nil }
        let frame = placed(size, children, &cache).frames[first]
        return frame.minY + children[first].baseline(frame.size)
    }

    /// Where everything goes in a box of this size.
    func placed(_ size: CGSize, _ children: [Child], _ cache: inout Cache) -> Frames {
        let offer = TesseraLayout.offer(size.width, size.height)
        return nearly(offer, cache) ?? frames(offer, children, &cache)
    }

    static func offer(_ width: CGFloat?, _ height: CGFloat?) -> Offer {
        func finite(_ side: CGFloat?) -> CGFloat? { side.flatMap { $0.isFinite ? max($0, 0) : nil } }
        return Offer(width: finite(width), height: finite(height))
    }

    func frames(_ offer: Offer, _ subviews: [Child], _ cache: inout Cache) -> Frames {
        let viewport = window?.room ?? viewport
        if cache.viewport != viewport { cache = Cache(viewport: viewport) }
        if let known = cache.frames[offer] { return known }
        let found = natural(offer, subviews, cache) ?? arrange(offer, subviews, viewport)
        cache.frames[offer] = found
        return found
    }

    /// What is known for the height the content takes by itself, if that is the height it is offered. Most boxes are
    /// asked for the one and then given the other.
    private func natural(_ offer: Offer, _ subviews: [Child], _ cache: Cache) -> Frames? {
        guard arrangement.direction != .row, let height = offer.height,
              let known = cache.frames[Offer(width: offer.width, height: nil)], abs(known.size.height - height) < 0.01
        else { return nil }
        let isSame = subviews.allSatisfy {
            let place = $0.placement
            return !place.growsFromZero && ![place.height, place.minHeight, place.maxHeight].contains {
                if case .fraction = $0 { true } else { false }
            }
        }
        return isSame ? known : nil
    }

    /// What is known for a size less than a pixel or so away. SwiftUI rounds each frame to pixels, and everything in
    /// it would be measured again for that.
    private func nearly(_ offer: Offer, _ cache: Cache) -> Frames? {
        guard cache.viewport == window?.room ?? viewport else { return nil }
        if let known = cache.frames[offer] { return known }
        func isNear(_ one: CGFloat?, _ other: CGFloat?) -> Bool {
            guard let one, let other else { return false }
            return abs(one - other) < 0.5
        }
        return cache.frames.first { isNear($0.key.width, offer.width) && isNear($0.key.height, offer.height) }?.value
    }

    private func arrange(_ offer: Offer, _ subviews: [Child], _ viewport: Viewport?) -> Frames {
        let inset = arrangement.inset
        var inner = Offer(
            width: offer.width.map { max($0 - inset.leading - inset.trailing, 0) },
            height: offer.height.map { max($0 - inset.top - inset.bottom, 0) }
        )
        var flowing: [Item] = []
        var pinned: [Item] = []
        var dividers: [(at: Int, above: Int)] = []
        let hasDividers = subviews.contains { $0.divider != nil }
        for (index, view) in subviews.enumerated() {
            if let above = view.divider {
                dividers.append((index, above))
                continue
            }
            var item = Item(index: index, view: view, place: view.placement)
            // The web draws the line as a border of the child below it.
            if hasDividers, item.place.pin == nil, !flowing.isEmpty { item.place.margin.top += 1 }
            if item.place.pin == nil { flowing.append(item) } else { pinned.append(item) }
        }
        if offer.width == 0 {
            // Nothing is drawn at this width: someone asks how narrow this may get.
            let width = narrowest(flowing) + inset.leading + inset.trailing
            var found = Frames()
            found.size = CGSize(width: width, height: offer.height ?? 0)
            found.frames = Array(repeating: .zero, count: subviews.count)
            return found
        }
        let window = viewport.map {
            Offer(
                width: $0.width.map { max($0 - inset.leading - inset.trailing, 0) },
                height: $0.height.map { max($0 - inset.top - inset.bottom, 0) }
            )
        }
        let placed = flowing
        var content = content(&flowing, inner, window)
        if let window, fills {
            // A page shorter than its window still has the window's room to share out.
            let asked = inner
            if inner.width == nil, let width = window.width, content.width < width { inner.width = width }
            if inner.height == nil, let height = window.height, content.height < height { inner.height = height }
            if inner != asked {
                flowing = placed
                content = self.content(&flowing, inner, window)
            }
        }
        var found = Frames()
        found.size = CGSize(
            width: offer.width ?? max(content.width, inner.width ?? 0) + inset.leading + inset.trailing,
            height: offer.height ?? max(content.height, inner.height ?? 0) + inset.top + inset.bottom
        )
        found.frames = Array(repeating: .zero, count: subviews.count)
        for item in flowing {
            found.frames[item.index] = CGRect(
                origin: CGPoint(x: inset.leading + item.origin.x, y: inset.top + item.origin.y), size: item.size
            )
        }
        // Lines are all alike, and what is hidden or pinned has none, so each goes above the next child that flows.
        for (index, above) in dividers where above < flowing.count {
            found.frames[index] = CGRect(
                x: inset.leading + flowing[above].origin.x, y: inset.top + flowing[above].origin.y - 1,
                width: flowing[above].size.width, height: 1
            )
        }
        // What is pinned stands inside of the borders, over the padding.
        let borders = arrangement.borders
        let room = CGSize(
            width: max(found.size.width - borders.leading - borders.trailing, 0),
            height: max(found.size.height - borders.top - borders.bottom, 0)
        )
        for item in pinned {
            found.frames[item.index] = pinnedFrame(item, in: room).offsetBy(dx: borders.leading, dy: borders.top)
        }
        return found
    }

    /// `window` is the room of a scrolling box, which percentages are of where the content may be any size.
    private func content(_ items: inout [Item], _ inner: Offer, _ window: Offer?) -> CGSize {
        switch arrangement.direction {
        case .row: row(&items, inner, window)
        case .column: column(&items, inner, window)
        case .grid: grid(&items, inner)
        }
    }

    /// The least width the content fits in: the web's `min-content`.
    private func narrowest(_ items: [Item]) -> CGFloat {
        if items.isEmpty, arrangement.columns.collapses { return 0 }
        switch (arrangement.direction, arrangement.columns) {
        case (.grid, .atLeast(let least, _)): return least
        // Such columns may shrink to nothing.
        case (.grid, .count(let count)): return arrangement.columnGap * CGFloat(max(count, 1) - 1)
        default: break
        }
        let widths = items.map { item in
            var width = minContent(item.view)
            if case .points(let own) = item.place.width { width = own }
            return clamp(width, item.place, across: nil) + item.marginX
        }
        guard arrangement.direction == .row, !arrangement.wraps else { return widths.max() ?? 0 }
        return widths.reduce(0, +) + arrangement.columnGap * CGFloat(max(items.count - 1, 0))
    }

    /// The width of the widest item, where each may be as wide as it likes.
    private func widest(_ items: [Item], _ whole: CGFloat?) -> CGFloat {
        items.reduce(0) { widest, item in
            let own = item.place.width?.resolved(in: whole) ?? natural(item.view, height: nil).width
            return max(widest, clamp(own, item.place, across: whole) + item.marginX)
        }
    }

    // MARK: Rows

    private func row(_ items: inout [Item], _ inner: Offer, _ window: Offer?) -> CGSize {
        let whole = window?.width ?? inner.width
        for index in items.indices {
            let place = items[index].place
            let height = place.height?.resolved(in: inner.height)
            let shaped = place.aspectRatio.flatMap { ratio in height.map { $0 * ratio } }
            // A picture is as wide as the height it will be stretched to makes it.
            let stretches = !arrangement.wraps && (place.alignSelf ?? arrangement.align) == .stretch
            items[index].size.width = place.width?.resolved(in: whole) ?? shaped
                ?? natural(items[index].view, height: height ?? (stretches ? inner.height : nil)).width
        }
        var lines: [(items: Range<Int>, height: CGFloat)] = []
        var start = items.startIndex
        while start < items.endIndex {
            let line = start..<lineEnd(items, from: start, inner.width, whole)
            let gaps = arrangement.columnGap * CGFloat(line.count - 1)
            let margins = items[line].reduce(0) { $0 + $1.marginX }
            let widths = flex(
                items[line].map { item in
                    Flexible(
                        base: item.place.growsFromZero && inner.width != nil ? 0 : item.size.width,
                        grow: item.place.grow, shrink: item.place.shrink,
                        // Asked only when a line is too long, since asking measures.
                        least: { self.least(item, whole) },
                        floor: max(item.place.minWidth?.resolved(in: whole) ?? 0, item.place.edges.width),
                        most: item.place.maxWidth?.resolved(in: whole) ?? .infinity
                    )
                },
                room: inner.width.map { $0 - gaps - margins }
            )
            for (index, width) in zip(line, widths) {
                items[index].size.width = width
                setHeight(&items[index], inner.height)
            }
            lines.append((line, tallest(items, line)))
            start = line.upperBound
        }
        let gaps = arrangement.rowGap * CGFloat(max(lines.count - 1, 0))
        if let height = inner.height, !lines.isEmpty {
            if arrangement.wraps {
                // Lines share what is left. One that is too high stays so.
                let extra = max(height - gaps - lines.reduce(0) { $0 + $1.height }, 0) / CGFloat(lines.count)
                for index in lines.indices { lines[index].height += extra }
            } else {
                lines[0].height = height
            }
        }
        var used = CGSize(width: 0, height: gaps)
        var top: CGFloat = 0
        for line in lines {
            place(&items, line.items, inner, top: top, height: line.height)
            used.width = max(used.width, lineWidth(items, line.items))
            used.height += line.height
            top += line.height + arrangement.rowGap
        }
        return used
    }

    private func lineWidth(_ items: [Item], _ line: Range<Int>) -> CGFloat {
        items[line].reduce(0) { $0 + $1.outerWidth } + arrangement.columnGap * CGFloat(max(line.count - 1, 0))
    }

    private func lineEnd(_ items: [Item], from start: Int, _ width: CGFloat?, _ whole: CGFloat?) -> Int {
        guard arrangement.wraps, let width else { return items.endIndex }
        var used: CGFloat = 0
        for index in start..<items.endIndex {
            let item = items[index]
            let own = clamp(item.size.width, item.place, across: whole) + item.marginX
            let next = used + own + (index == start ? 0 : arrangement.columnGap)
            if index > start && next > width + 0.5 { return index }
            used = next
        }
        return items.endIndex
    }

    /// The narrowest an item may be: the web's `min-width: auto`, no narrower than what cannot wrap in it.
    private func least(_ item: Item, _ whole: CGFloat?) -> CGFloat {
        if let least = item.place.minWidth?.resolved(in: whole) { return least }
        if item.place.collapses { return 0 }
        return min(
            minContent(item.view), item.place.width?.resolved(in: whole) ?? .infinity,
            item.place.maxWidth?.resolved(in: whole) ?? .infinity
        )
    }

    /// How far the first line of text is down in each item that stands on one.
    private func baselines(_ items: [Item], _ line: Range<Int>) -> [Int: CGFloat] {
        var found: [Int: CGFloat] = [:]
        for index in line where (items[index].place.alignSelf ?? arrangement.align) == .baseline {
            found[index] = items[index].view.baseline(items[index].size) + items[index].place.margin.top
        }
        return found
    }

    private func tallest(_ items: [Item], _ line: Range<Int>) -> CGFloat {
        let baselines = baselines(items, line)
        let deepest = baselines.values.max() ?? 0
        return line.map { items[$0].outerHeight + (baselines[$0].map { deepest - $0 } ?? 0) }.max() ?? 0
    }

    private func place(_ items: inout [Item], _ line: Range<Int>, _ inner: Offer, top: CGFloat, height: CGFloat) {
        let baselines = baselines(items, line)
        let deepest = baselines.values.max() ?? 0
        var (x, between) = spread(inner.width.map { $0 - lineWidth(items, line) } ?? 0, line.count)
        for index in line {
            let place = items[index].place
            let side = place.alignSelf ?? arrangement.align
            if side == .stretch && !items[index].hasHeight {
                items[index].size.height = clamp(height - items[index].marginY, place, down: inner.height)
            }
            let y = baselines[index].map { deepest - $0 } ?? offset(side, height - items[index].outerHeight)
            items[index].origin = CGPoint(x: x + place.margin.leading, y: top + y + place.margin.top)
            x += items[index].outerWidth + arrangement.columnGap + between
        }
    }

    private func offset(_ side: TesseraAlignment, _ room: CGFloat) -> CGFloat {
        side == .center ? room / 2 : side == .end ? room : 0
    }

    /// Where a line starts, and what goes between its items on top of the gap.
    private func spread(_ free: CGFloat, _ count: Int) -> (CGFloat, CGFloat) {
        // What does not fit runs out at both ends, or at the start. Only gaps are never less than nothing.
        switch arrangement.justify {
        case .center: (free / 2, 0)
        case .end: (free, 0)
        case _ where free < 0: (0, 0)
        case .between: (0, count > 1 ? free / CGFloat(count - 1) : 0)
        case .around: (free / CGFloat(max(count, 1)) / 2, free / CGFloat(max(count, 1)))
        case .evenly: (free / CGFloat(count + 1), free / CGFloat(count + 1))
        default: (0, 0)
        }
    }

    // MARK: Columns

    private func column(_ items: inout [Item], _ inner: Offer, _ window: Offer?) -> CGSize {
        let width = inner.width ?? widest(items, window?.width)
        let whole = window?.height ?? inner.height
        for index in items.indices {
            setWidth(&items[index], width, inner.height)
            setHeight(&items[index], whole)
        }
        let gaps = arrangement.rowGap * CGFloat(max(items.count - 1, 0))
        if let height = inner.height {
            let margins = items.reduce(0) { $0 + $1.marginY }
            let heights = flex(
                items.map { item in
                    let floor = item.place.minHeight?.resolved(in: whole)
                    return Flexible(
                        base: item.place.growsFromZero ? 0 : item.fullHeight, grow: item.place.grow,
                        shrink: item.place.shrink,
                        least: { floor ?? self.leastHeight(item) },
                        floor: max(floor ?? 0, item.place.edges.height), most: item.place.maxHeight?.resolved(in: whole) ?? .infinity
                    )
                },
                room: height - gaps - margins
            )
            for (index, height) in zip(items.indices, heights) { items[index].size.height = height }
        }
        let used = items.reduce(gaps) { $0 + $1.outerHeight }
        var (y, between) = spread((inner.height ?? used) - used, items.count)
        for index in items.indices {
            let place = items[index].place
            let x = offset(place.alignSelf ?? arrangement.align, width - items[index].outerWidth)
            items[index].origin = CGPoint(x: x + place.margin.leading, y: y + place.margin.top)
            y += items[index].outerHeight + arrangement.rowGap + between
        }
        return CGSize(width: width, height: used)
    }

    /// The least height of an item: its content's, or its own where that is less.
    private func leastHeight(_ item: Item) -> CGFloat {
        if item.place.collapses { return 0 }
        guard item.hasHeight else { return item.size.height }
        return min(item.size.height, item.view.sizeThatFits(ProposedViewSize(width: max(item.size.width, 0.01), height: nil)).height)
    }

    // MARK: Sharing out a line

    private struct Flexible {
        let base: CGFloat
        let grow: CGFloat
        let shrink: CGFloat
        /// The smallest it may shrink to.
        let least: () -> CGFloat
        let floor: CGFloat
        let most: CGFloat
    }

    /// Shares out what is left of a line, or takes back what is too much: CSS Flexible Box Layout, 9.7.
    ///
    /// A view of the app's own may ask for no end of room. It starts from all there is, as `100%` does.
    private func flex(_ items: [Flexible], room: CGFloat?) -> [CGFloat] {
        let bases = items.map { item in item.base.isFinite ? item.base : max(room ?? item.base, 0) }
        var sizes = zip(items, bases).map { max(min($1, $0.most), $0.floor, 0) }
        guard let room else { return sizes }
        let grows = sizes.reduce(0, +) < room - 0.01
        guard grows || sizes.reduce(0, +) > room + 0.01 else { return sizes }
        let factors = items.map { grows ? $0.grow : $0.shrink }
        guard factors.contains(where: { $0 > 0 }) else { return sizes }
        let least = grows ? items.map(\.floor) : zip(items, factors).map { item, factor in
            guard factor > 0 else { return 0 }
            let least = item.least()
            return max(least.isFinite ? least : 0, item.floor)
        }
        var open = Set(items.indices.filter {
            factors[$0] > 0 && (grows ? bases[$0] <= sizes[$0] : bases[$0] >= sizes[$0])
        })
        while !open.isEmpty {
            let taken = items.indices.reduce(0) { $0 + (open.contains($1) ? bases[$1] : sizes[$1]) }
            let sum = open.reduce(0) { $0 + factors[$1] }
            let free = (room - taken) * min(sum, 1)
            let weights = open.reduce(0) { $0 + factors[$1] * (grows ? 1 : bases[$1]) }
            guard weights > 0 else { break }
            var violation: CGFloat = 0
            var over: Set<Int> = []
            var under: Set<Int> = []
            for index in open {
                let share = factors[index] * (grows ? 1 : bases[index]) / weights
                let wanted = bases[index] + free * share
                sizes[index] = max(min(wanted, items[index].most), least[index], 0)
                violation += sizes[index] - wanted
                if sizes[index] < wanted { over.insert(index) } else if sizes[index] > wanted { under.insert(index) }
            }
            let settled = violation > 0 ? under : over
            // Without any, every round would be like this one.
            if abs(violation) < 0.01 || settled.isEmpty { break }
            open.subtract(settled)
        }
        return sizes
    }

    // MARK: Grids

    private func grid(_ items: inout [Item], _ inner: Offer) -> CGSize {
        if items.isEmpty, arrangement.columns.collapses { return CGSize(width: inner.width ?? 0, height: 0) }
        let gap = arrangement.columnGap
        let count = arrangement.columns.count(in: inner.width, gap: gap, items: items.count)
        let width: CGFloat = if let whole = inner.width {
            max((whole - gap * CGFloat(count - 1)) / CGFloat(count), arrangement.columns.least)
        } else {
            max(widest(items, nil), arrangement.columns.least)
        }
        let starts = stride(from: 0, to: items.count, by: count)
        var heights: [CGFloat] = []
        for start in starts {
            let line = start..<min(start + count, items.count)
            for index in line {
                setWidth(&items[index], width, nil)
                setHeight(&items[index], nil)
            }
            heights.append(line.map { items[$0].outerHeight }.max() ?? 0)
        }
        let gaps = arrangement.rowGap * CGFloat(max(heights.count - 1, 0))
        // Rows without a height of their own share what is left, as on the web.
        if let whole = inner.height, !heights.isEmpty {
            let extra = max(whole - gaps - heights.reduce(0, +), 0) / CGFloat(heights.count)
            heights = heights.map { $0 + extra }
        }
        var y: CGFloat = 0
        for (row, start) in starts.enumerated() {
            for index in start..<min(start + count, items.count) {
                let place = items[index].place
                let side = place.alignSelf ?? arrangement.align
                if case .fraction(let share) = place.height {
                    items[index].size.height = clamp(heights[row] * share, place, down: heights[row])
                } else if side == .stretch && !items[index].hasHeight {
                    items[index].size.height = clamp(heights[row] - items[index].marginY, place, down: heights[row])
                }
                items[index].origin = CGPoint(
                    x: CGFloat(index - start) * (width + gap) + place.margin.leading,
                    y: y + place.margin.top + offset(side, heights[row] - items[index].outerHeight)
                )
            }
            y += heights[row] + arrangement.rowGap
        }
        return CGSize(width: width * CGFloat(count) + gap * CGFloat(count - 1), height: heights.reduce(gaps, +))
    }

    // MARK: One item

    /// The size content has with nothing around it, rounded up so that its text does not wrap at that width.
    private func natural(_ view: Child, height: CGFloat?) -> CGSize {
        let size = view.sizeThatFits(ProposedViewSize(width: nil, height: height))
        return CGSize(width: size.width.rounded(.up), height: size.height)
    }

    /// As wide as its content, unless that is wider than the room and can be made narrower.
    private func fitting(_ item: Item, _ room: CGFloat, height: CGFloat?) -> CGFloat {
        let natural = natural(item.view, height: height).width
        return natural <= room ? natural : min(natural, max(room, minContent(item.view)))
    }

    private func minContent(_ view: Child) -> CGFloat {
        view.sizeThatFits(ProposedViewSize(width: 0, height: nil)).width.rounded(.up)
    }

    private func setWidth(_ item: inout Item, _ whole: CGFloat, _ height: CGFloat?) {
        let place = item.place
        let room = max(whole - item.marginX, 0)
        let own = place.height?.resolved(in: height)
        let shaped = place.aspectRatio.flatMap { ratio in own.map { $0 * ratio } }
        // A grid's `align` is about heights: its cells are always as wide as their column.
        let stretches = arrangement.direction == .grid || (place.alignSelf ?? arrangement.align) == .stretch
        let width = place.width?.resolved(in: whole) ?? shaped
            ?? (stretches ? room : fitting(item, room, height: own))
        item.size.width = clamp(width, place, across: whole)
    }

    private func setHeight(_ item: inout Item, _ whole: CGFloat?) {
        let place = item.place
        if let own = place.height?.resolved(in: whole) ?? place.aspectRatio.map({ item.size.width / $0 }) {
            (item.hasHeight, item.fullHeight) = (true, own)
            item.size.height = clamp(own, place, down: whole)
        } else {
            let own = item.view.sizeThatFits(ProposedViewSize(width: max(item.size.width, 0.01), height: nil)).height
            item.fullHeight = own
            item.size.height = clamp(own, place, down: whole)
        }
    }

    /// A width within the item's own limits. It never gets smaller than its padding and borders.
    private func clamp(_ width: CGFloat, _ place: TesseraPlacement, across whole: CGFloat?) -> CGFloat {
        max(
            min(width, place.maxWidth?.resolved(in: whole) ?? .infinity),
            place.minWidth?.resolved(in: whole) ?? 0, place.edges.width
        )
    }

    private func clamp(_ height: CGFloat, _ place: TesseraPlacement, down whole: CGFloat?) -> CGFloat {
        max(
            min(height, place.maxHeight?.resolved(in: whole) ?? .infinity),
            place.minHeight?.resolved(in: whole) ?? 0, place.edges.height
        )
    }

    private func pinnedFrame(_ item: Item, in whole: CGSize) -> CGRect {
        let place = item.place
        guard let pin = place.pin else { return .zero }
        let margin = place.margin
        let ownHeight = place.height?.resolved(in: whole.height)
        /// The room between two edges, where it is pinned to both.
        func between(_ one: CGFloat?, _ other: CGFloat?, _ room: CGFloat) -> CGFloat? {
            guard let one, let other else { return nil }
            return room - one - other
        }
        let filledWidth = between(pin.start, pin.end, whole.width - item.marginX)
        let filledHeight = between(pin.top, pin.bottom, whole.height - item.marginY)
        var width = place.width?.resolved(in: whole.width) ?? filledWidth
        if width == nil, let ratio = place.aspectRatio, let height = ownHeight ?? filledHeight { width = height * ratio }
        // The web puts the start of a centred element in the middle, which leaves it half of the room.
        let room = pin.centerX.map { _ in whole.width / 2 } ?? whole.width - (pin.start ?? pin.end ?? 0)
        let wide = clamp(width ?? fitting(item, room - item.marginX, height: ownHeight), place, across: whole.width)
        var height = ownHeight ?? filledHeight
        if height == nil, let ratio = place.aspectRatio { height = wide / ratio }
        let high = clamp(
            height ?? item.view.sizeThatFits(ProposedViewSize(width: wide, height: nil)).height, place, down: whole.height
        )
        let x: CGFloat = if let start = pin.start { start + margin.leading }
            else if let end = pin.end { whole.width - end - wide - margin.trailing }
            else if let middle = pin.centerX { (whole.width - wide) / 2 + middle + margin.leading }
            else { arrangement.inset.leading - arrangement.borders.leading + margin.leading }
        let y: CGFloat = if let top = pin.top { top + margin.top }
            else if let bottom = pin.bottom { whole.height - bottom - high - margin.bottom }
            else if let middle = pin.centerY { (whole.height - high) / 2 + middle + margin.top }
            else { arrangement.inset.top - arrangement.borders.top + margin.top }
        return CGRect(x: x, y: y, width: wide, height: high)
    }
}

extension TesseraArrangement.Columns {
    /// The least a column may be.
    var least: CGFloat { if case .atLeast(let least, _) = self { least } else { 0 } }

    fileprivate var collapses: Bool { if case .atLeast(_, true) = self { true } else { false } }

    func count(in width: CGFloat?, gap: CGFloat, items: Int) -> Int {
        switch self {
        case .count(let count): return max(count, 1)
        case let .atLeast(least, collapses):
            guard let width else { return 1 }
            let fitting = max(Int((width + gap) / (max(least, 1) + gap)), 1)
            return collapses ? min(fitting, max(items, 1)) : fitting
        }
    }
}

/// Holds a scroll view, and notes its room before the content in it is laid out.
struct ScrollRoom: Layout {
    let window: TesseraLayout.Window

    func sizeThatFits(proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) -> CGSize {
        subviews.first?.sizeThatFits(proposal) ?? .zero
    }

    func placeSubviews(in bounds: CGRect, proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) {
        window.note(bounds.size)
        subviews.first?.place(at: bounds.origin, proposal: ProposedViewSize(bounds.size))
    }
}
