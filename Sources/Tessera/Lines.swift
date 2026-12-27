import CoreText
import SwiftUI

/// Words set in lines by CoreText, for a drawing that is no view: to make a `Text` for each is most of the work of a
/// page. They wrap, stand and end where `Words` puts them.
final class Lines {
    struct Run {
        let words: String
        let font: CTFont
        let tracking: CGFloat
        let color: TesseraColor
        var isStruck = false
    }

    private static let struck = NSAttributedString.Key("struck")

    private struct Line {
        let line: CTLine
        let width: CGFloat
        let ascent: CGFloat
        let height: CGFloat
    }

    let words: String
    private let text: NSAttributedString
    private let setter: CTTypesetter
    private let style: TesseraTextStyle
    /// The height of each line. Nil is that of its font.
    private let lineHeight: CGFloat?
    private let size: CGFloat
    private let limit: Int?
    private let isStruck: Bool
    private var known: [CGFloat: [Line]] = [:]
    private lazy var widest: CGFloat = words.split(whereSeparator: \.isWhitespace).indices.count < 2
        ? Lines.width(CTTypesetterCreateLine(setter, CFRange(location: 0, length: text.length)))
        : widestWord()

    init(_ runs: [Run], style: TesseraTextStyle, lineHeight: CGFloat?, size: CGFloat, limit: Int?) {
        let text = NSMutableAttributedString()
        for run in runs {
            var attributes: [NSAttributedString.Key: Any] = [
                .init(kCTFontAttributeName as String): run.font,
                .init(kCTForegroundColorAttributeName as String): run.color.cgColor,
            ]
            if run.tracking != 0 { attributes[.init(kCTTrackingAttributeName as String)] = run.tracking }
            if run.isStruck { attributes[Lines.struck] = run.color.cgColor }
            text.append(NSAttributedString(string: run.words, attributes: attributes))
        }
        (self.text, self.style, self.lineHeight, self.size, self.limit) = (text, style, lineHeight, size, limit)
        isStruck = runs.contains(where: \.isStruck)
        words = text.string
        setter = CTTypesetterCreateWithAttributedString(text)
    }

    /// Whether it stays on one line, however long.
    private var isRigid: Bool { style.staysOnOneLine == true && limit == nil }

    func size(offered width: CGFloat?) -> CGSize {
        func natural() -> CGSize {
            let lines = lines(.infinity)
            return CGSize(width: lines.map(\.width).max() ?? 0, height: height(lines))
        }
        guard let width else { return natural() }
        if isRigid { return width > 0 ? CGSize(width: width, height: natural().height) : natural() }
        // Asked how narrow it can be: as its widest word, or all of it where it does not wrap.
        let room = width > 0 ? width : style.staysOnOneLine == true ? natural().width : widest
        return CGSize(width: room, height: height(lines(room)))
    }

    /// How far down the first line stands.
    func baseline(_ width: CGFloat) -> CGFloat { lines(isRigid ? .infinity : width).first.map(Lines.drop) ?? 0 }

    /// The room the lines take, for a frame of this size.
    func bounds(in frame: CGRect) -> CGRect {
        let width = lines(isRigid ? .infinity : fitting(frame.width)).map(\.width).max() ?? 0
        return CGRect(x: start(width, in: frame), y: frame.minY, width: width, height: frame.height)
    }

    func draw(_ context: GraphicsContext, in frame: CGRect) {
        let lines = lines(isRigid ? .infinity : fitting(frame.width))
        if let bars = style.bars {
            let height = lineHeight ?? size * 1.2
            let width = min(lines.map(\.width).max() ?? 0, max(frame.width, 0))
            guard bars.a > 0, height > 0 else { return }
            for line in lines.indices {
                let bar = CGRect(
                    x: start(width, in: frame), y: frame.minY + (CGFloat(line) + 0.18) * height, width: width,
                    height: height * 0.64
                )
                context.fill(Path(roundedRect: bar, cornerRadius: 4, style: .continuous), with: .color(bars.color))
            }
            return
        }
        let scale = context.environment.displayScale
        context.withCGContext { target in
            target.textMatrix = CGAffineTransform(scaleX: 1, y: -1)
            var top = frame.minY
            for line in lines {
                let base = ((top + Lines.drop(line)) * scale).rounded() / scale
                target.textPosition = CGPoint(x: start(line.width, in: frame), y: base)
                CTLineDraw(line.line, target)
                if isStruck { Lines.strike(line.line, target, at: CGPoint(x: start(line.width, in: frame), y: base)) }
                top += line.height
            }
        }
    }

