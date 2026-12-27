import SwiftUI

/// A small SVG, such as an icon: shapes with a fill and a line. Text, gradients and filters are left out.
struct Drawing: Sendable {
    enum Ink: Hashable, Sendable {
        /// The colour of the text around the picture.
        case current
        case color(TesseraColor)

        fileprivate init?(_ text: String) {
            switch text {
            case "none", "transparent": return nil
            case "currentColor": self = .current
            default: self = .color(TesseraColor(css: text) ?? TesseraColor(r: 0, g: 0, b: 0, a: 1))
            }
        }
    }

    struct Shape: Sendable {
        let path: Path
        let fill: Ink?
        let isEvenOdd: Bool
        let line: Ink?
        let stroke: StrokeStyle
        let opacity: Double
    }

    private(set) var box = CGRect(x: 0, y: 0, width: 24, height: 24)
    /// The size it says it has, or that of its view box.
    private(set) var size = CGSize(width: 24, height: 24)
    private(set) var shapes: [Shape] = []

    init?(_ svg: Data) {
        let reader = Reader()
        let parser = XMLParser(data: svg)
        parser.delegate = reader
        guard parser.parse(), reader.hasRoot else { return nil }
        (box, size, shapes) = (reader.box, reader.size, reader.shapes)
    }

    private final class Reader: NSObject, XMLParserDelegate {
        private(set) var hasRoot = false
        private(set) var box = CGRect(x: 0, y: 0, width: 24, height: 24)
        private(set) var size = CGSize(width: 24, height: 24)
        private(set) var shapes: [Shape] = []
        /// What each open element passes on to those inside of it.
        private var open: [[String: String]] = [[:]]
        private var turns: [CGAffineTransform] = [.identity]
        /// How deep it is inside of something that is only drawn where it is used.
        private var hidden = 0
        private static let inherited: Set = [
            "fill", "stroke", "stroke-width", "stroke-linecap", "stroke-linejoin", "stroke-dasharray", "fill-rule",
        ]
        private static let undrawn: Set = ["defs", "clipPath", "mask", "symbol", "pattern", "marker"]

        func parser(
            _: XMLParser, didStartElement element: String, namespaceURI _: String?, qualifiedName _: String?,
            attributes own: [String: String]
        ) {
            var own = own
            for rule in (own["style"] ?? "").split(separator: ";") {
                let parts = rule.split(separator: ":", maxSplits: 1).map { $0.trimmingCharacters(in: .whitespaces) }
                if parts.count == 2 { own[parts[0]] = parts[1] }
            }
            var style = open.last!.merging(own.filter { Reader.inherited.contains($0.key) }) { $1 }
            func opacity(_ name: String) -> Double { own[name].flatMap(Double.init) ?? 1 }
            let shown = (open.last!["opacity"].flatMap(Double.init) ?? 1) * opacity("opacity")
            style["opacity"] = String(shown)
            open.append(style)
            turns.append((own["transform"].map(SVGPath.transform) ?? .identity).concatenating(turns.last!))
            if Reader.undrawn.contains(element) { hidden += 1 }
            func number(_ name: String) -> CGFloat { own[name].flatMap { SVGPath.numbers($0).first } ?? 0 }
            if element == "svg", !hasRoot {
                hasRoot = true
                let view = SVGPath.numbers(own["viewBox"] ?? "")
                let (width, height) = (number("width"), number("height"))
                if view.count == 4, view[2] > 0, view[3] > 0 {
                    box = CGRect(x: view[0], y: view[1], width: view[2], height: view[3])
                } else if width > 0, height > 0 {
                    box = CGRect(x: 0, y: 0, width: width, height: height)
                }
                let isShare = own["width"]?.hasSuffix("%") == true
                size = width > 0 && height > 0 && !isShare ? CGSize(width: width, height: height) : box.size
            }
            guard hidden == 0, let path = path(element, own, number) else { return }
            let line = StrokeStyle(
                lineWidth: style["stroke-width"].flatMap { SVGPath.numbers($0).first } ?? 1,
                lineCap: ["round": .round, "square": .square][style["stroke-linecap"] ?? ""] ?? .butt,
                lineJoin: ["round": .round, "bevel": .bevel][style["stroke-linejoin"] ?? ""] ?? .miter,
                dash: SVGPath.numbers(style["stroke-dasharray"] ?? "")
            )
            shapes.append(Shape(
                path: path.applying(turns.last!), fill: Ink(style["fill"] ?? "black"),
                isEvenOdd: style["fill-rule"] == "evenodd", line: style["stroke"].flatMap(Ink.init), stroke: line,
                opacity: shown
            ))
        }

