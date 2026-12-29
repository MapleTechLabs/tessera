#if os(macOS)
import SwiftUI
import XCTest
@testable import Tessera

/// Draws boxes and tells where they are.
@MainActor
final class Ruler {
    let host: TesseraHost
    private(set) var frames: [Int: CGRect] = [:]
    private let window: NSWindow
    private let view: NSView

    init(width: CGFloat, height: CGFloat?) {
        overlaysScrollBars
        let host = TesseraHost { _ in }
        self.host = host
        let page = VStack(spacing: 0) { TesseraView(host: host).fixedSize(horizontal: false, vertical: height == nil).frame(width: width, height: height); Spacer(minLength: 0) }
        view = NSHostingView(rootView: page.coordinateSpace(.named("page")).frame(width: width, height: 2000, alignment: .topLeading))
        window = HiddenWindow(CGSize(width: width, height: 2000), styleMask: .borderless)
        window.contentView = view
        host.register("box") { [unowned self] element in
            element.box().onGeometryChange(for: CGRect.self) { $0.frame(in: .named("page")) } action: { [unowned self] in
                frames[element.id] = $0
            }
        }
    }

    func apply(_ operations: [[Any]]) throws {
        let batch: [String: Any] = ["v": 4, "seq": host.sequence + 1, "ops": operations]
        try host.apply(String(decoding: JSONSerialization.data(withJSONObject: batch), as: UTF8.self))
        for _ in 0..<2 {
            view.layoutSubtreeIfNeeded()
            RunLoop.main.run(until: Date(timeIntervalSinceNow: 0.001))
        }
    }

    func close() {
        window.contentView = nil
        window.close()
    }
}

final class LayoutTests: XCTestCase {
    /// Where a browser put the same boxes: `scripts/layout-cases.ts`.
    @MainActor func testBoxesStandWhereABrowserPutsThem() throws {
        let url = try XCTUnwrap(Bundle.module.url(forResource: "layouts", withExtension: "json", subdirectory: "Fixtures"))
        let cases = try XCTUnwrap(JSONSerialization.jsonObject(with: Data(contentsOf: url)) as? [[String: Any]])
        /// Boxes, by layout, where a percentage of a size that depends on it is worked out in another order.
        let known = [50: [4, 5, 6, 7], 230: [12]]
        for (index, one) in cases.enumerated() {
            var operations: [[Any]] = []
            var expected: [Int: CGRect] = [:]
            func add(_ node: [String: Any], to parent: Int) {
                let id = expected.count + 1
                let frame = (node["frame"] as! [NSNumber]).map { CGFloat($0.doubleValue) }
                expected[id] = CGRect(x: frame[0], y: frame[1], width: frame[2], height: frame[3])
                let style: [String: Any] = ["h": "\(id)", "e": [["c": [String: Any](), "d": node["style"]!]]]
                operations += [["create", id, "ts:box"], ["props", id, ["style": style]], ["insert", parent, id, NSNull()]]
                for child in node["children"] as! [[String: Any]] { add(child, to: id) }
            }
            add(one["root"] as! [String: Any], to: 0)
            let ruler = Ruler(width: CGFloat((one["width"] as! NSNumber).doubleValue), height: (one["height"] as? NSNumber).map { CGFloat($0.doubleValue) })
            defer { ruler.close() }
            try ruler.apply(operations)
            let off = expected.keys.sorted().filter { id in
                guard let is_ = ruler.frames[id], let should = expected[id] else { return true }
                return abs(is_.minX - should.minX) > 1 || abs(is_.minY - should.minY) > 1
                    || abs(is_.width - should.width) > 1 || abs(is_.height - should.height) > 1
            }
            guard off != known[index] ?? [] else { continue }
            let found = off.map { "box \($0): \(ruler.frames[$0].map { "\($0)" } ?? "not drawn"), in a browser \(expected[$0]!)" }
            XCTFail("layout \(index), known to be off \(known[index] ?? []): \(found.joined(separator: "; "))")
        }
    }

    @MainActor private func ruler(width: CGFloat = 300, height: CGFloat? = nil, _ operations: String) throws -> Ruler {
        let ruler = Ruler(width: width, height: height)
        addTeardownBlock { @MainActor in ruler.close() }
        try ruler.apply(JSONSerialization.jsonObject(with: Data("[\(operations)]".utf8)) as! [[Any]])
        return ruler
    }

