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
private final class Stage {
    let host: TesseraHost
    let view: NSView
    let window: NSWindow
    private(set) var built: [Int: Set<UUID>] = [:]
    private(set) var sent: [String] = []
    /// What the last drawn "context" node was given.
    private(set) var context: TesseraNodeContext?
    private var sequence = 0

    init() {
        var seen: (Int, UUID) -> Void = { _, _ in }
        var post: (String) -> Void = { _ in }
        host = TesseraHost { post($0) }
        host.register("probe") { ctx in
            Probe(id: ctx.id, size: CGSize(width: ctx.cgFloat("w") ?? 50, height: ctx.cgFloat("h") ?? 40)) { seen($0, $1) }
        }
        var given: (TesseraNodeContext) -> Void = { _ in }
        host.register("context") { ctx in
            let _ = given(ctx)
            Color.clear.frame(width: 80, height: 40)
        }
        host.register("holder") { ctx in VStack { ctx.children } }
        view = NSHostingView(rootView: TesseraView(host: host).frame(width: 200, height: 300))
        window = NSWindow(contentRect: NSRect(x: 0, y: 0, width: 200, height: 300), styleMask: .titled, backing: .buffered, defer: false)
        window.isReleasedWhenClosed = false
        window.contentView = view
        window.orderBack(nil)
        seen = { [unowned self] in built[$0, default: []].insert($1) }
        post = { [unowned self] in sent.append($0) }
        given = { [unowned self] in context = $0 }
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
        try host.apply(#"{"v":2,"seq":\#(sequence),"ops":[\#(ops.filter { !$0.isEmpty }.joined(separator: ","))]}"#)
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
    @MainActor private func stage() -> Stage {
        let stage = Stage()
        addTeardownBlock { @MainActor in stage.close() }
        return stage
    }

    @MainActor func testBuildsOnlyRowsNearTheScreen() throws {
        let stage = stage()
        try stage.list(100..<400)
        XCTAssertEqual(stage.visible.first, 100)
        XCTAssertLessThan(stage.built.count, 30)
        XCTAssertEqual(stage.count("reachStart"), 1)
        XCTAssertEqual(stage.count("reachEnd"), 0)
        stage.scrollToEnd()
        XCTAssertEqual(stage.visible.last, 399)
        XCTAssertEqual(stage.visible, stage.visible.sorted())
        XCTAssertGreaterThan(stage.count("reachEnd"), 0)
    }

    @MainActor func testShortListReachesItsEndAtOnce() throws {
        let stage = stage()
        try stage.list(100..<103)
        XCTAssertEqual(stage.count("reachEnd"), 1)
    }

    @MainActor func testRowStateSurvivesScrolling() throws {
        let stage = stage()
        try stage.list(100..<400)
        for y in [3000.0, 8000, 11000, 0, 9000, 0] { stage.scroll(to: y) }
        XCTAssertEqual(stage.visible.first, 100)
        XCTAssertEqual(stage.built[100]?.count, 1)
    }

    @MainActor func testHiddenRowsLeaveNoGap() throws {
        let hidden = #"{"h":"x","e":[{"c":{},"d":{"hidden":true}}]}"#
        let shown = #"{"h":"y","e":[{"c":{},"d":{"hidden":false}}]}"#
        let stage = stage()
        try stage.list(100..<104, props: #","gap":12"#)
        XCTAssertEqual(stage.frame(100)?.minY, 1)
        XCTAssertEqual(stage.frame(101)?.minY, 53)
        // Rows 10 and 11 are boxes, hidden by a prop and by a style. Row 12 has no content.
        try stage.apply(#"["create",10,"ts:box"],["props",10,{"hidden":true}],["create",11,"ts:box"],["props",11,{"style":\#(hidden)}],["create",12,"ts:none"]"#,
                        #"["insert",1,10,100],["insert",1,11,100],["insert",1,12,100],["props",101,{"style":\#(hidden)}]"#)
        XCTAssertEqual(stage.frame(100)?.minY, 1)
        XCTAssertEqual(stage.frame(102)?.minY, 53)
        try stage.apply(#"["props",10,{"style":\#(shown),"height":20}]"#)
        XCTAssertEqual(stage.frame(100)?.minY, 33)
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
            try stage.list(100..<102, props: #","gap":12"#)
            let style = #"{"h":"x","e":[{"c":{},"d":{"hidden":true}},{"c":\#(condition),"d":{"hidden":false}}]}"#
            try stage.apply(#"["create",10,"ts:none"],["props",10,{\#(row)}],["insert",1,10,100]"#,
                            Stage.row(11, in: 10), #"["props",11,{"style":\#(style)}]"#)
            XCTAssertEqual(stage.frame(11)?.minY, 1, row)
            XCTAssertEqual(stage.frame(100)?.minY, 53, row)
        }
    }

    /// The column is as wide as its widest row and in the middle, so only a row that fills the list moves the others.
    @MainActor func testNarrowRowsArePlacedInAColumnAsWideAsTheWidestRow() throws {
        for (align, part) in [("stretch", 0), ("start", 0), ("center", 0.5), ("end", 1)] as [(String, CGFloat)] {
            for isFilled in [false, true] {
                let stage = stage()
                try stage.list(100..<140, props: #","align":"\#(align)""#, isFilled: isFilled)
                // Rows are 50 wide. SwiftUI rounds to half a point or a whole one, depending on the display.
                let x = (stage.width - 50) * (isFilled ? part : 0.5)
                XCTAssertEqual(try XCTUnwrap(stage.frame(100)).minX, x, accuracy: 0.5, "\(align) \(isFilled)")
                XCTAssertEqual(stage.built.count < 40, isFilled)
            }
        }
    }

    @MainActor func testEmptiedListDecidesAgain() throws {
        let stage = stage()
        try stage.apply(#"["create",1,"ts:box"],["props",1,{"scroll":"vertical"}],["insert",0,1,null]"#, Stage.filler())
        try stage.apply(#"["remove",1001]"#)
        try stage.apply((100..<140).map { Stage.row($0) }.joined(separator: ","))
        XCTAssertEqual(try XCTUnwrap(stage.frame(100)).minX, (stage.width - 50) / 2, accuracy: 0.5)
        try stage.apply((100..<140).map { #"["remove",\#($0)]"# }.joined(separator: ","))
        try stage.apply((200..<240).map { Stage.row($0) }.joined(separator: ","), Stage.filler())
        XCTAssertEqual(stage.frame(200)?.minX, 0)
        XCTAssertLessThan(stage.built.count, 80)
    }

    /// Each of these rows makes the list build its rows when they scroll into view, and none of them moves a row.
    @MainActor func testRowsThatFillTheWidth() throws {
        let style = { (style: String) in #""style":{"h":"\#(style.hashValue)","e":[{"c":{},"d":{\#(style)}}]}"# }
        let cases: [(row: String, child: String, isLazy: Bool)] = [
            (style(#""width":"full""#), "", true), (style(#""maxWidth":"full""#), "", true),
            (#""grow":true"#, "", true), (#""axis":"horizontal""#, #""grow":true"#, true),
            (style(#""layout":"row""#), style(#""grow":1"#), true),
            (style(#""width":120"#), #""grow":true"#, false), (style(#""maxWidth":120"#), #""grow":true"#, false),
            (#""width":120"#, #""grow":true"#, false), (#""scroll":"horizontal""#, #""grow":true"#, false),
            (#""hidden":true"#, #""grow":true"#, false), (#""disclosure":"More""#, #""grow":true"#, false),
            (#""axis":"horizontal""#, "", false)
        ]
        for (row, child, isLazy) in cases {
            let stage = stage()
            try stage.apply(#"["create",1,"ts:box"],["props",1,{"scroll":"vertical"}],["insert",0,1,null]"#,
                            (100..<140).map { Stage.row($0) }.joined(separator: ","),
                            #"["create",10,"ts:box"],["props",10,{\#(row)}],["insert",1,10,null],["create",11,"ts:box"],["props",11,{\#(child)}],["insert",10,11,null]"#)
            XCTAssertEqual(stage.built.count < 40, isLazy, "\(row) \(child)")
        }
    }

    @MainActor func testAddingRowsKeepsTheScrollPosition() throws {
        let stage = stage()
        try stage.list(100..<200)
        try stage.apply(Stage.row(50, before: 100))
        XCTAssertEqual(stage.offset, 0)
        XCTAssertEqual(stage.visible.first, 50)
        for y in stride(from: 40.0, through: 1000, by: 40) { stage.scroll(to: y) }
        let before = stage.visible
        try stage.apply(Stage.row(500))
        XCTAssertEqual(stage.offset, 1000)
        XCTAssertEqual(stage.visible, before)
        // SwiftUI moves the offset for rows added above. It can be off, but never by more than the rows added.
        try stage.apply((51..<56).map { Stage.row($0, before: 50) }.joined(separator: ","))
        XCTAssertLessThanOrEqual(abs(try XCTUnwrap(stage.visible.first) - before[0]), 5)
    }

    /// Types over the first three letters of the only input.
    @MainActor private func type(_ text: String, in stage: Stage) throws {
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
        try stage.apply(input, (100..<200).map { Stage.row($0) }.joined(separator: ","), Stage.filler())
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
                            Stage.row(100),
                            #"["create",2,"ts:box"],["props",2,{\#(props)"scroll":"vertical","gap":4}],["insert",1,2,null]"#,
                            (200..<230).map { Stage.row($0, in: 2) + #",["props",\#($0),{"h":\#(10 + $0 % 7 * 9)}]"# }.joined(separator: ","), Stage.filler(in: 2),
                            (101..<140).map { Stage.row($0) }.joined(separator: ","), Stage.filler())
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
    @MainActor private func sheets(_ count: Int, in stage: Stage) -> [NSWindow] {
        for _ in 0..<20 where stage.window.sheets.count != count { stage.draw() }
        return stage.window.sheets
    }

    @MainActor func testSheetInsideARowOpensOnceAndOutlivesTheRow() throws {
        let stage = stage()
        try stage.apply(#"["props",0,{"$themes":{"root":{"id":"root","space":{"2":8}},"dark":{"id":"dark","parentId":"root","colorScheme":"dark","space":{"2":5}}}}]"#)
        try stage.list(100..<200)
        // Row 10 holds box 11, which holds the sheet, as a dialog with a trigger does.
        try stage.apply(#"["create",10,"ts:box"],["props",10,{"theme":"dark","group":"g","selected":true}],["insert",1,10,150]"#,
                        Stage.row(12, in: 10), #"["create",11,"ts:box"],["insert",10,11,null]"#,
                        #"["create",20,"ts:box"],["props",20,{"modal":true,"hidden":true}],["events",20,["dismiss"]],["insert",11,20,null]"#,
                        Stage.row(21, in: 20), #"["create",22,"ts:context"],["insert",20,22,null]"#)
        XCTAssertLessThan(stage.built.count, 30)
        XCTAssertNil(stage.built[12])
        try stage.apply(#"["props",20,{"hidden":false}]"#)
        let sheet = try XCTUnwrap(sheets(1, in: stage).first)
        XCTAssertEqual(stage.context?.space("2"), 5)
        XCTAssertEqual(stage.context?.colorScheme, .dark)
        XCTAssertEqual(stage.context?.groups["g"], ["selected"])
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

    /// Only the component knows whether it shows its children, so its sheets stay inside it.
    @MainActor func testSheetInsideARegisteredComponentOpens() throws {
        let stage = stage()
        try stage.list([])
        try stage.apply((100..<200).map { Stage.row($0) }.joined(separator: ","), Stage.filler(),
                        #"["create",10,"ts:holder"],["insert",1,10,null],["create",20,"ts:box"],["props",20,{"modal":true,"hidden":true}],["insert",10,20,null]"#,
                        Stage.row(21, in: 20))
        try stage.apply(#"["props",20,{"hidden":false}]"#)
        XCTAssertEqual(sheets(1, in: stage).count, 1)
        try stage.apply(#"["props",20,{"hidden":true}]"#)
        XCTAssertEqual(sheets(0, in: stage).count, 0)
    }

    @MainActor func testSheetOpensWhileItsRowIsOutOfView() throws {
        let stage = stage()
        try stage.list(100..<200)
        try stage.apply(#"["create",10,"ts:box"],["props",10,{"modal":true,"hidden":true}],["insert",1,10,null]"#, Stage.row(11, in: 10))
        try stage.apply(#"["props",10,{"hidden":false}]"#)
        for _ in 0..<20 where stage.window.sheets.isEmpty { stage.draw() }
        XCTAssertEqual(stage.window.sheets.count, 1)
        try stage.apply(#"["props",10,{"hidden":true}]"#)
        for _ in 0..<20 where !stage.window.sheets.isEmpty { stage.draw() }
        XCTAssertEqual(stage.window.sheets.count, 0)
    }
}
#endif
