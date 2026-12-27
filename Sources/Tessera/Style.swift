import SwiftUI

/// A length of the element itself, or a share of the room its parent has.
public enum TesseraLength: Hashable, Sendable {
    case points(CGFloat)
    case fraction(CGFloat)

    func resolved(in room: CGFloat?) -> CGFloat? {
        switch self {
        case .points(let points): points
        case .fraction(let fraction): room.map { $0 * fraction }
        }
    }
}

/// `align`, `alignSelf` and `justify`.
public enum TesseraAlignment: String, Hashable, Sendable {
    case start, center, end, stretch, baseline, between, around, evenly
}

/// `pin`: an element that lies over its parent instead of standing in line with its siblings.
public struct TesseraPin: Hashable, Sendable {
    public var top: CGFloat?
    public var bottom: CGFloat?
    public var start: CGFloat?
    public var end: CGFloat?
    /// How far from the parent's middle, for an `anchor` in the middle.
    public var centerX: CGFloat?
    public var centerY: CGFloat?

    public init(
        top: CGFloat? = nil, bottom: CGFloat? = nil, start: CGFloat? = nil, end: CGFloat? = nil,
        centerX: CGFloat? = nil, centerY: CGFloat? = nil
    ) {
        (self.top, self.bottom, self.start, self.end) = (top, bottom, start, end)
        (self.centerX, self.centerY) = (centerX, centerY)
    }

    public static let fill = TesseraPin(top: 0, bottom: 0, start: 0, end: 0)
}

/// What an element's parent has to know to give it a size and a place.
public struct TesseraPlacement: Equatable, Sendable {
    public var width: TesseraLength?
    public var height: TesseraLength?
    public var minWidth: TesseraLength?
    public var maxWidth: TesseraLength?
    public var minHeight: TesseraLength?
    public var maxHeight: TesseraLength?
    /// Width divided by height.
    public var aspectRatio: CGFloat?
    public var grow: CGFloat = 0
    public var shrink: CGFloat = 1
    /// Whether what grows starts from nothing instead of from the size of its content.
    public var growsFromZero = false
    public var alignSelf: TesseraAlignment?
    public var margin = EdgeInsets()
    public var pin: TesseraPin?
    /// Whether it may be smaller than its content, which it cuts off or scrolls.
    var collapses = false
    /// The room its padding and borders take, which is the least it needs.
    var edges = CGSize.zero

    public init(
        width: TesseraLength? = nil, height: TesseraLength? = nil, grow: CGFloat = 0, shrink: CGFloat = 1,
        alignSelf: TesseraAlignment? = nil, margin: EdgeInsets = EdgeInsets(), pin: TesseraPin? = nil
    ) {
        (self.width, self.height, self.grow, self.shrink) = (width, height, grow, shrink)
        (self.alignSelf, self.margin, self.pin) = (alignSelf, margin, pin)
    }

    /// Takes no room, wherever it stands.
    public static let none = TesseraPlacement(
        width: .points(0), height: .points(0), pin: TesseraPin(top: 0, start: 0)
    )
}

/// How an element arranges its children.
public struct TesseraArrangement: Equatable, Sendable {
    public enum Direction: Hashable, Sendable { case row, column, grid }

    public enum Columns: Hashable, Sendable {
        case count(Int)
        /// As many as fit. `collapses` gives the room of columns nothing stands in to the others.
        case atLeast(CGFloat, collapses: Bool)
    }

    public var direction = Direction.column
    public var align = TesseraAlignment.stretch
    public var justify = TesseraAlignment.start
    public var columnGap: CGFloat = 0
    public var rowGap: CGFloat = 0
    public var wraps = false
    public var columns = Columns.count(1)
    /// Padding and borders together: what is between the edge and the children.
    public var inset = EdgeInsets()
    /// The part of the inset that is border.
    var borders = EdgeInsets()

    public init(
        _ direction: Direction = .column, align: TesseraAlignment = .stretch, justify: TesseraAlignment = .start,
        gap: CGFloat = 0, inset: EdgeInsets = EdgeInsets()
    ) {
        (self.direction, self.align, self.justify, self.inset) = (direction, align, justify, inset)
        (columnGap, rowGap) = (gap, gap)
    }
}

/// The type an element's words are set in. What is nil comes from the elements around it.
public struct TesseraTextStyle: Hashable, Sendable {
    public enum LineHeight: Hashable, Sendable { case points(CGFloat), multiple(CGFloat) }
    public enum Tracking: Hashable, Sendable { case points(CGFloat), ems(CGFloat) }

