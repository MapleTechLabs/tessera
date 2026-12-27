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
            case "ts:image": PictureView(node: node)
            case "ts:input": InputView(node: node)
            case "ts:slot": Slot(node: node)
            case "ts:tabs": TabsView(node: node)
            case "ts:stack": StackView(node: node)
            case "ts:screen": ScreenView(node: node)
            case "ts:box" where node.isModal: ModalInPlace(node: node)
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

    /// Whether it does nothing but place the element. Most do, and each modifier less is a page that opens sooner.
    static func isPlain(_ element: TesseraElement) -> Bool {
        !element.isPainted && !element.node.mayHaveDepth && !tracksHover(element.node)
    }

    private static func tracksHover(_ node: TesseraNode) -> Bool {
        node.props["group"] != nil || node.sheet?.states.contains(.hover) == true
    }

    func body(content: Content) -> some View {
        let node = element.node
        content
            .modifier(element.paint)
            .modifier(HoverTracker(isOn: Standing.tracksHover(node), isHovered: $isHovered))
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
    @FocusState private var isFocusInside: Bool

    init(node: TesseraNode, renderer: @escaping TesseraHost.Renderer) { (self.node, self.renderer) = (node, renderer) }

    var body: some View {
        if node.host?.isBox(node.tag) == false {
            // Not a thing of its own: its children stand where it does.
            let element = resolver.element(node)
            if element.style.isHidden != true { renderer(element).environment(\.presentsModals, true) }
        } else {
            box
        }
    }

    @ViewBuilder private var box: some View {
        let _ = node.host?.onDraw?(node.id)
        let tracksHover = node.props["group"] != nil || node.sheet?.states.contains(.hover) == true
        let element = resolver.element(node, states: isHovered ? .hover : [])
        if element.style.isHidden != true {
            renderer(element)
                .onHover { if tracksHover { isHovered = $0 } }
                .focused($isFocusInside)
                .onChange(of: isFocusInside) { _, holds in node.setHoldsFocus(holds) }
                .environment(\.tesseraInherited, element.passedDown)
                .environment(\.presentsModals, true)
                // One with children leaves it to them, since each may turn touches on again.
                .allowsHitTesting(!element.ignoresTouches || !node.children.isEmpty)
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
    private let flattener = Flattener()
    @State private var isHovered = false

    init(node: TesseraNode) { self.node = node }

    var body: some View {
        let _ = node.host?.onDraw?(node.id)
        let element = resolver.element(node, states: isHovered ? .hover : [])
        if element.style.isHidden == true {
            EmptyView()
        } else if element.style.isContents {
            Nodes(nodes: node.shown)
                .environment(\.tesseraInherited, element.passedDown)
                .environment(\.colorScheme, element.colorScheme)
        } else if let flat = flattener.view(element) {
            flat.zIndex(element.style.depth).stylePlacement(element.style.placement)
        } else if isPlain(element) {
            Contents(element: element).stylePlacement(element.style.placement)
        } else {
            content(element).modifier(Spoken(node: node)).modifier(Standing(element: element, isHovered: $isHovered))
        }
    }

    private func isPlain(_ element: TesseraElement) -> Bool {
        Standing.isPlain(element) && ["label", "hint", "disclosure"].allSatisfy { node.string($0).isEmpty }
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
    @State private var isHovered = false
    @FocusState private var isFocused: Bool

    init(node: TesseraNode) { self.node = node }

    var body: some View {
        let _ = node.host?.onDraw?(node.id)
        // What has the focus inside of a pressable is not the pressable.
        let isFocused = isFocused && !node.children.contains(where: \.holdsFocus)
        let element = resolver.element(node, states: states(isFocused))
        if element.style.isHidden != true {
            button(element, states(isFocused))
                .disabled(element.isDisabled)
                .modifier(Named(node: node))
                .accessibilityAddTraits(element.isSelected ? .isSelected : [])
                .onHover { hovering in
                    isHovered = hovering
                    node.emit("hover", ["active": hovering])
                }
                .modifier(LongPress(isOn: node.events.contains("longPress")) {
                    play(node.longPressFeedback)
                    node.emit("longPress")
                })
                .focused($isFocused)
                .onChange(of: isFocused) { _, holds in node.setHoldsFocus(holds) }
                .allowsHitTesting(!element.ignoresTouches)
                .zIndex(element.style.depth)
                .stylePlacement(element.style.placement)
        }
    }

    private func states(_ isFocused: Bool) -> TesseraStates {
        var states: TesseraStates = isHovered ? .hover : []
        if isFocused { states.insert(.focus) }
        return states
    }

    @ViewBuilder private func button(_ element: TesseraElement, _ states: TesseraStates) -> some View {
        if element.hasStyle {
            // The style draws the children, since only it knows of the press.
            Button(action: press) { EmptyView() }
                .buttonStyle(PressableStyle(node: node, states: states))
                .focusEffectDisabled(element.style.focusEffectDisabled)
                #if os(iOS)
                .hoverEffect(isEnabled: element.style.hoverEffect)
                #endif
        } else {
            Button(action: press) { Contents(element: element.arrangedInline).fixedSize() }
        }
    }

    /// At once, and not when the script has answered.
    private func play(_ feedback: TesseraFeedback?) {
        if let feedback { node.host?.feedback?(feedback) }
    }

    private func press() {
        play(node.pressFeedback)
        if node.events.contains("press") { return node.emit("press") }
        let address = node.string("href")
        if address.isEmpty || node.host?.onLink?(address) == true { return }
        if let url = URL(string: address) { node.nearestOpenURL?(url) }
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
    let states: TesseraStates

    func makeBody(configuration: Configuration) -> some View {
        let _ = configuration.isPressed ? node.preparePress() : ()
        Face(node: node, states: states, isPressed: configuration.isPressed)
    }

    private struct Face: View {
        let node: TesseraNode
        let states: TesseraStates
        let isPressed: Bool
        private let resolver = TesseraResolver()

        init(node: TesseraNode, states: TesseraStates, isPressed: Bool) {
            (self.node, self.states, self.isPressed) = (node, states, isPressed)
        }

        var body: some View {
            let element = resolver.element(node, states: isPressed ? states.union(.press) : states).arrangedInline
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
