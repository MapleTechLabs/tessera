import SwiftUI

extension TesseraElement {
    /// Paints and sizes any SwiftUI view as this element's style says.
    public var surface: some ViewModifier { TesseraSurface(style: style, isOn: hasStyle) }
}

struct TesseraSurface: ViewModifier {
    let style: TesseraStyle
    let isOn: Bool

    func body(content: Content) -> some View {
        if isOn { content.modifier(StyledSurface(style: style)) } else { content }
    }
}

private struct StyledSurface: ViewModifier {
    let style: TesseraStyle
    @Environment(\.accessibilityReduceTransparency) private var reduceTransparency
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    @ViewBuilder private var backgroundFill: some View {
        let shape = style.corners.shape
        if let mat = style.material {
            if reduceTransparency {
                shape.fill(mat.fallback.color)
            } else {
                shape.fill(mat.isClear ? .thinMaterial : .ultraThinMaterial)
                    .overlay {
                        if let tint = mat.tint {
                            shape.fill(tint.color)
                        }
                    }
            }
        } else if let bg = style.background {
            shape.fill(bg.color)
        } else {
            Color.clear
        }
    }

    @ViewBuilder private var backgroundLayers: some View {
        let shape = style.corners.shape
        ZStack {
            backgroundFill
            if let grad = style.backgroundGradient {
                let rad = (grad.angle - 90) * .pi / 180
                let dx = cos(rad) * 0.5, dy = sin(rad) * 0.5
                shape.fill(
                    LinearGradient(
                        stops: grad.stops.map { .init(color: $0.color.color, location: $0.at) },
                        startPoint: UnitPoint(x: 0.5 - dx, y: 0.5 - dy),
                        endPoint: UnitPoint(x: 0.5 + dx, y: 0.5 + dy)
                    )
                )
            }
            if let overlay = style.backgroundOverlay {
                shape.fill(overlay.color)
            }
        }
        .allowsHitTesting(false)
    }

    private var frameAlignment: Alignment {
        let arrangement = style.arrangement
        let isRow = arrangement.direction == .row
        let along = arrangement.justify, across = arrangement.align
        let h = isRow ? along : across, v = isRow ? across : along
        return Alignment(
            horizontal: h == .center ? .center : h == .end ? .trailing : .leading,
            vertical: v == .center || (isRow && v != .start && v != .end) ? .center : v == .end ? .bottom : .top
        )
    }

    private func points(_ length: TesseraLength?) -> CGFloat? {
        if case .points(let points) = length { return points }
        return nil
    }

    private func fraction(_ length: TesseraLength?) -> CGFloat? {
        if case .fraction(let fraction) = length, fraction != 1 { return fraction }
        return nil
    }

    func body(content: Content) -> some View {
        let shape = style.corners.shape
        let place = style.placement
        let fillsWidth = place.width == .fraction(1) || place.maxWidth == .fraction(1) || place.grow > 0
        let fillsHeight = place.height == .fraction(1) || place.maxHeight == .fraction(1)
        content
            .modifier(TypographyModifier(style: style))
            .padding(style.arrangement.inset)
            .frame(
                minWidth: points(place.minWidth), maxWidth: fillsWidth ? .infinity : points(place.maxWidth),
                minHeight: points(place.minHeight), maxHeight: fillsHeight ? .infinity : points(place.maxHeight),
                alignment: frameAlignment
            )
            .frame(width: points(place.width), height: points(place.height), alignment: frameAlignment)
            .modifier(OptionalProportionalSize(widthPercent: fraction(place.width), heightPercent: fraction(place.height)))
            .modifier(OptionalAspectRatio(ratio: place.aspectRatio))
            .background(backgroundLayers)
            .modifier(OptionalClipShape(shouldClip: style.overflow == .clip || !style.corners.areSquare, shape: shape))
            .overlay {
                if let border = style.border {
                    shape.strokeBorder(
                        border.color.color, style: StrokeStyle(lineWidth: border.width, dash: border.isDashed ? [4, 3] : [])
                    )
                    .allowsHitTesting(false)
                }
            }
            .overlay(alignment: .top) { edge(style.borderTop, .horizontal) }
            .overlay(alignment: .bottom) { edge(style.borderBottom, .horizontal) }
            .overlay(alignment: .leading) { edge(style.borderStart, .vertical) }
            .overlay(alignment: .trailing) { edge(style.borderEnd, .vertical) }
            .overlay {
                if let ring = style.ring {
                    shape.strokeBorder(ring.color.color, lineWidth: ring.width).allowsHitTesting(false)
                }
            }
            .overlay {
                if let ring = style.focusRing {
                    shape.inset(by: -ring.offset).stroke(ring.line.color.color, lineWidth: ring.line.width)
                        .allowsHitTesting(false)
                }
            }
            .modifier(ShadowModifier(layers: style.shadows))
            .opacity(style.opacity)
            .scaleEffect(style.scale)
            .rotationEffect(.degrees(style.rotation))
            .offset(x: points(style.translateX) ?? 0, y: points(style.translateY) ?? 0)
            .modifier(OptionalZIndex(z: style.zIndex))
            .allowsHitTesting(style.ignoresTouches != true)
            .padding(place.margin)
            .animation(reduceMotion ? nil : style.transition, value: style)
    }

