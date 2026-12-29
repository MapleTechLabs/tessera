#if os(macOS)
import SwiftUI
import XCTest
@testable import Tessera

/// A row that can be found in the window, with its own state.
private struct Marker: NSViewRepresentable {
    final class Mark: NSView { var id = 0 }
    let id: Int
    func makeNSView(context: Context) -> Mark { Mark() }
    func updateNSView(_ view: Mark, context: Context) { view.id = id }
}

private struct Probe: View {
    @State private var token = UUID()
    let id: Int
    let size: CGSize
    let seen: (Int, UUID) -> Void
    var body: some View {
        let _ = seen(id, token)
        Marker(id: id).frame(width: size.width, height: size.height)
    }
}

/// Shows a vertical list in a 200 x 300 window.
@MainActor
private final class Screen {
    let host: TesseraHost
    let view: NSView
    let window: NSWindow
    private(set) var built: [Int: Set<UUID>] = [:]
    private(set) var sent: [String] = []
    /// What the last drawn "context" node was given.
    private(set) var context: TesseraElement?
    private var sequence = 0

    init() {
        var seen: (Int, UUID) -> Void = { _, _ in }
        var post: (String) -> Void = { _ in }
        host = TesseraHost { post($0) }
        host.register("probe") { ctx in
            Probe(id: ctx.id, size: CGSize(width: ctx.cgFloat("w") ?? 50, height: ctx.cgFloat("h") ?? 40)) { seen($0, $1) }
        }
        host.register("holder") { ctx in VStack { ctx.children } }
        view = NSHostingView(rootView: TesseraView(host: host).frame(width: 200, height: 300))
        window = HiddenWindow(CGSize(width: 200, height: 300))
        window.contentView = view
        window.orderBack(nil)
        seen = { [unowned self] in built[$0, default: []].insert($1) }
        post = { [unowned self] in sent.append($0) }
        host.register("context") { [unowned self] ctx in
            let _ = { context = ctx }()
            Color.clear.frame(width: 80, height: 40)
        }
    }

    func close() {
        window.contentView = nil
        window.close()
    }

    func draw() {
        for _ in 0..<8 {
            RunLoop.main.run(until: Date(timeIntervalSinceNow: 0.02))
            view.layoutSubtreeIfNeeded()
        }
    }

    func apply(_ ops: String...) throws {
        sequence += 1
        try host.apply(#"{"v":4,"seq":\#(sequence),"ops":[\#(ops.filter { !$0.isEmpty }.joined(separator: ","))]}"#)
        draw()
    }

    /// Box 1 with one probe per id, and an invisible row that fills the width, as real rows do.
    func list(_ ids: some Sequence<Int>, props: String = "", isFilled: Bool = true) throws {
        let ids = Array(ids)
        try apply(#"["create",1,"ts:box"],["props",1,{"scroll":"vertical"\#(props)}],["events",1,["reachStart","reachEnd"]],["insert",0,1,null]"#,
                  ids.map { Self.row($0) }.joined(separator: ","), isFilled && !ids.isEmpty ? Self.filler() : "")
    }

    static func filler(in list: Int = 1) -> String {
        let id = 1000 + list
        return #"["create",\#(id),"ts:box"],["props",\#(id),{"style":{"h":"f","e":[{"c":{},"d":{"width":"full"}}]}}],["insert",\#(list),\#(id),null]"#
    }

    static func row(_ id: Int, before: Int? = nil, in list: Int = 1) -> String {
        #"["create",\#(id),"ts:probe"],["insert",\#(list),\#(id),\#(before.map(String.init) ?? "null")]"#
    }

    func all<V: NSView>(_ type: V.Type) -> [V] {
        func find(_ view: NSView) -> [V] { ((view as? V).map { [$0] } ?? []) + view.subviews.flatMap(find) }
        return find(view)
    }

    /// Less than the window's 200 on a Mac that always shows scrollbars.
    var width: CGFloat { all(NSScrollView.self)[0].contentView.bounds.width }

    var offset: CGFloat { all(NSScrollView.self)[0].contentView.bounds.minY }

    func scroll(to y: CGFloat) {
        let scroll = all(NSScrollView.self)[0]
        scroll.contentView.scroll(to: NSPoint(x: 0, y: y))
        scroll.reflectScrolledClipView(scroll.contentView)
        draw()
    }

    /// Heights are estimates until the last rows exist, so this takes a few steps.
    func scrollToEnd() {
        for _ in 0..<6 {
            let scroll = all(NSScrollView.self)[0]
            self.scroll(to: max(0, (scroll.documentView?.frame.height ?? 0) - scroll.contentView.bounds.height))
        }
    }

    /// Where a row is in the window, from the top left. Nil if it is not on screen.
    func frame(_ id: Int) -> CGRect? {
        guard let mark = all(Marker.Mark.self).first(where: { $0.id == id }) else { return nil }
        let box = mark.convert(mark.bounds, to: nil)
        let frame = CGRect(x: box.minX, y: 300 - box.maxY, width: box.width, height: box.height)
        return frame.intersects(CGRect(x: 0, y: 0, width: 200, height: 300)) ? frame : nil
    }

    var visible: [Int] {
        Set(all(Marker.Mark.self).map(\.id)).filter { frame($0) != nil }.sorted { frame($0)!.minY < frame($1)!.minY }
    }

    func count(_ event: String) -> Int { sent.filter { $0.contains("\"\(event)\"") }.count }
}

final class ListTests: XCTestCase {
    @MainActor private func stage() -> Screen {
        let stage = Screen()
        addTeardownBlock { @MainActor in stage.close() }
        return stage
    }

