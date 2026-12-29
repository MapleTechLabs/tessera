import SwiftUI

/// An element of a drawing: laid out as a view of its own would be, but drawn together with what is around it.
///
/// SwiftUI needs as long for a view as this takes for a hundred elements, so all that only stands there is drawn.
///
/// Unchecked: only the layout and the canvas of one `FlatView` change it, and SwiftUI runs those one after another.
final class Flat: @unchecked Sendable {
    enum Content {
        case box(TesseraLayout)
        case words(Lines)
        case picture(Picture, fit: TesseraStyle.ImageFit, position: UnitPoint, isTemplate: Bool)
        /// The line above child `above`.
        case line(TesseraLine, above: Int)
        /// The views of an element that is one, by its place among them.
        case views(Int)
    }

    /// How an element looks, apart from its content.
    struct Look {
        let style: TesseraStyle
        let paints: Paints
        /// The colour of its text.
        let current: TesseraColor?
    }

    let content: Content
    let placement: TesseraPlacement
    let look: Look?
    /// Between its edge and its words or its picture. A box has it in its arrangement.
    let inset: EdgeInsets
    let children: [Flat]
    /// The children as they are laid out, once the views among them are known.
    private var laid: [TesseraLayout.Child] = []
    private var cache = TesseraLayout.Cache()
    /// Where it stands in the drawing.
    private(set) var frame = CGRect.zero

    init(
        _ content: Content, placement: TesseraPlacement = TesseraPlacement(), look: Look? = nil,
        inset: EdgeInsets = EdgeInsets(), children: [Flat] = []
    ) {
        (self.content, self.placement, self.look, self.inset, self.children) = (content, placement, look, inset, children)
    }

    var divider: Int? { if case .line(_, let above) = content { above } else { nil } }

    // MARK: Layout

    /// Puts the views in, and forgets what was measured before if they are others.
    func hold(_ views: [Int: [LayoutSubview]], isNew: Bool) {
        if isNew { cache = TesseraLayout.Cache() }
        guard case .box = content else { return }
        laid = children.flatMap { child -> [TesseraLayout.Child] in
            if case .views(let index) = child.content { return (views[index] ?? []).map(TesseraLayout.Child.view) }
            child.hold(views, isNew: isNew)
            return [.drawn(child)]
        }
    }

    func size(offered offer: TesseraLayout.Offer) -> CGSize {
        switch content {
        case .box(let layout): return layout.frames(offer, laid, &cache).size
        case .words(let lines):
            let size = lines.size(offered: offer.width.map { max($0 - across, 0) })
            return CGSize(width: size.width + across, height: size.height + down)
        case .picture(let picture, _, _, _):
            let size = PictureFrame.size(
                picture.size, width: offer.width.map { $0 - across }, height: offer.height.map { max($0 - down, 0) }
            )
            return CGSize(width: size.width + across, height: size.height + down)
        case .line, .views: return .zero
        }
    }

    /// How far down its first line of text stands. Nil where there is none.
    func baseline(_ size: CGSize) -> CGFloat? {
        switch content {
        case .box(let layout): layout.baseline(size, laid, &cache)
        case .words(let lines): inset.top + lines.baseline(max(size.width - across, 0.01))
        default: nil
        }
    }

    private var across: CGFloat { inset.leading + inset.trailing }
    private var down: CGFloat { inset.top + inset.bottom }

    /// Gives everything in it a place, and the views too.
    func place(in frame: CGRect, _ put: (LayoutSubview, CGRect) -> Void) {
        self.frame = frame
        guard case .box(let layout) = content else { return }
        for (child, own) in zip(laid, layout.placed(frame.size, laid, &cache).frames) {
            let own = own.offsetBy(dx: frame.minX, dy: frame.minY)
            switch child {
            case .view(let view): put(view, own)
            case .drawn(let flat): flat.place(in: own, put)
            }
        }
    }

