import SwiftUI

extension TesseraNode {
    /// Whether this fills the window by itself, under its bars and all.
    var isNavigation: Bool { ["ts:tabs", "ts:stack"].contains(tag) && host?.renderer(for: tag) == nil }

    /// What stands in the element itself, and not in a slot.
    fileprivate var content: [TesseraNode] { children.filter { $0.tag != "ts:slot" } }

    fileprivate func slot(_ name: String) -> [TesseraNode] {
        children.filter { $0.tag == "ts:slot" && $0.string("name") == name }.flatMap(\.children)
    }

    /// Someone chose a tab of this bar. The one that is open is told too, as the script goes back to its first page, but
    /// is not felt: nothing else was chosen.
    func choose(tab: String) {
        if tab != string("active") { host?.feedback?(.selection) }
        emit("select", ["tab": tab])
    }

    /// Whether this page or tab is behind another one, where its sheets wait.
    var isCovered: Bool {
        guard let parent else { return false }
        switch (parent.tag, tag) {
        case ("ts:tabs", "ts:stack"): return parent.string("active") != string("name")
        case ("ts:stack", "ts:screen"): return parent.children.last !== self
        default: return false
        }
    }
}

/// `ts:tabs`: the system's tab bar, over the pages of each tab that was opened.
struct TabsView: View {
    let node: TesseraNode
    private let resolver = TesseraResolver()
    /// Counts the icons that had to be loaded, which draws the bar again.
    @State private var loaded = 0

    init(node: TesseraNode) { self.node = node }

    var body: some View {
        let _ = node.host?.onDraw?(node.id)
        let element = resolver.element(node)
        let items = node.props["items"]?.arrayValue ?? []
        let addresses = items.filter { $0["symbol"]?.stringValue == nil }
            .flatMap { [$0["icon"], $0["selectedIcon"]].compactMap { $0?.stringValue } }
        TabView(selection: selection) {
            ForEach(items, id: \.["name"]) { item in
                let name = item["name"]?.stringValue ?? ""
                Tab(value: name) {
                    if let stack = node.children.first(where: { $0.tag == "ts:stack" && $0.string("name") == name }) {
                        StackView(node: stack)
                    } else {
                        (element.style.background?.color ?? .clear).ignoresSafeArea()
                    }
                } label: {
                    Label { Text(verbatim: item["label"]?.stringValue ?? "") } icon: { icon(item, isActive: name == active) }
                }
                .badge(item["badge"]?.stringValue.map { Text(verbatim: $0) })
            }
        }
        .environment(\.tesseraInherited, element.passedDown)
        .tint(element.style.caretColor?.color)
        .overlay(alignment: .top) {
            let overlay = node.slot("overlay")
            if !overlay.isEmpty {
                TesseraLayout(TesseraArrangement()) { Nodes(nodes: overlay) }
                    .environment(\.tesseraInherited, element.passedDown)
            }
        }
        .preferredColorScheme(["light": .light, "dark": .dark][node.string("scheme")])
        .task(id: Icons(addresses: addresses, loaded: loaded)) {
            for address in addresses where Pictures.ready(address) == nil {
                if await Pictures.shared.picture(address) != nil { return loaded += 1 }
            }
        }
    }

    private struct Icons: Equatable {
        let addresses: [String]
        let loaded: Int
    }

    private var active: String { node.string("active") }

    private var selection: Binding<String> {
        Binding { active } set: { node.choose(tab: $0) }
    }

    private func icon(_ item: Value, isActive: Bool) -> Image? {
        if let symbol = item["symbol"]?.stringValue { return Image(systemName: symbol) }
        let address = (isActive ? item["selectedIcon"] : nil) ?? item["icon"]
        return address?.stringValue.flatMap(TabIcon.image)
    }
}

/// Pictures as tab bars take them.
@MainActor
enum TabIcon {
    private static var made: [String: Image] = [:]

    static func image(_ address: String) -> Image? {
        if let known = made[address] { return known }
        guard let picture = drawn(address) else { return nil }
        let image = Image(decorative: picture, scale: 3).renderingMode(.template)
        made[address] = image
        return image
    }

