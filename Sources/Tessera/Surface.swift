import SwiftUI

extension TesseraElement {
    /// Makes any SwiftUI view this element's box: its padding, its background and border, and its type.
    ///
    /// The view gets the size the element's style gives it, and stands in it by `align` and `justify`.
    public var surface: some ViewModifier { TesseraSurface(element: self) }

    var paint: Paint { Paint(style: style, paints: paints, current: textStyle.color, takesTouches: !ignoresTouches) }

    /// Whether anything is drawn for the element itself, in some state of it.
    var isPainted: Bool { !paints.isEmpty }

    private var paints: Paints {
        var paints = node.sheet?.paints ?? []
        if node.tag == "ts:box", node.flag("fill") { paints.insert(.behind) }
        if !inherited.restyles.isEmpty {
            paints.formUnion([.behind, .outline, .clip, .transform])
            // Without one of its own, it moves along with what is around it.
            if style.transition != nil { paints.insert(.transition) }
        }
        return paints
    }
}

struct TesseraSurface: ViewModifier {
    let element: TesseraElement

    func body(content: Content) -> some View {
        let content = content.modifier(Ambient(text: element.textStyle, host: element.node.host))
        if element.hasStyle {
            content
                .padding(element.style.arrangement.inset)
                .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: alignment)
                .modifier(element.paint)
        } else {
            content
        }
    }

    private var alignment: Alignment {
        let arrangement = element.style.arrangement
        let isRow = arrangement.direction == .row
        let along = arrangement.justify, across = arrangement.align
        let x = isRow ? along : across, y = isRow ? across : along
        return Alignment(
            horizontal: x == .center ? .center : x == .end ? .trailing : .leading,
            vertical: y == .center || (isRow && y != .start && y != .end) ? .center : y == .end ? .bottom : .top
        )
    }
}

/// What a style paints around its content: background, border, shadow, and how it is moved.
///
/// The content keeps its place in the view tree whatever the style's states make of it, so a field keeps its
/// focus and a scroll view its position.
struct Paint: ViewModifier {
    let style: TesseraStyle
    let paints: Paints
    /// The colour of the element's text.
    let current: TesseraColor?
    /// Whether what it paints keeps touches from what lies under it.
    var takesTouches = true
    @Environment(\.accessibilityReduceMotion) private var reducesMotion

    func body(content: Content) -> some View {
        content
            .modifier(Behind(isOn: paints.contains(.behind), style: style, current: current, takesTouches: takesTouches))
            .modifier(Clip(isOn: paints.contains(.clip), style: style))
            .modifier(Outline(isOn: paints.contains(.outline), style: style, current: current))
            .modifier(Transform(isOn: paints.contains(.transform), style: style))
            .modifier(Transition(isOn: paints.contains(.transition) && !reducesMotion, style: style))
    }

    private struct Behind: ViewModifier {
        let isOn: Bool
        let style: TesseraStyle
        let current: TesseraColor?
        let takesTouches: Bool

        func body(content: Content) -> some View {
            if isOn { content.background { Background(style: style, current: current).allowsHitTesting(takesTouches) } }
            else { content }
        }
    }

    private struct Clip: ViewModifier {
        let isOn: Bool
        let style: TesseraStyle

        func body(content: Content) -> some View {
            if isOn { content.clipShape(Window(corners: style.corners, isOpen: !clips)) } else { content }
        }

        /// A strip that scrolls sideways runs on to the edge of the screen, unless one sees where it ends.
        private var clips: Bool {
            switch style.overflow {
            case .visible: false
            case .scrollX: style.isBox
            default: true
            }
        }
    }

    private struct Outline: ViewModifier {
        let isOn: Bool
        let style: TesseraStyle
        let current: TesseraColor?

        func body(content: Content) -> some View {
            if isOn { content.overlay { Edges(style: style, current: current).allowsHitTesting(false) } }
            else { content }
        }
    }

    private struct Transform: ViewModifier {
        let isOn: Bool
        let style: TesseraStyle

        func body(content: Content) -> some View {
            if isOn {
                let (x, y) = (style.translateX, style.translateY)
                content
                    .opacity(style.opacity)
                    .scaleEffect(style.scale)
                    .rotationEffect(.degrees(style.rotation))
                    // Percentages are of the element itself.
                    .visualEffect { effect, geometry in
                        effect.offset(
                            x: x.resolved(in: geometry.size.width) ?? 0, y: y.resolved(in: geometry.size.height) ?? 0
                        )
                    }
            } else {
                content
            }
        }
    }

    private struct Transition: ViewModifier {
        let isOn: Bool
        let style: TesseraStyle

        func body(content: Content) -> some View {
            if isOn { content.animation(style.transition, value: style) } else { content }
        }
    }
}

extension TesseraStyle {
    /// Whether one sees where the element ends.
    var isBox: Bool {
        background != nil || backgroundGradient != nil || material != nil || border != nil || textBorder != nil
            || ring != nil || borderStart != nil || borderEnd != nil || !shadows.isEmpty
    }
}

/// Cuts content off at the element's edge, or lets all of it through.
private struct Window: Shape {
    let corners: TesseraCorners
    let isOpen: Bool

    func path(in rect: CGRect) -> Path {
        isOpen ? Path(rect.insetBy(dx: -10_000, dy: -10_000)) : corners.shape.path(in: rect)
    }
}

