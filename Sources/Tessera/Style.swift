import SwiftUI

struct ResolvedGradientSpec {
    let angle: Double
    let stops: [Gradient.Stop]
}

struct ResolvedRingSpec {
    let color: WireRGBA
    let width: CGFloat
    let inset: Bool
}

struct ResolvedFocusRingSpec {
    let color: WireRGBA
    let width: CGFloat
    let offset: CGFloat
}

struct ResolvedBorderEdgeSpec {
    let color: WireRGBA
    let width: CGFloat
    let dashed: Bool
}

private func parsePercent(_ value: Value) -> CGFloat? {
    guard let s = value.stringValue, s.hasSuffix("%"), let n = Double(s.dropLast()) else { return nil }
    return CGFloat(n / 100.0)
}

private func parseBorderEdge(_ value: Value, theme: TesseraThemeContext, scheme: ColorScheme) -> ResolvedBorderEdgeSpec? {
    guard case .object(let obj) = value,
          let cVal = obj["color"],
          let color = theme.resolveColor(cVal, scheme: scheme) else { return nil }
    let width = obj["width"]?.cgFloatValue ?? 1
    let dashed = obj["style"]?.stringValue == "dashed"
    return ResolvedBorderEdgeSpec(color: color, width: width, dashed: dashed)
}

/// Evaluated SwiftUI style values for one node at a point in time.
struct ResolvedSwiftStyle {
    var layout: String?
    var align: String?
    var justify: String?
    var columnGap: CGFloat?
    var rowGap: CGFloat?
    var grow: CGFloat?
    var hidden: Bool?

    var width: CGFloat?
    var widthFull = false
    var widthPercent: CGFloat?
    var height: CGFloat?
    var heightFull = false
    var heightPercent: CGFloat?
    var minWidth: CGFloat?
    var maxWidth: CGFloat?
    var maxWidthFull = false
    var minHeight: CGFloat?
    var maxHeight: CGFloat?
    var maxHeightFull = false
    var aspectRatio: CGFloat?

    var paddingTop: CGFloat?
    var paddingBottom: CGFloat?
    var paddingStart: CGFloat?
    var paddingEnd: CGFloat?

    var marginTop: CGFloat?
    var marginBottom: CGFloat?
    var marginStart: CGFloat?
    var marginEnd: CGFloat?

    var overflow: String?
    var zIndex: Double?
    var pointerEvents: String?

    var material: WireMaterialSpec?
    var background: WireRGBA?
    var backgroundOverlay: WireRGBA?
    var backgroundGradient: ResolvedGradientSpec?
    var foreground: WireRGBA?
    var borderColor: WireRGBA?
    var borderWidth: CGFloat?
    var borderDashed = false
    var borderTop: ResolvedBorderEdgeSpec?
    var borderBottom: ResolvedBorderEdgeSpec?
    var borderStart: ResolvedBorderEdgeSpec?
    var borderEnd: ResolvedBorderEdgeSpec?
    var radiusTopStart: CGFloat?
    var radiusTopEnd: CGFloat?
    var radiusBottomStart: CGFloat?
    var radiusBottomEnd: CGFloat?
    var cornerRound = false
    var ring: ResolvedRingSpec?
    var focusRing: ResolvedFocusRingSpec?
    var shadow: [WireShadowLayerSpec]?
    var opacity: Double?
    var scale: CGFloat?
    var rotate: Double?
    var translateX: CGFloat?
    var translateY: CGFloat?

    var fontSize: CGFloat?
    var fontWeight: Font.Weight?
    var fontMono: Bool?
    var lineHeight: CGFloat?
    var letterSpacing: CGFloat?
    var italic: Bool?
    var uppercase: Bool?
    var numeric: Bool?
    var textAlign: TextAlignment?
    var lineClamp: Int?
    var truncate: Bool?
    var transitionDuration: Double?