    /// Only how much of a pixel it covers matters. A renderer of SwiftUI takes many times as long as the paths do.
    static func drawn(_ address: String) -> CGImage? {
        let side = 24.0, scale = 3.0
        guard let picture = Pictures.ready(address), picture.size.width > 0, picture.size.height > 0,
              let space = CGColorSpace(name: CGColorSpace.sRGB),
              let context = CGContext(
                data: nil, width: Int(side * scale), height: Int(side * scale), bitsPerComponent: 8, bytesPerRow: 0,
                space: space, bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue
              )
        else { return nil }
        context.scaleBy(x: scale, y: scale)
        let frame = TesseraStyle.ImageFit.contain.frame(picture.size, .center, in: CGRect(x: 0, y: 0, width: side, height: side))
        switch picture {
        case .bitmap(let image): context.draw(image, in: frame)
        case .drawing(let drawing):
            guard drawing.box.width > 0, drawing.box.height > 0 else { return nil }
            context.translateBy(x: frame.minX, y: side - frame.minY)
            context.scaleBy(x: frame.width / drawing.box.width, y: -frame.height / drawing.box.height)
            context.translateBy(x: -drawing.box.minX, y: -drawing.box.minY)
            context.clip(to: drawing.box)
            for shape in drawing.shapes {
                // In the colours of the picture, or the first of them waits for a converter.
                if let ink = CGColor(colorSpace: space, components: [0, 0, 0, shape.opacity]) { context.setFillColor(ink) }
                if shape.fill != nil {
                    context.addPath(shape.path.cgPath)
                    context.fillPath(using: shape.isEvenOdd ? .evenOdd : .winding)
                }
                if shape.line != nil {
                    context.addPath(shape.path.strokedPath(shape.stroke).cgPath)
                    context.fillPath()
                }
            }
        }
        return context.makeImage()
    }
}

/// `ts:stack`: pages over each other. One that is swiped away is gone here first, and the script hears of it.
struct StackView: View {
    let node: TesseraNode
    @State private var path: [Page] = []
    /// Counts the times that pages were swiped or tapped away.
    @State private var pops = 0

    /// A page by its element, so that one on its way out can still be drawn.
    struct Page: Hashable {
        let node: TesseraNode

        static func == (one: Page, other: Page) -> Bool { one.node === other.node }
        func hash(into hasher: inout Hasher) { hasher.combine(ObjectIdentifier(node)) }
    }

    var body: some View {
        let _ = node.host?.onDraw?(node.id)
        NavigationStack(path: shown) {
            if let first = node.content.first {
                ScreenView(node: first).id(first.id)
                    .navigationDestination(for: Page.self) { ScreenView(node: $0.node) }
            }
        }
        .onChange(of: node.content.map(\.id), initial: true) { follow() }
        // The script may keep a page, such as one with changes that are not saved. Nothing changes here then.
        .task(id: pops) {
            guard pops > 0, (try? await Task.sleep(for: .milliseconds(500))) != nil else { return }
            follow()
        }
    }

    /// Shows the pages the script has open.
    private func follow() {
        let pages = node.content.dropFirst().map(Page.init)
        if pages != path { path = pages }
    }

    private var shown: Binding<[Page]> {
        Binding { path } set: { next in
            let isShorter = next.count < path.count
            path = next
            if isShorter {
                pops += 1
                node.emit("popped", ["depth": next.count + 1])
            }
        }
    }
}

/// `ts:screen`: one page under the system's bar.
struct ScreenView: View {
    let node: TesseraNode
    private let resolver = TesseraResolver()
    @State private var docked: [Docked] = []
    @State private var isScrolled = false
    /// Whether the system has said how large the page is. It first asks a new one with no room at all, and all of the
    /// content would be laid out for that, only to be laid out again.
    @State private var hasRoom = false

    init(node: TesseraNode) { self.node = node }

    var body: some View {
        let _ = node.host?.onDraw?(node.id)
        let element = resolver.element(node)
        page(element)
            .onGeometryChange(for: Bool.self) { $0.size.width > 0 } action: { if $0 { hasRoom = true } }
            .onPreferenceChange(DockedKey.self) { docked = $0 }
            .safeAreaInset(edge: .bottom, spacing: 0) { bottom(element) }
            .background { Background(style: element.style, current: element.textStyle.color).ignoresSafeArea() }
            .modifier(Bar(node: node, inherited: element.passedDown, isScrolled: isScrolled))
            .background { SearchHome(page: node) }
            .environment(\.colorScheme, element.colorScheme)
    }

    @ViewBuilder private func page(_ element: TesseraElement) -> some View {
        if !hasRoom {
            Color.clear
        } else if node.flag("fixed") {
            Contents(element: element, nodes: node.content).frame(maxWidth: .infinity, maxHeight: .infinity)
        } else {
            ScrollView {
                Contents(element: element, nodes: node.content).fixedSize(horizontal: false, vertical: true)
            }
            .modifier(Scrolled(node: node, axes: .vertical))
            .scrollDismissesKeyboard(.interactively)
            .onScrollGeometryChange(for: Bool.self) {
                $0.contentOffset.y + $0.contentInsets.top > Bar.headingHeight
            } action: { isScrolled = $1 }
        }
    }

    @ViewBuilder private func bottom(_ element: TesseraElement) -> some View {
        let nodes = node.slot("bottom")
        VStack(spacing: 0) {
            ForEach(docked) { part in
                part.content
                    .environment(\.tesseraInherited, part.inherited)
                    .environment(\.presentsModals, true)
            }
            if !nodes.isEmpty {
                TesseraLayout(TesseraArrangement()) { Nodes(nodes: nodes) }
                    .fixedSize(horizontal: false, vertical: true)
                    .environment(\.tesseraInherited, element.passedDown)
            }
        }
    }
}