        func parser(_: XMLParser, didEndElement element: String, namespaceURI _: String?, qualifiedName _: String?) {
            open.removeLast()
            turns.removeLast()
            if Reader.undrawn.contains(element) { hidden -= 1 }
        }

        private func path(_ element: String, _ own: [String: String], _ number: (String) -> CGFloat) -> Path? {
            var path = Path()
            switch element {
            case "path": path = SVGPath.path(own["d"] ?? "")
            case "line":
                path.move(to: CGPoint(x: number("x1"), y: number("y1")))
                path.addLine(to: CGPoint(x: number("x2"), y: number("y2")))
            case "circle", "ellipse":
                let (rx, ry) = element == "circle" ? (number("r"), number("r")) : (number("rx"), number("ry"))
                path.addEllipse(in: CGRect(x: number("cx") - rx, y: number("cy") - ry, width: rx * 2, height: ry * 2))
            case "rect":
                let radius = CGSize(
                    width: own["rx"] == nil ? number("ry") : number("rx"), height: own["ry"] == nil ? number("rx") : number("ry")
                )
                path.addRoundedRect(
                    in: CGRect(x: number("x"), y: number("y"), width: number("width"), height: number("height")),
                    cornerSize: radius, style: .circular
                )
            case "polyline", "polygon":
                let points = SVGPath.numbers(own["points"] ?? "")
                path.addLines(stride(from: 0, to: points.count - 1, by: 2).map { CGPoint(x: points[$0], y: points[$0 + 1]) })
                if element == "polygon" { path.closeSubpath() }
            default: return nil
            }
            return path
        }
    }
}

extension TesseraColor {
    private static let names: [String: UInt32] = [
        "black": 0x000000, "white": 0xFFFFFF, "red": 0xFF0000, "green": 0x008000, "blue": 0x0000FF, "yellow": 0xFFFF00,
        "orange": 0xFFA500, "gray": 0x808080, "grey": 0x808080, "purple": 0x800080, "pink": 0xFFC0CB,
    ]

    /// A colour as an SVG names it: `#abc`, `#aabbcc`, `rgb(1, 2, 3)` or one of the usual words.
    init?(css text: String) {
        func channel(_ value: UInt32, _ shift: UInt32) -> Double { Double((value >> shift) & 0xFF) / 255 }
        if let known = TesseraColor.names[text.lowercased()] {
            self.init(r: channel(known, 16), g: channel(known, 8), b: channel(known, 0), a: 1)
        } else if text.hasPrefix("#") {
            var digits = String(text.dropFirst())
            if digits.count < 6 { digits = digits.map { "\($0)\($0)" }.joined() }
            if digits.count == 6 { digits += "ff" }
            guard digits.count == 8, let value = UInt32(digits, radix: 16) else { return nil }
            self.init(r: channel(value, 24), g: channel(value, 16), b: channel(value, 8), a: channel(value, 0))
        } else if text.hasPrefix("rgb"), let from = text.firstIndex(of: "(") {
            let parts = SVGPath.numbers(String(text[text.index(after: from)...]))
            guard parts.count >= 3 else { return nil }
            self.init(r: parts[0] / 255, g: parts[1] / 255, b: parts[2] / 255, a: parts.count > 3 ? parts[3] : 1)
        } else {
            return nil
        }
    }
}

/// The `d` of an SVG path.
enum SVGPath {
    /// Numbers may run together, as in `-.7091.5` or `1-2`.
    static func numbers(_ text: String) -> [CGFloat] {
        var scanner = Scan(text)
        var found: [CGFloat] = []
        while let number = scanner.number() { found.append(number) }
        return found
    }