    @MainActor func testBuildsOnlyRowsNearTheScreen() throws {
        let stage = stage()
        try stage.list(100..<400)
        XCTAssertEqual(stage.visible.first, 100)
        XCTAssertLessThan(stage.built.count, 30)
        // As on the web, where it starts is not news.
        XCTAssertEqual(stage.count("reachStart"), 0)
        XCTAssertEqual(stage.count("reachEnd"), 0)
        stage.scrollToEnd()
        XCTAssertEqual(stage.visible.last, 399)
        XCTAssertEqual(stage.visible, stage.visible.sorted())
        XCTAssertGreaterThan(stage.count("reachEnd"), 0)
    }

    /// The script makes the rows around the ones in view, and hears of each only once.
    @MainActor func testTellsWhichRowsAreNear() throws {
        let listens = #"["events",1,["near"]]"#
        func told(_ stage: Screen) -> [ClosedRange<Int>] {
            stage.sent.compactMap { message in
                guard let fired = try? JSONSerialization.jsonObject(with: Data(message.utf8)) as? [Any], fired.count > 3,
                      fired[2] as? String == "near", let rows = fired[3] as? [String: Int] else { return nil }
                return rows["first"]!...rows["last"]!
            }
        }
        let long = stage()
        try long.apply(#"["create",1,"ts:box"],["props",1,{"scroll":"vertical"}],\#(listens),["insert",0,1,null]"#,
                       (100..<400).map { Screen.row($0) }.joined(separator: ","), Screen.filler())
        XCTAssertEqual(told(long).map(\.lowerBound).min(), 0)
        let first = try XCTUnwrap(told(long).map(\.upperBound).max())
        XCTAssertGreaterThan(first, 20)
        XCTAssertLessThan(first, 60)
        long.scroll(to: 6000)
        XCTAssertTrue(told(long).contains { $0.contains(150) })
        let count = told(long).count
        XCTAssertLessThan(count, 8)
        long.scroll(to: 0)
        long.scroll(to: 6000)
        XCTAssertEqual(told(long).count, count)

        let short = stage()
        try short.apply(#"["create",1,"ts:box"],\#(listens),["insert",0,1,null]"#, (100..<105).map { Screen.row($0) }.joined(separator: ","))
        XCTAssertEqual(told(short), [0...4])
        // The script takes no event from before it moved what the list stands in.
        try short.apply(#"["create",2,"ts:box"],["insert",0,2,null],["insert",2,1,null]"#)
        XCTAssertEqual(told(short), [0...4, 0...4])
    }

    @MainActor func testRowStateSurvivesScrolling() throws {
        let stage = stage()
        try stage.list(100..<400)
        for y in [3000.0, 8000, 11000, 0, 9000, 0] { stage.scroll(to: y) }
        XCTAssertEqual(stage.visible.first, 100)
        XCTAssertEqual(stage.built[100]?.count, 1)
    }

    /// What is pinned needs the whole list, so rows are made as they come into view only while there is none.
    @MainActor func testListIsLazyAgainWithoutItsPin() throws {
        func pin(_ isOn: Bool) -> String {
            let pin = isOn ? #","pin":{"anchor":"topEnd","offsetX":0,"offsetY":0}"# : ""
            return #"["props",10,{"style":{"h":"p\#(isOn)","e":[{"c":{},"d":{"width":20,"height":20\#(pin)}}]}}]"#
        }
        let stage = stage()
        try stage.apply(#"["create",1,"ts:box"],["props",1,{"scroll":"vertical"}],["insert",0,1,null],["create",10,"ts:box"],["insert",1,10,null]"#,
                        pin(true), (100..<200).map { Screen.row($0) }.joined(separator: ","), Screen.filler())
        XCTAssertEqual(stage.frame(100)?.minY, 0)
        XCTAssertEqual(stage.all(Marker.Mark.self).count, 100)
        try stage.apply(pin(false))
        XCTAssertEqual(stage.frame(100)?.minY, 20)
        XCTAssertLessThan(stage.all(Marker.Mark.self).count, 30)
        try stage.apply(pin(true))
        XCTAssertEqual(stage.frame(100)?.minY, 0)
    }

    @MainActor func testHiddenRowsLeaveNoGap() throws {
        let hidden = #"{"h":"x","e":[{"c":{},"d":{"hidden":true}}]}"#
        let shown = #"{"h":"y","e":[{"c":{},"d":{"hidden":false,"height":20}}]}"#
        let stage = stage()
        try stage.list(100..<104, props: #","style":{"h":"g","e":[{"c":{},"d":{"rowGap":12}}]}"#)
        XCTAssertEqual(stage.frame(100)?.minY, 0)
        XCTAssertEqual(stage.frame(101)?.minY, 52)
        // Rows 10 and 11 are boxes, hidden by a prop and by a style.
        try stage.apply(#"["create",10,"ts:box"],["props",10,{"hidden":true}],["create",11,"ts:box"],["props",11,{"style":\#(hidden)}]"#,
                        #"["insert",1,10,100],["insert",1,11,100],["props",101,{"style":\#(hidden)}]"#)
        XCTAssertEqual(stage.frame(100)?.minY, 0)
        XCTAssertEqual(stage.frame(102)?.minY, 52)
        try stage.apply(#"["props",10,{"style":\#(shown)}]"#)
        XCTAssertEqual(stage.frame(100)?.minY, 32)
    }

    /// The first row shows only because of the group, or the theme, that its own row passes down.
    @MainActor func testFirstRowVisibleThroughItsOwnRowLeavesNoGap() throws {
        let cases = [
            (#""group":"g","selected":true"#, #"{"group":{"name":"g","state":"selected"}}"#),
            (#""theme":"dark""#, #"{"scheme":"dark"}"#)
        ]
        for (row, condition) in cases {
            let stage = stage()
            try stage.apply(#"["props",0,{"$themes":{"root":{"id":"root","colorScheme":"light"},"dark":{"id":"dark","parentId":"root","colorScheme":"dark"}}}]"#)
            try stage.list(100..<102, props: #","style":{"h":"g","e":[{"c":{},"d":{"rowGap":12}}]}"#)
            let style = #"{"h":"x","e":[{"c":{},"d":{"hidden":true}},{"c":\#(condition),"d":{"hidden":false}}]}"#
            try stage.apply(#"["create",10,"ts:none"],["props",10,{\#(row)}],["insert",1,10,100]"#,
                            Screen.row(11, in: 10), #"["props",11,{"style":\#(style)}]"#)
            XCTAssertEqual(stage.frame(11)?.minY, 0, row)
            XCTAssertEqual(stage.frame(100)?.minY, 52, row)
        }
    }

    @MainActor func testAddingRowsKeepsTheScrollPosition() throws {
        let stage = stage()
        try stage.list(100..<200)
        try stage.apply(Screen.row(50, before: 100))
        XCTAssertEqual(stage.offset, 0)
        XCTAssertEqual(stage.visible.first, 50)
        for y in stride(from: 40.0, through: 1000, by: 40) { stage.scroll(to: y) }
        let before = stage.visible
        try stage.apply(Screen.row(500))
        XCTAssertEqual(stage.offset, 1000)
        XCTAssertEqual(stage.visible, before)
        // SwiftUI moves the offset for rows added above. It can be off, but five rows would mean it did nothing.
        try stage.apply((51..<56).map { Screen.row($0, before: 50) }.joined(separator: ","))
        XCTAssertLessThan(abs(try XCTUnwrap(stage.visible.first) - before[0]), 5)
    }

    /// Types over the first three letters of the only input.
    @MainActor private func type(_ text: String, in stage: Screen) throws {
        stage.window.makeKeyAndOrderFront(nil)
        XCTAssertTrue(stage.window.makeFirstResponder(try XCTUnwrap(stage.all(NSTextField.self).first)))
        stage.draw()
        try XCTUnwrap(stage.window.firstResponder as? NSTextView).insertText(text, replacementRange: NSRange(location: 0, length: 3))
        stage.draw()
    }

    private let input = #"["create",10,"ts:input"],["props",10,{"value":"Ada","autofocus":true}],["events",10,["change","focus","blur"]],["insert",1,10,null]"#

    @MainActor func testInputKeepsFocusWhileScrolledAway() throws {
        let stage = stage()
        try stage.list([])
        try stage.apply(input, (100..<200).map { Screen.row($0) }.joined(separator: ","), Screen.filler())
        try type("Grace", in: stage)
        stage.scroll(to: 2500)
        XCTAssertFalse(stage.visible.isEmpty)
        try XCTUnwrap(stage.window.firstResponder as? NSTextView)
            .insertText("!", replacementRange: NSRange(location: NSNotFound, length: 0))
        stage.draw()
        XCTAssertTrue(stage.sent.contains { $0.contains("Grace!") })
        stage.scroll(to: 0)
        XCTAssertEqual(stage.all(NSTextField.self).first?.stringValue, "Grace!")
        XCTAssertEqual(stage.count("blur"), 0)
    }

    /// As in a browser. A row that is far out of view may lose its views too, on some systems.
    @MainActor func testInputKeepsItsTextWhileHidden() throws {
        let stage = stage()
        try stage.list([])
        try stage.apply(input.replacingOccurrences(of: #""change","#, with: #""change","edit","#))
        var field: String? { stage.all(NSTextField.self).first?.stringValue }
        func props(_ props: String, hidden: Bool = false) throws {
            try stage.apply(#"["props",10,{\#(props),"style":{"h":"\#(hidden)","e":[{"c":{},"d":{"hidden":\#(hidden)}}]}}]"#)
        }
        try type("Grace", in: stage)
        try props(#""value":"Ada""#, hidden: true)
        XCTAssertNil(field)
        try props(#""value":"Ada""#)
        XCTAssertEqual(field, "Grace")
        // What the script sets meanwhile wins.
        try props(#""value":"Ada""#, hidden: true)
        try props(#""value":"Eve""#)
        XCTAssertEqual(field, "Eve")

        // The same with a model that counts the edits.
        func state(_ text: String, _ rev: Int, _ edit: Int, hidden: Bool = false) throws {
            try props(#""state":{"text":"\#(text)","rev":\#(rev),"edit":\#(edit)}"#, hidden: hidden)
        }
        try state("Ada", 0, 0)
        try type("Grace", in: stage)
        XCTAssertTrue(try XCTUnwrap(stage.sent.last { $0.contains("\"edit\"") }).contains(#""rev":1"#))
        try state("Ada", 0, 0, hidden: true)
        try state("Ada", 0, 0)
        XCTAssertEqual(field, "Grace")
        try state("Grace", 1, 0, hidden: true)
        try state("Mary", 1, 1)
        XCTAssertEqual(field, "Mary")
    }

    @MainActor func testInputAddedToALazyListKeepsItsText() throws {
        let stage = stage()
        try stage.list(100..<200)
        try stage.apply(input.replacingOccurrences(of: "1,10,null", with: "1,10,101"))
        XCTAssertLessThan(stage.built.count, 30)
        XCTAssertEqual(stage.count("focus"), 1)
        try type("Grace", in: stage)
        stage.window.makeFirstResponder(nil)
        stage.scroll(to: 2500)
        stage.scroll(to: 0)
        XCTAssertEqual(stage.all(NSTextField.self).first?.stringValue, "Grace")
        // Autofocus works once, not each time the row comes back.
        XCTAssertEqual(stage.count("focus"), 1)
    }

    @MainActor func testListInsideAList() throws {
        for props in [#""height":120,"#, ""] {
            let stage = stage()
            try stage.apply(#"["create",1,"ts:box"],["props",1,{"scroll":"vertical"}],["insert",0,1,null]"#,
                            Screen.row(100),
                            #"["create",2,"ts:box"],["props",2,{"scroll":"vertical","style":{"h":"n","e":[{"c":{},"d":{\#(props)"rowGap":4}}]}}],["insert",1,2,null]"#,
                            (200..<230).map { Screen.row($0, in: 2) + #",["props",\#($0),{"h":\#(10 + $0 % 7 * 9)}]"# }.joined(separator: ","), Screen.filler(in: 2),
                            (101..<140).map { Screen.row($0) }.joined(separator: ","), Screen.filler())
            XCTAssertEqual(stage.visible.prefix(3), [100, 200, 201])
            for y in [1000.0, 0] { stage.scroll(to: y) }
            XCTAssertEqual(stage.visible.prefix(3), [100, 200, 201])
            // By steps: a jump that relies on estimated heights can land past the last row.
            for _ in 0..<60 where stage.visible.last != 139 { stage.scroll(to: stage.offset + 200) }
            XCTAssertEqual(stage.visible.last, 139)
            XCTAssertEqual(stage.built.values.map(\.count).max(), 1)
        }
    }

    /// Waits for a sheet to open or close.
    @MainActor private func sheets(_ count: Int, in stage: Screen) -> [NSWindow] {
        for _ in 0..<20 where stage.window.sheets.count != count { stage.draw() }
        return stage.window.sheets
    }

    @MainActor func testSheetInsideARowOpensOnceAndOutlivesTheRow() throws {
        let stage = stage()
        try stage.apply(#"["props",0,{"$themes":{"root":{"id":"root","space":{"2":8}},"dark":{"id":"dark","parentId":"root","colorScheme":"dark","space":{"2":5}}}}]"#)
        try stage.list(100..<200)
        // Row 10 holds box 11, which holds the sheet, as a dialog with a trigger does.
        try stage.apply(#"["create",10,"ts:box"],["props",10,{"theme":"dark","group":"g","selected":true}],["insert",1,10,150]"#,
                        Screen.row(12, in: 10), #"["create",11,"ts:box"],["insert",10,11,null]"#,
                        #"["create",20,"ts:box"],["props",20,{"modal":true,"hidden":true}],["events",20,["dismiss"]],["insert",11,20,null]"#,
                        Screen.row(21, in: 20), #"["create",22,"ts:context"],["insert",20,22,null]"#)
        XCTAssertLessThan(stage.built.count, 30)
        XCTAssertNil(stage.built[12])
        try stage.apply(#"["props",20,{"hidden":false}]"#)
        let sheet = try XCTUnwrap(sheets(1, in: stage).first)
        XCTAssertEqual(stage.context?.space("2"), 5)
        XCTAssertEqual(stage.context?.colorScheme, .dark)
        XCTAssertEqual(stage.context?.inherited.groups["g"], .selected)
        // The row is built, leaves the screen and comes back. The sheet stays the same one.
        func showRow(_ shown: Bool) {
            stage.scroll(to: shown ? 1500 : 0)
            for _ in 0..<10 where shown && stage.frame(12) == nil { stage.scroll(to: stage.offset + 100) }
            XCTAssertEqual(stage.frame(12) != nil, shown)
        }
        for shown in [true, false, true, false] {
            showRow(shown)
            XCTAssertEqual(stage.window.sheets, [sheet])
        }
        XCTAssertEqual(stage.built[21]?.count, 1)
        sheet.cancelOperation(nil)
        stage.draw()
        XCTAssertEqual(stage.count("dismiss"), 1)
        for shown in [false, true] {
            showRow(shown)
            try stage.apply(#"["props",20,{"hidden":true}]"#)
            XCTAssertEqual(sheets(0, in: stage).count, 0)
            try stage.apply(#"["props",20,{"hidden":false}]"#)
            XCTAssertEqual(sheets(1, in: stage).count, 1)
        }
        // A hidden row takes its sheet with it.
        try stage.apply(#"["props",10,{"hidden":true}]"#)
        XCTAssertEqual(sheets(0, in: stage).count, 0)
    }

    /// Only the component knows whether it shows its children, so its sheets stay inside it and open while it is
    /// on screen.
    @MainActor func testSheetInsideARegisteredComponentOpens() throws {
        let stage = stage()
        try stage.list([])
        try stage.apply((100..<200).map { Screen.row($0) }.joined(separator: ","), Screen.filler(),
                        #"["create",10,"ts:holder"],["insert",1,10,100],["create",20,"ts:box"],["props",20,{"modal":true,"hidden":true}],["insert",10,20,null]"#,
                        Screen.row(21, in: 20))
        try stage.apply(#"["props",20,{"hidden":false}]"#)
        XCTAssertEqual(sheets(1, in: stage).count, 1)
        try stage.apply(#"["props",20,{"hidden":true}]"#)
        XCTAssertEqual(sheets(0, in: stage).count, 0)
    }

    @MainActor func testSheetOpensWhileItsRowIsOutOfView() throws {
        let stage = stage()
        try stage.list(100..<200)
        try stage.apply(#"["create",10,"ts:box"],["props",10,{"modal":true,"hidden":true}],["insert",1,10,null]"#, Screen.row(11, in: 10))
        try stage.apply(#"["props",10,{"hidden":false}]"#)
        for _ in 0..<20 where stage.window.sheets.isEmpty { stage.draw() }
        XCTAssertEqual(stage.window.sheets.count, 1)
        try stage.apply(#"["props",10,{"hidden":true}]"#)
        for _ in 0..<20 where !stage.window.sheets.isEmpty { stage.draw() }
        XCTAssertEqual(stage.window.sheets.count, 0)
    }
}
#endif
