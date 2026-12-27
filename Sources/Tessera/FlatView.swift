import SwiftUI

/// Draws a small part of the tree as one view. What someone can press or type into, and every element an app
/// registered, is a view of its own in its place.
struct FlatView: View {
    struct Hole: Identifiable {
        let index: Int
        let node: TesseraNode
        let inherited: TesseraInherited
        let colorScheme: ColorScheme
        var id: Int { node.id }
    }

    /// What VoiceOver says of a part of the drawing.
    struct Spoken: Identifiable {
        let id: Int
        let words: String
        let isHeading: Bool
        let isPicture: Bool
        let flat: Flat
    }

    let root: Flat
    let holes: [Hole]
    let spoken: [Spoken]
    let takesTouches: Bool

    var body: some View {
        FlatLayout(root: root) {
            if root.hasInk {
                Canvas { [root] context, _ in
                    context.translateBy(x: -root.canvas.minX, y: -root.canvas.minY)
                    root.draw(context)
                }
                .accessibilityChildren { SpokenLayout(spoken: spoken, root: root) { ForEach(spoken) { Said(spoken: $0) } } }
                .allowsHitTesting(takesTouches)
            }
            ForEach(holes) { hole in
                ElementView(node: hole.node)
                    .environment(\.tesseraInherited, hole.inherited)
                    .environment(\.colorScheme, hole.colorScheme)
                    .layoutValue(key: HoleIndex.self, value: hole.index)
            }
        }
    }

    private struct Said: View {
        let spoken: Spoken

        var body: some View {
            Text(verbatim: spoken.words)
                .accessibilityAddTraits(spoken.isHeading ? .isHeader : spoken.isPicture ? .isImage : [])
        }
    }
}

private struct HoleIndex: LayoutValueKey {
    static let defaultValue: Int? = nil
}

/// Lays out a drawing and the views in it.
private struct FlatLayout: Layout {
    let root: Flat

    /// Whether the views are the same as those measured before.
    struct Cache { var isNew = true }

    func makeCache(subviews: Subviews) -> Cache { Cache() }
    func updateCache(_ cache: inout Cache, subviews: Subviews) { cache = Cache() }

    private func hold(_ subviews: Subviews, _ cache: inout Cache) {
        var views: [Int: [LayoutSubview]] = [:]
        for view in subviews { if let index = view[HoleIndex.self] { views[index, default: []].append(view) } }
        root.hold(views, isNew: cache.isNew)
        cache.isNew = false
    }

    func sizeThatFits(proposal: ProposedViewSize, subviews: Subviews, cache: inout Cache) -> CGSize {
        hold(subviews, &cache)
        return root.size(offered: TesseraLayout.offer(proposal.width, proposal.height))
    }

    func placeSubviews(in bounds: CGRect, proposal: ProposedViewSize, subviews: Subviews, cache: inout Cache) {
        hold(subviews, &cache)
        root.place(in: CGRect(origin: .zero, size: bounds.size)) { view, frame in
            view.place(
                at: CGPoint(x: bounds.minX + frame.minX, y: bounds.minY + frame.minY),
                // A width of 0 would ask how narrow the view may get.
                proposal: ProposedViewSize(width: max(frame.width, 0.01), height: frame.height)
            )
        }
        guard let canvas = subviews.first, canvas[HoleIndex.self] == nil else { return }
        let frame = root.sheet()
        canvas.place(
            at: CGPoint(x: bounds.minX + frame.minX, y: bounds.minY + frame.minY), proposal: ProposedViewSize(frame.size)
        )
    }

    func explicitAlignment(
        of guide: VerticalAlignment, in bounds: CGRect, proposal: ProposedViewSize, subviews: Subviews,
        cache: inout Cache
    ) -> CGFloat? {
        guard guide == .firstTextBaseline else { return nil }
        hold(subviews, &cache)
        return root.baseline(bounds.size).map { bounds.minY + $0 }
    }
}

/// Puts what VoiceOver finds where it is drawn.
private struct SpokenLayout: Layout {
    let spoken: [FlatView.Spoken]
    let root: Flat

    func sizeThatFits(proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) -> CGSize {
        proposal.replacingUnspecifiedDimensions()
    }

    func placeSubviews(in bounds: CGRect, proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) {
        let corner = root.canvas.origin
        for (view, part) in zip(subviews, spoken) {
            let frame = part.flat.frame.offsetBy(dx: bounds.minX - corner.x, dy: bounds.minY - corner.y)
            view.place(at: frame.origin, proposal: ProposedViewSize(frame.size))
        }
    }
}

/// Makes drawings of elements, where a view stands.
@MainActor
struct Flattener: DynamicProperty {
    private let resolver = TesseraResolver()
    private let scale = TextScale()
    @Environment(\.layoutDirection) private var direction

    /// More elements than this are drawn apart, so that a change draws few of them again and a long page is not one
    /// picture. Tests set it to 0, to see the same drawn as views.
    static var most = 80