    /// The transforms of an element, of which the last is done first.
    static func transform(_ text: String) -> CGAffineTransform {
        var whole = CGAffineTransform.identity
        for step in text.split(separator: ")") {
            let parts = step.split(separator: "(")
            guard parts.count == 2 else { continue }
            let n = numbers(String(parts[1]))
            var one = CGAffineTransform.identity
            switch parts[0].trimmingCharacters(in: CharacterSet(charactersIn: " ,\n\t")) {
            case "translate" where n.count > 0: one = CGAffineTransform(translationX: n[0], y: n.count > 1 ? n[1] : 0)
            case "scale" where n.count > 0: one = CGAffineTransform(scaleX: n[0], y: n.count > 1 ? n[1] : n[0])
            case "rotate" where n.count > 0:
                let (x, y) = n.count > 2 ? (n[1], n[2]) : (0, 0)
                one = CGAffineTransform(translationX: x, y: y).rotated(by: n[0] * .pi / 180).translatedBy(x: -x, y: -y)
            case "matrix" where n.count == 6: one = CGAffineTransform(a: n[0], b: n[1], c: n[2], d: n[3], tx: n[4], ty: n[5])
            default: break
            }
            whole = one.concatenating(whole)
        }
        return whole
    }

    static func path(_ text: String) -> Path {
        var scan = Scan(text)
        var path = Path()
        var at = CGPoint.zero
        var start = CGPoint.zero
        /// The last control point, which a smooth curve mirrors, and the kind of curve it was of.
        var control: (point: CGPoint, isCubic: Bool)?
        var command: Character = "M"

        while true {
            if let next = scan.command() { command = next } else if !scan.hasNumber { break }
            let isRelative = command.isLowercase
            let from = isRelative ? at : .zero
            func point() -> CGPoint? {
                guard let x = scan.number(), let y = scan.number() else { return nil }
                return CGPoint(x: from.x + x, y: from.y + y)
            }
            var nextControl: (CGPoint, Bool)?
            func mirrored(_ isCubic: Bool) -> CGPoint {
                guard let control, control.isCubic == isCubic else { return at }
                return CGPoint(x: 2 * at.x - control.point.x, y: 2 * at.y - control.point.y)
            }

            switch Character(command.uppercased()) {
            case "M":
                guard let to = point() else { return path }
                path.move(to: to)
                (at, start) = (to, to)
                // More pairs after a move are lines.
                command = isRelative ? "l" : "L"
            case "L":
                guard let to = point() else { return path }
                path.addLine(to: to)
                at = to
            case "H":
                guard let x = scan.number() else { return path }
                at.x = from.x + x
                path.addLine(to: at)
            case "V":
                guard let y = scan.number() else { return path }
                at.y = from.y + y
                path.addLine(to: at)
            case "C", "S":
                let first = command.uppercased() == "S" ? mirrored(true) : point()
                guard let first, let second = point(), let to = point() else { return path }
                path.addCurve(to: to, control1: first, control2: second)
                nextControl = (second, true)
                at = to
            case "Q", "T":
                let middle = command.uppercased() == "T" ? mirrored(false) : point()
                guard let middle, let to = point() else { return path }
                path.addQuadCurve(to: to, control: middle)
                nextControl = (middle, false)
                at = to
            case "A":
                guard let rx = scan.number(), let ry = scan.number(), let turn = scan.number(),
                      let isLarge = scan.flag(), let sweeps = scan.flag(), let to = point()
                else { return path }
                arc(&path, from: at, to: to, rx: abs(rx), ry: abs(ry), turn: turn, isLarge: isLarge, sweeps: sweeps)
                at = to
            case "Z":
                path.closeSubpath()
                at = start
                // Numbers cannot follow, and looking for more of them would never end.
                if scan.hasNumber { return path }
            default: return path
            }
            control = nextControl
        }
        return path
    }