    public var size: CGFloat?
    public var lineHeight: LineHeight?
    public var tracking: Tracking?
    /// From 100 to 900.
    public var weight: Int?
    /// `sans`, `mono` or the name of a font token.
    public var font: String?
    public var color: TesseraColor?
    public var alignment: TextAlignment?
    public var isItalic: Bool?
    public var isStruck: Bool?
    public var isUppercase: Bool?
    /// Digits that are all as wide.
    public var isNumeric: Bool?
    public var staysOnOneLine: Bool?
    /// Lines that are about as long as each other.
    public var isBalanced: Bool?
    /// Draws a bar of this colour for each line, in place of the words. For text that is still loading.
    public var bars: TesseraColor?

    public init(
        size: CGFloat? = nil, lineHeight: LineHeight? = nil, weight: Int? = nil, font: String? = nil,
        color: TesseraColor? = nil
    ) {
        (self.size, self.lineHeight, self.weight, self.font, self.color) = (size, lineHeight, weight, font, color)
    }

    /// This style, with what it leaves open taken from `outer`.
    public func over(_ outer: TesseraTextStyle) -> TesseraTextStyle {
        var style = self
        style.size = size ?? outer.size
        style.lineHeight = lineHeight ?? outer.lineHeight
        style.tracking = tracking ?? outer.tracking
        style.weight = weight ?? outer.weight
        style.font = font ?? outer.font
        style.color = color ?? outer.color
        style.alignment = alignment ?? outer.alignment
        style.isItalic = isItalic ?? outer.isItalic
        style.isStruck = isStruck ?? outer.isStruck
        style.isUppercase = isUppercase ?? outer.isUppercase
        style.isNumeric = isNumeric ?? outer.isNumeric
        style.staysOnOneLine = staysOnOneLine ?? outer.staysOnOneLine
        style.isBalanced = isBalanced ?? outer.isBalanced
        style.bars = bars ?? outer.bars
        return style
    }
}

public struct TesseraLine: Hashable, Sendable {
    public var color: TesseraColor
    public var width: CGFloat
    public var isDashed = false

    public init(color: TesseraColor, width: CGFloat = 1, isDashed: Bool = false) {
        (self.color, self.width, self.isDashed) = (color, width, isDashed)
    }
}

public struct TesseraShadow: Hashable, Sendable {
    public var color: TesseraColor
    public var x: CGFloat
    public var y: CGFloat
    public var blur: CGFloat
    public var spread: CGFloat
    public var isInset: Bool

    public init(
        color: TesseraColor, x: CGFloat = 0, y: CGFloat = 0, blur: CGFloat = 0, spread: CGFloat = 0,
        isInset: Bool = false
    ) {
        (self.color, self.x, self.y, self.blur, self.spread, self.isInset) = (color, x, y, blur, spread, isInset)
    }
}

public struct TesseraCorners: Hashable, Sendable {
    public var topStart: CGFloat = 0
    public var topEnd: CGFloat = 0
    public var bottomStart: CGFloat = 0
    public var bottomEnd: CGFloat = 0
    /// Circular corners instead of continuous ones.
    public var areRound = false

    public init(_ radius: CGFloat = 0) {
        (topStart, topEnd, bottomStart, bottomEnd) = (radius, radius, radius, radius)
    }

    public var areSquare: Bool { topStart <= 0 && topEnd <= 0 && bottomStart <= 0 && bottomEnd <= 0 }

    /// The corners of an outline `width` further out. Square ones stay square.
    func grown(by width: CGFloat) -> TesseraCorners {
        func grow(_ radius: CGFloat) -> CGFloat { radius > 0 ? max(radius + width, 0) : 0 }
        var corners = self
        (corners.topStart, corners.topEnd) = (grow(topStart), grow(topEnd))
        (corners.bottomStart, corners.bottomEnd) = (grow(bottomStart), grow(bottomEnd))
        return corners
    }

    public var shape: UnevenRoundedRectangle {
        UnevenRoundedRectangle(
            topLeadingRadius: topStart, bottomLeadingRadius: bottomStart, bottomTrailingRadius: bottomEnd,
            topTrailingRadius: topEnd, style: areRound ? .circular : .continuous
        )
    }
}

/// Everything an element's style says, with its tokens looked up and its conditions decided.
public struct TesseraStyle: Equatable, Sendable {
    public enum Overflow: String, Sendable { case visible, clip, scrollX, scrollY, scroll }
    public enum ImageFit: String, Sendable { case cover, contain, fill, none }