/// The bar over a page. It alone reads the page's heading, so a change to that does not draw the page again.
private struct Bar: ViewModifier {
    /// About how far a page scrolls until its heading is out of view.
    static let headingHeight: CGFloat = 72

    let node: TesseraNode
    let inherited: TesseraInherited
    let isScrolled: Bool
    private let resolver = TesseraResolver()

    init(node: TesseraNode, inherited: TesseraInherited, isScrolled: Bool) {
        (self.node, self.inherited, self.isScrolled) = (node, inherited, isScrolled)
    }

    func body(content: Content) -> some View {
        let bars = node.readyBars
        let named = bars.lazy.map { $0.string("title") }.first { !$0.isEmpty } ?? node.string("title")
        let title = named.isEmpty ? node.pageHeading : named
        let back = node.string("backTitle")
        let isLarge = node.hasLargeTitle
        content
            // Also what a page on top calls its way back. A large title is this one, so it goes first.
            .navigationTitle(Text(verbatim: back.isEmpty || isLarge ? title : back))
            #if os(iOS)
            .navigationBarTitleDisplayMode(isLarge ? .large : .inline)
            #endif
            .toolbar {
                #if os(iOS)
                // The system shows a large title here too, once it has scrolled away.
                if !isLarge { ToolbarItem(placement: .principal) {
                    let isShown = isScrolled || !named.isEmpty
                    // Made empty, it would often get no room for a heading that comes later. Without it, iOS shows
                    // the name of the way back here.
                    Text(verbatim: title.isEmpty ? " " : title)
                        .font(Typeface(text: type, scale: 1, host: node.host).font)
                        .lineLimit(1)
                        .opacity(isShown ? 1 : 0)
                        .animation(.easeOut(duration: 0.18), value: isShown)
                        .accessibilityHidden(!isShown)
                        .accessibilityAddTraits(.isHeader)
                } }
                #endif
                items("leading", .navigation)
                items("trailing", .primaryAction)
                tools(bars, "leading", .navigation)
                tools(bars, "trailing", .primaryAction)
            }
    }

    @ToolbarContentBuilder private func items(_ slot: String, _ place: ToolbarItemPlacement) -> some ToolbarContent {
        let nodes = node.slot(slot)
        if !nodes.isEmpty {
            // Each is an item of its own. A bar shows only the system's buttons of an item that has any.
            ToolbarItemGroup(placement: place) {
                ForEach(nodes) { TesseraChildren([$0]) }.environment(\.tesseraInherited, inherited)
            }
        }
    }

    @ToolbarContentBuilder
    private func tools(_ bars: [TesseraNode], _ side: String, _ place: ToolbarItemPlacement) -> some ToolbarContent {
        let nodes = bars.filter { ($0.string("place").isEmpty ? "trailing" : $0.string("place")) == side }
            .flatMap { $0.tools { resolver.element($0, in: inherited).style.isHidden == true } }
        if !nodes.isEmpty {
            ToolbarItemGroup(placement: place) { BarTools(tools: nodes).environment(\.tesseraInherited, inherited) }
        }
    }

    private var type: TesseraTextStyle { TesseraTextStyle(size: 16, weight: 600).over(inherited.text) }
}

struct Docked: Identifiable, Equatable {
    let id: Int
    let content: AnyView
    let inherited: TesseraInherited
    /// What the content is made of, since views cannot be compared.
    let nodes: [ObjectIdentifier]
    let insets: EdgeInsets

    static func == (one: Docked, other: Docked) -> Bool {
        one.id == other.id && one.inherited == other.inherited && one.nodes == other.nodes && one.insets == other.insets
    }
}

/// What a page keeps in view, on its way up to the screen.
struct DockedKey: PreferenceKey {
    static var defaultValue: [Docked] { [] }
    static func reduce(value: inout [Docked], nextValue: () -> [Docked]) { value += nextValue() }
}

/// Keeps an element's children in view at the bottom of the `screen` it stands on, and takes no room in the page.
///
/// It is for an element of your own that is sticky or fixed on the web.
public struct TesseraDocked: View {
    private let element: TesseraElement
    private let insets: EdgeInsets

    public init(_ element: TesseraElement, insets: EdgeInsets = EdgeInsets()) {
        (self.element, self.insets) = (element, insets)
    }

    public var body: some View {
        let nodes = element.node.children
        let content = TesseraLayout(TesseraArrangement()) { Nodes(nodes: nodes) }
            .fixedSize(horizontal: false, vertical: true)
            .padding(insets)
        Color.clear
            .preference(key: DockedKey.self, value: [Docked(
                id: element.id, content: AnyView(content), inherited: element.passedDown,
                nodes: nodes.map(ObjectIdentifier.init), insets: insets
            )])
            .tesseraPlacement(.none)
    }
}