    /// All that is drawn, with what stands out over an edge.
    var bounds: CGRect {
        var bounds = CGRect.null
        if case .words(let lines) = content {
            // Some letters reach out of their line.
            bounds = lines.bounds(in: content(of: frame)).insetBy(dx: -4, dy: -4)
        } else if case .box = content {} else {
            bounds = frame
        }
        if let look {
            var out: CGFloat = 0
            if let ring = look.style.ring, !look.style.isRingInset { out = ring.width }
            bounds = bounds.union(frame.insetBy(dx: -out, dy: -out))
            for shadow in look.style.shadows {
                bounds = bounds.union(frame.insetBy(dx: -shadow.blur * 1.5, dy: -shadow.blur * 1.5).offsetBy(dx: shadow.x, dy: shadow.y))
            }
        }
        return children.reduce(bounds) { $0.union($1.bounds) }
    }

    /// The part of the page the drawing covers.
    private(set) var canvas = CGRect.zero
    private var drawn: [CGRect] = []

    /// Where to put the canvas once everything has its place. A canvas is only drawn again for a new size, so it gets
    /// one when something moved in it.
    func sheet() -> CGRect {
        var frames: [CGRect] = []
        note(&frames)
        let whole = bounds.isNull ? CGRect(origin: .zero, size: frame.size) : bounds
        var next = CGRect(x: whole.minX.rounded(.down), y: whole.minY.rounded(.down), width: 0, height: 0)
        next.size = CGSize(width: (whole.maxX - next.minX).rounded(.up), height: (whole.maxY - next.minY).rounded(.up))
        if frames != drawn, next.size == canvas.size { next.size.height += 1 }
        if frames != drawn { (canvas, drawn) = (next, frames) }
        return canvas
    }

    private func note(_ frames: inout [CGRect]) {
        frames.append(frame)
        for child in children { child.note(&frames) }
    }

    // MARK: Drawing

    private func content(of frame: CGRect) -> CGRect {
        CGRect(
            x: frame.minX + inset.leading, y: frame.minY + inset.top, width: max(frame.width - across, 0),
            height: max(frame.height - down, 0)
        )
    }

    private var depth: Double { look?.style.depth ?? 0 }

    func draw(_ context: GraphicsContext) {
        guard let look, look.style.opacity < 1 else { return drawWhole(context) }
        guard look.style.opacity > 0 else { return }
        var context = context
        context.opacity *= look.style.opacity
        context.drawLayer { self.drawWhole($0) }
    }

    private func drawWhole(_ context: GraphicsContext) {
        if let look, look.paints.contains(.behind) { look.drawBehind(context, frame) }
        var inner = context
        if let look, look.paints.contains(.clip), look.style.overflow == .clip {
            inner.clip(to: look.style.corners.shape.path(in: frame))
        }
        switch content {
        case .box:
            let isDeep = children.contains { $0.depth != 0 }
            let order = isDeep ? children.enumerated().sorted { ($0.element.depth, $0.offset) < ($1.element.depth, $1.offset) }
                .map(\.element) : children
            for child in order { child.draw(inner) }
        case .words(let lines): lines.draw(inner, in: content(of: frame))
        case let .picture(picture, fit, position, isTemplate):
            if let corners = look?.style.corners, !corners.areSquare { inner.clip(to: corners.shape.path(in: frame)) }
            picture.draw(inner, in: content(of: frame), fit, position, look?.current, isTemplate: isTemplate)
        case .line(let line, _): context.fill(Path(content(of: frame)), with: .color(line.color.color))
        case .views: break
        }
        if let look, look.paints.contains(.outline) { look.drawOutline(context, frame) }
    }

    /// Whether anything of its own is to be seen in it.
    var hasInk: Bool {
        switch content {
        case .words, .picture, .line: true
        case .views: false
        case .box: look.map { !$0.paints.isDisjoint(with: [.behind, .outline]) } == true || children.contains(where: \.hasInk)
        }
    }
}

extension Flat.Look {
    /// Whether it can be drawn. The rest needs what only a view has: materials, or a shadow that is not its shape's.
    static func canDraw(_ style: TesseraStyle) -> Bool {
        guard style.material == nil, style.focusRing == nil else { return false }
        if style.shadows.isEmpty { return true }
        return style.background?.a == 1 && style.shadows.allSatisfy { !$0.isInset && $0.spread == 0 }
    }