    public struct Gradient: Hashable, Sendable {
        public struct Stop: Hashable, Sendable {
            public let color: TesseraColor
            /// From 0 to 1.
            public let at: Double

            public init(color: TesseraColor, at: Double) { (self.color, self.at) = (color, at) }
        }

        /// In degrees, clockwise from pointing up.
        public let angle: Double
        public let stops: [Stop]

        public init(angle: Double, stops: [Stop]) { (self.angle, self.stops) = (angle, stops) }
    }

    struct Material: Hashable, Sendable {
        let isClear: Bool
        let tint: TesseraColor?
        let fallback: TesseraColor
    }

    struct FocusRing: Hashable, Sendable {
        let line: TesseraLine
        let offset: CGFloat
    }

    // MARK: Layout

    /// Nil where the style does not say.
    public var isHidden: Bool?
    public var placement = TesseraPlacement()
    public var arrangement = TesseraArrangement()
    /// Whether the style names a layout, so its own default does not apply.
    var hasLayout = false
    /// `layout: contents`: no box of its own, only its children in its place.
    var isContents = false
    public var overflow = Overflow.visible
    var hidesScrollIndicators = false
    public var zIndex: Double?
    /// `pointerEvents`: nil leaves it to the elements around this one.
    public var ignoresTouches: Bool?

    // MARK: Text

    public var text = TesseraTextStyle()
    public var lineLimit: Int?
    var isSelectable: Bool?
    public var placeholderColor: TesseraColor?
    public var caretColor: TesseraColor?

    // MARK: Paint

    public var background: TesseraColor?
    /// `fill`: a background in the colour of the text.
    var isFilledWithText = false
    public var backgroundOverlay: TesseraColor?
    public var backgroundGradient: Gradient?
    var material: Material?
    public var border: TesseraLine?
    /// A border that names no colour, and so takes that of the text.
    var textBorder: TesseraLine?
    public var borderTop: TesseraLine?
    public var borderBottom: TesseraLine?
    public var borderStart: TesseraLine?
    public var borderEnd: TesseraLine?
    /// A line between the children of a column.
    public var divider: TesseraLine?
    var dividerInsetStart: CGFloat = 0
    var dividerInsetEnd: CGFloat = 0
    public var corners = TesseraCorners()
    public var ring: TesseraLine?
    var isRingInset = false
    var focusRing: FocusRing?
    public var shadows: [TesseraShadow] = []
    public var opacity = 1.0
    public var scale: CGFloat = 1
    /// In degrees.
    public var rotation = 0.0
    var translateX = TesseraLength.points(0)
    var translateY = TesseraLength.points(0)
    public var imageFit: ImageFit?
    public var imagePosition: UnitPoint?
    /// `host.swift`: what only this host does.
    var hoverEffect = false
    var focusEffectDisabled = false
    /// How a change of the style is animated.
    public var transition: Animation?

    var isMoved: Bool { scale != 1 || rotation != 0 || translateX != .points(0) || translateY != .points(0) }

    static let depths: Set<String> = ["zIndex", "pin", "opacity", "scale", "rotate", "translateX", "translateY"]
    /// The web draws what is pinned, moved or see-through over the siblings that are none of it.
    var depth: Double {
        if let zIndex { return zIndex }
        return placement.pin != nil || isMoved || opacity < 1 ? 0.5 : 0
    }

    public init() {}

    init(_ style: Declarations) {
        self.init()
        readLayout(style)
        readText(style)
        readPaint(style)
        readTransition(style)
    }

