import SwiftUI

/// Shadows as CSS draws them: with a spread, only outside of an element one can see through, or inside of it.
///
/// Elements that look alike share one picture of their shadow, so a page of a thousand cards draws it once.
struct Shadows: View {
    let layers: [TesseraShadow]
    let corners: TesseraCorners
    let isInset: Bool
    @Environment(\.displayScale) private var scale

    var body: some View {
        GeometryReader { geometry in
            let cast = CastShadow(layers: layers, corners: corners, isInset: isInset, size: geometry.size, scale: scale)
            if let image = cast.image {
                Image(decorative: image, scale: scale).resizable(capInsets: cast.caps)
                    .frame(width: geometry.size.width + cast.reach * 2, height: geometry.size.height + cast.reach * 2)
                    .offset(x: -cast.reach, y: -cast.reach)
            }
        }
        .allowsHitTesting(false)
    }
}

/// The picture of an element's shadow. Its middle is stretched, so that it need not be as large as the element.
private struct CastShadow: Hashable {
    private let layers: [TesseraShadow]
    private let corners: TesseraCorners
    private let isInset: Bool
    private let scale: CGFloat
    /// How far the picture goes beyond the element.
    let reach: CGFloat
    /// The element it is drawn for, in whole pixels.
    private let box: CGSize

    init(layers: [TesseraShadow], corners: TesseraCorners, isInset: Bool, size: CGSize, scale: CGFloat) {
        (self.layers, self.corners, self.isInset, self.scale) = (layers, corners, isInset, scale)
        let round = max(corners.topStart, corners.topEnd, corners.bottomStart, corners.bottomEnd)
        let radius = min(round, max(size.width, size.height) / 2)
        var (farthest, bend): (CGFloat, CGFloat) = (0, 0)
        for layer in layers {
            let moved = max(abs(layer.x), abs(layer.y)) + layer.blur * 1.5
            farthest = max(farthest, moved + max(layer.spread, 0))
            // Continuous corners bend for longer than their radius. Past this an edge looks the same everywhere.
            bend = max(bend, moved + abs(layer.spread) + radius * 1.6)
        }
        reach = isInset ? 0 : farthest.rounded(.up)
        let most = (bend.rounded(.up) + 1) * 2
        func whole(_ side: CGFloat) -> CGFloat { (min(side, most) * scale).rounded(.up) / scale }
        box = CGSize(width: whole(size.width), height: whole(size.height))
    }

    var caps: EdgeInsets {
        // One pixel in the middle is what is stretched.
        let pixel = 1 / scale
        let (across, down) = (reach * 2 + box.width - pixel, reach * 2 + box.height - pixel)
        func half(_ side: CGFloat) -> CGFloat { max((side * scale / 2).rounded(.down) / scale, 0) }
        return EdgeInsets(
            top: half(down), leading: half(across), bottom: max(down - half(down), 0), trailing: max(across - half(across), 0)
        )
    }

    private final class Kept {
        let image: CGImage
        init(_ image: CGImage) { self.image = image }
    }
    private final class Key: NSObject {
        let cast: CastShadow
        init(_ cast: CastShadow) { self.cast = cast }
        override var hash: Int { cast.hashValue }
        override func isEqual(_ other: Any?) -> Bool { (other as? Key)?.cast == cast }
    }
    /// `NSCache` may be used from any thread.
    nonisolated(unsafe) private static let drawn: NSCache<Key, Kept> = {
        let cache = NSCache<Key, Kept>()
        cache.totalCostLimit = 32 << 20
        return cache
    }()

    var image: CGImage? {
        let key = Key(self)
        if let kept = CastShadow.drawn.object(forKey: key) { return kept.image }
        guard let image = draw() else { return nil }
        CastShadow.drawn.setObject(Kept(image), forKey: key, cost: image.bytesPerRow * image.height)
        return image
    }

    private func draw() -> CGImage? {
        let (width, height) = ((box.width + reach * 2) * scale, (box.height + reach * 2) * scale)
        guard box.width > 0, box.height > 0, let space = CGColorSpace(name: CGColorSpace.sRGB),
              let context = CGContext(
                data: nil, width: Int(width.rounded()), height: Int(height.rounded()), bitsPerComponent: 8, bytesPerRow: 0,
                space: space, bitmapInfo: CGImageAlphaInfo.premultipliedFirst.rawValue | CGBitmapInfo.byteOrder32Little.rawValue
              )
        else { return nil }
        // Points from the top left, as in the style.
        context.translateBy(x: 0, y: height)
        context.scaleBy(x: scale, y: -scale)
        let whole = CGRect(x: 0, y: 0, width: width / scale, height: height / scale)
        let edge = corners.shape.path(in: whole.insetBy(dx: reach, dy: reach))
        let element = whole.insetBy(dx: reach, dy: reach)
        if isInset {
            context.addPath(edge.cgPath)
            context.clip()
        } else {
            context.addRect(whole)
            context.addPath(edge.cgPath)
            context.clip(using: .evenOdd)
        }
        // Only the shadow is wanted, so what casts it stands well outside of the picture.
        let aside = (whole.width + whole.height) * 4
        // The first shadow lies on top.
        for layer in layers.reversed() {
            let color = CGColor(srgbRed: layer.color.r, green: layer.color.g, blue: layer.color.b, alpha: layer.color.a)
            let spread = isInset ? -layer.spread : layer.spread
            var caster = corners.grown(by: spread).shape
                .path(in: element.insetBy(dx: -spread, dy: -spread)).offsetBy(dx: layer.x - aside, dy: layer.y)
            if isInset {
                let far = layer.blur * 2 + max(abs(layer.x), abs(layer.y)) + abs(layer.spread)
                caster.addRect(element.insetBy(dx: -element.width - far, dy: -element.height - far).offsetBy(dx: -aside, dy: 0))
            }
            // A shadow is measured in pixels, whatever the context's scale.
            context.setShadow(offset: CGSize(width: aside * scale, height: 0), blur: layer.blur * scale, color: color)
            context.setFillColor(CGColor(srgbRed: 0, green: 0, blue: 0, alpha: 1))
            context.addPath(caster.cgPath)
            context.fillPath(using: .evenOdd)
        }
        return context.makeImage()
    }
}