    /// CoreText draws no line through words.
    private static func strike(_ line: CTLine, _ target: CGContext, at origin: CGPoint) {
        for run in CTLineGetGlyphRuns(line) as! [CTRun] {
            let attributes = CTRunGetAttributes(run) as NSDictionary
            guard let color = attributes[struck], let font = attributes[kCTFontAttributeName] else { continue }
            let face = font as! CTFont, thickness = max(CTFontGetUnderlineThickness(face), 1)
            let start = CTLineGetOffsetForStringIndex(line, CTRunGetStringRange(run).location, nil)
            target.setFillColor(color as! CGColor)
            target.fill(CGRect(
                x: origin.x + start, y: origin.y - CTFontGetXHeight(face) / 2 - thickness / 2,
                width: CTRunGetTypographicBounds(run, CFRange(), nil, nil, nil), height: thickness
            ))
        }
    }

    /// Half of the room a line has beyond its font is above it, as on the web.
    private static func drop(_ line: Line) -> CGFloat { line.ascent }

    private func start(_ width: CGFloat, in frame: CGRect) -> CGFloat {
        switch style.alignment ?? .leading {
        case .leading: frame.minX
        case .center: frame.midX - width / 2
        case .trailing: frame.maxX - width
        }
    }

    private func height(_ lines: [Line]) -> CGFloat { lines.reduce(0) { $0 + $1.height } }

    private func lines(_ width: CGFloat) -> [Line] {
        if let known = known[width] { return known }
        var lines: [Line] = []
        var at = 0
        while at < text.length {
            let most = width.isFinite ? Double(width) + 0.01 : 1_000_000
            let count = max(CTTypesetterSuggestLineBreak(setter, at, most), 1)
            if let limit, lines.count == limit - 1, at + count < text.length, width.isFinite {
                lines.append(cut(at, width))
                break
            }
            lines.append(line(CTTypesetterCreateLine(setter, CFRange(location: at, length: count))))
            at += count
        }
        known[width] = lines
        return lines
    }

    /// What is left from here on, with an ellipsis for what does not fit.
    private func cut(_ at: Int, _ width: CGFloat) -> Line {
        let rest = CTTypesetterCreateLine(setter, CFRange(location: at, length: text.length - at))
        let dots = NSAttributedString(string: "\u{2026}", attributes: text.attributes(at: at, effectiveRange: nil))
        if let cut = CTLineCreateTruncatedLine(rest, width, .end, CTLineCreateWithAttributedString(dots)) { return line(cut) }
        // Not even the ellipsis fits.
        let whole = line(rest), nothing = CTLineCreateWithAttributedString(NSAttributedString())
        return Line(line: CTLineCreateTruncatedLine(rest, width, .end, nil) ?? nothing, width: 0, ascent: whole.ascent, height: whole.height)
    }

    private func line(_ line: CTLine) -> Line {
        var (ascent, descent, leading): (CGFloat, CGFloat, CGFloat) = (0, 0, 0)
        CTLineGetTypographicBounds(line, &ascent, &descent, &leading)
        let own = ascent + descent + leading
        let height = lineHeight ?? own
        return Line(line: line, width: Lines.width(line), ascent: ascent + (height - ascent - descent) / 2, height: height)
    }

    /// Without the space it ends with, which hangs over the edge.
    private static func width(_ line: CTLine) -> CGFloat {
        CTLineGetTypographicBounds(line, nil, nil, nil) - CTLineGetTrailingWhitespaceWidth(line)
    }

    private func widestWord() -> CGFloat {
        var widest: CGFloat = 0
        for word in words.split(whereSeparator: \.isWhitespace) {
            let range = CFRange(NSRange(word.startIndex..<word.endIndex, in: words))
            widest = max(widest, Lines.width(CTTypesetterCreateLine(setter, range)))
        }
        return widest
    }

    /// Balanced text gets the least width at which it takes no more lines.
    private func fitting(_ width: CGFloat) -> CGFloat {
        guard style.isBalanced == true else { return width }
        let count = lines(width).count
        guard count > 1 else { return width }
        var (narrow, wide) = (max(width / 2, widest), width)
        for _ in 0..<7 where narrow < wide {
            let middle = (narrow + wide) / 2
            if lines(middle).count > count { narrow = middle } else { wide = middle }
        }
        return wide.rounded(.up)
    }
}

extension CFRange {
    fileprivate init(_ range: NSRange) { self.init(location: range.location, length: range.length) }
}

extension TesseraColor {
    var cgColor: CGColor { CGColor(srgbRed: r, green: g, blue: b, alpha: a) }
}
