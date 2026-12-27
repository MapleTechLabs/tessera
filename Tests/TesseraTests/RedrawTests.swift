#if os(macOS)
import SwiftUI
import XCTest
@testable import Tessera

/// An element that isn't drawn again must not miss anything.
final class RedrawTests: XCTestCase {
    @MainActor private func stage() -> Stage {
        let stage = Stage()
        addTeardownBlock { @MainActor in stage.close() }
        return stage
    }

    /// Box 1 holds boxes 10 and 20, each with a text (11, 21) that holds a literal (12, 22).
    private let screen = #"""
    ["props",0,{"$themes":{"root":{"id":"root","space":{"a":4}},"wide":{"id":"wide","parentId":"root","space":{"a":30}}}}],
    ["create",1,"ts:box"],["insert",0,1,null],
    ["create",10,"ts:box"],["insert",1,10,null],["create",11,"ts:text"],["insert",10,11,null],["create",12,"#text"],["text",12,"One"],["insert",11,12,null],
    ["create",20,"ts:box"],["insert",1,20,null],["create",21,"ts:text"],["insert",20,21,null],["create",22,"#text"],["text",22,"Two"],["insert",21,22,null],
    ["props",21,{"style":{"h":"a","e":[{"c":{},"d":{"paddingTop":{"$token":"space","name":"a"}}},{"c":{"group":{"state":"selected"}},"d":{"paddingStart":50}}]}}]
    """#

    @MainActor func testDrawsOnlyWhatChanged() throws {
        let stage = stage()
        // As views of their own. What is drawn as one is also drawn again as one.
        Flattener.most = 0
        defer { Flattener.most = 80 }
        try stage.apply(screen)
        XCTAssertEqual(stage.drawn, [0, 1, 10, 11, 20, 21])
        try stage.apply(#"["text",12,"Changed"]"#)
        XCTAssertEqual(stage.drawn, [11])
        try stage.apply(#"["insert",1,20,10]"#)
        XCTAssertEqual(stage.drawn, [])
        try stage.apply("")
        XCTAssertEqual(stage.drawn, [])
    }

    /// A change draws the drawing it is in, and leaves the ones in and around it alone.
    @MainActor func testDrawsOnlyTheDrawingThatChanged() throws {
        let stage = stage()
        try stage.apply(screen + ##",["create",30,"ts:pressable"],["create",31,"ts:text"],["create",32,"#text"],["text",32,"In"],["insert",31,32,null],["insert",30,31,null],["insert",10,30,null]"##)
        XCTAssertEqual(stage.drawn, [0, 1, 10, 11, 20, 21, 30, 31])
        try stage.apply(#"["text",32,"Changed"]"#)
        XCTAssertEqual(stage.drawn.intersection([10, 11, 20, 21]), [])
        XCTAssertTrue(stage.drawn.contains(31))
        try stage.apply(#"["text",22,"Changed"]"#)
        XCTAssertEqual(stage.drawn.intersection([30, 31]), [])
        XCTAssertTrue(stage.drawn.contains(21))
        try stage.apply("")
        XCTAssertEqual(stage.drawn, [])
    }

    /// Also where a change moves nothing, and a canvas keeps its size.
    @MainActor func testDrawsTheCanvasAgainForAColour() throws {
        let stage = stage()
        func paint(_ color: String) -> String {
            #"["props",1,{"style":{"h":"\#(color)","e":[{"c":{},"d":{"width":100,"height":50,"background":[\#(color),1]}}]}}]"#
        }
        try stage.apply(#"["create",1,"ts:box"],["insert",0,1,null],"# + paint("1,0,0"))
        stage.draw(20)
        var before = HiddenWindow.canvasesDrawn
        XCTAssertGreaterThan(before, 0)
        try stage.apply("")
        stage.draw(20)
        XCTAssertEqual(HiddenWindow.canvasesDrawn, before, "nothing changed")
        for color in ["0,0,1", "0,1,0"] {
            before = HiddenWindow.canvasesDrawn
            try stage.apply(paint(color))
            stage.draw(20)
            XCTAssertGreaterThan(HiddenWindow.canvasesDrawn, before, color)
        }
    }

    /// A reset sends the whole tree again, with ids that are already on screen.
    @MainActor func testResetDrawsEverythingAgain() throws {
        let stage = stage()
        try stage.apply(screen)
        try stage.apply(#"["text",12,"Changed"]"#)
        let changed = stage.picture
        try stage.apply(screen.replacingOccurrences(of: "Two", with: "New"), reset: true)
        XCTAssertEqual(stage.drawn, [0, 1, 10, 11, 20, 21])
        XCTAssertNotEqual(stage.picture, changed)
        let fresh = self.stage()
        try fresh.apply(screen.replacingOccurrences(of: "Two", with: "New"))
        XCTAssertEqual(stage.picture, fresh.picture)
    }

    @MainActor func testInheritedValuesReachUnchangedElements() throws {
        let stage = stage()
        try stage.apply(screen)
        for change in [#"["props",1,{"theme":"wide"}]"#, #"["props",1,{"group":true,"selected":true}]"#, #"["props",0,{"$themes":{"root":{"id":"root","space":{"a":90}}}}]"#] {
            let before = stage.picture
            try stage.apply(change)
            XCTAssertTrue(stage.drawn.contains(21), change)
            XCTAssertNotEqual(stage.picture, before, change)
        }
    }

    /// A registered view is drawn again for what it reads, like any other, and not for anything else.
    @MainActor func testRegisteredViewsFollowWhatTheyRead() throws {
        let stage = stage()
        try stage.apply(screen + #",["create",30,"ts:card"],["events",30,["tap"]],["insert",20,30,null]"#)
        try stage.apply(#"["text",12,"Changed"]"#)
        XCTAssertFalse(stage.drawn.contains(30))
        let before = stage.picture
        try stage.apply(#"["props",30,{"title":"New"}]"#)
        XCTAssertTrue(stage.drawn.contains(30))
        XCTAssertNotEqual(stage.picture, before)
        stage.context?.emit("tap")
        XCTAssertEqual(stage.sent, [#"["fire",30,"tap",{},3]"#])
    }

    /// Nobody may see half of a batch that fails.
    @MainActor func testABatchThatFailsChangesNothing() throws {
        let stage = stage()
        try stage.apply(screen)
        XCTAssertThrowsError(try stage.apply(#"["text",12,"Changed"],["remove",10],["create",50,"ts:box"],["insert",1,99,null]"#))
        XCTAssertEqual(stage.host.nodes[12]?.text, "One")
        XCTAssertEqual(stage.host.nodes[1]?.children.map(\.id), [10, 20])
        XCTAssertNil(stage.host.nodes[50])
        stage.draw()
        XCTAssertEqual(stage.drawn, [])
        try stage.apply(#"["text",12,"Changed"]"#)
        XCTAssertEqual(stage.host.nodes[12]?.text, "Changed")
    }

    /// Also one that only makes sense when it is read wrongly.
    @MainActor func testRefusesWhatItCannotDo() throws {
        let stage = stage()
        try stage.apply(screen)
        for refused in [
            #"["insert",1,20,"10"]"#, #"["props",10,{"label":"a"}],["remove",10],["props",10,{"label":"b"}]"#,
            #"["remove",10],["insert",10,20,null]"#,
        ] {
            XCTAssertThrowsError(try stage.apply(refused), refused)
            XCTAssertEqual(stage.host.nodes[1]?.children.map(\.id), [10, 20], refused)
        }
    }

    /// A field that leaves loses the focus without a word, so those around it have to be told.
    @MainActor func testFocusLeavesWithItsField() throws {
        for change in [#"["remove",12]"#, #"["detach",11]"#, #"["insert",20,11,null]"#, #"["remove",10]"#] {
            let stage = stage()
            try stage.apply(screen)
            stage.host.nodes[12]?.setHoldsFocus(true)
            try stage.apply(#"["insert",1,10,null]"#)
            XCTAssertEqual(stage.host.nodes[1]?.holdsFocus, true, "moved among its siblings")
            try stage.apply(change)
            XCTAssertEqual(stage.host.nodes.values.filter(\.holdsFocus).map(\.id), [], change)
        }
    }

    /// What is on its way out is still drawn, but says nothing any more.
    @MainActor func testARemovedNodeKeepsWhatItHad() throws {
        let stage = stage()
        try stage.apply(screen + #",["events",10,["dismiss"]],["events",11,["dismiss"]]"#)
        let gone = try XCTUnwrap(stage.host.nodes[10])
        try stage.apply(#"["remove",10]"#)
        XCTAssertNil(stage.host.nodes[11])
        XCTAssertEqual(gone.words, "One")
        gone.emit("dismiss")
        gone.children[0].emit("dismiss")
        XCTAssertEqual(stage.sent, [])
    }

    /// The model may refuse to close a sheet by leaving it as it is.
    @MainActor func testRefusedSheetStaysOpen() throws {
        let stage = stage()
        func sheets(_ count: Int) -> [NSWindow] {
            for _ in 0..<100 where stage.window.sheets.count != count { stage.draw() }
            return stage.window.sheets
        }
        try stage.apply(screen + ##",["create",30,"ts:box"],["props",30,{"modal":true}],["events",30,["dismiss"]],["create",31,"ts:text"],["create",32,"#text"],["text",32,"Sheet"],["insert",31,32,null],["insert",30,31,null],["insert",20,30,null]"##)
        try XCTUnwrap(sheets(1).first).cancelOperation(nil)
        stage.draw()
        XCTAssertEqual(stage.sent.last, #"["fire",30,"dismiss",{},1]"#)
        try stage.apply(#"["text",12,"Changed"]"#)
        stage.draw(30)
        XCTAssertEqual(stage.window.sheets.count, 1)
        try stage.apply(#"["props",30,{"hidden":true}]"#)
        XCTAssertEqual(sheets(0).count, 0)
    }

    /// Random changes, then a comparison with a new screen that is sent the same tree in one batch.
    @MainActor func testRandomChangesLookLikeANewScreen() throws {
        for seed in 0..<8 {
            var random = Random(state: UInt64(seed + 1)), next = 2, live: [Int: String] = [1: "ts:box"], worn: [Int: String] = [:]
            let stage = stage()
            func quoted(_ text: String) -> String { "\"" + text + "\"" }
            func style() -> String {
                let block = { #"{"paddingTop":\#(random.pick(["2", #"{"$token":"space","name":"a"}"#])),"paddingStart":\#(random.pick(["0", "9"])),"background":{"$token":"color","name":"\#(random.pick(["p", "q"]))"},"layout":"\#(random.pick(["row", "column"]))","justify":\#(random.pick(["null", quoted("between")]))}"# }
                return #"{"h":"s\#(random.next() % 1_000_000)","e":[{"c":{},"d":\#(block())},{"c":{"group":{"state":"selected"}},"d":\#(block())},{"c":{"state":"selected"},"d":{"hidden":\#(random.pick(["true", "false"]))}}]}"#
            }
            func props(_ id: Int) -> String {
                let (key, value) = random.pick([
                    ("style", style()), ("theme", random.pick([quoted("dark"), quoted("wide"), "null"])), ("group", random.pick(["true", "null"])),
                    ("selected", random.pick(["true", "null"])), ("hidden", random.pick(["true", "null", "null"])), ("title", quoted("\(random.next() % 9)"))
                ])
                if key == "style" { worn[id] = value }
                return #"["props",\#(id),{"\#(key)":\#(value)}]"#
            }
            func themes() -> String {
                let c = { "[0.\(random.next() % 10),0.\(random.next() % 10),0.5,1]" }
                return #"["props",0,{"$themes":{"root":{"id":"root","space":{"a":\#(random.next() % 9)},"color":{"p":{"light":\#(c()),"dark":\#(c())},"q":{"light":\#(c()),"dark":\#(c())}}},"wide":{"id":"wide","parentId":"root","space":{"a":20}},"dark":{"id":"dark","parentId":"root","colorScheme":"dark"}}}]"#
            }
            func add() -> String {
                let homes = live.filter { $0.value != "ts:text" }.keys.sorted(), id = next, tag = random.pick(["ts:box", "ts:box", "ts:text", "ts:pressable", "ts:card", "ts:none"])
                next += 3
                live[id] = tag
                return ##"["create",\##(id),"\##(tag)"],\##(props(id)),["create",\##(id + 1),"ts:text"],["create",\##(id + 2),"#text"],["text",\##(id + 2),"N\##(id)"],["insert",\##(id + 1),\##(id + 2),null],["insert",\##(id),\##(id + 1),null],["insert",\##(random.pick(homes)),\##(id),null]"##
            }
            try stage.apply(([themes(), #"["create",1,"ts:box"],["insert",0,1,null]"#] + (0..<8).map { _ in add() }).joined(separator: ","))
            for step in 0..<10 {
                var ops: [String] = []
                for _ in 0...(random.next() % 3) {
                    let ids = live.keys.filter { $0 > 1 }.sorted()
                    guard let id = ids.isEmpty ? nil : random.pick(ids) else { ops.append(add()); continue }
                    switch random.next() % 8 {
                    case 0: ops.append(#"["text",\#(id + 2),"\#(random.pick(["", "Short", "Somewhat longer"]))"]"#)
                    case 1: ops.append(add())
                    case 2: ops.append(themes())
                    case 3: ops.append(#"["insert",1,\#(id),null]"#)
                    case 4 where ops.isEmpty:
                        ops.append(#"["remove",\#(id)]"#)
                        var gone = [id]
                        while let last = gone.popLast() { live[last] = nil; gone += stage.host.nodes[last]?.children.map(\.id) ?? [] }
                    default: ops.append(props(random.pick([1, id])))
                    }
                    if live[id] == nil { break }
                }
                try stage.apply(ops.joined(separator: ","))
                // SwiftUI may lay out the same tree in one of two ways that differ by a point, so give it a few tries.
                var isSame = false
                for _ in 0..<8 where !isSame {
                    let fresh = Stage()
                    try fresh.apply(whole(stage.host.root, worn))
                    for _ in 0..<10 where stage.picture != fresh.picture { stage.draw(); fresh.draw() }
                    isSame = stage.picture == fresh.picture
                    fresh.close()
                }
                XCTAssertTrue(isSame, "seed \(seed), step \(step): \(ops)")
            }
        }
    }

    /// The batch that makes this tree from nothing.
    @MainActor private func whole(_ root: TesseraNode, _ styles: [Int: String]) throws -> String {
        func plain(_ value: Value) -> Any {
            switch value {
            case .string(let v): v
            case .number(let v): v
            case .bool(let v): v
            case .null: NSNull()
            case .object(let v): v.mapValues(plain)
            case .array(let v): v.map(plain)
            }
        }
        var ops: [[Any]] = []
        func add(_ node: TesseraNode) {
            if node.id != 0 { ops.append(["create", node.id, node.tag]) }
            var props = node.props.mapValues(plain)
            if let style = styles[node.id] { props["style"] = try! JSONSerialization.jsonObject(with: Data(style.utf8)) }
            ops.append(["props", node.id, props])
            if node.tag == "#text" { ops.append(["text", node.id, node.text]) }
            for child in node.children { add(child); ops.append(["insert", node.id, child.id, NSNull()]) }
        }
        add(root)
        return String(decoding: try JSONSerialization.data(withJSONObject: ops), as: UTF8.self).dropFirst().dropLast().description
    }
}

private struct Random {
    var state: UInt64
    mutating func next() -> Int {
        state = state &* 6364136223846793005 &+ 1442695040888963407
        return Int(state >> 33)
    }
    mutating func pick<T>(_ values: [T]) -> T { values[next() % values.count] }
}
#endif
