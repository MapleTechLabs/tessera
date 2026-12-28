#if os(macOS)
import SwiftUI
import XCTest
@testable import Tessera

/// What the script asks of an element: `Tessera.Host` in `src/vocabulary`.
final class CommandTests: XCTestCase {
    @MainActor
    private func stage(_ ops: String, reducesMotion: Bool = false) throws -> Stage {
        let stage = Stage(reducesMotion: reducesMotion)
        addTeardownBlock { @MainActor in stage.close() }
        stage.window.makeKeyAndOrderFront(nil)
        try stage.apply(ops)
        stage.draw(20)
        return stage
    }

    /// The answer to a request, once there is one or two seconds have passed.
    @MainActor
    private func reply(_ request: Int, _ stage: Stage) -> String? {
        let start = #"["reply",\#(request),"#
        for _ in 0..<130 where !stage.sent.contains(where: { $0.hasPrefix(start) }) { stage.draw() }
        return stage.sent.first { $0.hasPrefix(start) }
    }

    private static let field = #"["create",1,"ts:input"],["props",1,{"label":"Name"}],["events",1,["focus","blur"]],["insert",0,1,null]"#

    /// A field of SwiftUI's own, which comes into a window that is there already and then asks for the focus.
    private struct Plain: View {
        let took: () -> Void
        @State private var isShown = false
        @State private var hasAsked = false
        @FocusState private var isFocused: Bool

        var body: some View {
            VStack { if isShown { TextField("", text: .constant("")).focused($isFocused) } }
                .frame(width: 200, height: 60)
                // AppKit may give a field the focus unasked, which says nothing about one that asks.
                .onChange(of: isFocused) { if $1, hasAsked { took() } }
                .task {
                    try? await Task.sleep(for: .milliseconds(100))
                    isShown = true
                    try? await Task.sleep(for: .milliseconds(100))
                    guard !isFocused else { return }
                    hasAsked = true
                    isFocused = true
                }
        }
    }

    /// Without an app that is active, as in CI, macOS 15 may focus no field of SwiftUI's that asks for it.
    @MainActor
    private func skipWhereNoFieldTakesTheFocus() throws {
        let window = HiddenWindow(CGSize(width: 200, height: 60))
        defer { window.contentView = nil; window.close() }
        var isFocused = false
        window.contentView = NSHostingView(rootView: Plain { isFocused = true })
        window.makeKeyAndOrderFront(nil)
        for _ in 0..<60 where !isFocused { RunLoop.main.run(until: .now + 0.05) }
        try XCTSkipUnless(isFocused, "no field of SwiftUI's takes the focus here")
    }