    private mutating func readLayout(_ style: Declarations) {
        isHidden = style.bool("hidden")
        placement.width = style.length("width")
        placement.height = style.length("height")
        placement.minWidth = style.length("minWidth")
        placement.maxWidth = style.length("maxWidth")
        placement.minHeight = style.length("minHeight")
        placement.maxHeight = style.length("maxHeight")
        placement.aspectRatio = style.number("aspectRatio").flatMap { $0 > 0 ? $0 : nil }
        placement.grow = style.number("grow") ?? 0
        placement.shrink = style.number("shrink") ?? 1
        placement.alignSelf = style.string("alignSelf").flatMap(TesseraAlignment.init)
        placement.margin = EdgeInsets(
            top: style.points("marginTop") ?? 0, leading: style.points("marginStart") ?? 0,
            bottom: style.points("marginBottom") ?? 0, trailing: style.points("marginEnd") ?? 0
        )
        placement.pin = TesseraStyle.pin(style)

        let layout = style.string("layout")
        hasLayout = layout != nil
        isContents = layout == "contents"
        arrangement.direction = switch layout {
        case "row", "inline-row": .row
        case "grid": .grid
        default: .column
        }
        arrangement.align = style.string("align").flatMap(TesseraAlignment.init) ?? .stretch
        arrangement.justify = style.string("justify").flatMap(TesseraAlignment.init) ?? .start
        arrangement.columnGap = style.points("columnGap") ?? 0
        arrangement.rowGap = style.points("rowGap") ?? 0
        arrangement.wraps = style.bool("wrap") == true
        if let count = style.number("columns") {
            arrangement.columns = .count(max(Int(min(count, 1024)), 1))
        } else if let columns = style["columns"], let least = columns["minWidth"].flatMap(style.context.theme.resolveLength) {
            arrangement.columns = .atLeast(max(least, 1), collapses: columns["mode"]?.stringValue == "fit")
        }

        overflow = style.string("overflow").flatMap(Overflow.init) ?? .visible
        placement.collapses = overflow != .visible || style.bool("truncate") == true || style["lineClamp"] != nil
        hidesScrollIndicators = style.string("scrollbar") == "hidden"
        zIndex = style["zIndex"]?.doubleValue
        ignoresTouches = style.string("pointerEvents").map { $0 == "none" }
        hoverEffect = style["host"]?["swift"]?["hoverEffect"]?.boolValue == true
        focusEffectDisabled = style["host"]?["swift"]?["focusEffectDisabled"]?.boolValue == true
        imageFit = style.string("objectFit").flatMap(ImageFit.init)
        if let position = style.string("objectPosition") { imagePosition = TesseraStyle.position(position) }
    }

    private static func pin(_ style: Declarations) -> TesseraPin? {
        guard let value = style["pin"] else { return nil }
        if value.stringValue == "fill" { return .fill }
        func points(_ key: String) -> CGFloat? { value[key].flatMap(style.context.theme.resolveLength) }
        guard let anchor = value["anchor"]?.stringValue else {
            return TesseraPin(top: points("top"), bottom: points("bottom"), start: points("start"), end: points("end"))
        }
        let (x, y) = (points("offsetX") ?? 0, points("offsetY") ?? 0)
        var pin = TesseraPin()
        if anchor.hasPrefix("top") { pin.top = y } else if anchor.hasPrefix("bottom") { pin.bottom = y } else { pin.centerY = y }
        if anchor == "start" || anchor.hasSuffix("Start") { pin.start = x }
        else if anchor == "end" || anchor.hasSuffix("End") { pin.end = x }
        else { pin.centerX = x }
        return pin
    }

    /// `object-position` in percentages or words.
    private static func position(_ text: String) -> UnitPoint {
        let words: [Substring: CGFloat] = ["left": 0, "top": 0, "center": 0.5, "right": 1, "bottom": 1]
        var parts = text.split(separator: " ").compactMap { part -> CGFloat? in
            words[part] ?? (part.hasSuffix("%") ? Double(part.dropLast()).map { CGFloat($0 / 100) } : nil)
        }
        guard let first = parts.first else { return .center }
        if parts.count == 1 { parts = text == "top" || text == "bottom" ? [0.5, first] : [first, 0.5] }
        // Words may come in either order, such as `top left`.
        else if text.hasPrefix("top") || text.hasPrefix("bottom") || text.hasSuffix("left") || text.hasSuffix("right") {
            parts.swapAt(0, 1)
        }
        return UnitPoint(x: parts[0], y: parts[1])
    }

