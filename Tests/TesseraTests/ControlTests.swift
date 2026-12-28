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
        let tools = { (hidden: Int?) in page.readyBars.map { $0.tools { $0.id == hidden }.map(\.id) } }
        XCTAssertEqual(tools(nil), [[22], [31], []], "a bar in a bar has its own")
        XCTAssertEqual(tools(21), [[], [31], []])
        XCTAssertEqual(page.searchField?.id, 41)
        try stage.apply(#"["remove",40]"#)
        XCTAssertNil(page.searchField)
    }

    /// While a page loads its field is there already, so that nothing moves for it.
    @MainActor
    func testSearchFieldStaysWhileThePageLoads() throws {
        let stage = try stage(Self.page + #",["props",20,{"loading":true}]"#) { $0.isPlaceholder = { $0.flag("loading") } }
        let page = try XCTUnwrap(stage.host.node(11))
        XCTAssertEqual(page.readyBars.count, 0)
        XCTAssertEqual(page.searchField?.id, 41)
    }
}
#endif
