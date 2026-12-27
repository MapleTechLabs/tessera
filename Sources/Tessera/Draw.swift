import SwiftUI

/// Draws one element: by the view registered for its tag, or as Tessera does.
struct ElementView: View {
    let node: TesseraNode

    var body: some View {
        if let renderer = node.host?.renderer(for: node.tag) {
            RegisteredView(node: node, renderer: renderer)
        } else {
            switch node.tag {
            case "#text": BareText(node: node)
            case "ts:text": TextView(node: node)
            case "ts:pressable": PressableView(node: node)
            case "ts:image": Picture(node: node)
            case "ts:input": InputView(node: node)
            case "ts:slot": Slot(node: node)
            case "ts:box" where node.flag("modal"): Modal(node: node)
            default:
                let _ = node.tag == "#root" || node.tag == "ts:box" ? () : Undrawn.report(tag: node.tag)
                BoxView(node: node)
            }
        }
    }
}

/// What every element that stands in the page has in common.
struct Standing: ViewModifier {
    let element: TesseraElement
    @Binding var isHovered: Bool

    func body(content: Content) -> some View {
        let node = element.node
        content
            .modifier(element.paint)
            .modifier(HoverTracker(
                isOn: node.props["group"] != nil || node.sheet?.states.contains(.hover) == true, isHovered: $isHovered
            ))
            .allowsHitTesting(element.style.ignoresTouches != true)
            .zIndex(element.style.depth)
            .stylePlacement(element.style.placement)
    }

    private struct HoverTracker: ViewModifier {
        let isOn: Bool
        @Binding var isHovered: Bool

        func body(content: Content) -> some View {
            if isOn { content.onHover { isHovered = $0 } } else { content }
        }
    }
}

private struct RegisteredView: View {
    let node: TesseraNode
    let renderer: TesseraHost.Renderer
    private let resolver = TesseraResolver()
    @State private var isHovered = false

    init(node: TesseraNode, renderer: @escaping TesseraHost.Renderer) { (self.node, self.renderer) = (node, renderer) }

    var body: some View {
        let _ = node.host?.onDraw?(node.id)
        let tracksHover = node.props["group"] != nil || node.sheet?.states.contains(.hover) == true
        let element = resolver.element(node, states: isHovered ? .hover : [])
        if element.style.isHidden != true {
            renderer(element)
                .onHover { if tracksHover { isHovered = $0 } }
                .environment(\.tesseraInherited, element.passedDown)
                .environment(\.colorScheme, element.colorScheme)
                .modifier(Depth(value: node.mayHaveDepth ? element.style.depth : nil))
                .stylePlacement(element.style.placement)
        }
    }

    /// Leaves the view's own `zIndex` alone where the style can say nothing of it.
    private struct Depth: ViewModifier {
        let value: Double?

        func body(content: Content) -> some View {
            if let value { content.zIndex(value) } else { content }
        }
    }
}

/// A slot of an element that has no view of its own: its children, where it stands.
private struct Slot: View {
    let node: TesseraNode
    var body: some View { Nodes(nodes: node.children) }
}

/// A box with its children, and every element that nothing else is known of.
struct BoxView: View {
    let node: TesseraNode
    private let resolver = TesseraResolver()
    @State private var isHovered = false

    init(node: TesseraNode) { self.node = node }

    var body: some View {
        let _ = node.host?.onDraw?(node.id)
        let element = resolver.element(node, states: isHovered ? .hover : [])
        if element.style.isHidden == true {
            EmptyView()
        } else if element.style.isContents {
            Nodes(nodes: node.children)
                .environment(\.tesseraInherited, element.passedDown)
                .environment(\.colorScheme, element.colorScheme)
        } else {
            content(element).modifier(Spoken(node: node)).modifier(Standing(element: element, isHovered: $isHovered))
        }
    }

    @ViewBuilder private func content(_ element: TesseraElement) -> some View {
        if node.string("disclosure").isEmpty {
            Contents(element: element)
        } else {
            DisclosureGroup(node.string("disclosure")) { Contents(element: element) }
                .modifier(Ambient(text: element.textStyle, host: node.host))
        }
    }
}

/// What VoiceOver says of a box that is a thing of its own and not only a place for others.
private struct Spoken: ViewModifier {
    let node: TesseraNode

    func body(content: Content) -> some View {
        let (label, hint) = (node.string("label"), node.string("hint"))
        if label.isEmpty, hint.isEmpty {
            content
        } else {
            content.accessibilityElement(children: .contain)
                .accessibilityLabelIfPresent(label).accessibilityHint(Text(verbatim: hint))
        }
    }
}

/// Anything that can be pressed: a button, a link, or a card that is one.
private struct PressableView: View {
    let node: TesseraNode
    private let resolver = TesseraResolver()
    @Environment(\.openURL) private var openURL
    @State private var isHovered = false

    init(node: TesseraNode) { self.node = node }

    var body: some View {
        let _ = node.host?.onDraw?(node.id)
        let element = resolver.element(node, states: isHovered ? .hover : [])
        if element.style.isHidden != true {
            button(element)
                .disabled(element.isDisabled)
                .modifier(Named(node: node))
                .accessibilityAddTraits(element.isSelected ? .isSelected : [])
                .onHover { hovering in
                    isHovered = hovering
                    node.emit("hover", ["active": hovering])
                }
                .modifier(LongPress(isOn: node.events.contains("longPress")) { node.emit("longPress") })
                .allowsHitTesting(element.style.ignoresTouches != true)
                .zIndex(element.style.depth)
                .stylePlacement(element.style.placement)
        }
    }

