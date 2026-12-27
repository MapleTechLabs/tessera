import SwiftUI

/// Draws one element: by the view registered for its tag, or as Tessera does.
struct ElementView: View {
    let node: TesseraNode
    private let resolver = TesseraResolver()
    @Environment(\.openURL) private var openURL
    @State private var isHovered = false

    var body: some View {
        let _ = node.host?.onDraw?(node.id)
        let element = resolver.element(node, states: isHovered ? .hover : [])
        let renderer = node.host?.renderer(for: node.tag)
        let tracksHover = (renderer != nil || node.tag != "ts:pressable")
            && (node.props["group"] != nil || node.sheet?.states.contains(.hover) == true)
        content(element, renderer)
            .modifier(OptionalHoverTracker(active: tracksHover, isHovered: $isHovered))
            .environment(\.tesseraInherited, element.passedDown)
            .environment(\.colorScheme, element.colorScheme)
    }

    private var children: some View { TesseraChildren(node.children) }

    @ViewBuilder private func content(_ element: TesseraElement, _ renderer: TesseraHost.Renderer?) -> some View {
        if element.style.isHidden == true && (renderer != nil || node.tag != "ts:box") {
            EmptyView()
        } else if let renderer {
            renderer(element)
        } else {
            switch node.tag {
            case "#root", "ts:box": Box(element: element)
            case "ts:text":
                Group {
                    if node.children.allSatisfy({ $0.tag == "#text" }) { Text(verbatim: node.words) }
                    else { HStack(spacing: 0) { children } }
                }
                .modifier(LegacyTextModifier(node: node, hasStyle: element.hasStyle))
                .accessibilityAddTraits(node.props["heading"] == nil ? [] : .isHeader)
                .modifier(element.surface)
            case "#text":
                if !node.text.isEmpty { Text(verbatim: node.text) }
            case "ts:pressable": pressable(element)
            case "ts:image": Picture(node: node).modifier(element.surface)
            case "ts:input": Input(node: node, onFiles: node.host?.onFiles).modifier(element.surface)
            default: children.modifier(element.surface)
            }
        }
    }

    @ViewBuilder private func pressable(_ element: TesseraElement) -> some View {
        let arrangement = element.style.arrangement
        let button = Button {
            if node.events.contains("press") { node.emit("press") }
            else if let url = URL(string: node.string("href")) { openURL(url) }
        } label: {
            if arrangement.direction == .row { HStack(spacing: arrangement.columnGap) { children } }
            else { VStack(spacing: arrangement.rowGap) { children } }
        }
        .disabled(element.isDisabled)
        .accessibilityLabelIfPresent(node.string("label"))
        .accessibilityAddTraits(element.isSelected ? .isSelected : [])
        .modifier(PressableValue(node: node))
        .onHover { hovering in
            isHovered = hovering
            node.emit("hover", ["active": hovering])
        }
        .longPressIfPresent(node.events.contains("longPress")) { node.emit("longPress") }
        if element.hasStyle {
            button.buttonStyle(TesseraButtonStyle(node: node, isHovered: isHovered))
        } else {
            button
        }
    }
}

extension View {
    @ViewBuilder func accessibilityLabelIfPresent(_ label: String) -> some View {
        if label.isEmpty { self }
        else { accessibilityLabel(Text(verbatim: label)) }
    }

    @ViewBuilder fileprivate func longPressIfPresent(_ enabled: Bool, perform: @escaping () -> Void) -> some View {
        if enabled { simultaneousGesture(LongPressGesture().onEnded { _ in perform() }) }
        else { self }
    }
}

private struct PressableValue: ViewModifier {
    let node: TesseraNode
    func body(content: Content) -> some View {
        if node.flag("mixed") { content.accessibilityValue("Mixed") }
        else if let open = node.props["expanded"]?.boolValue {
            content.accessibilityValue(open ? Text("Expanded") : Text("Collapsed"))
        } else { content }
    }
}

private struct OptionalHoverTracker: ViewModifier {
    let active: Bool
    @Binding var isHovered: Bool
    func body(content: Content) -> some View {
        if active { content.onHover { isHovered = $0 } } else { content }
    }
}

private struct LegacyTextModifier: ViewModifier {
    let node: TesseraNode
    let hasStyle: Bool
    func body(content: Content) -> some View {
        content
            .modifier(OptionalTextFont(size: node.length("size"), fallbackBody: !hasStyle))
            .modifier(OptionalTextMono(enabled: node.flag("mono")))
            .modifier(OptionalTextBold(enabled: node.flag("strong")))
            .modifier(OptionalTextItalic(enabled: node.flag("italic")))
            .modifier(OptionalTextStrike(enabled: node.flag("strike")))
            .modifier(OptionalTextTruncate(enabled: node.flag("truncate")))
    }
}

private struct OptionalTextFont: ViewModifier {
    let size: CGFloat?
    let fallbackBody: Bool
    func body(content: Content) -> some View {
        if let size { content.font(.system(size: size)) }
        else if fallbackBody { content.font(.body) }
        else { content }
    }
}

private struct OptionalTextMono: ViewModifier {
    let enabled: Bool
    func body(content: Content) -> some View {
        if enabled { content.monospaced(true) } else { content }
    }
}

private struct OptionalTextBold: ViewModifier {
    let enabled: Bool
    func body(content: Content) -> some View {
        if enabled { content.bold(true) } else { content }
    }
}