    var hasAnyPadding: Bool {
        paddingTop != nil || paddingBottom != nil || paddingStart != nil || paddingEnd != nil
    }

    var hasAnyCornerRadius: Bool {
        (radiusTopStart ?? 0) > 0 || (radiusTopEnd ?? 0) > 0 ||
            (radiusBottomStart ?? 0) > 0 || (radiusBottomEnd ?? 0) > 0
    }

    var shouldClip: Bool {
        overflow == "clip" || hasAnyCornerRadius
    }

    var shape: UnevenRoundedRectangle {
        UnevenRoundedRectangle(
            topLeadingRadius: radiusTopStart ?? 0,
            bottomLeadingRadius: radiusBottomStart ?? 0,
            bottomTrailingRadius: radiusBottomEnd ?? 0,
            topTrailingRadius: radiusTopEnd ?? 0,
            style: cornerRound ? .circular : .continuous
        )
    }
}

private func mapFontWeight(_ value: Int) -> Font.Weight {
    switch value {
    case ..<250: return .ultraLight
    case 250..<350: return .light
    case 350..<450: return .regular
    case 450..<550: return .medium
    case 550..<650: return .semibold
    case 650..<750: return .bold
    case 750..<850: return .heavy
    default: return .black
    }
}

private func isNull(_ v: Value) -> Bool {
    if case .null = v { return true }
    return false
}

private func isEmptyCondition(_ cond: Value) -> Bool {
    if case .object(let c) = cond { return c.isEmpty }
    return true
}

/// True when a wire style has a `focusWithin` entry of its own or for a group, so that other elements ignore focus moving inside them.
func usesFocusWithin(_ styleProp: Value?) -> Bool {
    guard case .array(let entries) = styleProp?.objectValue?["e"] else { return false }
    return entries.contains {
        let condition = $0.objectValue?["c"]?.objectValue
        return condition?["interaction"]?.stringValue == "focusWithin" ||
            condition?["group"]?.objectValue?["state"]?.stringValue == "focusWithin"
    }
}

extension ResolvedSwiftStyle {
    /// Undoes what would rebuild the view compared to `resting`. SwiftUI rebuilds a view when one of its optional modifiers
    /// comes or goes, or its stack turns, and rebuilding the view that has focus takes the focus away.
    fileprivate mutating func keepStructure(of resting: Self) {
        func keep<T>(_ path: WritableKeyPath<Self, T?>) {
            if (self[keyPath: path] == nil) != (resting[keyPath: path] == nil) { self[keyPath: path] = resting[keyPath: path] }
        }
        layout = resting.layout
        justify = resting.justify
        hidden = resting.hidden
        if (widthPercent ?? heightPercent == nil) != (resting.widthPercent ?? resting.heightPercent == nil) {
            widthPercent = resting.widthPercent
            heightPercent = resting.heightPercent
        }
        keep(\.aspectRatio)
        keep(\.zIndex)
        keep(\.foreground)
        keep(\.italic)
        keep(\.textAlign)
        keep(\.letterSpacing)
        if (fontSize == nil, fontWeight == nil, fontMono == nil) != (resting.fontSize == nil, resting.fontWeight == nil, resting.fontMono == nil) {
            fontSize = resting.fontSize
            fontWeight = resting.fontWeight
            fontMono = resting.fontMono
        }
        if hasLineSpacing != resting.hasLineSpacing {
            fontSize = resting.fontSize
            lineHeight = resting.lineHeight
        }
        if (lineClamp == nil && truncate != true) != (resting.lineClamp == nil && resting.truncate != true) {
            lineClamp = resting.lineClamp
            truncate = resting.truncate
        }
        if (numeric == true) != (resting.numeric == true) { numeric = resting.numeric }
        if shouldClip != resting.shouldClip {
            overflow = resting.overflow
            radiusTopStart = resting.radiusTopStart
            radiusTopEnd = resting.radiusTopEnd
            radiusBottomStart = resting.radiusBottomStart
            radiusBottomEnd = resting.radiusBottomEnd
        }
        if shadow?.filter({ !$0.inset }).count ?? 0 != resting.shadow?.filter({ !$0.inset }).count ?? 0 { shadow = resting.shadow }
    }