    fileprivate func drawBehind(_ context: GraphicsContext, _ frame: CGRect) {
        let path = style.corners.shape.path(in: frame)
        if let fill = style.background, fill.a > 0 {
            for shadow in style.shadows.reversed() {
                var cast = context
                cast.addFilter(
                    .shadow(color: shadow.color.color, radius: shadow.blur / 2, x: shadow.x, y: shadow.y, options: .shadowOnly)
                )
                cast.fill(path, with: .color(fill.color))
            }
            context.fill(path, with: .color(fill.color))
        }
        if let gradient = style.backgroundGradient {
            let (start, end) = gradient.ends
            context.fill(path, with: .linearGradient(
                Gradient(stops: gradient.stops.map { .init(color: $0.color.color, location: $0.at) }),
                startPoint: CGPoint(x: frame.minX + start.x * frame.width, y: frame.minY + start.y * frame.height),
                endPoint: CGPoint(x: frame.minX + end.x * frame.width, y: frame.minY + end.y * frame.height)
            ))
        }
        if let overlay = style.backgroundOverlay { context.fill(path, with: .color(overlay.color)) }
    }

    fileprivate func drawOutline(_ context: GraphicsContext, _ frame: CGRect) {
        func stroke(_ corners: TesseraCorners, _ frame: CGRect, _ line: TesseraLine, _ color: TesseraColor) {
            context.stroke(
                corners.shape.inset(by: line.width / 2).path(in: frame), with: .color(color.color), style: line.stroke
            )
        }
        if let line = style.border { stroke(style.corners, frame, line, line.color) }
        if let line = style.textBorder, let current { stroke(style.corners, frame, line, current) }
        let edges: [(TesseraLine?, CGPoint, CGPoint)] = [
            (style.borderTop, CGPoint(x: frame.minX, y: frame.minY), CGPoint(x: frame.maxX, y: frame.minY)),
            (style.borderBottom, CGPoint(x: frame.minX, y: frame.maxY), CGPoint(x: frame.maxX, y: frame.maxY)),
            (style.borderStart, CGPoint(x: frame.minX, y: frame.minY), CGPoint(x: frame.minX, y: frame.maxY)),
            (style.borderEnd, CGPoint(x: frame.maxX, y: frame.minY), CGPoint(x: frame.maxX, y: frame.maxY)),
        ]
        if edges.contains(where: { $0.0 != nil }) {
            var inner = context
            inner.clip(to: style.corners.shape.path(in: frame))
            for case let (line?, start, end) in edges {
                // Half of it is cut off at the edge.
                let wide = StrokeStyle(lineWidth: line.width * 2, dash: line.stroke.dash)
                inner.stroke(Path { $0.move(to: start); $0.addLine(to: end) }, with: .color(line.color.color), style: wide)
            }
        }
        if let ring = style.ring {
            let out = style.isRingInset ? 0 : ring.width
            stroke(style.corners.grown(by: out), frame.insetBy(dx: -out, dy: -out), ring, ring.color)
        }
    }
}

extension Picture {
    fileprivate func draw(
        _ context: GraphicsContext, in frame: CGRect, _ fit: TesseraStyle.ImageFit, _ position: UnitPoint,
        _ current: TesseraColor?, isTemplate: Bool
    ) {
        guard size.width > 0, size.height > 0, frame.width > 0, frame.height > 0 else { return }
        let drawn = fit.frame(size, position, in: frame)
        var context = context
        context.clip(to: Path(frame))
        switch self {
        case .bitmap(let image):
            context.draw(Image(decorative: image, scale: 1).renderingMode(.original), in: drawn)
        case .drawing(let drawing):
            guard drawing.box.width > 0, drawing.box.height > 0 else { return }
            let turn = CGAffineTransform(translationX: drawn.minX, y: drawn.minY)
                .scaledBy(x: drawn.width / drawing.box.width, y: drawn.height / drawing.box.height)
                .translatedBy(x: -drawing.box.minX, y: -drawing.box.minY)
            for shape in drawing.shapes {
                func shading(_ own: Drawing.Ink) -> GraphicsContext.Shading {
                    if !isTemplate, case .color(let color) = own { return .color(color.withAlpha(shape.opacity).color) }
                    return .color(current?.withAlpha(shape.opacity).color ?? .primary.opacity(shape.opacity))
                }
                if let fill = shape.fill {
                    context.fill(shape.path.applying(turn), with: shading(fill), style: FillStyle(eoFill: shape.isEvenOdd))
                }
                if let line = shape.line {
                    context.fill(shape.path.strokedPath(shape.stroke).applying(turn), with: shading(line))
                }
            }
        }
    }
}