    /// An arc by its ends, turned into one by its middle: SVG 1.1, F.6.5.
    private static func arc(
        _ path: inout Path, from: CGPoint, to: CGPoint, rx: CGFloat, ry: CGFloat, turn: CGFloat,
        isLarge: Bool, sweeps: Bool
    ) {
        guard from != to else { return }
        guard rx > 0, ry > 0 else { return path.addLine(to: to) }
        let angle = turn * .pi / 180
        let (dx, dy) = ((from.x - to.x) / 2, (from.y - to.y) / 2)
        let x = cos(angle) * dx + sin(angle) * dy
        let y = -sin(angle) * dx + cos(angle) * dy
        let grow = max(sqrt(x * x / (rx * rx) + y * y / (ry * ry)), 1)
        let (a, b) = (rx * grow, ry * grow)
        let below = a * a * y * y + b * b * x * x
        let share = sqrt(max(a * a * b * b - below, 0) / below) * (isLarge == sweeps ? -1 : 1)
        let (cx, cy) = (share * a * y / b, -share * b * x / a)
        let first = atan2((y - cy) / b, (x - cx) / a)
        var sweep = atan2((-y - cy) / b, (-x - cx) / a) - first
        if sweeps, sweep < 0 { sweep += 2 * .pi }
        if !sweeps, sweep > 0 { sweep -= 2 * .pi }
        let middle = CGPoint(
            x: cos(angle) * cx - sin(angle) * cy + (from.x + to.x) / 2,
            y: sin(angle) * cx + cos(angle) * cy + (from.y + to.y) / 2
        )
        let placed = CGAffineTransform(translationX: middle.x, y: middle.y).rotated(by: angle).scaledBy(x: a, y: b)
        path.addRelativeArc(
            center: .zero, radius: 1, startAngle: .radians(first), delta: .radians(sweep), transform: placed
        )
    }

    private struct Scan {
        private let characters: [Character]
        private var index = 0

        init(_ text: String) { characters = Array(text) }

        private mutating func skip() {
            while index < characters.count, characters[index].isWhitespace || characters[index] == "," { index += 1 }
        }

        var hasNumber: Bool {
            var copy = self
            return copy.number() != nil
        }

        mutating func command() -> Character? {
            skip()
            guard index < characters.count, characters[index].isASCII, characters[index].isLetter else { return nil }
            index += 1
            return characters[index - 1]
        }

        /// One digit, which the next number may follow without a space.
        mutating func flag() -> Bool? {
            skip()
            guard index < characters.count, characters[index] == "0" || characters[index] == "1" else { return nil }
            index += 1
            return characters[index - 1] == "1"
        }

        mutating func number() -> CGFloat? {
            skip()
            let start = index
            var end = index
            var hasPoint = false
            if end < characters.count, characters[end] == "-" || characters[end] == "+" { end += 1 }
            while end < characters.count {
                let next = characters[end]
                if next == ".", !hasPoint {
                    hasPoint = true
                } else if next == "e" || next == "E", end + 1 < characters.count,
                          characters[end + 1].isNumber || "+-".contains(characters[end + 1]) {
                    end += 1
                } else if !next.isNumber {
                    break
                }
                end += 1
            }
            guard let number = Double(String(characters[start..<end])) else { return nil }
            index = end
            return number
        }
    }
}

/// Fills the size it is offered. A `Canvas` would do, but each has a drawing surface of its own on the GPU.
struct DrawingView: View {
    let drawing: Drawing
    /// Draws all of it in the foreground colour.
    let isTemplate: Bool

    var body: some View {
        ZStack {
            ForEach(drawing.shapes.indices, id: \.self) { index in
                let shape = drawing.shapes[index]
                if let fill = shape.fill {
                    Stretched(path: shape.path, box: drawing.box)
                        .fill(style(fill, shape.opacity), style: FillStyle(eoFill: shape.isEvenOdd))
                }
                if let line = shape.line {
                    Stretched(path: shape.path.strokedPath(shape.stroke), box: drawing.box).fill(style(line, shape.opacity))
                }
            }
        }
        .clipped()
    }

    private func style(_ ink: Drawing.Ink, _ opacity: Double) -> AnyShapeStyle {
        if !isTemplate, case .color(let color) = ink { return AnyShapeStyle(color.withAlpha(opacity).color) }
        return AnyShapeStyle(.foreground.opacity(opacity))
    }

    private struct Stretched: SwiftUI.Shape {
        let path: Path
        let box: CGRect

        func path(in rect: CGRect) -> Path {
            guard box.width > 0, box.height > 0 else { return Path() }
            return path.applying(
                CGAffineTransform(translationX: rect.minX, y: rect.minY)
                    .scaledBy(x: rect.width / box.width, y: rect.height / box.height)
                    .translatedBy(x: -box.minX, y: -box.minY)
            )
        }
    }
}
