#if os(macOS)
import SwiftUI
import XCTest
@testable import Tessera

final class ShadowTests: XCTestCase {
    /// The picture that alike elements share is what the shadows would be, drawn one by one for each of them.
    @MainActor
    func testSharedPicturesLookLikeShadows() throws {
        let black = TesseraColor(r: 0, g: 0, b: 0, a: 0.5), red = TesseraColor(r: 0.8, g: 0.1, b: 0, a: 0.6)
        func shadow(_ color: TesseraColor, _ x: CGFloat, _ y: CGFloat, _ blur: CGFloat, _ spread: CGFloat) -> [TesseraShadow] {
            [TesseraShadow(color: color, x: x, y: y, blur: blur, spread: spread, isInset: false)]
        }
        let styles: [([TesseraShadow], TesseraCorners)] = [
            (shadow(black, 0, 12, 24, -8), TesseraCorners(8)),
            (shadow(red, 4, 2, 6, 3) + shadow(black, 0, 1, 2, 0), TesseraCorners(16)),
            (shadow(black, 0, 0, 0, 2), TesseraCorners(0)),
            (shadow(black, -3, 6, 10, 0), TesseraCorners(999)),
        ]
        for (index, (layers, corners)) in styles.enumerated() {
            for size in [CGSize(width: 40, height: 24), CGSize(width: 88.5, height: 123), CGSize(width: 260, height: 200)] {
                for isInset in [false, true] {
                    let shared = try pixels(Shadows(layers: layers, corners: corners, isInset: isInset), size)
                    let own = try pixels(ShadowsByCanvas(layers: layers, corners: corners, isInset: isInset), size)
                    XCTAssertEqual(shared.count, own.count)
                    let apart = zip(shared, own).map { abs(Int($0) - Int($1)) }
                    let most = apart.max() ?? 0, all = Double(apart.reduce(0, +)) / Double(apart.count)
                    let name = "style \(index), \(size), inset \(isInset): most \(most), mean \(all)"
                    // Of 255. Without a GPU, as in CI, the two are up to 0.8 apart.
                    XCTAssertLessThan(all, 1, name)
                    XCTAssertGreaterThan(own.max() ?? 0, 250, "nothing drawn: " + name)
                    XCTAssertLessThan(own.min() ?? 255, 235, "no shadow: " + name)
                }
            }
        }
    }

    @MainActor
    private func pixels(_ view: some View, _ size: CGSize) throws -> [UInt8] {
        // `ImageRenderer` aborts on Macs without a usable GPU, such as in CI. AppKit draws on the processor.
        let host = NSHostingView(rootView: ZStack {
            Color.white
            view.frame(width: size.width, height: size.height)
        }.frame(width: 340, height: 280).environment(\.displayScale, 2))
        host.frame = CGRect(x: 0, y: 0, width: 340, height: 280)
        host.layoutSubtreeIfNeeded()
        let bitmap = try XCTUnwrap(NSBitmapImageRep(
            bitmapDataPlanes: nil, pixelsWide: 680, pixelsHigh: 560, bitsPerSample: 8, samplesPerPixel: 4, hasAlpha: true,
            isPlanar: false, colorSpaceName: .deviceRGB, bytesPerRow: 0, bitsPerPixel: 0
        ))
        bitmap.size = host.bounds.size
        host.cacheDisplay(in: host.bounds, to: bitmap)
        let image = try XCTUnwrap(bitmap.cgImage)
        var bytes = [UInt8](repeating: 0, count: image.width * image.height)
        try bytes.withUnsafeMutableBytes { buffer in
            let context = try XCTUnwrap(CGContext(
                data: buffer.baseAddress, width: image.width, height: image.height, bitsPerComponent: 8,
                bytesPerRow: image.width, space: CGColorSpaceCreateDeviceGray(),
                bitmapInfo: CGImageAlphaInfo.none.rawValue
            ))
            context.draw(image, in: CGRect(x: 0, y: 0, width: image.width, height: image.height))
        }
        return bytes
    }
}

/// Shadows as CSS draws them: with a spread, only outside of an element one can see through, or inside of it.
private struct ShadowsByCanvas: View {
    let layers: [TesseraShadow]
    let corners: TesseraCorners
    let isInset: Bool

    var body: some View {
        // Room for the farthest shadow around the element.
        let reach = isInset ? 0 : layers.map { max(abs($0.x), abs($0.y)) + $0.blur * 1.5 + max($0.spread, 0) }.max() ?? 0
        Canvas { context, size in
            let box = CGRect(origin: .zero, size: size).insetBy(dx: reach, dy: reach)
            let edge = corners.shape.path(in: box)
            // The first shadow lies on top.
            for layer in layers.reversed() {
                var context = context
                context.clip(to: edge, options: isInset ? [] : .inverse)
                if layer.blur > 0 { context.addFilter(.blur(radius: layer.blur / 2)) }
                let spread = isInset ? -layer.spread : layer.spread
                let caster = corners.grown(by: spread).shape
                    .path(in: box.insetBy(dx: -spread, dy: -spread).offsetBy(dx: layer.x, dy: layer.y))
                if isInset {
                    var around = Path(box.insetBy(dx: -box.width - layer.blur * 2, dy: -box.height - layer.blur * 2))
                    around.addPath(caster)
                    context.fill(around, with: .color(layer.color.color), style: FillStyle(eoFill: true))
                } else {
                    context.fill(caster, with: .color(layer.color.color))
                }
            }
        }
        .padding(-reach)
    }
}
#endif