struct Background: View {
    let style: TesseraStyle
    let current: TesseraColor?
    @Environment(\.accessibilityReduceTransparency) private var reducesTransparency

    var body: some View {
        let shape = style.corners.shape
        let drops = style.shadows.filter { !$0.isInset }
        let casts = isOpaque && drops.count <= 2 && drops.allSatisfy { $0.spread == 0 }
        ZStack {
            if !casts, !drops.isEmpty { Shadows(layers: drops, corners: style.corners, isInset: false) }
            if let material = style.material {
                if reducesTransparency {
                    shape.fill(material.fallback.color)
                } else {
                    shape.fill(material.isClear ? .thinMaterial : .ultraThinMaterial)
                    if let tint = material.tint { shape.fill(tint.color) }
                }
            } else if let fill {
                shape.fill(casts ? cast(fill, drops) : AnyShapeStyle(fill))
            }
            if let gradient = style.backgroundGradient { shape.fill(Background.paint(gradient)) }
            if let overlay = style.backgroundOverlay { shape.fill(overlay.color) }
            let insets = style.shadows.filter(\.isInset)
            if !insets.isEmpty { Shadows(layers: insets, corners: style.corners, isInset: true) }
        }
    }

    private var fill: Color? {
        style.isFilledWithText ? current?.color ?? .primary : style.background?.color
    }

    private var isOpaque: Bool { style.material == nil && !style.isFilledWithText && style.background?.a == 1 }

    /// SwiftUI draws the shadow of a filled shape itself, which costs least.
    private func cast(_ color: Color, _ drops: [TesseraShadow]) -> AnyShapeStyle {
        func drop(_ index: Int) -> ShadowStyle {
            let shadow = drops[index]
            return .drop(color: shadow.color.color, radius: shadow.blur / 2, x: shadow.x, y: shadow.y)
        }
        return switch drops.count {
        case 0: AnyShapeStyle(color)
        case 1: AnyShapeStyle(color.shadow(drop(0)))
        default: AnyShapeStyle(color.shadow(drop(0)).shadow(drop(1)))
        }
    }

    private static func paint(_ gradient: TesseraStyle.Gradient) -> LinearGradient {
        let (start, end) = gradient.ends
        return LinearGradient(
            stops: gradient.stops.map { .init(color: $0.color.color, location: $0.at) },
            startPoint: start, endPoint: end
        )
    }
}

extension TesseraLine {
    var stroke: StrokeStyle { StrokeStyle(lineWidth: width, dash: isDashed ? [width * 3, width * 2] : []) }
}

extension TesseraStyle.Gradient {
    var ends: (UnitPoint, UnitPoint) {
        let angle = (angle - 90) * .pi / 180
        let (x, y) = (cos(angle) / 2, sin(angle) / 2)
        return (UnitPoint(x: 0.5 - x, y: 0.5 - y), UnitPoint(x: 0.5 + x, y: 0.5 + y))
    }
}

/// Everything drawn over the edge of an element.
private struct Edges: View {
    let style: TesseraStyle
    let current: TesseraColor?

    var body: some View {
        let shape = style.corners.shape
        ZStack {
            if let line = style.border { shape.strokeBorder(line.color.color, style: line.stroke) }
            if let line = style.textBorder {
                shape.strokeBorder(current?.color ?? .primary, style: line.stroke)
            }
            if hasEdges {
                ZStack {
                    edge(style.borderTop, .top)
                    edge(style.borderBottom, .bottom)
                    edge(style.borderStart, .leading)
                    edge(style.borderEnd, .trailing)
                }
                .clipShape(shape)
            }
            if let ring = style.ring {
                let out = style.isRingInset ? 0 : ring.width
                style.corners.grown(by: out).shape.strokeBorder(ring.color.color, lineWidth: ring.width).padding(-out)
            }
            if let ring = style.focusRing {
                let out = ring.offset + ring.line.width
                style.corners.grown(by: out).shape.strokeBorder(ring.line.color.color, lineWidth: ring.line.width)
                    .padding(-out)
            }
        }
    }

    private var hasEdges: Bool {
        style.borderTop != nil || style.borderBottom != nil || style.borderStart != nil || style.borderEnd != nil
    }

    @ViewBuilder private func edge(_ line: TesseraLine?, _ side: Edge) -> some View {
        if let line {
            let isLevel = side == .top || side == .bottom
            Line(isLevel: isLevel)
                .stroke(line.color.color, style: line.stroke)
                .frame(width: isLevel ? nil : line.width, height: isLevel ? line.width : nil)
                .frame(
                    maxWidth: .infinity, maxHeight: .infinity,
                    alignment: side == .top ? .top : side == .bottom ? .bottom : side == .leading ? .leading : .trailing
                )
        }
    }

    private struct Line: Shape {
        let isLevel: Bool

        func path(in rect: CGRect) -> Path {
            Path {
                $0.move(to: isLevel ? CGPoint(x: rect.minX, y: rect.midY) : CGPoint(x: rect.midX, y: rect.minY))
                $0.addLine(to: isLevel ? CGPoint(x: rect.maxX, y: rect.midY) : CGPoint(x: rect.midX, y: rect.maxY))
            }
        }
    }
}