    @ViewBuilder private func edge(_ line: TesseraLine?, _ axis: Axis) -> some View {
        if let line {
            Rectangle().fill(line.color.color)
                .frame(width: axis == .vertical ? line.width : nil, height: axis == .horizontal ? line.width : nil)
                .allowsHitTesting(false)
        }
    }
}

private struct ProportionalSizeLayout: Layout {
    let widthPercent: CGFloat?
    let heightPercent: CGFloat?

    func sizeThatFits(proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) -> CGSize {
        let w = widthPercent.flatMap { pct in proposal.width.map { max(0, $0 * pct) } }
        let h = heightPercent.flatMap { pct in proposal.height.map { max(0, $0 * pct) } }
        let childProposal = ProposedViewSize(width: w ?? proposal.width, height: h ?? proposal.height)
        let measured = subviews.first?.sizeThatFits(childProposal) ?? .zero
        return CGSize(width: w ?? measured.width, height: h ?? measured.height)
    }

    func placeSubviews(in bounds: CGRect, proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) {
        let childProposal = ProposedViewSize(width: bounds.width, height: bounds.height)
        for subview in subviews {
            subview.place(at: CGPoint(x: bounds.minX, y: bounds.minY), anchor: .topLeading, proposal: childProposal)
        }
    }
}

private struct OptionalProportionalSize: ViewModifier {
    let widthPercent: CGFloat?
    let heightPercent: CGFloat?
    func body(content: Content) -> some View {
        if widthPercent != nil || heightPercent != nil {
            ProportionalSizeLayout(widthPercent: widthPercent, heightPercent: heightPercent) {
                content
            }
        } else {
            content
        }
    }
}

private struct OptionalClipShape: ViewModifier {
    let shouldClip: Bool
    let shape: UnevenRoundedRectangle
    func body(content: Content) -> some View {
        if shouldClip { content.clipShape(shape) } else { content }
    }
}

private struct OptionalAspectRatio: ViewModifier {
    let ratio: CGFloat?
    func body(content: Content) -> some View {
        if let ratio { content.aspectRatio(ratio, contentMode: .fit) } else { content }
    }
}

private struct OptionalZIndex: ViewModifier {
    let z: Double?
    func body(content: Content) -> some View {
        if let z { content.zIndex(z) } else { content }
    }
}

private struct TypographyModifier: ViewModifier {
    let style: TesseraStyle

    func body(content: Content) -> some View {
        let text = style.text
        content
            .modifier(OptionalForeground(color: text.color?.color))
            .modifier(OptionalFont(size: text.size, weight: text.weight.map(Font.Weight.init(css:)), mono: text.font.map { $0 == "mono" }))
            .modifier(OptionalItalic(italic: text.isItalic))
            .modifier(OptionalTextAlign(align: text.alignment))
            .modifier(OptionalLineSpacing(lineHeight: lineHeight(text), fontSize: text.size))
            .modifier(OptionalTracking(tracking: tracking(text)))
            .textCase(text.isUppercase == true ? .uppercase : nil)
            .modifier(OptionalLineLimit(limit: style.lineLimit))
            .modifier(OptionalDigits(isNumeric: text.isNumeric == true))
    }

    private func lineHeight(_ text: TesseraTextStyle) -> CGFloat? {
        switch text.lineHeight {
        case .points(let points): points
        case .multiple(let multiple): text.size.map { $0 * multiple }
        case nil: nil
        }
    }

