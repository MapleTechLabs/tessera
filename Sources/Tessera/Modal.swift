import SwiftUI

/// Presents every sheet of a part of the view, whether or not the row it stands in was ever made.
///
/// What a sheet inherits is worked out along the way down to it. The views in between may not exist: a long list
/// makes none for the rows far away. A sheet inside a registered view is left to that view, which alone knows
/// whether it shows its children.
struct Modals: View {
    /// The element whose sheets these are: the root, or a sheet with sheets of its own.
    let around: TesseraNode
    private let resolver = TesseraResolver()

    init(around: TesseraNode) { self.around = around }

    var body: some View {
        ForEach(around.host?.modals ?? []) { node in
            if let element = found(node) { Modal(element: element) }
        }
    }

    /// The sheet as it would be drawn in its place. Nil if it is not one of these, or in something hidden.
    private func found(_ node: TesseraNode) -> TesseraElement? {
        var path: [TesseraNode] = []
        var next = node.parent
        while let current = next, current !== around {
            if current.isModal || current.host?.renderer(for: current.tag) != nil { return nil }
            if current.isCovered { return nil }
            path.append(current)
            next = current.parent
        }
        guard next != nil else { return nil }
        // Around the root there is nothing yet. A sheet already hands on what its children inherit.
        var inherited = around.tag == "#root" ? resolver.element(around).passedDown : resolver.inherited
        for one in path.reversed() {
            let element = resolver.element(one, in: inherited)
            if element.style.isHidden == true { return nil }
            inherited = element.passedDown
        }
        return resolver.element(node, in: inherited)
    }
}

extension TesseraNode {
    var isModal: Bool { tag == "ts:box" && flag("modal") }
}

/// A sheet in the middle of a registered view.
struct ModalInPlace: View {
    let node: TesseraNode
    private let resolver = TesseraResolver()
    @Environment(\.presentsModals) private var presentsModals

    init(node: TesseraNode) { self.node = node }

    var body: some View {
        if presentsModals { Modal(element: resolver.element(node)).stylePlacement(.none) }
    }
}

extension EnvironmentValues {
    /// Whether sheets here are presented where they stand, and not by `Modals`.
    @Entry var presentsModals = false
}

/// A sheet the script opens and closes. Someone can only ask it to close.
struct Modal: View {
    let element: TesseraElement
    /// How often someone closed it. Reading it draws this again, which reopens a sheet the script keeps open.
    @State private var asked = 0
    /// What it said last: the script may take that away before the sheet is gone.
    @State private var said: [TesseraNode] = []

    var body: some View {
        let node = element.node
        let _ = node.host?.onDraw?(node.id)
        let isOpen = element.style.isHidden != true
        Color.clear.frame(width: 0, height: 0)
            .onChange(of: node.children.map(\.id), initial: true) { if !node.children.isEmpty { said = node.children } }
            .sheet(isPresented: Binding(get: { asked >= 0 && isOpen }, set: { if !$0 { ask(isOpen) } })) {
                Sheet(element: element, nodes: node.children.isEmpty ? said : node.children)
                    .interactiveDismissDisabled(node.flag("persistent"))
            }
    }

    private func ask(_ isOpen: Bool) {
        guard isOpen, !element.node.flag("persistent") else { return }
        element.node.emit("dismiss")
        asked += 1
    }
}

/// The inside of a sheet. It is as high as what it says, and scrolls once that is more than the screen has.
private struct Sheet: View {
    let element: TesseraElement
    let nodes: [TesseraNode]
    @State private var height: CGFloat = 280

    var body: some View {
        content
            .background { Modals(around: element.node).environment(\.tesseraInherited, element.passedDown) }
            .environment(\.colorScheme, element.colorScheme)
            .environment(\.presentsModals, false)
            .accessibilityLabelIfPresent(element.string("label"))
    }

    @ViewBuilder private var content: some View {
        #if os(iOS)
        ScrollView {
            Contents(element: element, nodes: nodes)
                .fixedSize(horizontal: false, vertical: true)
                .padding(.top, 12)
                .onGeometryChange(for: CGFloat.self, of: \.size.height) { height = $0 }
        }
        .scrollBounceBehavior(.basedOnSize)
        .presentationDetents([.height(height)])
        .presentationDragIndicator(element.node.flag("persistent") ? .hidden : .visible)
        .modifier(Background(color: element.style.background?.color))
        #else
        Contents(element: element, nodes: nodes)
            .frame(width: width)
            .background(element.style.background?.color ?? .clear)
        #endif
    }

    #if !os(iOS)
    /// A window is as wide as the style says, or as its content.
    private var width: CGFloat? {
        for case .points(let width)? in [element.style.placement.width, element.style.placement.maxWidth] { return width }
        return nil
    }
    #else
    private struct Background: ViewModifier {
        let color: Color?

        func body(content: Content) -> some View {
            if let color { content.presentationBackground(color) } else { content }
        }
    }
    #endif
}