    @ViewBuilder private func button(_ element: TesseraElement) -> some View {
        if element.hasStyle {
            // The style draws the children, since only it knows of the press.
            Button(action: press) { EmptyView() }
                .buttonStyle(PressableStyle(node: node, isHovered: isHovered))
                .focusEffectDisabled(element.style.focusEffectDisabled)
                #if os(iOS)
                .hoverEffect(isEnabled: element.style.hoverEffect)
                #endif
        } else {
            Button(action: press) { Contents(element: element.arrangedInline).fixedSize() }
        }
    }

    private func press() {
        if node.events.contains("press") { node.emit("press") }
        else if let url = URL(string: node.string("href")) { openURL(url) }
    }
}

extension TesseraElement {
    /// A pressable that names no layout holds its children as a line of text would.
    fileprivate var arrangedInline: TesseraElement {
        var element = self
        guard !style.hasLayout else { return element }
        element.style.arrangement.justify = .center
        if node.children.count > 1, node.children.allSatisfy({ ["ts:text", "ts:image", "#text"].contains($0.tag) }) {
            element.style.arrangement.direction = .row
            element.style.arrangement.align = .center
            element.style.arrangement.wraps = true
        }
        return element
    }
}

/// Draws a pressable with its press, without going through the script.
private struct PressableStyle: ButtonStyle {
    let node: TesseraNode
    let isHovered: Bool

    func makeBody(configuration: Configuration) -> some View {
        Face(node: node, isHovered: isHovered, isPressed: configuration.isPressed)
    }

    private struct Face: View {
        let node: TesseraNode
        let isHovered: Bool
        let isPressed: Bool
        private let resolver = TesseraResolver()

        init(node: TesseraNode, isHovered: Bool, isPressed: Bool) {
            (self.node, self.isHovered, self.isPressed) = (node, isHovered, isPressed)
        }

        var body: some View {
            var states: TesseraStates = isHovered ? .hover : []
            let _ = isPressed ? states.formUnion(.press) : ()
            let element = resolver.element(node, states: states).arrangedInline
            Contents(element: element).modifier(element.paint).contentShape(.rect)
        }
    }
}

/// What VoiceOver says of a pressable.
private struct Named: ViewModifier {
    let node: TesseraNode

    func body(content: Content) -> some View {
        content
            .accessibilityLabelIfPresent(node.string("label"))
            .modifier(Opened(node: node))
    }

    private struct Opened: ViewModifier {
        let node: TesseraNode

        func body(content: Content) -> some View {
            if node.flag("mixed") {
                content.accessibilityValue("Mixed")
            } else if let open = node.props["expanded"]?.boolValue {
                content.accessibilityValue(open ? Text("Expanded") : Text("Collapsed"))
            } else {
                content
            }
        }
    }
}

private struct LongPress: ViewModifier {
    let isOn: Bool
    let perform: () -> Void

    func body(content: Content) -> some View {
        if isOn { content.simultaneousGesture(LongPressGesture().onEnded { _ in perform() }) } else { content }
    }
}

extension View {
    @ViewBuilder func accessibilityLabelIfPresent(_ label: String) -> some View {
        if label.isEmpty { self } else { accessibilityLabel(Text(verbatim: label)) }
    }
}

/// A sheet the script opens and closes. Someone can only ask it to close.
private struct Modal: View {
    let node: TesseraNode
    private let resolver = TesseraResolver()
    /// How often someone closed it. Reading it draws this again, which reopens a sheet the script keeps open.
    @State private var asked = 0

    init(node: TesseraNode) { self.node = node }

    var body: some View {
        let _ = node.host?.onDraw?(node.id)
        let element = resolver.element(node)
        let isOpen = element.style.isHidden != true
        Color.clear
            .sheet(isPresented: Binding(get: { asked >= 0 && isOpen }, set: { if !$0 { ask(isOpen) } })) {
                Contents(element: element).modifier(element.paint).interactiveDismissDisabled(node.flag("persistent"))
            }
            .stylePlacement(.none)
    }

    private func ask(_ isOpen: Bool) {
        guard isOpen, !node.flag("persistent") else { return }
        node.emit("dismiss")
        asked += 1
    }
}

private struct Picture: View {
    let node: TesseraNode
    private let resolver = TesseraResolver()
    @State private var isHovered = false

    init(node: TesseraNode) { self.node = node }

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
        let _ = node.host?.onDraw?(node.id)
        let element = resolver.element(node, states: isHovered ? .hover : [])
        if element.style.isHidden != true {
            Group {
                if let inline {
                    picture(inline)
                } else {
                    AsyncImage(url: URL(string: node.string("src"))) { picture($0) } placeholder: { Color.clear }
                }
            }
            .foregroundStyle(element.textStyle.color?.color ?? .primary)
            .accessibilityLabel(Text(verbatim: node.string("alt")))
            .accessibilityHidden(node.string("alt").isEmpty)
            .modifier(Standing(element: element, isHovered: $isHovered))
        }
    }
}