    /// The element as one drawing. Nil if it needs a view of its own.
    func view(_ element: TesseraElement) -> FlatView? {
        guard direction == .leftToRight, element.node.isSmall(Flattener.most) else { return nil }
        return make(element.node.host) { maker in
            guard maker.canDraw(element), let flat = maker.flat(element) else { return nil }
            // It is the view's own place and depth that count.
            return maker.isLifting && maker.needsLift(element, asRoot: true) ? nil : flat
        }
    }

    /// The children of an element as one drawing, without the element itself.
    func view(_ element: TesseraElement, children nodes: [TesseraNode]) -> FlatView? {
        guard direction == .leftToRight, element.node.isSmall(Flattener.most) else { return nil }
        return make(element.node.host) { maker in Flat(.box(TesseraLayout(element.style.arrangement)), children: maker.children(element, nodes)) }
    }

    private func make(_ host: TesseraHost?, _ root: (inout Maker) -> Flat?) -> FlatView? {
        var maker = Maker(resolver: resolver, scale: scale.wrappedValue, host: host)
        guard var flat = root(&maker) else { return nil }
        if !maker.holes.isEmpty, maker.liftsAny {
            maker = Maker(resolver: resolver, scale: scale.wrappedValue, host: host, isLifting: true)
            guard let lifted = root(&maker) else { return nil }
            flat = lifted
        }
        return maker.isRefused ? nil : FlatView(
            root: flat, holes: maker.holes, spoken: maker.spoken, takesTouches: maker.takesTouches
        )
    }
}

/// One go at a drawing.
@MainActor
private struct Maker {
    let resolver: TesseraResolver
    let scale: CGFloat
    let host: TesseraHost?
    /// All views lie over the drawing. With any, whatever has to cut one off or lie over it is a view too.
    var isLifting = false
    private(set) var liftsAny = false
    /// Something would lie in the wrong order.
    private(set) var isRefused = false
    private(set) var holes: [FlatView.Hole] = []
    private(set) var spoken: [FlatView.Spoken] = []
    private(set) var takesTouches = false

    init(resolver: TesseraResolver, scale: CGFloat, host: TesseraHost?, isLifting: Bool = false) {
        (self.resolver, self.scale, self.host, self.isLifting) = (resolver, scale, host, isLifting)
    }

    mutating func children(_ element: TesseraElement, _ nodes: [TesseraNode]) -> [Flat] {
        let inherited = element.passedDown
        var drawn = nodes.flatMap { flats($0, inherited, element.colorScheme) }
        if let line = element.style.divider, element.style.arrangement.direction == .column, nodes.count > 1 {
            let inset = EdgeInsets(top: 0, leading: element.style.dividerInsetStart, bottom: 0, trailing: element.style.dividerInsetEnd)
            drawn += (1..<nodes.count).map { Flat(.line(line, above: $0), inset: inset) }
        }
        return drawn
    }

    private mutating func flats(_ node: TesseraNode, _ inherited: TesseraInherited, _ scheme: ColorScheme) -> [Flat] {
        if node.host?.renderer(for: node.tag) == nil {
            switch node.tag {
            case "#text":
                if node.text.isEmpty { return [] }
                if let lines = lines([(node.text, inherited.text)], inherited.text, nil) {
                    let flat = Flat(.words(lines))
                    spoken.append(FlatView.Spoken(id: node.id, words: node.text, isHeading: false, isPicture: false, flat: flat))
                    return [flat]
                }
            case "ts:bar": return []
            case "ts:slot": return node.children.flatMap { flats($0, inherited, scheme) }
            case "ts:box", "ts:text", "ts:image":
                let element = resolver.element(node, in: inherited)
                if element.style.isHidden == true {
                    node.host?.onDraw?(node.id)
                    return []
                }
                if element.style.isContents, node.tag == "ts:box", !node.isModal {
                    node.host?.onDraw?(node.id)
                    return node.shown.flatMap { flats($0, element.passedDown, element.colorScheme) }
                }
                if canDraw(element), !(isLifting && needsLift(element, asRoot: false)), let flat = flat(element) {
                    node.host?.onDraw?(node.id)
                    return [flat]
                }
            default: break
            }
        }
        // A view lies over the drawing, so nothing of it can lie under what is drawn.
        if node.mayHaveDepth, resolver.element(node, in: inherited).style.depth < 0 { isRefused = true }
        holes.append(FlatView.Hole(index: holes.count, node: node, inherited: inherited, colorScheme: scheme))
        return [Flat(.views(holes.count - 1))]
    }

    /// Whether it cuts off, fades or covers what may be a view.
    func needsLift(_ element: TesseraElement, asRoot: Bool) -> Bool {
        let style = element.style, margin = style.placement.margin
        if style.overflow == .clip || style.opacity < 1 { return element.tag == "ts:box" || !asRoot }
        return !asRoot && (style.depth != 0 || style.placement.pin != nil || [margin.top, margin.leading, margin.bottom, margin.trailing].contains { $0 < 0 })
    }