    private func tracking(_ text: TesseraTextStyle) -> CGFloat? {
        switch text.tracking {
        case .points(let points): points
        case .ems(let ems): ems * (text.size ?? 14)
        case nil: nil
        }
    }
}

private struct OptionalDigits: ViewModifier {
    let isNumeric: Bool
    func body(content: Content) -> some View {
        if isNumeric { content.monospacedDigit() } else { content }
    }
}

extension Font.Weight {
    /// The system weight nearest to a CSS one.
    init(css weight: Int) {
        self = switch weight {
        case ..<150: .ultraLight
        case ..<250: .thin
        case ..<350: .light
        case ..<450: .regular
        case ..<550: .medium
        case ..<650: .semibold
        case ..<750: .bold
        case ..<850: .heavy
        default: .black
        }
    }
}

private struct OptionalItalic: ViewModifier {
    let italic: Bool?
    func body(content: Content) -> some View {
        if let italic { content.italic(italic) } else { content }
    }
}

private struct OptionalTextAlign: ViewModifier {
    let align: TextAlignment?
    func body(content: Content) -> some View {
        if let align { content.multilineTextAlignment(align) } else { content }
    }
}

private struct OptionalLineSpacing: ViewModifier {
    let lineHeight: CGFloat?
    let fontSize: CGFloat?
    func body(content: Content) -> some View {
        if let lh = lineHeight, let fs = fontSize, lh > fs {
            content.lineSpacing(lh - fs)
        } else {
            content
        }
    }
}

private struct OptionalTracking: ViewModifier {
    let tracking: CGFloat?
    func body(content: Content) -> some View {
        if let tracking { content.tracking(tracking) } else { content }
    }
}

private struct OptionalLineLimit: ViewModifier {
    let limit: Int?
    func body(content: Content) -> some View {
        if let limit { content.lineLimit(limit) } else { content }
    }
}

private struct OptionalForeground: ViewModifier {
    let color: Color?
    func body(content: Content) -> some View {
        if let color { content.foregroundStyle(color) } else { content }
    }
}

private struct OptionalFont: ViewModifier {
    let size: CGFloat?
    let weight: Font.Weight?
    let mono: Bool?
    func body(content: Content) -> some View {
        if let size {
            let base = content.font(.system(size: size, design: mono == true ? .monospaced : .default))
            if let weight { base.fontWeight(weight) } else { base }
        } else if let weight {
            let base = content.fontWeight(weight)
            if let mono { base.monospaced(mono) } else { base }
        } else if let mono {
            content.monospaced(mono)
        } else {
            content
        }
    }
}

private struct OptionalDropShadow: ViewModifier {
    let layer: TesseraShadow?
    func body(content: Content) -> some View {
        if let l = layer {
            content.shadow(color: l.color.color, radius: l.blur / 2, x: l.x, y: l.y)
        } else {
            content
        }
    }
}

private struct ShadowModifier: ViewModifier {
    let layers: [TesseraShadow]
    func body(content: Content) -> some View {
        let drops = layers.filter { !$0.isInset }
        content
            .modifier(OptionalDropShadow(layer: drops.count > 0 ? drops[0] : nil))
            .modifier(OptionalDropShadow(layer: drops.count > 1 ? drops[1] : nil))
            .modifier(OptionalDropShadow(layer: drops.count > 2 ? drops[2] : nil))
    }
}

/// Resolves a pressable's style with its press, without going through the script.
struct TesseraButtonStyle: ButtonStyle {
    let node: TesseraNode
    let isHovered: Bool

    func makeBody(configuration: Configuration) -> some View {
        Face(node: node, isHovered: isHovered, configuration: configuration)
    }

    private struct Face: View {
        let node: TesseraNode
        let isHovered: Bool
        let configuration: Configuration
        private let resolver = TesseraResolver()

        init(node: TesseraNode, isHovered: Bool, configuration: Configuration) {
            (self.node, self.isHovered, self.configuration) = (node, isHovered, configuration)
        }

        var body: some View {
            var states: TesseraStates = isHovered ? .hover : []
            if configuration.isPressed { states.insert(.press) }
            let element = resolver.element(node, states: states)
            return configuration.label
                .environment(\.tesseraInherited, element.passedDown)
                .modifier(element.surface)
        }
    }
}