    private func style(_ declarations: String) -> String { #"{"h":"\#(declarations.hashValue)","e":[{"c":{},"d":{\#(declarations)}}]}"# }

    /// A box with text in it.
    private func label(_ id: Int, in parent: Int, _ text: String, _ declarations: String = "", box: String = "") -> String {
        ##"["create",\##(id),"ts:box"],["props",\##(id),{"style":\##(style(box))}],["create",\##(id + 1),"ts:text"],["props",\##(id + 1),{"style":\##(style(declarations))}],["create",\##(id + 2),"#text"],["text",\##(id + 2),"\##(text)"],["insert",\##(id + 1),\##(id + 2),null],["insert",\##(id),\##(id + 1),null],["insert",\##(parent),\##(id),null]"##
    }

    /// A long text gives way to its neighbours, but no further than its longest word.
    @MainActor func testTextWrapsBeforeItBreaksAWord() throws {
        let row = #"["create",1,"ts:box"],["props",1,{"style":\#(style(#""layout":"row""#))}],["insert",0,1,null],"#
        let long = "A rather long sentence about nothing much"
        let wide = try ruler(width: 1000, row + label(2, in: 1, "Unbreakable") + "," + label(5, in: 1, long))
        let word = try XCTUnwrap(wide.frames[2]).width
        let tight = try ruler(width: 160, row + label(2, in: 1, "Unbreakable") + "," + label(5, in: 1, long))
        XCTAssertEqual(try XCTUnwrap(tight.frames[2]).width, word, accuracy: 1)
        XCTAssertEqual(try XCTUnwrap(tight.frames[5]).maxX, 160, accuracy: 1)
        XCTAssertGreaterThan(try XCTUnwrap(tight.frames[5]).height, try XCTUnwrap(wide.frames[5]).height * 2)
        // One that is cut off may go to nothing.
        let cut = try ruler(width: 160, row + label(2, in: 1, "Unbreakable", #""truncate":true"#, box: #""overflow":"clip""#) + "," + label(5, in: 1, long, #""whiteSpace":"nowrap""#, box: #""shrink":0"#))
        XCTAssertLessThan(try XCTUnwrap(cut.frames[2]).width, 1)
    }

    /// The word that needs the most room is not always the one with the most letters.
    @MainActor func testTextKeepsItsWidestWordWhole() throws {
        let row = #"["create",1,"ts:box"],["props",1,{"style":\#(style(#""layout":"row""#))}],["insert",0,1,null],"#
        let word = try XCTUnwrap(ruler(width: 1000, row + label(2, in: 1, "WWWW")).frames[2]).width
        let tight = try ruler(width: 20, row + label(2, in: 1, "iiiiii WWWW iiiii"))
        XCTAssertEqual(try XCTUnwrap(tight.frames[2]).width, word, accuracy: 1)
    }

    /// Text is as high as its lines, whatever the font.
    @MainActor func testLinesHaveTheHeightOfTheStyle() throws {
        let one = try ruler(label(1, in: 0, "One line", #""fontSize":14,"lineHeight":30"#))
        XCTAssertEqual(try XCTUnwrap(one.frames[1]).height, 30, accuracy: 1)
        let two = try ruler(width: 40, label(1, in: 0, "Two lines", #""fontSize":14,"lineHeight":{"multiple":2}"#))
        XCTAssertEqual(try XCTUnwrap(two.frames[1]).height, 56, accuracy: 1.5)
    }

    /// The type of a box is that of the words inside of it.
    @MainActor func testTypeIsInherited() throws {
        let inner = label(2, in: 1, "Words")
        let small = try ruler(#"["create",1,"ts:box"],["props",1,{"style":\#(style(#""layout":"row","fontSize":10"#))}],["insert",0,1,null],"# + inner)
        let large = try ruler(#"["create",1,"ts:box"],["props",1,{"style":\#(style(#""layout":"row","fontSize":30"#))}],["insert",0,1,null],"# + inner)
        XCTAssertEqual(try XCTUnwrap(large.frames[2]).width / XCTUnwrap(small.frames[2]).width, 3, accuracy: 0.5)
    }

    /// So is that of an app's own view, with or without a style of its own.
    @MainActor func testSurfaceHasTheTypeAroundIt() throws {
        func width(_ size: Int, _ props: String) throws -> CGFloat {
            let ruler = Ruler(width: 1000, height: nil)
            defer { ruler.close() }
            ruler.host.register("word") { Text(verbatim: "Words").modifier($0.surface).fixedSize() }
            let operations = #"["create",1,"ts:box"],["props",1,{"style":\#(style(#""layout":"row","fontSize":\#(size)"#))}],["insert",0,1,null],["create",2,"ts:word"],["props",2,{\#(props)}],["insert",1,2,null],["create",3,"ts:box"],["props",3,{"style":\#(style(#""width":10,"height":10"#))}],["insert",1,3,null]"#
            try ruler.apply(JSONSerialization.jsonObject(with: Data("[\(operations)]".utf8)) as! [[Any]])
            return try XCTUnwrap(ruler.frames[3]).minX
        }
        for props in ["", #""style":\#(style(#""opacity":1"#))"#] {
            XCTAssertEqual(try width(30, props) / width(10, props), 3, accuracy: 0.5, props)
        }
    }

    /// Of a long list only what is near the window is made, and its cells stand as they would in a short one.
    @MainActor func testLongListsAreLazy() throws {
        for layout in [#""layout":"grid","columns":3,"columnGap":6,"rowGap":6"#, #""layout":"column","rowGap":6"#] {
            var operations = #"["create",1,"ts:box"],["props",1,{"style":\#(style(#""overflow":"scrollY","height":200"#))}],["create",2,"ts:box"],["props",2,{"style":\#(style(layout))}],["insert",1,2,null],["insert",0,1,null]"#
            for index in 0..<200 {
                let id = 10 + index
                operations += #",["create",\#(id),"ts:box"],["props",\#(id),{"style":\#(style(#""height":\#(index % 3 == 0 ? 40 : 30)"#))}],["insert",2,\#(id),null]"#
            }
            let ruler = try ruler(operations)
            XCTAssertLessThan(ruler.frames.count, 80, layout)
            let second = try XCTUnwrap(ruler.frames[layout.contains("grid") ? 13 : 11])
            XCTAssertEqual(second.minY, 46, accuracy: 0.6, layout)
            XCTAssertEqual(second.width, layout.contains("grid") ? 96 : 300, accuracy: 0.6, layout)
        }
    }

    /// A percentage is of the window, and a pinned child stands over the whole list, however long that is.
    @MainActor func testLongListsKeepPercentagesAndPins() throws {
        for count in [10, 40] {
            var operations = #"["create",1,"ts:box"],["props",1,{"style":\#(style(#""overflow":"scrollY","height":200,"paddingTop":20"#))}],["insert",0,1,null]"#
            for id in 2..<(count + 2) {
                operations += #",["create",\#(id),"ts:box"],["props",\#(id),{"style":\#(style(#""height":"50%","shrink":0"#))}],["insert",1,\#(id),null]"#
            }
            let ruler = try ruler(operations)
            XCTAssertEqual(ruler.frames[2], CGRect(x: 0, y: 20, width: 300, height: 90), "\(count)")
            XCTAssertEqual(ruler.frames[3], CGRect(x: 0, y: 110, width: 300, height: 90), "\(count)")
            try ruler.apply(JSONSerialization.jsonObject(with: Data(#"[["create",99,"ts:box"],["props",99,{"style":\#(style(#""pin":{"anchor":"topStart","offsetX":7,"offsetY":3},"width":10,"height":10"#))}],["insert",1,99,null]]"#.utf8)) as! [[Any]])
            XCTAssertEqual(ruler.frames[99], CGRect(x: 7, y: 3, width: 10, height: 10), "\(count)")
        }
        // Columns that may be of no width at all.
        XCTAssertEqual(TesseraArrangement.Columns.atLeast(0, collapses: false).count(in: 300, gap: 0, items: 3), 300)
    }

    /// A strip is as wide as its page, whatever is in it.
    @MainActor func testStripsDoNotWidenThePage() throws {
        let ruler = try ruler(#"["create",1,"ts:box"],["props",1,{"style":\#(style(#""layout":"row","overflow":"scrollX","columnGap":10"#))}],["insert",0,1,null],"# + (2..<12).map { #"["create",\#($0),"ts:box"],["props",\#($0),{"style":\#(style(#""width":"50%","height":40,"shrink":0"#))}],["insert",1,\#($0),null]"# }.joined(separator: ","))
        XCTAssertEqual(ruler.frames[1], CGRect(x: 0, y: 0, width: 300, height: 40))
        XCTAssertEqual(ruler.frames[3], CGRect(x: 160, y: 0, width: 150, height: 40))
    }

    /// A view of the app's own says where it stands, sizes what is in it, and is a box if it wants to.
    @MainActor func testRegisteredViewsPlaceThemselves() throws {
        let ruler = Ruler(width: 300, height: nil)
        defer { ruler.close() }
        ruler.host.register("fan") { element in
            element.box().tesseraPlacement(TesseraPlacement(
                width: .points(80), margin: EdgeInsets(top: 0, leading: 20, bottom: 0, trailing: 0)
            ))
        }
        ruler.host.register("stack") { element in HStack(spacing: 4) { element.children } }
        let operations = #"["create",1,"ts:box"],["props",1,{"style":\#(style(#""layout":"row""#))}],["insert",0,1,null],["create",2,"ts:fan"],["props",2,{"style":\#(style(#""width":10,"paddingStart":5"#))}],["insert",1,2,null],["create",3,"ts:box"],["props",3,{"style":\#(style(#""height":30"#))}],["insert",2,3,null],["create",4,"ts:stack"],["insert",1,4,null],["create",5,"ts:box"],["props",5,{"style":\#(style(#""width":40,"height":12"#))}],["insert",4,5,null],["create",6,"ts:box"],["props",6,{"style":\#(style(#""hidden":true"#))}],["insert",4,6,null],["create",7,"ts:box"],["props",7,{"style":\#(style(#""width":25,"height":30"#))}],["insert",4,7,null]"#
        try ruler.apply(JSONSerialization.jsonObject(with: Data("[\(operations)]".utf8)) as! [[Any]])
        XCTAssertEqual(ruler.frames[3], CGRect(x: 25, y: 0, width: 75, height: 30))
        XCTAssertEqual(ruler.frames[5], CGRect(x: 100, y: 9, width: 40, height: 12))
        XCTAssertEqual(ruler.frames[7], CGRect(x: 144, y: 0, width: 25, height: 30))
    }

    /// A view that asks for no end of room gets what a line has, as `100%` would. Sharing that out once never ended.
    @MainActor func testEndlessViewsTakeTheRoomThereIs() throws {
        func frames(_ line: String, _ endless: String = "", _ box: String = #""width":60,"height":20,"shrink":0"#) throws -> [Int: CGRect] {
            let ruler = Ruler(width: 300, height: nil)
            defer { ruler.close() }
            var found: [Int: CGRect] = [:]
            ruler.host.register("endless") { element in
                Color.clear
                    .frame(idealWidth: .infinity, maxWidth: .infinity, idealHeight: 20, maxHeight: 20)
                    .modifier(element.surface)
                    .onGeometryChange(for: CGRect.self) { $0.frame(in: .named("page")) } action: { found[element.id] = $0 }
            }
            ruler.host.register("tall") { element in
                Color.clear
                    .frame(idealWidth: 20, maxWidth: 20, idealHeight: .infinity, maxHeight: .infinity)
                    .onGeometryChange(for: CGRect.self) { $0.frame(in: .named("page")) } action: { found[element.id] = $0 }
            }
            let kind = line.contains("column") ? "tall" : "endless"
            let operations = #"["create",1,"ts:box"],["props",1,{"style":\#(style(line))}],["insert",0,1,null],["create",2,"ts:\#(kind)"],["props",2,{"style":\#(style(endless))}],["insert",1,2,null],["create",3,"ts:box"],["props",3,{"style":\#(style(box))}],["insert",1,3,null]"#
            try ruler.apply(JSONSerialization.jsonObject(with: Data("[\(operations)]".utf8)) as! [[Any]])
            return found.merging(ruler.frames) { $1 }
        }
        let row = try frames(#""layout":"row""#)
        XCTAssertEqual(row[2], CGRect(x: 0, y: 0, width: 240, height: 20))
        XCTAssertEqual(row[3], CGRect(x: 240, y: 0, width: 60, height: 20))
        // It has a line of its own where lines wrap.
        let wrapped = try frames(#""layout":"row","wrap":true"#)
        XCTAssertEqual(wrapped[2], CGRect(x: 0, y: 0, width: 300, height: 20))
        XCTAssertEqual(wrapped[3], CGRect(x: 0, y: 20, width: 60, height: 20))
        let growing = try frames(#""layout":"row""#, #""grow":1"#)
        XCTAssertEqual(growing[2]?.width, 240)
        let column = try frames(#""layout":"column","height":100"#)
        XCTAssertEqual(column[2]?.height, 80)
        XCTAssertEqual(column[3], CGRect(x: 0, y: 80, width: 60, height: 20))
    }
}
#endif