    private var hasLineSpacing: Bool {
        guard let lineHeight, let fontSize else { return false }
        return lineHeight > fontSize
    }
}

/// Evaluates canonical wire `props["style"]` against the active theme, scheme, size class,
/// primitive states, interaction states, and ancestor groups (with automatic `disabled` inertness).
func resolveWireStyle(
    _ styleProp: Value?,
    theme: TesseraThemeContext,
    scheme: ColorScheme,
    isRegular: Bool,
    reduceMotion: Bool,
    isDisabled: Bool,
    isSelected: Bool,
    isHovered: Bool,
    isPressed: Bool,
    isFocused: Bool,
    isFocusWithin: Bool = false,
    groups: [String: Set<String>]
) -> ResolvedSwiftStyle {
    guard case .object(let obj) = styleProp else { return ResolvedSwiftStyle() }

    var activeStates = Set<String>()
    if isDisabled { activeStates.insert("disabled") }
    if isSelected { activeStates.insert("selected") }
    if !isDisabled {
        if isHovered { activeStates.insert("hover") }
        if isPressed { activeStates.insert("press") }
        if isFocused {
            activeStates.insert("focus")
            activeStates.insert("focusVisible")
        }
        if isFocused || isFocusWithin { activeStates.insert("focusWithin") }
    }

    var writes: [String: Value] = [:]

    func matches(_ cond: Value) -> Bool {
        guard case .object(let c) = cond else { return true }
        if case .string(let sc) = c["scheme"] {
            if (sc == "dark") != (scheme == .dark) { return false }
        }
        if case .string(let sz) = c["sizeClass"] {
            if (sz == "regular") != isRegular { return false }
        }
        if case .bool(true) = c["reducedMotion"], !reduceMotion { return false }
        if case .string(let st) = c["state"], !activeStates.contains(st) { return false }
        if case .string(let inter) = c["interaction"] {
            if isDisabled || !activeStates.contains(inter) { return false }
        }
        if case .object(let g) = c["group"], case .string(let gState) = g["state"] {
            if isDisabled && gState != "selected" { return false }
            let gKey: String
            if case .string(let name) = g["name"] { gKey = name } else { gKey = "*" }
            guard let active = groups[gKey], active.contains(gState) else { return false }
            if case .bool(true) = g["selected"], !active.contains("selected") { return false }
        }
        return true
    }

    // Apply tier-0 (empty condition), then `d` (dynamic), then tiers 1..8 (env/group/hover/press/selected/disabled)
    // matching JS Engine and Web 12-bucket cascade order identically!
    let dynDict: [String: Value]? = {
        if case .object(let d) = obj["d"] { return d }
        return nil
    }()
    var dynamicApplied = false

    if case .array(let entries) = obj["e"] {
        for entry in entries {
            guard case .object(let e) = entry, let cond = e["c"] else { continue }
            if !dynamicApplied && !isEmptyCondition(cond), let dyn = dynDict {
                for (k, v) in dyn { writes[k] = v }
                dynamicApplied = true
            }
            if matches(cond), case .object(let decls) = e["d"] {
                for (k, v) in decls { writes[k] = v }
            }
        }
    }
    if !dynamicApplied, let dyn = dynDict {
        for (k, v) in dyn { writes[k] = v }
    }

    var out = ResolvedSwiftStyle()

    // Text role defaults first; explicit overrides beat them, and explicit `.null` restores the role default
    if case .object(let ref) = writes["text"], case .string(let name) = ref["name"],
       let role = theme.textRole(name) {
        let metrics = isRegular ? role.regular : role.compact
        out.fontSize = metrics.size
        out.lineHeight = metrics.lineHeight
        out.letterSpacing = metrics.tracking
        if let w = role.weight { out.fontWeight = mapFontWeight(w) }
        if let f = role.font { out.fontMono = f == "mono" }
        out.uppercase = role.uppercase
        out.numeric = role.numeric
    }

    if let v = writes["layout"]?.stringValue { out.layout = v }
    if let v = writes["align"]?.stringValue { out.align = v }
    if let v = writes["justify"]?.stringValue { out.justify = v }
    if let v = writes["columnGap"] { out.columnGap = theme.resolveLength(v) }
    if let v = writes["rowGap"] { out.rowGap = theme.resolveLength(v) }
    if let v = writes["grow"]?.cgFloatValue { out.grow = v }
    if let v = writes["hidden"]?.boolValue { out.hidden = v }

    if let v = writes["width"] {
        if v.stringValue == "full" { out.widthFull = true }
        else if let pct = parsePercent(v) { out.widthPercent = pct }
        else { out.width = theme.resolveLength(v) }
    }
    if let v = writes["height"] {
        if v.stringValue == "full" { out.heightFull = true }
        else if let pct = parsePercent(v) { out.heightPercent = pct }
        else { out.height = theme.resolveLength(v) }
    }
    if let v = writes["minWidth"], !isNull(v) { out.minWidth = theme.resolveLength(v) }
    if let v = writes["maxWidth"], !isNull(v) {
        if v.stringValue == "full" { out.maxWidthFull = true }
        else if v.stringValue != "none" { out.maxWidth = theme.resolveLength(v) }
    }
    if let v = writes["minHeight"], !isNull(v) { out.minHeight = theme.resolveLength(v) }
    if let v = writes["maxHeight"], !isNull(v) {
        if v.stringValue == "full" { out.maxHeightFull = true }
        else if v.stringValue != "none" { out.maxHeight = theme.resolveLength(v) }
    }
    if let v = writes["aspectRatio"], !isNull(v) { out.aspectRatio = v.cgFloatValue }

    if let v = writes["paddingTop"], !isNull(v) { out.paddingTop = theme.resolveLength(v) }
    if let v = writes["paddingBottom"], !isNull(v) { out.paddingBottom = theme.resolveLength(v) }
    if let v = writes["paddingStart"], !isNull(v) { out.paddingStart = theme.resolveLength(v) }
    if let v = writes["paddingEnd"], !isNull(v) { out.paddingEnd = theme.resolveLength(v) }

    if let v = writes["marginTop"], !isNull(v) { out.marginTop = theme.resolveLength(v) }
    if let v = writes["marginBottom"], !isNull(v) { out.marginBottom = theme.resolveLength(v) }
    if let v = writes["marginStart"], !isNull(v) { out.marginStart = theme.resolveLength(v) }
    if let v = writes["marginEnd"], !isNull(v) { out.marginEnd = theme.resolveLength(v) }

    if let v = writes["overflow"]?.stringValue { out.overflow = v }
    if let v = writes["zIndex"], !isNull(v) { out.zIndex = v.doubleValue }
    if let v = writes["pointerEvents"]?.stringValue { out.pointerEvents = v }

    if let v = writes["material"], !isNull(v),
       case .object(let ref) = v, case .string(let name) = ref["name"] {
        out.material = theme.material(name)
    }
    if let v = writes["background"], !isNull(v) { out.background = theme.resolveColor(v, scheme: scheme) }
    if let v = writes["backgroundOverlay"], !isNull(v) { out.backgroundOverlay = theme.resolveColor(v, scheme: scheme) }
    if let v = writes["backgroundGradient"], !isNull(v),
       case .object(let g) = v, let angle = g["angle"]?.doubleValue,
       case .array(let rawStops) = g["stops"], !rawStops.isEmpty {
        let count = rawStops.count
        var stops: [Gradient.Stop] = []
        for (i, item) in rawStops.enumerated() {
            guard case .object(let s) = item, let cVal = s["color"],
                  let c = theme.resolveColor(cVal, scheme: scheme) else { continue }
            let loc = s["at"]?.doubleValue ?? (count > 1 ? Double(i) / Double(count - 1) : 0)
            stops.append(Gradient.Stop(color: c.color, location: loc))
        }
        if !stops.isEmpty { out.backgroundGradient = ResolvedGradientSpec(angle: angle, stops: stops) }
    }
    if let v = writes["color"], !isNull(v) { out.foreground = theme.resolveColor(v, scheme: scheme) }
    if let v = writes["borderColor"], !isNull(v) { out.borderColor = theme.resolveColor(v, scheme: scheme) }
    if let v = writes["borderWidth"]?.cgFloatValue { out.borderWidth = v }
    if writes["borderStyle"]?.stringValue == "dashed" { out.borderDashed = true }
    if let v = writes["borderTop"], !isNull(v) { out.borderTop = parseBorderEdge(v, theme: theme, scheme: scheme) }
    if let v = writes["borderBottom"], !isNull(v) { out.borderBottom = parseBorderEdge(v, theme: theme, scheme: scheme) }
    if let v = writes["borderStart"], !isNull(v) { out.borderStart = parseBorderEdge(v, theme: theme, scheme: scheme) }
    if let v = writes["borderEnd"], !isNull(v) { out.borderEnd = parseBorderEdge(v, theme: theme, scheme: scheme) }

    if let v = writes["radiusTopStart"], !isNull(v) { out.radiusTopStart = theme.resolveRadius(v) }
    if let v = writes["radiusTopEnd"], !isNull(v) { out.radiusTopEnd = theme.resolveRadius(v) }
    if let v = writes["radiusBottomStart"], !isNull(v) { out.radiusBottomStart = theme.resolveRadius(v) }
    if let v = writes["radiusBottomEnd"], !isNull(v) { out.radiusBottomEnd = theme.resolveRadius(v) }
    if writes["cornerShape"]?.stringValue == "round" { out.cornerRound = true }

    if let v = writes["ring"], !isNull(v), case .object(let r) = v,
       let cVal = r["color"], let color = theme.resolveColor(cVal, scheme: scheme) {
        out.ring = ResolvedRingSpec(
            color: color,
            width: r["width"]?.cgFloatValue ?? 1,
            inset: r["inset"]?.boolValue ?? false
        )
    }
    if let v = writes["focusRing"], !isNull(v), case .object(let f) = v,
       let cVal = f["color"], let color = theme.resolveColor(cVal, scheme: scheme) {
        out.focusRing = ResolvedFocusRingSpec(
            color: color,
            width: f["width"]?.cgFloatValue ?? 2,
            offset: f["offset"]?.cgFloatValue ?? 2
        )
    }

    if let v = writes["shadow"], !isNull(v) {
        if case .object(let ref) = v, case .string(let name) = ref["name"] {
            out.shadow = theme.shadow(name, scheme: scheme)
        } else if case .array(let arr) = v {
            out.shadow = arr.compactMap { item -> WireShadowLayerSpec? in
                guard case .object(let d) = item, let cVal = d["color"],
                      let color = theme.resolveColor(cVal, scheme: scheme) else { return nil }
                return WireShadowLayerSpec(
                    x: d["x"]?.cgFloatValue ?? 0,
                    y: d["y"]?.cgFloatValue ?? 0,
                    blur: d["blur"]?.cgFloatValue ?? 0,
                    spread: d["spread"]?.cgFloatValue ?? 0,
                    color: color,
                    inset: d["inset"]?.boolValue ?? false
                )
            }
        }
    }

    if let v = writes["opacity"]?.doubleValue { out.opacity = v }
    if let v = writes["scale"], !isNull(v), let n = v.cgFloatValue { out.scale = n }
    if let v = writes["rotate"], !isNull(v), let n = v.doubleValue { out.rotate = n }
    if let v = writes["translateX"], !isNull(v) { out.translateX = theme.resolveLength(v) }
    if let v = writes["translateY"], !isNull(v) { out.translateY = theme.resolveLength(v) }

    if let v = writes["font"], !isNull(v) {
        if case .string(let f) = v { out.fontMono = f == "mono" }
        else if case .object(let ref) = v, case .string(let name) = ref["name"] { out.fontMono = name == "mono" }
    }
    if let v = writes["fontSize"], !isNull(v), let n = v.cgFloatValue { out.fontSize = n }
    if let v = writes["fontWeight"], !isNull(v) {
        if let n = v.doubleValue { out.fontWeight = mapFontWeight(Int(n)) }
        else if case .object(let ref) = v, case .string(let name) = ref["name"], let w = theme.weight(name) {
            out.fontWeight = mapFontWeight(w)
        }
    }
    if let v = writes["lineHeight"], !isNull(v) {
        if let n = v.cgFloatValue { out.lineHeight = n }
        else if case .object(let obj) = v, let mult = obj["multiple"]?.cgFloatValue {
            out.lineHeight = mult * (out.fontSize ?? 14)
        }
    }
    if let v = writes["letterSpacing"], !isNull(v) {
        if let n = v.cgFloatValue { out.letterSpacing = n }
        else if v.stringValue == "wider" { out.letterSpacing = 0.6 }
    }
    if let v = writes["italic"]?.boolValue { out.italic = v }
    if let v = writes["uppercase"], !isNull(v), let b = v.boolValue { out.uppercase = b }
    if let v = writes["numeric"], !isNull(v), let b = v.boolValue { out.numeric = b }
    if let v = writes["textAlign"]?.stringValue {
        out.textAlign = v == "center" ? .center : v == "end" ? .trailing : .leading
    }
    if let v = writes["lineClamp"], !isNull(v), let n = v.doubleValue { out.lineClamp = Int(n) }
    if let v = writes["truncate"]?.boolValue { out.truncate = v }
    if let v = writes["transition"], !isNull(v), case .object(let tr) = v, let dur = tr["duration"] {
        if let ms = dur.doubleValue { out.transitionDuration = ms / 1000.0 }
        else if case .object(let ref) = dur, case .string(let name) = ref["name"], let ms = theme.duration(name) {
            out.transitionDuration = ms / 1000.0
        }
    }

    if isFocused || isFocusWithin {
        out.keepStructure(of: resolveWireStyle(
            styleProp, theme: theme, scheme: scheme, isRegular: isRegular, reduceMotion: reduceMotion, isDisabled: isDisabled,
            isSelected: isSelected, isHovered: isHovered, isPressed: isPressed, isFocused: false,
            groups: groups.mapValues { $0.subtracting(["focusWithin"]) }
        ))
    }
    return out
}

