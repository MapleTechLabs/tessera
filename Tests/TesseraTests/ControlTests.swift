#if os(macOS)
import SwiftUI
import XCTest
@testable import Tessera

/// The system's controls, which need no view of the app's own.
final class ControlTests: XCTestCase {
    @MainActor
    private func stage(_ ops: String, setup: (TesseraHost) -> Void = { _ in }) throws -> Stage {
        let stage = Stage()
        addTeardownBlock { @MainActor in stage.close() }
        stage.host.feedback = nil
        setup(stage.host)
        try stage.apply(ops)
        stage.draw(20)
        return stage
    }

    private static let picker = #"""
    ["create",1,"ts:picker"],["props",1,{"label":"Order"}],
    ["create",2,"ts:choice"],["props",2,{"label":"Number","selected":true}],["events",2,["press"]],["insert",1,2,null],
    ["create",3,"ts:choice"],["props",3,{"label":"Price"}],["events",3,["press"]],["insert",1,3,null],["insert",0,1,null]
    """#

    @MainActor
    func testButtonIsPressedAndMayBeDisabled() throws {
        let stage = try stage(#"""
        ["create",1,"ts:button"],["props",1,{"label":"Save","words":"Save","wide":true}],["events",1,["press"]],["insert",0,1,null]
        """#)
        stage.click(150, 12)
        XCTAssertEqual(stage.sent, [#"["fire",1,"press",{},1]"#])
        try stage.apply(#"["props",1,{"disabled":true}]"#)
        stage.click(150, 12)
        XCTAssertEqual(stage.sent.count, 1)
    }

    @MainActor
    func testPickerTellsTheChoiceThatWasPressed() throws {
        let stage = try stage(Self.picker)
        let control = try XCTUnwrap(find(NSSegmentedControl.self, in: stage.window.contentView))
        XCTAssertEqual(control.selectedSegment, 0)
        // A Mac's control follows the mouse by itself, which a test cannot send it.
        control.selectedSegment = 1
        control.sendAction(control.action, to: control.target)
        XCTAssertEqual(stage.sent, [#"["fire",3,"press",{},1]"#])
        stage.draw()
        XCTAssertEqual(control.selectedSegment, 1, "it shows before the script has drawn it")
        // The script turns it down by drawing nothing, so the control goes back.
        for _ in 0..<60 where control.selectedSegment != 0 { RunLoop.main.run(until: .now + 0.05) }
        XCTAssertEqual(control.selectedSegment, 0)
    }

    /// The script may put its choices in another order while it still thinks about the one that was pressed.
    @MainActor
    func testPickerKeepsWhatWasPressedWhereChoicesMove() throws {
        let stage = try stage(Self.picker)
        let control = { try XCTUnwrap(self.find(NSSegmentedControl.self, in: stage.window.contentView)) }
        let press = { (segment: Int) in
            try control().selectedSegment = segment
            try control().sendAction(control().action, to: control().target)
            stage.draw()
        }
        try press(1)
        try stage.apply(#"["create",4,"ts:choice"],["props",4,{"label":"Name"}],["insert",1,4,3]"#)
        XCTAssertEqual(try control().selectedSegment, 2, "Price is the third now")
        try press(0)
        XCTAssertEqual(stage.sent.map { String($0.prefix(9)) }, [#"["fire",3"#, #"["fire",2"#], "back to the one the script still has")
        XCTAssertEqual(try control().selectedSegment, 0)
    }

    @MainActor
    func testPickerForgetsAPressedChoiceThatWasGone() throws {
        let stage = try stage(Self.picker + #",["create",4,"ts:choice"],["props",4,{"label":"Name"}],["insert",1,4,null]"#)
        let control = { try XCTUnwrap(self.find(NSSegmentedControl.self, in: stage.window.contentView)) }
        try control().selectedSegment = 1
        try control().sendAction(control().action, to: control().target)
        stage.draw()
        XCTAssertEqual(try control().selectedSegment, 1)
        try stage.apply(#"["remove",3]"#)
        XCTAssertEqual(try control().selectedSegment, 0)
        try stage.apply(#"["create",3,"ts:choice"],["props",3,{"label":"Price"}],["insert",1,3,4]"#)
        XCTAssertEqual(try control().selectedSegment, 0)
    }

    /// Someone went to another choice and back before the script answered the first.
    @MainActor
    func testPickerKeepsWhatWasPressedSinceTheAnswer() throws {
        let stage = try stage(Self.picker)
        let control = { try XCTUnwrap(self.find(NSSegmentedControl.self, in: stage.window.contentView)) }
        for segment in [1, 0] {
            try control().selectedSegment = segment
            try control().sendAction(control().action, to: control().target)
            stage.draw()
        }
        try stage.apply(#"["props",2,{"selected":null}],["props",3,{"selected":true}]"#)
        XCTAssertEqual(try control().selectedSegment, 0, "the second answer is still on its way")
        try stage.apply(#"["props",2,{"selected":true}],["props",3,{"selected":null}]"#)
        XCTAssertEqual(try control().selectedSegment, 0)
        try stage.apply(#"["props",2,{"selected":null}],["props",3,{"selected":true}]"#)
        XCTAssertEqual(try control().selectedSegment, 1, "the script chose this one itself")
    }

    @MainActor
    func testToggleKeepsWhatWasPressedSinceTheAnswer() throws {
        let stage = try stage(#"["create",1,"ts:toggle"],["props",1,{"label":"Sound"}],["events",1,["change"]],["insert",0,1,null]"#)
        let control = { try XCTUnwrap(self.find(NSSwitch.self, in: stage.window.contentView)) }
        for state in [NSControl.StateValue.on, .off] {
            try control().state = state
            try control().sendAction(control().action, to: control().target)
            stage.draw()
        }
        XCTAssertEqual(stage.sent.count, 2)
        try stage.apply(#"["props",1,{"checked":true}]"#)
        XCTAssertEqual(try control().state, .off, "the second answer is still on its way")
        try stage.apply(#"["props",1,{"checked":false}]"#)
        XCTAssertEqual(try control().state, .off)
        try stage.apply(#"["props",1,{"checked":true}]"#)
        XCTAssertEqual(try control().state, .on)
    }

    /// Padding goes around a control of the system's, whose own look stays.
    @MainActor
    func testControlsStandInTheirPadding() throws {
        let place = { (style: String) throws -> CGRect in
            let stage = try self.stage(Self.picker + #",["props",1,{"style":{"h":"\#(style.count)","e":[{"c":{},"d":{\#(style)}}]}}]"#)
            let control = try XCTUnwrap(self.find(NSSegmentedControl.self, in: stage.window.contentView))
            return control.convert(control.bounds, to: nil)
        }
        let (plain, padded) = (try place(""), try place(#""paddingStart":20,"paddingTop":20"#))
        XCTAssertEqual(padded.midX - plain.midX, 10, accuracy: 1, "it stands in the middle of what is left")
        XCTAssertEqual(plain.maxY - padded.maxY, 20, accuracy: 1)
    }

    @MainActor
    private func find<Kind: NSView>(_ kind: Kind.Type, in view: NSView?) -> Kind? {
        guard let view else { return nil }
        return view as? Kind ?? view.subviews.lazy.compactMap { self.find(kind, in: $0) }.first
    }

    @MainActor
    func testRowsAreAsWideAsTheirGroup() throws {
        let stage = try stage(#"""
        ["create",1,"ts:rows"],["create",2,"ts:row"],["props",2,{"label":"English","selected":true}],["events",2,["press"]],
        ["create",3,"ts:row"],["props",3,{"label":"Japanese","kind":"next","href":"/ja"}],["insert",1,2,null],["insert",1,3,null],["insert",0,1,null]
        """#) { $0.onLink = { _ in true } }
        stage.click(290, 24)
        XCTAssertEqual(stage.sent, [#"["fire",2,"press",{},1]"#])
    }

    /// An app that has a better one draws that, as with any element.
    @MainActor
    func testAppMayDrawItsOwn() throws {
        let stage = try stage(#"["create",1,"ts:button"],["insert",0,1,null]"#) {
            $0.register("button") { _ in Color(red: 1, green: 0, blue: 0).frame(width: 40, height: 40) }
        }
        let red = stage.extent { $0.redComponent > 0.8 && $0.greenComponent < 0.3 && $0.alphaComponent > 0.9 }
        XCTAssertEqual(red.height, 40)
    }

    /// A page with a filter and an order in parts of its own, a button in a box, and a search field.
    private static let page = #"""
    ["create",10,"ts:stack"],["create",11,"ts:screen"],["insert",10,11,null],["insert",0,10,null],
    ["create",20,"ts:bar"],["create",21,"ts:box"],["create",22,"ts:button"],["props",22,{"label":"Edit","symbol":"pencil"}],
    ["insert",21,22,null],["insert",20,21,null],["insert",11,20,null],
    ["create",30,"ts:bar"],["create",31,"ts:menu"],["props",31,{"label":"Sort and filter"}],
    ["create",32,"ts:picker"],["props",32,{"label":"Finish","narrows":true}],
    ["create",33,"ts:choice"],["props",33,{"label":"Any","selected":true}],["create",34,"ts:choice"],["props",34,{"label":"Holo"}],
    ["insert",32,33,null],["insert",32,34,null],["insert",31,32,null],["insert",30,31,null],["insert",21,30,null],
    ["create",40,"ts:bar"],["create",41,"ts:search"],["props",41,{"placeholder":"Find"}],["events",41,["change"]],["insert",40,41,null],["insert",21,40,null]
    """#

    @MainActor
    func testBarTakesItsToolsOutOfTheBoxesAroundThem() throws {
        let stage = try stage(Self.page)
        let page = try XCTUnwrap(stage.host.node(11))
        XCTAssertEqual(page.readyBars.map(\.id), [20, 30, 40])
        XCTAssertEqual(tools(page), [[22], [31], []], "a bar in a bar has its own")
        XCTAssertEqual(search(page), 41)
        try stage.apply(#"["props",21,{\#(Self.hidden)}]"#)
        XCTAssertEqual(tools(page), [[], [31], []])
        try stage.apply(#"["remove",40]"#)
        XCTAssertNil(search(page))
    }

    private static let hidden = ##""style":{"h":"hidden","e":[{"c":{},"d":{"hidden":true}}]}"##

    @MainActor
    private func tools(_ page: TesseraNode) -> [[Int]] {
        page.readyBars.map { $0.tools(in: TesseraInherited(), TesseraResolver()).map(\.node.id) }
    }

    @MainActor
    private func search(_ page: TesseraNode) -> Int? { page.searchField(in: TesseraInherited(), TesseraResolver())?.id }

    @MainActor
    func testSearchFieldMayBeHidden() throws {
        let stage = try stage(Self.page)
        let page = try XCTUnwrap(stage.host.node(11))
        try stage.apply(#"["props",41,{\#(Self.hidden)}]"#)
        XCTAssertNil(search(page))
        try stage.apply(#"["props",41,{"style":null}],["create",42,"ts:box"],["props",42,{\#(Self.hidden)}],["insert",40,42,null],["insert",42,41,null]"#)
        XCTAssertNil(search(page), "so is what stands in a hidden box")
        try stage.apply(#"["props",42,{"style":null}]"#)
        XCTAssertEqual(search(page), 41)
    }

    /// The search of a bar in a bar that still loads must not go before that of a page that is there.
    @MainActor
    func testSearchFieldIsThatOfABarThatIsReady() throws {
        let inner = #",["create",50,"ts:bar"],["props",50,{"loading":true}],["create",51,"ts:search"],["insert",50,51,null],["insert",20,50,21]"#
        let stage = try stage(Self.page + inner) { $0.isPlaceholder = { $0.flag("loading") } }
        let page = try XCTUnwrap(stage.host.node(11))
        XCTAssertEqual(page.readyBars.map(\.id), [20, 30, 40])
        XCTAssertEqual(search(page), 41)
    }

    @MainActor
    func testAppMayDrawItsOwnBoxInABar() throws {
        let stage = try stage(Self.page) { $0.register("box") { _ in Color.red } }
        XCTAssertEqual(tools(try XCTUnwrap(stage.host.node(11))), [[21], [31], []])
    }

    @MainActor
    func testMenuLeavesOutWhatIsHidden() throws {
        let stage = try stage(Self.page)
        let menu = try XCTUnwrap(stage.host.node(31))
        let parts = { menu.menuParts(in: TesseraInherited(), TesseraResolver()).map(\.id) }
        XCTAssertEqual(parts(), [32])
        try stage.apply(#"["props",32,{\#(Self.hidden)}]"#)
        XCTAssertEqual(parts(), [])
    }

    /// A tool may be shown for the state of a box around it, which is not drawn itself.
    @MainActor
    func testToolsTakeOverFromTheBoxesAroundThem() throws {
        let shown = ##""style":{"h":"group","e":[{"c":{},"d":{"hidden":true}},{"c":{"group":{"name":"g","selected":true}},"d":{"hidden":false}}]}"##
        let stage = try stage(Self.page + #",["props",21,{"group":"g"}],["props",22,{\#(shown)}]"#)
        let page = try XCTUnwrap(stage.host.node(11))
        XCTAssertEqual(tools(page)[0], [])
        try stage.apply(#"["props",21,{"selected":true}]"#)
        XCTAssertEqual(tools(page)[0], [22])
        let tool = try XCTUnwrap(page.readyBars[0].tools(in: TesseraInherited(), TesseraResolver()).first)
        XCTAssertEqual(tool.inherited.groups["g"], .selected)
    }

    /// The tools of a page's first bar, drawn in a window of their own: a test cannot look into the system's bar.
    @MainActor
    private func drawTools(_ stage: Stage) throws -> NSView {
        let page = try XCTUnwrap(stage.host.node(11))
        let tools = page.readyBars[0].tools(in: TesseraInherited(), TesseraResolver())
        let window = HiddenWindow(CGSize(width: 200, height: 60))
        addTeardownBlock { @MainActor in window.contentView = nil; window.close() }
        window.contentView = NSHostingView(rootView: HStack { BarTools(tools: tools) })
        window.orderBack(nil)
        for _ in 0..<20 { RunLoop.main.run(until: .now + 0.005); window.contentView?.layoutSubtreeIfNeeded() }
        return try XCTUnwrap(window.contentView)
    }

    @MainActor
    func testButtonInABarTurnsWhileItIsBusy() throws {
        let stage = try stage(Self.page)
        XCTAssertNil(find(NSProgressIndicator.self, in: try drawTools(stage)))
        try stage.apply(#"["props",22,{"busy":true}]"#)
        XCTAssertNotNil(find(NSProgressIndicator.self, in: try drawTools(stage)))
    }

    @MainActor
    func testAppMayDrawItsOwnInABar() throws {
        final class Drawn { var tags: [String] = [] }
        let drawn = Drawn()
        let stage = try stage(Self.page) { host in
            for tag in ["button", "search"] { host.register(tag) { let _ = drawn.tags.append($0.tag); Color.red } }
        }
        let page = try XCTUnwrap(stage.host.node(11))
        XCTAssertNil(search(page), "the system has none to draw")
        XCTAssertEqual(tools(page), [[22], [31], [41]])
        drawn.tags = []
        _ = try drawTools(stage)
        XCTAssertEqual(Set(drawn.tags), ["ts:button"])
    }

    /// Someone typed `a`, `ab`, `a` and `abc` before the first answer came.
    func testLateAnswersLeaveWhatWasTypedSince() {
        var told = Told<String>()
        for text in ["a", "ab", "a", "abc"] { told.add(text) }
        for text in ["a", "ab", "a"] {
            XCTAssertTrue(told.takesBack(text))
            XCTAssertEqual(told.last, "abc")
        }
        XCTAssertFalse(told.takesBack("another"), "the script changed it")
        XCTAssertTrue(told.takesBack("abc"))
        XCTAssertNil(told.last)
    }

    /// Someone typed `a` and `ab`, and the script takes longer over them than it is given to repeat the last of several.
    func testVeryLateAnswersLeaveWhatWasTypedSince() {
        var told = Told<String>()
        told.add("a")
        told.add("ab")
        told.settle(at: "")
        XCTAssertTrue(told.takesBack("a"))
        told.settle(at: "a")
        XCTAssertTrue(told.takesBack("ab"))
    }

    /// Someone typed `a` and removed it. A script that took both in one turn repeats neither, and may set `a` later.
    func testForgetsWhatTheScriptHasPassedOver() {
        var told = Told<String>()
        told.add("a")
        told.add("")
        told.settle(at: "")
        XCTAssertFalse(told.takesBack("a"))
    }

    /// While a page loads its field is there already, so that nothing moves for it.
    @MainActor
    func testSearchFieldStaysWhileThePageLoads() throws {
        let stage = try stage(Self.page + #",["props",20,{"loading":true}]"#) { $0.isPlaceholder = { $0.flag("loading") } }
        let page = try XCTUnwrap(stage.host.node(11))
        XCTAssertEqual(page.readyBars.count, 0)
        XCTAssertEqual(search(page), 41)
    }
}
#endif
