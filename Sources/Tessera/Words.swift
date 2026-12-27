import CoreText
import SwiftUI

/// The type of the words here, worked out from their style, the app's own faces and the size someone set.
@MainActor
struct Typeface {
    let text: TesseraTextStyle
    /// How much larger than usual the person wants to read.
    let scale: CGFloat
    let host: TesseraHost?

    #if os(macOS)
    private static let usual: CGFloat = 13
    #else
    private static let usual: CGFloat = 17
    #endif

    /// The size its style says, before that.
    private var base: CGFloat { text.size ?? Typeface.usual }
    var size: CGFloat { base * scale }

    var font: Font { Font(cut) }

    /// The font itself, which a drawing needs.
    var cut: CTFont {
        let key = Cut(
            base: base, size: size, weight: text.weight, font: text.font, isItalic: text.isItalic == true,
            isNumeric: text.isNumeric == true
        )
        if let known = host?.cuts[key] { return known }
        let cut = make()
        host?.cuts[key] = cut
        return cut
    }

    struct Cut: Hashable {
        let base: CGFloat
        let size: CGFloat
        let weight: Int?
        let font: String?
        let isItalic: Bool
        let isNumeric: Bool
    }

    private func make() -> CTFont {
        // The app is only told what tells one font from another here.
        var asked = TesseraTextStyle()
        (asked.size, asked.weight, asked.font) = (base, text.weight, text.font)
        (asked.isItalic, asked.isNumeric) = (text.isItalic == true, text.isNumeric == true)
        var font = host?.font?(asked, size) ?? Typeface.system(size, weight: text.weight ?? 400, isMono: text.font == "mono")
        if text.isItalic == true { font = CTFontCreateCopyWithSymbolicTraits(font, 0, nil, .traitItalic, .traitItalic) ?? font }
        guard text.isNumeric == true else { return font }
        let digits = CTFontDescriptorCreateCopyWithFeature(
            CTFontCopyFontDescriptor(font), kNumberSpacingType as CFNumber, kMonospacedNumbersSelector as CFNumber
        )
        return CTFontCreateCopyWithAttributes(font, 0, nil, digits)
    }

    private static func system(_ size: CGFloat, weight: Int, isMono: Bool) -> CTFont {
        let weight = SystemFont.Weight(css: weight)
        return isMono ? SystemFont.monospacedSystemFont(ofSize: size, weight: weight) : SystemFont.systemFont(ofSize: size, weight: weight)
    }

    var lineHeight: CGFloat? {
        switch text.lineHeight {
        case .points(let points): points * scale
        case .multiple(let multiple): multiple * size
        case nil: nil
        }
    }

    var tracking: CGFloat {
        switch text.tracking {
        case .points(let points): points * scale
        case .ems(let ems): ems * size
        case nil: 0
        }
    }

    func run(_ words: String, background: TesseraColor? = nil) -> AttributedString {
        var run = AttributedString(text.isUppercase == true ? words.localizedUppercase : words)
        run.swiftUI.font = font
        if tracking != 0 { run.swiftUI.tracking = tracking }
        if let color = text.color { run.swiftUI.foregroundColor = color.color }
        if let background { run.swiftUI.backgroundColor = background.color }
        if text.isStruck == true { run.swiftUI.strikethroughStyle = .single }
        return run
    }
}

#if os(macOS)
private typealias SystemFont = NSFont
#else
private typealias SystemFont = UIFont
#endif

