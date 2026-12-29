import SwiftUI
import XCTest
@testable import Tessera

final class PictureTests: XCTestCase {
    private func drawing(_ inside: String, _ root: String = #"viewBox="0 0 24 24""#) throws -> Drawing {
        try XCTUnwrap(Drawing(Data(#"<svg xmlns="http://www.w3.org/2000/svg" \#(root)>\#(inside)</svg>"#.utf8)))
    }

    func testReadsAnInlineSVGInEitherEncoding() throws {
        let svg = #"<svg xmlns="http://www.w3.org/2000/svg" width="16" height="8" viewBox="0 0 32 16"><path d="M0 0h32v16z"/></svg>"#
        let plain = try XCTUnwrap(svg.addingPercentEncoding(withAllowedCharacters: .alphanumerics))
        for address in [
            "data:image/svg+xml,\(plain)", "data:image/svg+xml;utf8,\(svg)",
            "data:image/svg+xml;base64,\(Data(svg.utf8).base64EncodedString())",
        ] {
            let picture = try XCTUnwrap(Picture(inline: address), address)
            XCTAssertEqual(picture.size, CGSize(width: 16, height: 8))
            guard case .drawing(let drawing) = picture else { return XCTFail(address) }
            XCTAssertEqual(drawing.box, CGRect(x: 0, y: 0, width: 32, height: 16))
            XCTAssertEqual(drawing.shapes.first?.path.boundingRect, CGRect(x: 0, y: 0, width: 32, height: 16))
        }
        XCTAssertNil(Picture(inline: "data:image/png;base64,AAAA"))
        XCTAssertNil(Picture(inline: "https://example.com/a.svg"))
    }

    #if os(macOS)
    /// A photo is often stored lying on its side, with a note of how to turn it.
    func testBitmapsAreUnpackedAndTurned() throws {
        let space = CGColorSpace(name: CGColorSpace.sRGB)!
        let context = CGContext(
            data: nil, width: 6, height: 4, bitsPerComponent: 8, bytesPerRow: 0, space: space,
            bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue
        )!
        context.setFillColor(CGColor(red: 1, green: 0, blue: 0, alpha: 1))
        context.fill(CGRect(x: 0, y: 0, width: 3, height: 4))
        let data = NSMutableData()
        let file = CGImageDestinationCreateWithData(data, "public.png" as CFString, 1, nil)!
        CGImageDestinationAddImage(file, context.makeImage()!, [kCGImagePropertyOrientation: 6] as CFDictionary)
        XCTAssertTrue(CGImageDestinationFinalize(file))
        guard case .bitmap(let image)? = Picture(data as Data) else { return XCTFail("no bitmap") }
        XCTAssertEqual([image.width, image.height], [4, 6])
        let pixels = NSBitmapImageRep(cgImage: image)
        XCTAssertEqual(pixels.colorAt(x: 1, y: 0)?.alphaComponent, 1)
        XCTAssertEqual(pixels.colorAt(x: 1, y: 5)?.alphaComponent, 0)
    }
    #endif

    /// A long page loads its first pictures, and the others as they come near.
    @MainActor
    func testLoadsPicturesNearTheScreen() async throws {
        let folder = FileManager.default.temporaryDirectory.appending(path: UUID().uuidString)
        try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
        defer { try? FileManager.default.removeItem(at: folder) }
        let svg = Data(#"<svg xmlns="http://www.w3.org/2000/svg" width="9" height="9"><rect width="9" height="9"/></svg>"#.utf8)
        func address(_ index: Int) -> String { folder.appending(path: "\(index).svg").absoluteString }
        for index in 0..<20 { try svg.write(to: folder.appending(path: "\(index).svg")) }
        let stage = Stage()
        defer { stage.close() }
        let rows = (0..<20).map { index in
            #"["create",\#(index + 2),"ts:image"],["props",\#(index + 2),{"src":"\#(address(index))","style":{"h":"i","e":[{"c":{},"d":{"height":500,"shrink":0}}]}}],["insert",1,\#(index + 2),null]"#
        }
        try stage.apply(##"["create",1,"ts:box"],["props",1,{"style":{"h":"s","e":[{"c":{},"d":{"layout":"column","width":"full","height":"full","overflow":"scrollY"}}]}}],\##(rows.joined(separator: ",")),["insert",0,1,null]"##)
        for _ in 0..<40 where Pictures.ready(address(3)) == nil {
            try await Task.sleep(for: .milliseconds(20))
            stage.draw()
        }
        XCTAssertNotNil(Pictures.ready(address(0)))
        XCTAssertNotNil(Pictures.ready(address(3)))
        XCTAssertNil(Pictures.ready(address(12)))
        XCTAssertNil(Pictures.ready(address(19)))
    }

    /// Only a small inline picture is unpacked while drawing.
    func testLargeInlinePicturesAreUnpackedAside() async throws {
        func address(_ lines: Int) -> String {
            let path = "M0 0" + String(repeating: "h9v9", count: lines)
            return "data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg' width='9' height='7'><path d='\(path)'/></svg>"
        }
        XCTAssertNotNil(Pictures.ready(address(100)))
        let large = address(10_000)
        XCTAssertNil(Pictures.ready(large))
        let picture = await Pictures.shared.picture(large)
        XCTAssertEqual(picture?.size, CGSize(width: 9, height: 7))
        XCTAssertNotNil(Pictures.ready(large))
        let broken = await Pictures.shared.picture("data:image/png;base64," + String(repeating: "A", count: 40_000))
        XCTAssertNil(broken)
    }

    func testShapesInheritTheirInk() throws {
        let shapes = try drawing(#"""
        <defs><path d="M0 0h9"/></defs>
        <g fill="none" stroke="currentColor" stroke-width="2" opacity="0.5">
          <circle cx="12" cy="12" r="4"/><path d="M1 1L2 2" style="stroke: #f00; opacity: .5"/>
        </g>
        <rect width="4" height="4"/>
        """#).shapes
        XCTAssertEqual(shapes.count, 3)
        XCTAssertNil(shapes[0].fill)
        XCTAssertEqual(shapes[0].line, .current)
        XCTAssertEqual(shapes[0].stroke.lineWidth, 2)
        XCTAssertEqual(shapes[0].path.boundingRect, CGRect(x: 8, y: 8, width: 8, height: 8))
        XCTAssertEqual(shapes[1].line, .color(TesseraColor(r: 1, g: 0, b: 0, a: 1)))
        XCTAssertEqual(shapes[1].opacity, 0.25)
        XCTAssertEqual(shapes[2].fill, .color(TesseraColor(r: 0, g: 0, b: 0, a: 1)))
    }

    func testTransformsApplyFromTheInsideOut() throws {
        let shapes = try drawing(#"""
        <g transform="translate(10 0)"><rect width="2" height="2" transform="scale(2) translate(1,1)"/></g>
        <rect x="1" width="2" height="4" transform="rotate(90)"/>
        """#).shapes
        XCTAssertEqual(shapes[0].path.boundingRect, CGRect(x: 12, y: 2, width: 4, height: 4))
        let turned = shapes[1].path.boundingRect
        XCTAssertEqual(turned.minX, -4, accuracy: 0.001)
        XCTAssertEqual(turned.minY, 1, accuracy: 0.001)
    }

    func testPathCommands() throws {
        for (path, box) in [
            ("m2 2 4 0 0 4z", CGRect(x: 2, y: 2, width: 4, height: 4)),
            ("M1e1 0H20V1.5.5", CGRect(x: 10, y: 0, width: 10, height: 1.5)),
            ("M0 5a5 5 0 0110 0", CGRect(x: 0, y: 0, width: 10, height: 5)),
            ("M1e+1 0H2E+1V1.5e-0", CGRect(x: 10, y: 0, width: 10, height: 1.5)),
            // What is no command ends the path. This letter is two in upper case.
            ("M0 0h4v4 ß 9 9", CGRect(x: 0, y: 0, width: 4, height: 4)),
        ] {
            let found = try drawing(#"<path d="\#(path)"/>"#).shapes[0].path.boundingRect
            for (one, other) in [
                (found.minX, box.minX), (found.minY, box.minY), (found.width, box.width), (found.height, box.height),
            ] { XCTAssertEqual(one, other, accuracy: 0.05, path) }
        }
    }

    /// Unlike a line, which is a dot with round ends.
    func testArcToWhereItStartsIsNothing() throws {
        let dots = try [("a4 4 0 0 1 0 0", true), ("a0 4 0 0 1 4 0", false), ("l0 0", false)].map { path, isEmpty in
            let shape = try drawing(#"<path d="M5 5\#(path)" stroke="red" stroke-width="2" stroke-linecap="round"/>"#).shapes[0]
            return shape.path.strokedPath(shape.stroke).boundingRect.isEmpty == isEmpty
        }
        XCTAssertEqual(dots, [true, true, true])
    }

    #if os(macOS)
    private static let wide =
        "data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 40 20'><rect width='40' height='20' fill='red'/></svg>"

    /// The size of what is red in a 300 x 400 window.
    @MainActor private func red(_ props: String, around: String = "") throws -> CGSize {
        let stage = Stage()
        defer { stage.close() }
        try stage.apply(#"""
        ["create",1,"ts:box"],["props",1,{"style":{"h":"r","e":[{"c":{},"d":{"align":"start"\#(around)}}]}}],
        ["create",2,"ts:image"],["props",2,{"src":"\#(Self.wide)",\#(props)}],["insert",1,2,null],["insert",0,1,null]
        """#)
        return stage.extent { $0.redComponent > 0.8 && $0.greenComponent < 0.4 && $0.alphaComponent > 0.5 }
    }

    /// A page that goes away stops waiting for its pictures. They still arrive, and are there when it is back.
    @MainActor
    func testDrawsAPictureThatArrivedWhileItWasAway() throws {
        let stage = Stage()
        defer { stage.close() }
        // Too long to be read while drawing.
        let long = Self.wide.replacing("40 20'>", with: "40 20'><path d='M0 0\(String(repeating: "h0", count: 20_000))'/>")
        try stage.host.apply(#"""
        {"v":4,"seq":1,"reset":false,"ops":[["create",1,"ts:image"],
        ["props",1,{"src":"\#(long)","style":{"h":"i","e":[{"c":{},"d":{"width":40}}]}}],["insert",0,1,null]]}
        """#)
        let page = stage.window.contentView
        page?.layoutSubtreeIfNeeded()
        stage.window.contentView = nil
        // The main thread waits, so the view hears of nothing before the picture is there.
        let arrived = DispatchSemaphore(value: 0)
        Task.detached {
            _ = await Pictures.shared.picture(long)
            arrived.signal()
        }
        arrived.wait()
        stage.draw()
        stage.window.contentView = page
        stage.draw(80)
        let red = stage.extent { $0.redComponent > 0.8 && $0.greenComponent < 0.4 && $0.alphaComponent > 0.5 }
        XCTAssertEqual(red, CGSize(width: 40, height: 20))
    }

    @MainActor
    func testKeepsItsShape() throws {
        func style(_ text: String) -> String { #""style":{"h":"i","e":[{"c":{},"d":{\#(text)}}]}"# }
        XCTAssertEqual(try red(#""alt":"""#), CGSize(width: 40, height: 20))
        XCTAssertEqual(try red(style(#""width":100"#)), CGSize(width: 100, height: 50))
        XCTAssertEqual(try red(style(#""height":100"#)), CGSize(width: 200, height: 100))
        XCTAssertEqual(try red(style(#""width":100,"height":100"#)), CGSize(width: 100, height: 100))
        XCTAssertEqual(try red(style(#""width":100,"height":100,"objectFit":"contain""#)), CGSize(width: 100, height: 50))
    }

    /// A template is drawn in the colour of the text around it, whatever its own is.
    @MainActor
    func testTemplateTakesTheTextColor() throws {
        XCTAssertEqual(try red(#""template":true"#, around: #","color":[0,0,1,1]"#), .zero)
        XCTAssertEqual(try red(#""template":true"#, around: #","color":[1,0,0,1]"#), CGSize(width: 40, height: 20))
    }
    #endif
}

#if os(macOS)
/// Elements that change what is inside of them and are no box themselves.
final class BoxlessTests: XCTestCase {
    /// A row of two red boxes, the second inside of a `blank` element that draws them blue.
    @MainActor
    func testChildrenStandAmongTheSiblingsAndAreRestyled() throws {
        let stage = Stage()
        defer { stage.close() }
        stage.host.register("blank", isBox: false) { ctx in
            let isOn = ctx.bool("on")
            ctx.passingDown { inherited in
                guard isOn else { return }
                inherited.restyles.append(TesseraRestyle("blue") { _, style in
                    style.background = TesseraColor(r: 0, g: 0, b: 1, a: 1)
                })
            }
            .passthrough
        }
        let box = #"{"style":{"h":"b","e":[{"c":{},"d":{"grow":1,"height":40,"background":[1,0,0,1]}}]}}"#
        try stage.apply(#"""
        ["create",1,"ts:box"],["props",1,{"style":{"h":"r","e":[{"c":{},"d":{"layout":"row","width":300}}]}}],
        ["create",2,"ts:box"],["props",2,\#(box)],["create",3,"ts:blank"],["create",4,"ts:box"],["props",4,\#(box)],
        ["insert",3,4,null],["insert",1,2,null],["insert",1,3,null],["insert",0,1,null]
        """#)
        func red() -> CGSize { stage.extent { $0.redComponent > 0.8 && $0.blueComponent < 0.4 && $0.alphaComponent > 0.5 } }
        func blue() -> CGSize { stage.extent { $0.blueComponent > 0.8 && $0.redComponent < 0.4 && $0.alphaComponent > 0.5 } }
        XCTAssertEqual(red(), CGSize(width: 300, height: 40))
        try stage.apply(#"["props",3,{"on":true}]"#)
        XCTAssertEqual(red(), CGSize(width: 150, height: 40))
        XCTAssertEqual(blue(), CGSize(width: 150, height: 40))
        try stage.apply(#"["props",3,{"style":{"h":"n","e":[{"c":{},"d":{"hidden":true}}]}}]"#)
        XCTAssertEqual(red(), CGSize(width: 300, height: 40))
        XCTAssertEqual(blue(), .zero)
    }

    @MainActor
    func testRestyledBoxesClip() throws {
        let stage = Stage()
        defer { stage.close() }
        stage.host.register("cut", isBox: false) { ctx in
            ctx.passingDown {
                $0.restyles.append(TesseraRestyle("cut") { node, style in if node.id == 2 { style.overflow = .clip } })
            }
            .passthrough
        }
        for (tag, width) in [("ts:cut", 40.0), ("ts:none", 100)] {
            try stage.apply(#"""
            ["create",1,"\#(tag)"],["create",2,"ts:box"],["props",2,{"style":{"h":"o","e":[{"c":{},"d":{"width":40,"height":40}}]}}],
            ["create",3,"ts:box"],["props",3,{"style":{"h":"i","e":[{"c":{},"d":{"width":100,"height":20,"shrink":0,"background":[1,0,0,1]}}]}}],
            ["insert",2,3,null],["insert",1,2,null],["insert",0,1,null]
            """#, reset: true)
            let red = stage.extent { $0.redComponent > 0.8 && $0.blueComponent < 0.4 && $0.alphaComponent > 0.5 }
            XCTAssertEqual(red, CGSize(width: width, height: 20), tag)
        }
    }

    /// Bars in place of words that take no room at all.
    @MainActor
    func testBarsWithoutAHeight() throws {
        let stage = Stage()
        defer { stage.close() }
        stage.host.register("loading", isBox: false) { ctx in
            ctx.passingDown { $0.text.bars = TesseraColor(r: 0, g: 0, b: 1, a: 1) }.passthrough
        }
        try stage.apply(##"""
        ["create",1,"ts:loading"],["create",2,"ts:text"],["create",3,"#text"],["text",3,"Words"],
        ["props",2,{"style":{"h":"a","e":[{"c":{},"d":{"fontSize":20,"lineHeight":30}}]}}],
        ["insert",2,3,null],["insert",1,2,null],["insert",0,1,null]
        """##)
        func bars() -> CGSize { stage.extent { $0.blueComponent > 0.8 && $0.redComponent < 0.4 && $0.alphaComponent > 0.5 } }
        XCTAssertEqual(bars().height, 19, accuracy: 1)
        for height in [#""fontSize":20,"lineHeight":0"#, #""fontSize":0"#] {
            try stage.apply(#"["props",2,{"style":{"h":"\#(height.count)","e":[{"c":{},"d":{\#(height)}}]}}]"#)
            XCTAssertEqual(bars(), .zero, height)
        }
    }
}
#endif
