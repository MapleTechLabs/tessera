#if os(macOS)
import SwiftUI
import XCTest
@testable import Tessera

final class NavigationTests: XCTestCase {
    /// Two tabs. The first has a page, the second was not opened yet.
    private static let tabs = #"""
    ["create",1,"ts:tabs"],["props",1,{"active":"a","items":[{"name":"a","label":"A","symbol":"house"},{"name":"b","label":"B"}]}],["events",1,["select"]],
    ["create",2,"ts:stack"],["props",2,{"name":"a"}],["events",2,["popped"]],
    ["create",3,"ts:screen"],["create",5,"#text"],["text",5,"below"],["insert",3,5,null],
    ["insert",2,3,null],["insert",1,2,null],["insert",0,1,null]
    """#

    private static let push = #"""
    ["create",4,"ts:screen"],["create",6,"#text"],["text",6,"on top"],["insert",4,6,null],["insert",2,4,null]
    """#

    /// A page with a button docked at its bottom.
    private static let docked = #"""
    ["create",1,"ts:stack"],["props",1,{"name":"a"}],["create",2,"ts:screen"],
    ["create",3,"ts:tray"],["create",4,"ts:pressable"],["events",4,["press"]],
    ["props",4,{"style":{"h":"r","e":[{"c":{},"d":{"height":50,"background":[1,0,0,1]}}]}}],
    ["insert",3,4,null],["insert",2,3,null],["insert",1,2,null],["insert",0,1,null]
    """#

    @MainActor private func stage() throws -> Stage {
        let stage = Stage()
        addTeardownBlock { @MainActor in stage.close() }
        try stage.apply(Self.tabs)
        stage.draw(20)
        return stage
    }

    @MainActor
    func testDrawsThePageOnTop() throws {
        let stage = try stage()
        XCTAssertTrue(stage.drawn.isSuperset(of: [1, 2, 3]))
        XCTAssertFalse(stage.drawn.contains(4))
        try stage.apply(Self.push)
        stage.draw(20)
        XCTAssertTrue(stage.drawn.contains(4))
        XCTAssertEqual(stage.sent, [], "the script knows of what it did itself")
        try stage.apply(#"["remove",4]"#)
        stage.draw(20)
        XCTAssertEqual(stage.sent, [])
    }

    /// The test calls what the bar does, since clicks in a hidden window do not reach a Mac's tab bar.
    @MainActor
    func testOnlyAnotherTabTicks() throws {
        let stage = try stage()
        var played: [TesseraFeedback] = []
        stage.host.feedback = { played.append($0) }
        let bar = try XCTUnwrap(stage.host.node(1))
        bar.choose(tab: "a")
        XCTAssertEqual(played, [])
        bar.choose(tab: "b")
        XCTAssertEqual(played, [.selection])
        XCTAssertEqual(stage.sent.count, 2, "the script hears of both")
    }

    @MainActor
    func testPagesAndTabsBehindAreCovered() throws {
        let stage = try stage()
        try stage.apply(Self.push)
        let node = { stage.host.node($0)! }
        XCTAssertTrue(node(3).isCovered)
        XCTAssertFalse(node(4).isCovered)
        XCTAssertFalse(node(2).isCovered)
        try stage.apply(#"["props",1,{"active":"b"}]"#)
        XCTAssertTrue(node(2).isCovered)
    }

    /// A new badge, label or icon leaves the pages alone, with their scroll and all.
    @MainActor
    func testTabsStayWhenTheirItemsChange() throws {
        let stage = Stage()
        addTeardownBlock { @MainActor in stage.close() }
        var appeared = 0
        stage.host.register("page") { _ in Color.red.onAppear { appeared += 1 } }
        try stage.apply(Self.tabs + #",["create",9,"ts:page"],["insert",3,9,null]"#)
        stage.draw(20)
        XCTAssertGreaterThan(appeared, 0)
        appeared = 0
        try stage.apply(#"["props",1,{"items":[{"name":"a","label":"New","symbol":"house","badge":"2"},{"name":"b","label":"B"}]}]"#)
        stage.draw(20)
        XCTAssertEqual(appeared, 0)
    }

    @MainActor
    func testPageIsCalledByItsFirstHeading() throws {
        let stage = Stage()
        addTeardownBlock { @MainActor in stage.close() }
        stage.host.isPlaceholder = { $0.flag("loading") }
        func heading(_ id: Int, _ words: String) -> String {
            ##"["create",\##(id),"ts:text"],["props",\##(id),{"heading":"1"}],["create",\##(id + 1),"#text"],["text",\##(id + 1),"\##(words)"],["insert",\##(id),\##(id + 1),null]"##
        }
        try stage.apply(Self.tabs + ##",["create",20,"ts:box"],["props",20,{"loading":true}],["insert",3,20,null],["create",21,"ts:box"],["insert",3,21,null],"##
            + heading(30, "Loading") + #",["insert",20,30,null]"#)
        let page = try XCTUnwrap(stage.host.node(3))
        XCTAssertEqual(page.pageHeading, "")
        // It comes later and deeper in the page.
        try stage.apply(heading(40, "Second") + #",["insert",21,40,null]"#)
        XCTAssertEqual(page.pageHeading, "Second")

        // What changes elsewhere in the page is no news to its bar.
        final class Calls: @unchecked Sendable { var count = 0 }
        let calls = Calls()
        withObservationTracking { _ = page.pageHeading } onChange: { calls.count += 1 }
        try stage.apply(#"["text",5,"Changed"],["props",5,{"label":"Changed"}],["create",60,"ts:box"],["insert",3,60,null]"#)
        XCTAssertEqual(calls.count, 0)
        try stage.apply(#"["text",41,"New"]"#)
        XCTAssertEqual(calls.count, 1)
        XCTAssertEqual(page.pageHeading, "New")

        try stage.apply(heading(50, "First") + #",["insert",21,50,40]"#)
        XCTAssertEqual(page.pageHeading, "First")
        // A page on its way out is still called what it was.
        try stage.apply(#"["remove",3]"#)
        XCTAssertEqual(page.pageHeading, "First")
    }

    /// A heading that moves out of what is still loading names the page, though the page has the same headings.
    @MainActor
    func testPageHearsOfAHeadingThatMoves() throws {
        let stage = Stage()
        addTeardownBlock { @MainActor in stage.close() }
        stage.host.isPlaceholder = { $0.flag("loading") }
        try stage.apply(Self.tabs + ##"""
        ,["create",20,"ts:box"],["props",20,{"loading":true}],["insert",3,20,null],["create",21,"ts:box"],["insert",3,21,null],
        ["create",30,"ts:text"],["props",30,{"heading":"1"}],["create",31,"#text"],["text",31,"Ready"],["insert",30,31,null],["insert",20,30,null]
        """##)
        let page = try XCTUnwrap(stage.host.node(3))
        final class Calls: @unchecked Sendable { var count = 0 }
        let calls = Calls()
        withObservationTracking { XCTAssertEqual(page.pageHeading, "") } onChange: { calls.count += 1 }
        try stage.apply(#"["insert",21,30,null]"#)
        XCTAssertEqual(calls.count, 1)
        XCTAssertEqual(page.pageHeading, "Ready")
    }

    /// The script may refuse to close a page, such as one with changes that are not saved.
    @MainActor
    func testPageTheScriptKeepsComesBack() throws {
        struct Leaving: View {
            @Environment(\.dismiss) private var dismiss
            let given: (DismissAction) -> Void
            var body: some View { let _ = given(dismiss); Color.red }
        }
        let stage = Stage()
        addTeardownBlock { @MainActor in stage.close() }
        var dismiss: DismissAction?
        var isShown = false
        stage.host.register("page") { _ in
            Leaving { dismiss = $0 }.onAppear { isShown = true }.onDisappear { isShown = false }
        }
        try stage.apply(Self.tabs + "," + Self.push + #",["create",9,"ts:page"],["insert",4,9,null]"#)
        stage.draw(40)
        XCTAssertTrue(isShown)
        try XCTUnwrap(dismiss)()
        for _ in 0..<200 where isShown { stage.draw() }
        XCTAssertFalse(isShown)
        XCTAssertEqual(stage.sent.last, #"["fire",2,"popped",{"depth":1},1]"#)
        for _ in 0..<200 where !isShown { stage.draw() }
        XCTAssertTrue(isShown)
        XCTAssertEqual(stage.sent.count, 1)
    }

    @MainActor
    func testPagePaintsMoreThanAColor() throws {
        let stage = Stage()
        addTeardownBlock { @MainActor in stage.close() }
        try stage.apply(#"""
        ["create",1,"ts:stack"],["props",1,{"name":"a"}],["create",2,"ts:screen"],
        ["style",900,{"e":[{"c":{},"d":{"backgroundGradient":{"angle":180,"stops":[{"color":[1,0,0,1]},{"color":[1,0,0,1]}]}}}]}],["props",2,{"style":900}],
        ["insert",1,2,null],["insert",0,1,null]
        """#)
        stage.draw(20)
        XCTAssertEqual(stage.extent { $0.redComponent > 0.8 && $0.greenComponent < 0.3 && $0.alphaComponent > 0.9 }, Stage.size)
    }

    /// Icons that come with a later change are loaded too, and none that a symbol stands in for.
    @MainActor
    func testLoadsIconsThatComeLater() throws {
        let folder = FileManager.default.temporaryDirectory.appending(path: UUID().uuidString)
        try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
        defer { try? FileManager.default.removeItem(at: folder) }
        func icon(_ name: String) throws -> String {
            let file = folder.appending(path: "\(name).svg")
            try Data(#"<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 9 9"><path d="M0 0h9v9z"/></svg>"#.utf8).write(to: file)
            return file.absoluteString
        }
        let (first, second) = (try icon("first"), try icon("second"))
        let stage = try stage()
        try stage.apply(#"["props",1,{"items":[{"name":"a","label":"A","symbol":"house","icon":"\#(first)"},{"name":"b","label":"B","icon":"\#(second)"}]}]"#)
        for _ in 0..<100 where Pictures.ready(second) == nil { stage.draw() }
        XCTAssertNotNil(Pictures.ready(second))
        XCTAssertNil(Pictures.ready(first))
    }

    @MainActor
    func testIconsAreDrawnUpright() throws {
        for (path, corners) in [("M0 0h9v9z", [0, 1, 0, 1]), ("M0 0h9v3H0z", [1, 1, 0, 0])] {
            let address = "data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 9 9'><path d='\(path)'/></svg>"
            let icon = NSBitmapImageRep(cgImage: try XCTUnwrap(TabIcon.drawn(address)))
            XCTAssertEqual([icon.pixelsWide, icon.pixelsHigh], [72, 72])
            // Next to the top left, top right, bottom left and bottom right.
            let found = [(4, 8), (67, 4), (4, 67), (67, 63)].map { icon.colorAt(x: $0, y: $1)?.alphaComponent ?? -1 }
            XCTAssertEqual(found.map { Int($0.rounded()) }, corners, path)
        }
    }

    @MainActor
    func testIconsStandInTheMiddle() throws {
        for (box, inside, outside) in [("12 24", (20, 36), (4, 36)), ("24 12", (36, 20), (36, 4))] {
            let address = "data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 \(box)'><path d='M0 0h24v24H0z'/></svg>"
            let icon = NSBitmapImageRep(cgImage: try XCTUnwrap(TabIcon.drawn(address)))
            func ink(_ x: Int, _ y: Int) -> CGFloat? { icon.colorAt(x: x, y: y)?.alphaComponent }
            XCTAssertEqual(ink(inside.0, inside.1), 1, box)
            XCTAssertEqual(ink(71 - inside.0, 71 - inside.1), 1, box)
            XCTAssertEqual(ink(outside.0, outside.1), 0, box)
            XCTAssertEqual(ink(71 - outside.0, 71 - outside.1), 0, box)
        }
    }

    @MainActor
    func testSheetInsideWhatIsDockedOpens() throws {
        let stage = Stage()
        addTeardownBlock { @MainActor in stage.close() }
        stage.host.register("tray") { TesseraDocked($0) }
        try stage.apply(Self.docked + #",["create",8,"ts:box"],["props",8,{"modal":true}],["create",9,"ts:text"],["insert",8,9,null],["insert",3,8,null]"#)
        for _ in 0..<100 where stage.window.sheets.isEmpty { stage.draw() }
        XCTAssertEqual(stage.window.sheets.count, 1)
    }

    /// Such as a sheet, which is written next to the tabs.
    @MainActor
    func testFillsTheWindowAfterAnotherElement() throws {
        let stage = Stage()
        addTeardownBlock { @MainActor in stage.close() }
        stage.host.register("tray") { TesseraDocked($0) }
        try stage.apply(#"["create",9,"ts:box"],["insert",0,9,null],"# + Self.docked)
        stage.draw(20)
        stage.click(150, 390)
        XCTAssertEqual(stage.sent.count, 1)
    }

    /// What is docked is drawn at the bottom of its screen, and takes no room where it stands.
    @MainActor
    func testDockedStandsAtTheBottomOfTheScreen() throws {
        let stage = Stage()
        addTeardownBlock { @MainActor in stage.close() }
        stage.host.register("tray") { TesseraDocked($0) }
        try stage.apply(Self.docked)
        stage.draw(20)
        let red = stage.extent { $0.redComponent > 0.8 && $0.greenComponent < 0.3 && $0.alphaComponent > 0.9 }
        XCTAssertEqual(red, CGSize(width: 300, height: 50))
        stage.click(150, 390)
        XCTAssertEqual(stage.sent.count, 1)
    }

    /// A page with a filter deep inside, written before the bar with its title.
    private static let barred = tabs + ##"""
    ,["create",20,"ts:box"],["create",21,"ts:box"],["insert",20,21,null],["insert",3,20,null],
    ["create",30,"ts:bar"],["create",31,"ts:menu"],["props",31,{"label":"Filter"}],["insert",30,31,null],["insert",21,30,null],
    ["create",32,"ts:choices"],["props",32,{"value":"a","options":[{"value":"a","label":"A"},{"value":"b","label":"B"}]}],["events",32,["select"]],["insert",31,32,null],
    ["create",40,"ts:bar"],["props",40,{"title":"Base Set","titleSize":"large"}],
    ["create",41,"ts:action"],["props",41,{"label":"Share","href":"/share"}],["insert",40,41,null],["insert",3,40,20]
    """##

    @MainActor
    func testPageJoinsItsBarsInTheOrderTheyAreRead() throws {
        let stage = Stage()
        addTeardownBlock { @MainActor in stage.close() }
        stage.host.isPlaceholder = { $0.flag("loading") }
        try stage.apply(Self.barred + #",["create",50,"ts:box"],["props",50,{"modal":true}],["create",51,"ts:bar"],["insert",50,51,null],["insert",3,50,null]"#)
        let page = try XCTUnwrap(stage.host.node(3))
        XCTAssertEqual(page.readyBars.map(\.id), [40, 30], "without the one in a sheet")
        XCTAssertTrue(page.hasLargeTitle)
        XCTAssertEqual(stage.host.node(2)?.bars.count, 0)

        try stage.apply(#"["insert",3,40,null]"#)
        XCTAssertEqual(page.readyBars.map(\.id), [30, 40])
        // What is still loading keeps the room for its title.
        try stage.apply(#"["props",40,{"loading":true}]"#)
        XCTAssertEqual(page.readyBars.map(\.id), [30])
        XCTAssertTrue(page.hasLargeTitle)
        try stage.apply(#"["remove",40]"#)
        XCTAssertFalse(page.hasLargeTitle)
    }

    @MainActor
    func testPageHearsOfABarThatMovesButNotOfOtherChanges() throws {
        let stage = Stage()
        addTeardownBlock { @MainActor in stage.close() }
        stage.host.isPlaceholder = { $0.flag("loading") }
        try stage.apply(Self.barred + #",["props",21,{"loading":true}]"#)
        let page = try XCTUnwrap(stage.host.node(3))
        final class Calls: @unchecked Sendable { var count = 0 }
        let calls = Calls()
        withObservationTracking { XCTAssertEqual(page.readyBars.map(\.id), [40]) } onChange: { calls.count += 1 }
        try stage.apply(#"["text",5,"Changed"],["create",60,"ts:box"],["insert",3,60,5]"#)
        XCTAssertEqual(calls.count, 0)
        try stage.apply(#"["insert",20,30,null]"#)
        XCTAssertEqual(calls.count, 1)
        XCTAssertEqual(page.readyBars.map(\.id), [40, 30])
    }

    @MainActor
    func testBarTakesNoRoomWhereItStands() throws {
        let stage = Stage()
        addTeardownBlock { @MainActor in stage.close() }
        let square = { (id: Int) in #"["create",\#(id),"ts:box"],["props",\#(id),{"style":{"h":"s","e":[{"c":{},"d":{"height":20,"background":[1,0,0,1]}}]}}]"# }
        try stage.apply(#"""
        ["create",1,"ts:stack"],["props",1,{"name":"a"}],["create",2,"ts:screen"],["insert",1,2,null],["insert",0,1,null],
        ["create",3,"ts:box"],["props",3,{"style":{"h":"g","e":[{"c":{},"d":{"layout":"column","rowGap":30,"background":[0,0,1,1]}}]}}],["insert",2,3,null],
        """# + square(4) + "," + square(5) + #","# + #"""
        ["create",6,"ts:bar"],["create",7,"ts:action"],["props",7,{"label":"Share"}],["insert",6,7,null],
        ["insert",3,4,null],["insert",3,6,null],["insert",3,5,null]
        """#)
        stage.draw(20)
        let blue = stage.extent { $0.blueComponent > 0.8 && $0.redComponent < 0.3 && $0.alphaComponent > 0.9 }
        XCTAssertEqual(blue.height, 30, "one gap between the two")
    }

    @MainActor
    func testActionsAndChoicesTellTheScript() throws {
        let stage = Stage()
        addTeardownBlock { @MainActor in stage.close() }
        var opened: [String] = []
        stage.host.onLink = { opened.append($0); return true }
        try stage.apply(Self.barred)
        let node = { try XCTUnwrap(stage.host.node($0)) }
        try node(41).press()
        XCTAssertEqual(opened, ["/share"])
        XCTAssertEqual(stage.sent, [])
        try stage.apply(#"["events",41,["press"]]"#)
        try node(41).press()
        XCTAssertEqual(opened.count, 1, "its handler takes over")
        try node(32).choose("a")
        XCTAssertEqual(stage.sent, [#"["fire",41,"press",{},2]"#], "that one is on already")
        try node(32).choose("b")
        XCTAssertEqual(stage.sent.last, #"["fire",32,"select",{"value":"b"},2]"#)
    }
}
#endif