extension SystemFont.Weight {
    /// The system weight nearest to a CSS one.
    fileprivate init(css weight: Int) {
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

/// Follows the text size someone set for the whole device.
@MainActor
struct TextScale: DynamicProperty {
    @ScaledMetric private var scale: CGFloat = 1
    var wrappedValue: CGFloat { scale }
}

/// Sets the type of an element for SwiftUI views inside of it, which know nothing of what elements inherit.
struct Ambient: ViewModifier {
    let text: TesseraTextStyle
    let host: TesseraHost?
    private let scale = TextScale()

    init(text: TesseraTextStyle, host: TesseraHost?) { (self.text, self.host) = (text, host) }

    func body(content: Content) -> some View {
        let face = Typeface(text: text, scale: scale.wrappedValue, host: host)
        content
            .transformEnvironment(\.font) { font in
                if text.size != nil || text.weight != nil || text.font != nil { font = face.font }
            }
            .modifier(Tint(color: text.color?.color))
            .multilineTextAlignment(text.alignment ?? .leading)
            .textCase(text.isUppercase == true ? .uppercase : nil)
    }

    private struct Tint: ViewModifier {
        let color: Color?

        func body(content: Content) -> some View {
            // The same view either way, so that a colour that comes with the focus does not cost the focus.
            content.foregroundStyle(color.map(AnyShapeStyle.init) ?? AnyShapeStyle(.foreground))
        }
    }
}

/// Draws words in the type a style describes, as the web would lay them out.
struct Words: View {
    let words: AttributedString
    let face: Typeface
    /// Whether what is under it gets the touches.
    let ignoresTouches: Bool
    var lineLimit: Int?

    var body: some View {
        let text = face.text
        let isOneLine = text.staysOnOneLine == true
        TextFrame(
            alignment: text.alignment ?? .leading, isRigid: isOneLine && lineLimit == nil,
            isBalanced: text.isBalanced == true
        ) {
            line(words).lineLimit(lineLimit ?? (isOneLine ? 1 : nil))
            if !isOneLine, let stacked { line(stacked).lineLimit(nil).hidden().accessibilityHidden(true) }
        }
        .allowsHitTesting(!ignoresTouches)
    }

    @ViewBuilder private func line(_ words: AttributedString) -> some View {
        if let color = face.text.bars {
            text(words).opacity(0).overlay { Bars(lineHeight: face.lineHeight ?? face.size * 1.2).fill(color.color) }
        } else {
            text(words)
        }
    }

    private func text(_ words: AttributedString) -> some View {
        Text(words)
            .font(face.font)
            .multilineTextAlignment(face.text.alignment ?? .leading)
            .modifier(LineHeight(height: face.lineHeight, size: face.size))
    }

    /// Each word on a line of its own, which is as wide as the widest of them. Text gets no narrower than that.
    /// Nil for a single word.
    private var stacked: AttributedString? {
        let gaps = words.characters.indices.filter { words.characters[$0].isWhitespace }
        guard !gaps.isEmpty else { return nil }
        var stacked = AttributedString()
        var start = words.startIndex
        for gap in gaps {
            stacked.append(words[start..<gap])
            stacked.append(AttributedString("\n"))
            start = words.characters.index(after: gap)
        }
        stacked.append(words[start...])
        return stacked
    }
}

/// A bar for each line of text, as long as the words and thinner than the line.
private struct Bars: Shape {
    let lineHeight: CGFloat

    func path(in rect: CGRect) -> Path {
        guard lineHeight > 0 else { return Path() }
        return Path { path in
            for line in 0..<max(Int((rect.height / lineHeight).rounded()), 1) {
                let bar = CGRect(
                    x: rect.minX, y: rect.minY + (CGFloat(line) + 0.18) * lineHeight, width: rect.width, height: lineHeight * 0.64
                )
                path.addRoundedRect(in: bar, cornerSize: CGSize(width: 4, height: 4), style: .continuous)
            }
        }
    }
}

private struct LineHeight: ViewModifier {
    let height: CGFloat?
    let size: CGFloat

    func body(content: Content) -> some View {
        if let height {
            #if compiler(>=6.2)
            if #available(iOS 26, macOS 26, *) {
                content.lineHeight(.exact(points: height))
            } else {
                spaced(content, height)
            }
            #else
            spaced(content, height)
            #endif
        } else {
            content
        }
    }

    /// Before there was a line height: the space a line of the system's font lacks, half of it above and below.
    private func spaced(_ content: Content, _ height: CGFloat) -> some View {
        let missing = height - size * 1.2
        return content.lineSpacing(max(missing, 0)).padding(.vertical, missing / 2)
    }
}

/// Gives text the width it is offered, and no less than its widest word.
private struct TextFrame: Layout {
    let alignment: TextAlignment
    /// Text that stays on one line, however long.
    let isRigid: Bool
    let isBalanced: Bool

    func sizeThatFits(proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) -> CGSize {
        guard let text = subviews.first else { return .zero }
        if isRigid {
            let size = text.sizeThatFits(.unspecified)
            guard let width = proposal.width, width > 0, width.isFinite else { return size }
            return CGSize(width: width, height: size.height)
        }
        guard let width = proposal.width, width.isFinite else { return text.sizeThatFits(.unspecified) }
        if width <= 0 {
            guard subviews.count > 1 else { return text.sizeThatFits(.unspecified) }
            let widest = subviews[1].sizeThatFits(.unspecified).width
            return CGSize(width: widest, height: text.sizeThatFits(ProposedViewSize(width: widest, height: nil)).height)
        }
        return CGSize(width: width, height: text.sizeThatFits(ProposedViewSize(width: width, height: nil)).height)
    }

    func placeSubviews(in bounds: CGRect, proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) {
        guard let text = subviews.first else { return }
        let room = ProposedViewSize(width: isRigid ? nil : fitting(text, bounds.width), height: nil)
        let x = switch alignment {
        case .leading: bounds.minX
        case .center: bounds.midX
        case .trailing: bounds.maxX
        }
        let anchor: UnitPoint = alignment == .center ? .top : alignment == .trailing ? .topTrailing : .topLeading
        text.place(at: CGPoint(x: x, y: bounds.minY), anchor: anchor, proposal: room)
        if subviews.count > 1 { subviews[1].place(at: bounds.origin, proposal: .zero) }
    }

    func explicitAlignment(
        of guide: VerticalAlignment, in bounds: CGRect, proposal: ProposedViewSize, subviews: Subviews, cache: inout ()
    ) -> CGFloat? {
        guard guide == .firstTextBaseline || guide == .lastTextBaseline, let text = subviews.first else { return nil }
        return bounds.minY + text.dimensions(in: ProposedViewSize(width: isRigid ? nil : bounds.width, height: nil))[guide]
    }