    private mutating func readText(_ style: Declarations) {
        if let name = style["text"]?["name"]?.stringValue, let role = style.context.theme.textRole(name) {
            let metrics = style.context.isRegular ? role.regular : role.compact
            text.size = metrics.size
            text.lineHeight = .points(metrics.lineHeight)
            // As on the web, what a role leaves out is plain, but for the weight and the font around it.
            text.tracking = .points(metrics.tracking ?? 0)
            text.isUppercase = role.uppercase
            text.isNumeric = role.numeric
            text.weight = role.weight
            text.font = role.font
        }
        if let font = style["font"] { text.font = font.stringValue ?? font["name"]?.stringValue }
        if let size = style.number("fontSize") { text.size = size }
        if let weight = style.number("fontWeight") { text.weight = Int(weight) }
        else if let name = style["fontWeight"]?["name"]?.stringValue { text.weight = style.context.theme.weight(name) }
        if let points = style.number("lineHeight") { text.lineHeight = .points(points) }
        else if let multiple = style["lineHeight"]?["multiple"]?.cgFloatValue { text.lineHeight = .multiple(multiple) }
        if let points = style.number("letterSpacing") { text.tracking = .points(points) }
        else if style.string("letterSpacing") == "wider" { text.tracking = .ems(0.05) }
        if let italic = style.bool("italic") { text.isItalic = italic }
        if let uppercase = style.bool("uppercase") { text.isUppercase = uppercase }
        if let numeric = style.bool("numeric") { text.isNumeric = numeric }
        text.color = style.color("color")
        text.alignment = style.string("textAlign").map { $0 == "center" ? .center : $0 == "end" ? .trailing : .leading }
        let truncates = style.bool("truncate") == true
        let clamp = style.number("lineClamp").map { max(Int($0), 1) }
        lineLimit = clamp ?? (truncates ? 1 : nil)
        if let space = style.string("whiteSpace") { text.staysOnOneLine = space == "nowrap" || space == "pre" }
        if let wrap = style.string("textWrap") {
            text.staysOnOneLine = wrap == "nowrap"
            text.isBalanced = wrap == "balance"
        }
        if truncates { text.staysOnOneLine = true } else if clamp != nil { text.staysOnOneLine = false }
        isSelectable = style.bool("selectable")
        placeholderColor = style.color("placeholderColor")
        caretColor = style.color("caretColor")
    }

    private mutating func readPaint(_ style: Declarations) {
        background = style.color("background")
        backgroundOverlay = style.color("backgroundOverlay")
        if let gradient = style["backgroundGradient"], let stops = gradient["stops"]?.arrayValue {
            let last = max(Double(stops.count - 1), 1)
            let read = stops.enumerated().compactMap { index, stop -> Gradient.Stop? in
                guard let color = stop["color"].flatMap(style.color) else { return nil }
                return Gradient.Stop(color: color, at: stop["at"]?.doubleValue ?? Double(index) / last)
            }
            if !read.isEmpty { backgroundGradient = Gradient(angle: gradient["angle"]?.doubleValue ?? 180, stops: read) }
        }
        if let name = style["material"]?["name"]?.stringValue, let spec = style.context.theme.material(name) {
            material = Material(
                isClear: spec.variant == "clear", tint: spec.tint?.resolve(for: style.scheme),
                fallback: spec.fallback.resolve(for: style.scheme)
            )
        }
        let isDashed = style.string("borderStyle") == "dashed"
        if let width = style.number("borderWidth"), width > 0, let color = style.color("borderColor") {
            border = TesseraLine(color: color, width: width, isDashed: isDashed)
        } else if let width = style.number("borderWidth"), width > 0, style.values["borderColor"] == nil {
            textBorder = TesseraLine(color: .clear, width: width, isDashed: isDashed)
        }
        borderTop = style.line("borderTop")
        borderBottom = style.line("borderBottom")
        borderStart = style.line("borderStart")
        borderEnd = style.line("borderEnd")
        let edge = style.number("borderWidth") ?? 0
        arrangement.borders = EdgeInsets(
            top: borderTop?.width ?? edge, leading: borderStart?.width ?? edge,
            bottom: borderBottom?.width ?? edge, trailing: borderEnd?.width ?? edge
        )
        pad(EdgeInsets(
            top: style.points("paddingTop") ?? 0, leading: style.points("paddingStart") ?? 0,
            bottom: style.points("paddingBottom") ?? 0, trailing: style.points("paddingEnd") ?? 0
        ))
        divider = style.color("divideColor").map { TesseraLine(color: $0) }
        dividerInsetStart = style.points("divideInsetStart") ?? 0
        dividerInsetEnd = style.points("divideInsetEnd") ?? 0
        corners.topStart = style.radius("radiusTopStart")
        corners.topEnd = style.radius("radiusTopEnd")
        corners.bottomStart = style.radius("radiusBottomStart")
        corners.bottomEnd = style.radius("radiusBottomEnd")
        corners.areRound = style.string("cornerShape") == "round"
        ring = style.line("ring")
        isRingInset = style["ring"]?["inset"]?.boolValue == true
        if let ring = style["focusRing"], let color = ring["color"].flatMap(style.color) {
            focusRing = FocusRing(
                line: TesseraLine(color: color, width: ring["width"]?.cgFloatValue ?? 2),
                offset: ring["offset"]?.cgFloatValue ?? 2
            )
        }
        shadows = TesseraStyle.shadows(style)
        opacity = style["opacity"]?.doubleValue ?? 1
        scale = style.number("scale") ?? 1
        rotation = style["rotate"]?.doubleValue ?? 0
        translateX = style.length("translateX") ?? .points(0)
        translateY = style.length("translateY") ?? .points(0)
    }