private struct OptionalTextItalic: ViewModifier {
    let enabled: Bool
    func body(content: Content) -> some View {
        if enabled { content.italic(true) } else { content }
    }
}

private struct OptionalTextStrike: ViewModifier {
    let enabled: Bool
    func body(content: Content) -> some View {
        if enabled { content.strikethrough(true) } else { content }
    }
}

private struct OptionalTextTruncate: ViewModifier {
    let enabled: Bool
    func body(content: Content) -> some View {
        if enabled { content.lineLimit(1) } else { content }
    }
}

private struct Box: View {
    let element: TesseraElement
    private var node: TesseraNode { element.node }
    private var style: TesseraStyle { element.style }

    private var visibleChildren: [TesseraNode] {
        node.children.filter { $0.tag != "#text" || !$0.text.isEmpty }
    }

    @ViewBuilder private var spread: some View {
        ForEach(Array(visibleChildren.enumerated()), id: \.element.id) { index, child in
            if index > 0 { Spacer(minLength: 0) }
            ElementView(node: child)
        }
    }

    @ViewBuilder private var justified: some View {
        let justify = style.arrangement.justify
        if justify == .between { spread }
        else {
            if justify == .end || justify == .center { Spacer(minLength: 0) }
            TesseraChildren(node.children)
            if justify == .center { Spacer(minLength: 0) }
        }
    }

    @ViewBuilder private var layout: some View {
        let isRow = style.arrangement.direction == .row
            || (!style.hasLayout && node.string("axis") == "horizontal")
        let gap = node.length("gap") ?? 0
        let columnGap = max(style.arrangement.columnGap, gap)
        let rowGap = max(style.arrangement.rowGap, gap)
        let align = node.props["align"]?.stringValue.flatMap(TesseraAlignment.init) ?? style.arrangement.align
        if let columns = node.length("columns") {
            LazyVGrid(columns: Array(repeating: GridItem(.flexible(), spacing: columnGap),
                                     count: max(1, Int(min(columns, 1024)))), spacing: rowGap) {
                TesseraChildren(node.children)
            }
        } else if isRow {
            HStack(alignment: align == .start ? .top : align == .end ? .bottom : .center, spacing: columnGap) { justified }
        } else {
            VStack(alignment: align == .end ? .trailing : align == .center ? .center : .leading, spacing: rowGap) { justified }
        }
    }

    @ViewBuilder private var panel: some View {
        let scroll = node.string("scroll")
        if !node.string("disclosure").isEmpty {
            DisclosureGroup(node.string("disclosure")) { layout }
        } else if scroll == "vertical" {
            ScrollView {
                LazyVStack(spacing: 0) {
                    Color.clear.frame(height: 1).onAppear { node.emit("reachStart") }
                    layout
                    Color.clear.frame(height: 1).onAppear { node.emit("reachEnd") }
                }
            }
        } else if scroll == "horizontal" {
            ScrollView(.horizontal) { layout }
        } else if node.flag("grow") && node.children.isEmpty {
            Spacer(minLength: 0)
        } else { layout }
    }

    private var styled: some View {
        panel.padding(node.length("padding") ?? 0)
            .frame(width: node.length("width"), height: node.length("height"))
            .frame(maxWidth: node.flag("grow") ? .infinity : nil, alignment: .leading)
            .background(node.flag("fill") ? Color.accentColor : .clear)
            .modifier(element.surface)
            .accessibilityLabelIfPresent(node.string("label"))
            .accessibilityHint(Text(verbatim: node.string("hint")))
    }

    var body: some View {
        let isHidden = style.isHidden ?? node.flag("hidden")
        if node.flag("modal") {
            Modal(node: node, isOpen: !isHidden) { styled }
        } else if !isHidden { styled }
    }
}

/// A sheet the script opens and closes. Someone can only ask it to close.
private struct Modal<Content: View>: View {
    let node: TesseraNode
    let isOpen: Bool
    @ViewBuilder let content: Content
    /// How often someone closed it. Reading it draws this again, which reopens a sheet the script keeps open.
    @State private var asked = 0

    var body: some View {
        Color.clear.frame(width: 0, height: 0)
            .sheet(isPresented: Binding(get: { asked >= 0 && isOpen }, set: { if !$0 { ask() } })) {
                content.interactiveDismissDisabled(node.flag("persistent"))
            }
    }

    private func ask() {
        guard isOpen, !node.flag("persistent") else { return }
        node.emit("dismiss")
        asked += 1
    }
}

private struct Picture: View {
    let node: TesseraNode

    private var inline: Image? {
        let src = node.string("src")
        let prefix = "data:image/png;base64,"
        guard src.hasPrefix(prefix), let data = Data(base64Encoded: String(src.dropFirst(prefix.count)))
        else { return nil }
        #if os(macOS)
        return NSImage(data: data).map { Image(nsImage: $0) }
        #else
        return UIImage(data: data).map { Image(uiImage: $0) }
        #endif
    }

    private func picture(_ image: Image) -> some View {
        image.renderingMode(node.flag("template") ? .template : .original).resizable().scaledToFit()
    }

    var body: some View {
        Group {
            if let inline { picture(inline) }
            else {
                AsyncImage(url: URL(string: node.string("src"))) { image in
                    picture(image)
                } placeholder: { Color.clear }
            }
        }
        .frame(width: node.length("width"), height: node.length("height"))
        .accessibilityLabel(Text(verbatim: node.string("alt")))
        .accessibilityHidden(node.string("alt").isEmpty)
    }
}