    /// Balanced text gets the least width at which it takes no more lines.
    private func fitting(_ text: LayoutSubview, _ width: CGFloat) -> CGFloat {
        guard isBalanced else { return width }
        func height(_ width: CGFloat) -> CGFloat {
            text.sizeThatFits(ProposedViewSize(width: width, height: nil)).height
        }
        let whole = height(width)
        var (narrow, wide) = (width / 2, width)
        for _ in 0..<7 {
            let middle = (narrow + wide) / 2
            if height(middle) > whole + 0.5 { narrow = middle } else { wide = middle }
        }
        return wide.rounded(.up)
    }
}

/// `ts:text`, with the texts inside of it.
struct TextView: View {
    let node: TesseraNode
    private let resolver = TesseraResolver()
    private let scale = TextScale()
    private let flattener = Flattener()
    @State private var isHovered = false

    init(node: TesseraNode) { self.node = node }

    var body: some View {
        let _ = node.host?.onDraw?(node.id)
        let element = resolver.element(node, states: isHovered ? .hover : [])
        if element.style.isHidden == true {
            EmptyView()
        } else if let flat = flattener.view(element) {
            flat.zIndex(element.style.depth).stylePlacement(element.style.placement)
        } else if Standing.isPlain(element), element.style.isSelectable != true, node.props["heading"] == nil {
            content(element).padding(element.style.arrangement.inset).stylePlacement(element.style.placement)
        } else {
            content(element)
                .padding(element.style.arrangement.inset)
                .modifier(Selection(isOn: element.style.isSelectable == true))
                .accessibilityAddTraits(node.props["heading"] == nil ? [] : .isHeader)
                .modifier(Standing(element: element, isHovered: $isHovered))
        }
    }

    @ViewBuilder private func content(_ element: TesseraElement) -> some View {
        var run = AttributedString()
        if gather(element, into: &run) {
            Words(
                words: run, face: face(element), ignoresTouches: element.ignoresTouches, lineLimit: element.style.lineLimit
            )
        } else {
            // Something that is no text stands between the words, which then flow around it one by one.
            var flow = TesseraArrangement(.row, align: .baseline)
            let _ = flow.wraps = true
            TesseraLayout(flow) { Flow(element: element, nodes: node.children) }
                .environment(\.tesseraInherited, element.passedDown)
        }
    }

    private func face(_ element: TesseraElement) -> Typeface {
        Typeface(text: element.textStyle, scale: scale.wrappedValue, host: node.host)
    }

    /// Whether there is nothing but text in it, which then is in `run`.
    private func gather(_ element: TesseraElement, into run: inout AttributedString, isInner: Bool = false) -> Bool {
        for child in element.node.children {
            switch child.tag {
            case "#text":
                run += face(element).run(child.text, background: isInner ? element.style.background : nil)
            case "ts:text" where child.host?.renderer(for: "ts:text") == nil:
                let inner = resolver.element(child, in: element.passedDown)
                if inner.style.isHidden != true, !gather(inner, into: &run, isInner: true) { return false }
            default: return false
            }
        }
        return true
    }

    private struct Selection: ViewModifier {
        let isOn: Bool

        func body(content: Content) -> some View {
            if isOn { content.textSelection(.enabled) } else { content }
        }
    }
}

/// Words and what stands between them.
private struct Flow: View {
    let element: TesseraElement
    let nodes: [TesseraNode]
    private let scale = TextScale()

    init(element: TesseraElement, nodes: [TesseraNode]) { (self.element, self.nodes) = (element, nodes) }

    var body: some View {
        let face = Typeface(text: element.textStyle, scale: scale.wrappedValue, host: element.node.host)
        ForEach(nodes) { node in
            if node.tag == "#text" {
                ForEach(Array(Flow.words(node.text).enumerated()), id: \.offset) { _, word in
                    Words(words: face.run(word), face: face, ignoresTouches: element.ignoresTouches)
                }
            } else {
                ElementView(node: node)
            }
        }
    }

    /// Each word with the space after it.
    private static func words(_ text: String) -> [String] {
        var words: [String] = []
        for character in text {
            if let last = words.last, character.isWhitespace || last.last?.isWhitespace != true {
                words[words.count - 1] = last + String(character)
            } else {
                words.append(String(character))
            }
        }
        return words
    }
}

/// `#text` that stands in a box.
struct BareText: View {
    let node: TesseraNode
    @Environment(\.tesseraInherited) private var inherited
    private let scale = TextScale()

    init(node: TesseraNode) { self.node = node }

    var body: some View {
        if !node.text.isEmpty {
            let face = Typeface(text: inherited.text, scale: scale.wrappedValue, host: node.host)
            Words(words: face.run(node.text), face: face, ignoresTouches: inherited.ignoresTouches)
        }
    }
}