extension WireShadowLayerSpec {
    init(x: CGFloat, y: CGFloat, blur: CGFloat, spread: CGFloat, color: WireRGBA, inset: Bool) {
        self.x = x; self.y = y; self.blur = blur; self.spread = spread; self.color = color; self.inset = inset
    }
}

/// Applies a `ResolvedSwiftStyle` to any Tessera primitive in strict visual order.
struct TesseraStyleModifier: ViewModifier {
    let style: ResolvedSwiftStyle
    let scheme: ColorScheme
    @Environment(\.accessibilityReduceTransparency) private var reduceTransparency
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    @ViewBuilder private var backgroundFill: some View {
        let shape = style.shape
        if let mat = style.material {
            if reduceTransparency {
                shape.fill(mat.fallback.resolve(for: scheme).color)
            } else {
                shape.fill(mat.variant == "clear" ? .thinMaterial : .ultraThinMaterial)
                    .overlay {
                        if let tint = mat.tint {
                            shape.fill(tint.resolve(for: scheme).color)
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
        let shape = style.shape
        ZStack {
            backgroundFill
            if let grad = style.backgroundGradient {
                let rad = (grad.angle - 90) * .pi / 180
                let dx = cos(rad) * 0.5, dy = sin(rad) * 0.5
                shape.fill(
                    LinearGradient(
                        stops: grad.stops,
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
        let isRow = style.layout == "row" || style.layout == "inline-row"
        let h: HorizontalAlignment
        let v: VerticalAlignment
        if isRow {
            h = style.justify == "center" ? .center : style.justify == "end" ? .trailing : .leading
            v = style.align == "start" ? .top : style.align == "end" ? .bottom : .center
        } else {
            h = style.align == "center" ? .center : style.align == "end" ? .trailing : .leading
            v = style.justify == "center" ? .center : style.justify == "end" ? .bottom : .top
        }
        return Alignment(horizontal: h, vertical: v)
    }

    func body(content: Content) -> some View {
        let shape = style.shape
        let hasMargin = style.marginTop != nil || style.marginBottom != nil ||
            style.marginStart != nil || style.marginEnd != nil
        let animKey = "\(style.scale ?? 1)|\(style.opacity ?? 1)|\(style.translateX ?? 0)|\(style.translateY ?? 0)|\(style.background?.r ?? -1)|\(style.background?.g ?? -1)|\(style.background?.b ?? -1)|\(style.background?.a ?? -1)"

        content
            .modifier(TypographyModifier(style: style))
            .padding(style.hasAnyPadding ? EdgeInsets(
                top: style.paddingTop ?? 0,
                leading: style.paddingStart ?? 0,
                bottom: style.paddingBottom ?? 0,
                trailing: style.paddingEnd ?? 0
            ) : EdgeInsets())
            .frame(
                minWidth: style.minWidth,
                maxWidth: (style.widthFull || style.maxWidthFull || (style.grow ?? 0) > 0) ? .infinity : style.maxWidth,
                minHeight: style.minHeight,
                maxHeight: (style.heightFull || style.maxHeightFull) ? .infinity : style.maxHeight,
                alignment: frameAlignment
            )
            .frame(width: style.width, height: style.height, alignment: frameAlignment)
            .modifier(OptionalProportionalSize(widthPercent: style.widthPercent, heightPercent: style.heightPercent))
            .modifier(OptionalAspectRatio(ratio: style.aspectRatio))
            .background(backgroundLayers)
            .modifier(OptionalClipShape(shouldClip: style.shouldClip, shape: shape))
            .overlay {
                if let borderColor = style.borderColor, let bw = style.borderWidth, bw > 0 {
                    if style.borderDashed {
                        shape.strokeBorder(borderColor.color, style: StrokeStyle(lineWidth: bw, dash: [4, 3]))
                            .allowsHitTesting(false)
                    } else {
                        shape.strokeBorder(borderColor.color, lineWidth: bw).allowsHitTesting(false)
                    }
                }
            }
            .overlay(alignment: .top) {
                if let edge = style.borderTop, edge.width > 0 {
                    Rectangle().fill(edge.color.color).frame(height: edge.width).allowsHitTesting(false)
                }
            }
            .overlay(alignment: .bottom) {
                if let edge = style.borderBottom, edge.width > 0 {
                    Rectangle().fill(edge.color.color).frame(height: edge.width).allowsHitTesting(false)
                }
            }
            .overlay(alignment: .leading) {
                if let edge = style.borderStart, edge.width > 0 {
                    Rectangle().fill(edge.color.color).frame(width: edge.width).allowsHitTesting(false)
                }
            }
            .overlay(alignment: .trailing) {
                if let edge = style.borderEnd, edge.width > 0 {
                    Rectangle().fill(edge.color.color).frame(width: edge.width).allowsHitTesting(false)
                }
            }
            .overlay {
                if let ring = style.ring {
                    shape.strokeBorder(ring.color.color, lineWidth: ring.width).allowsHitTesting(false)
                }
            }
            .overlay {
                if let focusRing = style.focusRing {
                    shape.inset(by: -focusRing.offset)
                        .stroke(focusRing.color.color, lineWidth: focusRing.width)
                        .allowsHitTesting(false)
                }
            }
            .modifier(ShadowModifier(layers: style.shadow))
            .opacity(style.opacity ?? 1)
            .scaleEffect(style.scale ?? 1)
            .rotationEffect(.degrees(style.rotate ?? 0))
            .offset(x: style.translateX ?? 0, y: style.translateY ?? 0)
            .modifier(OptionalZIndex(z: style.zIndex))
            .allowsHitTesting(style.pointerEvents != "none")
            .padding(hasMargin ? EdgeInsets(
                top: style.marginTop ?? 0,
                leading: style.marginStart ?? 0,
                bottom: style.marginBottom ?? 0,
                trailing: style.marginEnd ?? 0
            ) : EdgeInsets())
            .animation(
                !reduceMotion && style.transitionDuration != nil
                    ? .easeOut(duration: style.transitionDuration!)
                    : nil,
                value: animKey
            )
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
    let style: ResolvedSwiftStyle

    func body(content: Content) -> some View {
        let base = content
            .modifier(OptionalForeground(color: style.foreground?.color))
            .modifier(OptionalFont(size: style.fontSize, weight: style.fontWeight, mono: style.fontMono))
            .modifier(OptionalItalic(italic: style.italic))
            .modifier(OptionalTextAlign(align: style.textAlign))
            .modifier(OptionalLineSpacing(lineHeight: style.lineHeight, fontSize: style.fontSize))
            .modifier(OptionalTracking(tracking: style.letterSpacing))
            .textCase(style.uppercase == true ? .uppercase : nil)
            .modifier(OptionalLineLimit(limit: style.lineClamp ?? (style.truncate == true ? 1 : nil)))
        if style.numeric == true {
            base.monospacedDigit()
        } else {
            base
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
    let layer: WireShadowLayerSpec?
    func body(content: Content) -> some View {
        if let l = layer {
            content.shadow(color: l.color.color, radius: l.blur / 2, x: l.x, y: l.y)
        } else {
            content
        }
    }
}

private struct ShadowModifier: ViewModifier {
    let layers: [WireShadowLayerSpec]?
    func body(content: Content) -> some View {
        let drops = layers?.filter { !$0.inset } ?? []
        content
            .modifier(OptionalDropShadow(layer: drops.count > 0 ? drops[0] : nil))
            .modifier(OptionalDropShadow(layer: drops.count > 1 ? drops[1] : nil))
            .modifier(OptionalDropShadow(layer: drops.count > 2 ? drops[2] : nil))
    }
}

/// Custom ButtonStyle exposing `configuration.isPressed` directly to `TesseraStyleModifier` at 120fps.
public struct TesseraButtonStyle: ButtonStyle {
    let node: Node
    let theme: TesseraThemeContext
    let scheme: ColorScheme
    let isRegular: Bool
    let reduceMotion: Bool
    let isHovered: Bool
    let isFocused: Bool
    let isFocusWithin: Bool
    let groups: [String: Set<String>]

    public func makeBody(configuration: Configuration) -> some View {
        let resolved = resolveWireStyle(
            node.props["style"],
            theme: theme,
            scheme: scheme,
            isRegular: isRegular,
            reduceMotion: reduceMotion,
            isDisabled: node.flag("disabled"),
            isSelected: node.flag("selected"),
            isHovered: isHovered,
            isPressed: configuration.isPressed,
            isFocused: isFocused,
            isFocusWithin: isFocusWithin,
            groups: groups
        )
        configuration.label
            .modifier(TesseraStyleModifier(style: resolved, scheme: scheme))
    }
}
