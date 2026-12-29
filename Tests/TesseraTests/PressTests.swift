#if os(macOS)
import SwiftUI
import XCTest
@testable import Tessera

final class PressTests: XCTestCase {
    /// The app's own view decides what opens the addresses in it, however it draws them, until they are moved out of it.
    @MainActor func testOpensLinksAsTheViewAroundItSays() throws {
        let style = #""style":{"h":"link","e":[{"c":{},"d":{"width":300,"height":400,"background":[1,0,0,1]}}]}"#
        let link = #"["create",2,"ts:pressable"],["props",2,{"href":"https://example.com/",\#(style)}]"#
        let ways: [(String, @MainActor (TesseraElement) -> AnyView)] = [
            ("children", { element in AnyView(VStack { element.children }) }), ("box", { AnyView($0.box()) }),
            ("by hand", { element in AnyView(VStack { TesseraChildren(element.node.children) }) }), ("slot", { element in AnyView(VStack { element.slot("top") }) }),
        ]
        for (name, draw) in ways {
            let stage = Stage()
            defer { stage.close() }
            var (inside, outside) = (0, 0)
            stage.host.register("outer") { element in
                element.box().environment(\.openURL, OpenURLAction { _ in outside += 1; return .handled })
            }
            stage.host.register("router") { element in
                draw(element).environment(\.openURL, OpenURLAction { _ in inside += 1; return .handled })
            }
            let inSlot = name == "slot"
            let slot = #"["create",3,"ts:slot"],["props",3,{"name":"top"}],["insert",3,2,null],["insert",1,3,null]"#
            try stage.apply(#"["create",9,"ts:outer"],["create",1,"ts:router"],\#(link),"#
                + (inSlot ? slot : #"["insert",1,2,null]"#) + #",["insert",9,1,null],["insert",0,9,null]"#)
            stage.click(150, 200)
            XCTAssertEqual([inside, outside], [1, 0], name)
            // Inserted again where it stands already, which draws nothing anew.
            try stage.apply(inSlot ? #"["insert",3,2,null],["insert",1,3,null]"# : #"["insert",1,2,null]"#)
            stage.click(150, 200)
            XCTAssertEqual([inside, outside], [2, 0], name + ", inserted again")
            // Under a plain box in the outer one.
            try stage.apply(#"["create",4,"ts:box"],["insert",4,\#(inSlot ? 3 : 2),null],["insert",9,4,1],["remove",1]"#)
            stage.click(150, 200)
            XCTAssertEqual([inside, outside], [2, 1], name + ", moved")
        }
    }

    @MainActor private func stage() -> Stage {
        let stage = Stage()
        addTeardownBlock { @MainActor in stage.close() }
        return stage
    }

    private func pinned(_ props: String = "", _ style: String = "") -> String {
        #"{\#(props)"style":{"h":"\#(abs(style.hashValue))","e":[{"c":{},"d":{"pin":{"top":0,"start":0},"width":100,"height":100\#(style)}}]}}"#
    }

    /// A button under a cover. The cover lets touches through, all but those on its own button.
    @MainActor
    func testPointerEventsAreInheritedAndTurnedOnAgain() throws {
        let stage = stage()
        try stage.apply(#"""
        ["create",1,"ts:box"],["props",1,{"style":{"h":"r","e":[{"c":{},"d":{"width":300,"height":300}}]}}],
        ["create",2,"ts:pressable"],["props",2,\#(pinned())],["events",2,["press"]],
        ["create",3,"ts:box"],["props",3,\#(pinned("", #","background":[1,0,0,1],"pointerEvents":"none""#))],
        ["create",4,"ts:pressable"],["props",4,{"style":{"h":"p","e":[{"c":{},"d":{"width":100,"height":40,"pointerEvents":"auto"}}]}}],["events",4,["press"]],
        ["create",5,"ts:pressable"],["props",5,{"style":{"h":"q","e":[{"c":{},"d":{"width":100,"height":20}}]}}],["events",5,["press"]],
        ["insert",3,4,null],["insert",3,5,null],["insert",1,2,null],["insert",1,3,null],["insert",0,1,null]
        """#)
        stage.click(50, 20)
        stage.click(50, 50)
        stage.click(50, 80)
        XCTAssertEqual(stage.sent.map { $0.prefix(10) }, [#"["fire",4,"#, #"["fire",2,"#, #"["fire",2,"#])
    }

    /// The same goes for what is in the cover: words of their own, a text, words around a button, and a picture.
    @MainActor
    func testWordsAndPicturesLetTouchesThrough() throws {
        let words = #"["text",9,"MMMM MMMM MMMM MMMM MMMM MMMM MMMM MMMM"]"#
        let text = ##"["props",4,{"style":{"h":"t","e":[{"c":{},"d":{"fontSize":30}}]}}],["create",9,"#text"],\##(words),["insert",4,9,null]"##
        for inside in [
            ##"["create",4,"#text"],["text",4,"MMMM MMMM MMMM MMMM MMMM MMMM MMMM MMMM MMMM MMMM"]"##,
            #"["create",4,"ts:text"],\#(text)"#,
            #"["create",4,"ts:text"],\#(text),["create",5,"ts:pressable"],["insert",4,5,null]"#,
            #"["create",4,"ts:image"],["props",4,{"src":"data:image/svg+xml,%3Csvg viewBox='0 0 1 1'%3E%3Cpath d='M0 0h1v1H0z'/%3E%3C/svg%3E","style":{"h":"v","e":[{"c":{},"d":{"width":100,"height":100}}]}}]"#,
        ] {
            for events in ["none", "auto"] {
                let cover = pinned("", ",\"pointerEvents\":\"\(events)\"")
                let stage = stage()
                try stage.apply(#"""
                ["create",1,"ts:box"],["props",1,{"style":{"h":"r","e":[{"c":{},"d":{"width":300,"height":300}}]}}],
                ["create",2,"ts:pressable"],["props",2,\#(pinned())],["events",2,["press"]],
                ["create",3,"ts:box"],["props",3,\#(cover)],
                \#(inside),["insert",3,4,null],["insert",1,2,null],["insert",1,3,null],["insert",0,1,null]
                """#)
                stage.click(20, 12)
                XCTAssertEqual(stage.sent.count, events == "none" ? 1 : 0, events + inside)
            }
        }
    }

    /// What a box paints is in the way of what is under it.
    @MainActor
    func testPaintedBoxTakesTouches() throws {
        let stage = stage()
        try stage.apply(#"""
        ["create",1,"ts:box"],["props",1,{"style":{"h":"r","e":[{"c":{},"d":{"width":300,"height":300}}]}}],
        ["create",2,"ts:pressable"],["props",2,\#(pinned())],["events",2,["press"]],
        ["create",3,"ts:box"],["props",3,\#(pinned("", #","background":[1,0,0,1]"#))],
        ["insert",1,2,null],["insert",1,3,null],["insert",0,1,null]
        """#)
        stage.click(50, 50)
        XCTAssertEqual(stage.sent, [])
    }

    @MainActor
    func testLinksAreOfferedToTheApp() throws {
        let stage = stage()
        var links: [String] = []
        stage.host.onLink = { links.append($0); return true }
        try stage.apply(#"""
        ["create",2,"ts:pressable"],["props",2,\#(pinned(#""href":"/sets?page=2","#))],["insert",0,2,null]
        """#)
        stage.click(50, 50)
        XCTAssertEqual(links, ["/sets?page=2"])
        // A press handler takes the place of the link.
        try stage.apply(#"["events",2,["press"]]"#)
        stage.click(50, 50)
        XCTAssertEqual(links.count, 1)
        XCTAssertEqual(stage.sent.count, 1)
    }

    /// A choice ticks, a button taps and a link is silent, unless the script says otherwise.
    @MainActor
    func testAPressIsFelt() throws {
        let cases: [(props: String, listens: Bool, felt: [TesseraFeedback])] = [
            ("", true, [.light]),
            (#""selected":false,"#, true, [.selection]),
            (#""selected":true,"href":"/a","#, false, [.selection]),
            (#""href":"/a","#, false, []),
            ("", false, []),
            (#""feedback":"success","#, true, [.success]),
            (#""feedback":"none","selected":true,"#, true, []),
            (#""disabled":true,"#, true, []),
        ]
        for (props, listens, felt) in cases {
            let stage = stage()
            var played: [TesseraFeedback] = []
            stage.host.feedback = { played.append($0) }
            stage.host.onLink = { _ in true }
            try stage.apply(#"""
            ["create",2,"ts:pressable"],["props",2,\#(pinned(props))],["events",2,[\#(listens ? #""press""# : "")]],["insert",0,2,null]
            """#)
            stage.click(50, 50)
            XCTAssertEqual(played, felt, props)
        }
    }

    /// An app may have none at all, and its own views play through the same function.
    @MainActor
    func testTheAppDecidesWhatIsPlayed() throws {
        let stage = stage()
        var played: [TesseraFeedback] = []
        try stage.apply(#"["create",2,"ts:card"],["props",2,{"title":"a"}],["insert",0,2,null]"#)
        stage.host.feedback = { played.append($0) }
        stage.context?.play(.heavy)
        stage.host.feedback = nil
        stage.context?.play(.heavy)
        XCTAssertEqual(played, [.heavy])
    }
}
#endif