    /// Whether it does nothing that takes a view.
    func canDraw(_ element: TesseraElement) -> Bool {
        let node = element.node, style = element.style
        guard node.host?.renderer(for: node.tag) == nil, node.events.isEmpty, node.props["group"] == nil,
              node.sheet?.states.isDisjoint(with: [.hover, .press, .focus, .focusWithin]) != false,
              // A restyle may move what its own style does not.
              node.sheet?.properties.isDisjoint(with: Maker.moving) != false, !style.isMoved,
              Flat.Look.canDraw(style), !(style.isFilledWithText && element.textStyle.color == nil),
              !(style.textBorder != nil && element.textStyle.color == nil)
        else { return false }
        switch node.tag {
        case "ts:box":
            return !node.isModal && style.overflow != .scroll && style.overflow != .scrollX && style.overflow != .scrollY
                && ["label", "hint", "disclosure"].allSatisfy { node.string($0).isEmpty }
        case "ts:text": return style.isSelectable != true
        case "ts:image": return true
        default: return false
        }
    }

    private static let moving: Set<String> = ["transition", "scale", "rotate", "translateX", "translateY"]

    mutating func flat(_ element: TesseraElement) -> Flat? {
        let node = element.node, style = element.style
        let look = element.isPainted || style.depth != 0 || !style.corners.areSquare || node.tag == "ts:image"
            ? Flat.Look(style: style, paints: element.paint.paints, current: element.textStyle.color) : nil
        if style.depth != 0 || style.placement.pin != nil || style.overflow == .clip || style.opacity < 1 { liftsAny = true }
        let margin = style.placement.margin
        if [margin.top, margin.leading, margin.bottom, margin.trailing].contains(where: { $0 < 0 }) { liftsAny = true }
        let flat: Flat
        switch node.tag {
        case "ts:text":
            var runs: [(String, TesseraTextStyle)] = []
            guard gather(element, into: &runs), let lines = lines(runs, element.textStyle, style.lineLimit) else { return nil }
            flat = Flat(.words(lines), placement: style.placement, look: look, inset: style.arrangement.inset)
            if style.opacity > 0 {
                spoken.append(FlatView.Spoken(
                    id: node.id, words: runs.map(\.0).joined(), isHeading: node.props["heading"] != nil, isPicture: false, flat: flat
                ))
            }
        case "ts:image":
            guard let picture = Pictures.inline(node.string("src")) else { return nil }
            let isTemplate = node.flag("template")
            if isTemplate { guard element.textStyle.color != nil, case .drawing = picture else { return nil } }
            flat = Flat(
                .picture(
                    picture, fit: style.imageFit ?? (isTemplate ? .contain : .fill),
                    position: style.imagePosition ?? (isTemplate ? .topLeading : .center), isTemplate: isTemplate
                ),
                placement: style.placement, look: look, inset: style.arrangement.inset
            )
            let name = node.string("alt")
            if !name.isEmpty {
                spoken.append(FlatView.Spoken(id: node.id, words: name, isHeading: false, isPicture: true, flat: flat))
            }
        default:
            let children = children(element, node.shown)
            flat = Flat(.box(TesseraLayout(style.arrangement)), placement: style.placement, look: look, children: children)
        }
        if !element.ignoresTouches { takesTouches = true }
        return flat
    }

    /// The words of a text with those of the texts in it. False if there is more in it than words.
    private func gather(_ element: TesseraElement, into runs: inout [(String, TesseraTextStyle)]) -> Bool {
        for child in element.node.children {
            switch child.tag {
            case "#text": runs.append((child.text, element.textStyle))
            case "ts:text" where child.host?.renderer(for: "ts:text") == nil:
                let inner = resolver.element(child, in: element.passedDown)
                if inner.style.isHidden == true { continue }
                guard inner.style.background == nil, gather(inner, into: &runs) else { return false }
            default: return false
            }
        }
        return true
    }

    private func lines(_ runs: [(String, TesseraTextStyle)], _ style: TesseraTextStyle, _ limit: Int?) -> Lines? {
        guard runs.contains(where: { !$0.0.isEmpty }) else { return nil }
        var made: [Lines.Run] = []
        for (words, text) in runs {
            // Without a colour it takes that of the views around it, which only a view knows.
            guard let color = text.color else { return nil }
            let face = Typeface(text: text, scale: scale, host: host)
            made.append(Lines.Run(
                words: text.isUppercase == true ? words.localizedUppercase : words, font: face.cut, tracking: face.tracking,
                color: color, isStruck: text.isStruck == true
            ))
        }
        let face = Typeface(text: style, scale: scale, host: host)
        return Lines(made, style: style, lineHeight: face.lineHeight, size: face.size, limit: limit)
    }
}
