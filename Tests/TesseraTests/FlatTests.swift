#if os(macOS)
import SwiftUI
import XCTest
@testable import Tessera

/// What is drawn as one looks and works as if each element were a view.
final class FlatTests: XCTestCase {
    @MainActor private func stage(_ ops: [String]) throws -> Stage {
        let stage = Stage()
        addTeardownBlock { @MainActor in stage.close() }
        try stage.apply(ops.joined(separator: ","))
        return stage
    }

    /// An element with a style, in another one. The first stands in the root.
    private func make(_ tag: String, _ id: Int, in parent: Int, _ style: String) -> String {
        ##"["create",\##(id),"ts:\##(tag)"],["props",\##(id),{"style":{"h":"\##(id)","e":[{"c":{},"d":{\##(style)}}]}}],["insert",\##(parent),\##(id),null]"##
    }

    private func text(_ id: Int, in parent: Int, _ words: String, _ style: String = "") -> String {
        make("text", id, in: parent, #""color":[0,0,0,1]"# + (style.isEmpty ? "" : "," + style))
            + ##",["create",\##(id + 1),"#text"],["text",\##(id + 1),"\##(words)"],["insert",\##(id),\##(id + 1),null]"##
    }

    private static let round = #""radiusTopStart":12,"radiusTopEnd":12,"radiusBottomStart":12,"radiusBottomEnd":12"#
    private let red = #""background":[1,0,0,1]"#, blue = #""background":[0,0,1,1]"#
    private static func isRed(_ color: NSColor) -> Bool { color.redComponent > 0.8 && color.greenComponent < 0.35 && color.blueComponent < 0.35 }
    private static func isBlue(_ color: NSColor) -> Bool { color.blueComponent > 0.8 && color.redComponent < 0.35 && color.greenComponent < 0.35 }

    /// The mean difference of two pictures, of 255.
    private func apart(_ one: Data, _ other: Data) -> Double {
        Double(zip(one, other).reduce(0) { $0 + abs(Int($1.0) - Int($1.1)) }) / Double(max(one.count, 1))
    }

    @MainActor func testLooksAsViewsDo() throws {
        let icon = "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='24' height='24'%3E%3Cpath d='M2 2h20v20H2z' fill='%230a0'/%3E%3C/svg%3E"
        let looks: [String: [String]] = [
            "paint": [make("box", 10, in: 1, red + #","height":60,\#(Self.round),"borderWidth":3,"borderColor":[0,0,0,1]"#), make("box", 11, in: 1, blue + #","width":80,"height":30,"opacity":0.5,"marginTop":10"#)],
            "clip": [make("box", 10, in: 1, #""overflow":"clip",\#(Self.round),"width":100,"height":100"#), make("box", 11, in: 10, red + #","width":200,"height":200"#)],
            "row": [make("box", 10, in: 1, #""layout":"row","columnGap":8,"align":"center","justify":"between""#), make("box", 11, in: 10, red + #","width":40,"height":40"#), text(20, in: 10, "Between"), make("box", 12, in: 10, blue + #","width":20,"height":20"#)],
            "words": [text(20, in: 1, "A text that is long enough to need more than a single line of this narrow screen", #""fontSize":17,"lineHeight":26"#), text(30, in: 1, "Heavy", #""fontWeight":700,"fontSize":24"#)],
            "clamped": [text(20, in: 1, "A text that is long enough to need more than a single line of this narrow screen", #""lineClamp":1"#)],
            "cut words": [text(20, in: 1, "MMMMMMMMMMMMMMMMMMMM", #""overflow":"clip","width":90,"height":40,"whiteSpace":"nowrap","fontSize":60,"fontWeight":900"#)],
            "icon in the colour of its text": [make("image", 10, in: 1, #""width":48,"height":48,"color":[1,0,0,1]"#), #"["props",10,{"src":"\#(icon.replacingOccurrences(of: "%230a0'", with: "currentColor' opacity='0.5'"))"}]"#],
            "icon": [make("image", 10, in: 1, #""width":48,"height":48"#), #"["props",10,{"src":"\#(icon)"}]"#],
        ]
        for (name, ops) in looks {
            let all = [make("box", 1, in: 0, #""paddingTop":16,"paddingStart":16,"paddingEnd":16,"rowGap":8"#)] + ops
            let flat = try stage(all).picture
            Flattener.most = 0
            defer { Flattener.most = 80 }
            let views = try stage(all).picture
            XCTAssertLessThan(apart(flat, views), 1.5, name)
            XCTAssertGreaterThan(apart(flat, try stage([make("box", 1, in: 0, "")]).picture), 0.2, "nothing drawn: " + name)
        }
    }

    /// Also over children that are none, one or many in the layout.
    @MainActor func testDividesAsViewsDo() throws {
        func box(_ id: Int, in parent: Int, _ style: String = "") -> String { make("box", id, in: parent, blue + #","height":30"# + style) }
        let slot = #"["create",20,"ts:slot"],["insert",1,20,null]"#
        let children: [String: [String]] = [
            "plain": [box(10, in: 1), box(11, in: 1), box(12, in: 1)],
            "contents": [box(10, in: 1), make("box", 20, in: 1, #""layout":"contents""#), box(21, in: 20), box(22, in: 20), box(12, in: 1)],
            "slot": [box(10, in: 1), slot, box(21, in: 20), box(22, in: 20), box(12, in: 1)],
            "hidden": [box(10, in: 1), box(11, in: 1, #","hidden":true"#), box(12, in: 1), box(13, in: 1)],
        ]
        func look(_ ops: [String], _ line: String) throws -> Data {
            try stage([make("box", 1, in: 0, #""layout":"column","rowGap":9"# + line)] + ops).picture
        }
        for (name, ops) in children {
            let line = #","divideColor":[1,0,0,1]"#
            let flat = try look(ops, line)
            XCTAssertNotEqual(flat, try look(ops, ""), "no lines: " + name)
            Flattener.most = 0
            defer { Flattener.most = 80 }
            XCTAssertLessThan(apart(flat, try look(ops, line)), 0.05, name)
        }
    }

    /// A button in a drawing is a view over it, where the layout has its place.
    @MainActor func testButtonsStandInTheirPlace() throws {
        let stage = try stage([
            make("box", 1, in: 0, red + #","paddingTop":40,"paddingStart":40,"width":200,"height":140"#), make("pressable", 10, in: 1, blue + #","width":60,"height":60"#),
            #"["events",10,["press"]]"#,
        ])
        XCTAssertEqual(stage.extent(Self.isBlue), CGSize(width: 60, height: 60))
        stage.click(20, 20)
        XCTAssertEqual(stage.sent.filter { $0.contains("press") }, [], "beside it")
        stage.click(70, 70)
        XCTAssertTrue(stage.sent.contains { $0.contains(#""press""#) }, "\(stage.sent)")
    }

    /// All views lie over a drawing, so what covers or cuts off one has to be a view as well.
    @MainActor func testCoversAndCutsOffTheViewsInIt() throws {
        let covered = try stage([
            make("box", 1, in: 0, #""width":100,"height":100"#), make("pressable", 10, in: 1, blue + #","width":60,"height":60"#),
            make("box", 11, in: 1, red + #","pin":{"top":0,"start":0},"width":60,"height":30,"zIndex":1"#),
        ])
        XCTAssertEqual(covered.extent(Self.isBlue), CGSize(width: 60, height: 30))
        let cut = try stage([
            make("box", 1, in: 0, #""width":100"#), make("box", 2, in: 1, #""width":30,"height":30,"overflow":"clip""#),
            make("pressable", 10, in: 2, blue + #","width":60,"height":60,"shrink":0"#),
        ])
        XCTAssertEqual(cut.extent(Self.isBlue), CGSize(width: 30, height: 30))
    }

    /// Also where its own depth says nothing of it, or puts it under the drawing.
    @MainActor func testKeepsTheOrderOfViewsAndDrawing() throws {
        let pinned = try stage([
            make("box", 1, in: 0, #""width":100,"height":100"#), make("pressable", 10, in: 1, blue + #","width":60,"height":60"#),
            make("box", 11, in: 1, red + #","pin":{"top":0,"start":0},"width":60,"height":30,"zIndex":0"#),
        ])
        XCTAssertEqual(pinned.extent(Self.isBlue), CGSize(width: 60, height: 30))
        let under = try stage([
            make("box", 1, in: 0, #""width":100,"height":100"#), make("box", 11, in: 1, red + #","width":60,"height":30"#),
            make("pressable", 10, in: 1, blue + #","width":60,"height":60,"marginTop":-30,"zIndex":-1"#),
        ])
        XCTAssertEqual(under.extent(Self.isRed), CGSize(width: 60, height: 30))
        XCTAssertEqual(under.extent(Self.isBlue), CGSize(width: 60, height: 30))
    }

    /// The app may move what the element's own style does not.
    @MainActor func testMovesWhatARestyleMoves() throws {
        let stage = Stage()
        addTeardownBlock { @MainActor in stage.close() }
        stage.host.register("larger") { element in
            element.passingDown { $0.restyles.append(TesseraRestyle("larger") { node, style in if node.id == 10 { style.scale = 2 } }) }.box()
        }
        try stage.apply([
            make("larger", 1, in: 0, #""padding":0,"paddingTop":60,"paddingStart":60,"width":200,"height":200"#),
            make("box", 10, in: 1, red + #","width":40,"height":40"#),
        ].joined(separator: ","))
        XCTAssertEqual(stage.extent(Self.isRed), CGSize(width: 80, height: 80))
    }

    /// A picture of words says nothing by itself. Buttons in it speak for themselves.
    @MainActor func testSaysItsWords() throws {
        let stage = try stage([
            make("box", 1, in: 0, ""), text(20, in: 1, "Worth"), text(30, in: 1, "Cards"), #"["props",30,{"heading":2}]"#,
            make("pressable", 40, in: 1, ""), text(41, in: 40, "Sell"),
        ])
        var said: [FlatView.Spoken] = [], holes: [Int] = []
        let window = HiddenWindow(CGSize(width: 200, height: 200))
        defer { window.close() }
        let view = NSHostingView(rootView: Reader(node: try XCTUnwrap(stage.host.nodes[1])) {
            (said, holes) = ($0?.spoken ?? [], $0?.holes.map(\.node.id) ?? [])
        })
        window.contentView = view
        view.layoutSubtreeIfNeeded()
        XCTAssertEqual(said.map(\.words), ["Worth", "Cards"])
        XCTAssertEqual(said.map(\.isHeading), [false, true])
        XCTAssertEqual(holes, [40])
        // What is not to be seen is not said either.
        try stage.apply(##"["create",50,"ts:text"],["props",50,{"style":{"h":"50","e":[{"c":{},"d":{"hidden":true}}]}}],["create",51,"#text"],["text",51," hidden"],["insert",50,51,null],["insert",20,50,null]"##)
        view.layoutSubtreeIfNeeded()
        XCTAssertEqual(said.map(\.words), ["Worth", "Cards"])
    }

    private struct Reader: View {
        let node: TesseraNode
        let read: (FlatView?) -> Void
        private let resolver = TesseraResolver()
        private let flattener = Flattener()

        init(node: TesseraNode, read: @escaping (FlatView?) -> Void) { (self.node, self.read) = (node, read) }

        var body: some View {
            let flat = flattener.view(resolver.element(node))
            let _ = read(flat)
            flat
        }
    }

    /// The app may choose a face by the size a style has, which two can share once someone reads larger.
    @MainActor func testAsksForAFontByTheSizeOfTheStyle() {
        var asked: [CGFloat?] = []
        let host = TesseraHost { _ in }
        host.font = { style, size in
            asked.append(style.size)
            return CTFontCreateWithName("Helvetica" as CFString, size, nil)
        }
        for (size, scale) in [(24.0, 1.0), (12, 2), (24, 1)] {
            XCTAssertEqual(CTFontGetSize(Typeface(text: TesseraTextStyle(size: size), scale: scale, host: host).cut), 24)
        }
        XCTAssertEqual(asked, [24, 12])
    }

    /// Where not even the ellipsis has room, the rest of the words does not take it anyway.
    @MainActor func testDrawsNothingWhereNothingFits() {
        let font = CTFontCreateWithName("Helvetica" as CFString, 16, nil), black = TesseraColor(r: 0, g: 0, b: 0, a: 1)
        let run = Lines.Run(words: "Charizard ex 199", font: font, tracking: 0, color: black)
        let lines = Lines([run], style: TesseraTextStyle(), lineHeight: 20, size: 16, limit: 1)
        XCTAssertLessThanOrEqual(lines.bounds(in: CGRect(x: 0, y: 0, width: 3, height: 20)).width, 3)
        XCTAssertEqual(lines.size(offered: 3).height, 20)
    }

    /// What stands on one line is never made narrower than that line, as with `white-space: nowrap`.
    @MainActor func testOneLineKeepsItsWidth() {
        func width(_ staysOnOneLine: Bool, offered: CGFloat?) -> CGFloat {
            var style = TesseraTextStyle()
            style.staysOnOneLine = staysOnOneLine
            let font = CTFontCreateWithName("Helvetica" as CFString, 16, nil), black = TesseraColor(r: 0, g: 0, b: 0, a: 1)
            let run = Lines.Run(words: "Charizard ex 199", font: font, tracking: 0, color: black)
            return Lines([run], style: style, lineHeight: 20, size: 16, limit: nil).size(offered: offered).width
        }
        let font = CTFontCreateWithName("Helvetica" as CFString, 16, nil), black = TesseraColor(r: 0, g: 0, b: 0, a: 1)
        let word = Lines([.init(words: "Charizard", font: font, tracking: 0, color: black)], style: TesseraTextStyle(), lineHeight: 20, size: 16, limit: nil)
        XCTAssertEqual(word.size(offered: 0), word.size(offered: nil), "one word is as narrow as it is")
        let whole = width(false, offered: nil)
        XCTAssertGreaterThan(whole, 100)
        XCTAssertLessThanOrEqual(width(false, offered: 80), 80)
        XCTAssertLessThan(width(false, offered: 0), whole)
        XCTAssertEqual(width(true, offered: 0), whole)
    }
}
#endif