    @MainActor
    func testFieldTakesTheFocusAndGivesItUp() throws {
        try skipWhereNoFieldTakesTheFocus()
        let stage = try stage(Self.field)
        try stage.apply(#"["command",1,1,"focus",null]"#)
        XCTAssertEqual(reply(1, stage), #"["reply",1,true,{"focused":true}]"#)
        XCTAssertEqual(stage.host.node(1)?.holdsFocus, true)
        try stage.apply(#"["command",2,1,"focus",null]"#)
        XCTAssertEqual(reply(2, stage), #"["reply",2,true,{"focused":true}]"#, "it has it already")
        try stage.apply(#"["command",3,1,"blur",null]"#)
        XCTAssertEqual(reply(3, stage), #"["reply",3,true,{"focused":false}]"#)
        XCTAssertEqual(stage.host.node(1)?.holdsFocus, false)
    }

    /// As a page does that opens with its field ready to type in.
    @MainActor
    func testFieldTakesTheFocusInTheBatchThatMakesIt() throws {
        try skipWhereNoFieldTakesTheFocus()
        let stage = try stage(Self.field + #",["command",1,1,"focus",null]"#)
        XCTAssertEqual(reply(1, stage), #"["reply",1,true,{"focused":true}]"#)
    }

    @MainActor
    func testRefusesAtOnceWhatNoViewWouldDo() throws {
        let stage = try stage(Self.field + #","# + #"""
        ["props",1,{"disabled":true}],["create",2,"ts:box"],["insert",0,2,null],
        ["command",1,1,"focus",null],["command",2,2,"focus",null],["command",3,2,"scrollTo",{"to":"end"}],["command",4,1,"measure",null]
        """#)
        XCTAssertEqual(stage.sent.filter { $0.contains("reply") }, [
            #"["reply",1,false,"the field is locked"]"#, #"["reply",2,false,"unsupported"]"#,
            #"["reply",3,false,"unsupported"]"#, #"["reply",4,false,"unsupported"]"#,
        ])
    }

    @MainActor
    func testRefusesAtOnceToScrollABoxThatNeverDoes() throws {
        let stage = try stage(#"""
        ["create",1,"ts:box"],["props",1,{"style":{"h":"v","e":[{"c":{},"d":{"overflow":"visible"}}]}}],["insert",0,1,null],
        ["create",2,"ts:box"],["props",2,{"style":{"h":"c","e":[{"c":{},"d":{"overflow":"clip"}}]}}],["insert",0,2,null],
        ["command",1,1,"scrollTo",{"to":"end"}],["command",2,2,"scrollTo",{"to":"end"}]
        """#)
        XCTAssertEqual(stage.sent.filter { $0.contains("reply") }, [
            #"["reply",1,false,"unsupported"]"#, #"["reply",2,false,"unsupported"]"#,
        ])
    }

    /// One nobody sees cannot take the focus, and must not once it is shown much later.
    @MainActor
    func testGivesUpOnWhatIsNotDrawn() throws {
        let stage = try stage(Self.field + #",["props",1,{"hidden":true,"style":{"h":"x","e":[{"c":{},"d":{"hidden":true}}]}}],["command",1,1,"focus",null]"#)
        for _ in 0..<60 where !stage.sent.contains(where: { $0.contains("reply") }) { RunLoop.main.run(until: .now + 0.05) }
        XCTAssertEqual(stage.sent.last, #"["reply",1,false,"timedOut"]"#)
        try stage.apply(#"["props",1,{"style":null}]"#)
        stage.draw(20)
        XCTAssertEqual(stage.host.node(1)?.holdsFocus, false)
    }

    /// The script may wait for less than usual, and has given up by then.
    @MainActor
    func testGivesUpAsSoonAsTheScriptDoes() throws {
        let stage = try stage(Self.field + #",["props",1,{"style":{"h":"x","e":[{"c":{},"d":{"hidden":true}}]}}],["command",1,1,"focus",null,100]"#)
        for _ in 0..<10 { RunLoop.main.run(until: .now + 0.05) }
        XCTAssertEqual(stage.sent.last, #"["reply",1,false,"timedOut"]"#)
        try stage.apply(#"["props",1,{"style":null}]"#)
        stage.draw(20)
        XCTAssertEqual(stage.host.node(1)?.holdsFocus, false)
    }

    /// Whoever asked hears at once that it is gone, not once they would have given up.
    @MainActor
    func testAnswersForWhatIsRemovedMeanwhile() throws {
        let hidden = Self.field + #",["props",1,{"style":{"h":"x","e":[{"c":{},"d":{"hidden":true}}]}}],["command",1,1,"focus",null]"#
        let stage = try stage(hidden)
        XCTAssertEqual(stage.sent.filter { $0.contains("reply") }, [])
        try stage.apply(#"["create",2,"ts:box"],["insert",0,2,null]"#)
        XCTAssertEqual(stage.sent.filter { $0.contains("reply") }, [], "another change is no answer")
        try stage.apply(#"["remove",1]"#)
        XCTAssertEqual(stage.sent.filter { $0.contains("reply") }, [#"["reply",1,false,"removed"]"#])

        try stage.apply(hidden.replacing(#""command",1"#, with: #""command",2"#))
        try stage.apply(#"["create",3,"ts:box"],["insert",0,3,null]"#)
        try stage.apply(#"["create",1,"ts:box"],["insert",0,1,null]"#, reset: true)
        XCTAssertEqual(stage.sent.last { $0.contains("reply") }, #"["reply",2,false,"removed"]"#)
    }

    private static let list: String = {
        let rows = (10..<30).map {
            ##"["create",\##($0),"ts:box"],["props",\##($0),{"style":{"h":"r","e":[{"c":{},"d":{"height":100,"shrink":0}}]}}],["insert",1,\##($0),null]"##
        }
        return ##"["create",1,"ts:box"],["props",1,{"style":{"h":"l","e":[{"c":{},"d":{"height":400,"overflow":"scrollY"}}]}}],["events",1,["reachStart","reachEnd"]],"##
            + rows.joined(separator: ",") + #",["insert",0,1,null]"#
    }()

    @MainActor
    func testScrollsToEitherEndAndPageByPage() throws {
        let stage = try stage(Self.list, reducesMotion: true)
        func told(_ event: String) -> Bool {
            for _ in 0..<130 where !stage.sent.contains(where: { $0.contains(event) }) { stage.draw() }
            return stage.sent.contains { $0.contains(event) }
        }
        try stage.apply(#"["command",1,1,"scrollTo",{"to":"end"}]"#)
        XCTAssertEqual(reply(1, stage), #"["reply",1,true,null]"#)
        XCTAssertTrue(told("reachEnd"))
        try stage.apply(#"["command",2,1,"scrollTo",{"to":"start"}]"#)
        XCTAssertTrue(told("reachStart"))
        // 2000 points of rows, of which 400 are in view: five pages of 350 are enough, and four are not.
        let before = stage.sent.filter { $0.contains("reachEnd") }.count
        for request in 3...6 {
            try stage.apply(#"["command",\#(request),1,"scrollTo",{"page":"down"}]"#)
            XCTAssertNotNil(reply(request, stage))
            stage.draw(20)
        }
        XCTAssertEqual(stage.sent.filter { $0.contains("reachEnd") }.count, before)
        try stage.apply(#"["command",7,1,"scrollTo",{"page":"down"}]"#)
        XCTAssertNotNil(reply(7, stage))
        stage.draw(20)
        XCTAssertEqual(stage.sent.filter { $0.contains("reachEnd") }.count, before + 1)
    }
}
#endif