    private mutating func pad(_ padding: EdgeInsets) {
        arrangement.inset = EdgeInsets(
            top: padding.top + arrangement.borders.top, leading: padding.leading + arrangement.borders.leading,
            bottom: padding.bottom + arrangement.borders.bottom, trailing: padding.trailing + arrangement.borders.trailing
        )
        let inset = arrangement.inset
        placement.edges = CGSize(width: inset.leading + inset.trailing, height: inset.top + inset.bottom)
    }

    /// What a node's own props say about how it is drawn. On the web they are inline styles, so they win.
    @MainActor
    mutating func read(_ node: TesseraNode) {
        switch node.tag {
        case "ts:box": readBox(node)
        case "ts:image":
            if let width = node.length("width") { placement.width = .points(width) }
            if let height = node.length("height") { placement.height = .points(height) }
        case "ts:text":
            if let size = node.length("size") { text.size = size }
            if node.flag("strong") { text.weight = 700 }
            if node.flag("italic") { text.isItalic = true }
            if node.flag("strike") { text.isStruck = true }
            if node.flag("mono") { text.font = "mono" }
            if node.flag("truncate") { (lineLimit, placement.collapses) = (1, true) }
        case "ts:input": if node.flag("mono") { text.font = "mono" }
        default: break
        }
    }

    @MainActor
    private mutating func readBox(_ node: TesseraNode) {
        if isHidden == nil, node.flag("hidden") { isHidden = true }
        if let width = node.length("width") { placement.width = .points(width) }
        if let height = node.length("height") { placement.height = .points(height) }
        if node.flag("grow") { (placement.grow, placement.shrink, placement.growsFromZero) = (1, 1, true) }
        if let columns = node.length("columns") {
            arrangement.columns = .count(Int(min(columns, 1024)))
            if !hasLayout { (arrangement.direction, hasLayout) = (.grid, true) }
        }
        if node.string("axis") == "horizontal", arrangement.direction != .grid {
            (arrangement.direction, hasLayout) = (.row, true)
        }
        if let gap = node.length("gap") { (arrangement.columnGap, arrangement.rowGap) = (gap, gap) }
        if let padding = node.length("padding") {
            pad(EdgeInsets(top: padding, leading: padding, bottom: padding, trailing: padding))
        }
        if node.flag("fill") { isFilledWithText = true }
        if let align = node.props["align"]?.stringValue.flatMap(TesseraAlignment.init) { arrangement.align = align }
        switch node.string("scroll") {
        case "vertical": (overflow, placement.collapses) = (.scrollY, true)
        case "horizontal": (overflow, placement.collapses) = (.scrollX, true)
        default: break
        }
    }

    private static func shadows(_ style: Declarations) -> [TesseraShadow] {
        if let name = style["shadow"]?["name"]?.stringValue {
            return (style.context.theme.shadow(name, scheme: style.scheme) ?? []).map {
                TesseraShadow(color: $0.color, x: $0.x, y: $0.y, blur: $0.blur, spread: $0.spread, isInset: $0.inset)
            }
        }
        return (style["shadow"]?.arrayValue ?? []).compactMap { layer in
            guard let color = layer["color"].flatMap(style.color) else { return nil }
            func points(_ key: String) -> CGFloat { layer[key]?.cgFloatValue ?? 0 }
            return TesseraShadow(
                color: color, x: points("x"), y: points("y"), blur: points("blur"), spread: points("spread"),
                isInset: layer["inset"]?.boolValue == true
            )
        }
    }

    private mutating func readTransition(_ style: Declarations) {
        guard let value = style["transition"] else { return }
        let easing = value["easing"]
        let duration = value["duration"].flatMap { duration -> Double? in
            duration.doubleValue ?? duration["name"]?.stringValue.flatMap(style.context.theme.duration)
        }
        if let stiffness = easing?["stiffness"]?.doubleValue, let damping = easing?["damping"]?.doubleValue {
            transition = .interpolatingSpring(
                mass: easing?["mass"]?.doubleValue ?? 1, stiffness: stiffness, damping: damping
            )
        } else if let duration {
            transition = .easeOut(duration: duration / 1000)
        }
    }
}
