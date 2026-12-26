#if os(macOS)
import SwiftUI
import XCTest
@testable import Tessera

/// A screen in a window.
@MainActor
private final class Stage {
    static let size = CGSize(width: 300, height: 400)
    let host: TesseraHost
    let window: NSWindow
    private let view: NSView
    private(set) var sent: [String] = []
    /// The nodes drawn since the last batch.
    private(set) var drawn: Set<Int> = []
    var title = "before"
    private(set) var context: TesseraNodeContext?

    init() {
        var post: (String) -> Void = { _ in }
        host = TesseraHost { post($0) }
        view = NSHostingView(rootView: TesseraView(host: host).frame(width: Self.size.width, height: Self.size.height))
        window = NSWindow(contentRect: CGRect(origin: .zero, size: Self.size), styleMask: .titled, backing: .buffered, defer: false)
        window.isReleasedWhenClosed = false
        window.contentView = view
        window.orderBack(nil)
        post = { [unowned self] in sent.append($0) }
        host.onDraw = { [unowned self] in drawn.insert($0) }
        host.register("card") { [unowned self] ctx in
            let _ = context = ctx
            VStack { Text(ctx.string("title") + title); if ctx.hasSlot("header") { ctx.slot("header") }; ctx.children }
        }
    }

    func close() {
        window.contentView = nil
        window.close()
    }

    func draw(_ times: Int = 3) {
        for _ in 0..<times {
            RunLoop.main.run(until: Date(timeIntervalSinceNow: 0.005))
            view.layoutSubtreeIfNeeded()
        }
    }

    func apply(_ ops: String, reset: Bool = false) throws {
        drawn = []
        try host.apply(#"{"v":2,"seq":\#(host.tree.sequence + 1),"reset":\#(reset),"ops":[\#(ops)]}"#)
        draw()
    }

    var picture: Data {
        let bitmap = view.bitmapImageRepForCachingDisplay(in: view.bounds)!
        view.cacheDisplay(in: view.bounds, to: bitmap)
        return Data(bytes: bitmap.bitmapData!, count: bitmap.bytesPerRow * bitmap.pixelsHigh)
    }
}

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
        try stage.apply(screen)
        XCTAssertEqual(stage.drawn, [0, 1, 10, 11, 20, 21])
        try stage.apply(#"["text",12,"Changed"]"#)
        XCTAssertEqual(stage.drawn, [0, 1, 10, 11])
        try stage.apply(#"["insert",1,20,10]"#)
        XCTAssertEqual(stage.drawn, [0, 1])
        try stage.apply("")
        XCTAssertEqual(stage.drawn, [])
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

    /// App code may show values that SwiftUI doesn't know about.
    @MainActor func testRegisteredComponentsAreDrawnAfterEveryBatch() throws {
        let stage = stage()
        try stage.apply(screen + #",["create",30,"ts:card"],["events",30,["tap"]],["insert",20,30,null],["create",40,"ts:late"],["insert",1,40,null]"#)
        let before = stage.picture, old = try XCTUnwrap(stage.context)
        stage.title = "after"
        try stage.apply(#"["text",12,"Changed"]"#)
        XCTAssertTrue(stage.drawn.contains(30))
        XCTAssertNotEqual(stage.picture, before)
        // Each context answers for the batch it was drawn with.
        old.emit("tap")
        stage.context?.emit("tap")
        XCTAssertEqual(stage.sent, [#"["fire",30,"tap",{},1]"#, #"["fire",30,"tap",{},2]"#])
        stage.host.register("late") { _ in Text("Registered late") }
        let bare = stage.picture
        try stage.apply("")
        XCTAssertNotEqual(stage.picture, bare)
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
        XCTAssertEqual(sheets(1).count, 1)
        try stage.apply(#"["props",30,{"hidden":true}]"#)
        XCTAssertEqual(sheets(0).count, 0)
    }

    /// Random changes, then a comparison with a new screen that is sent the same tree in one batch.
    @MainActor func testRandomChangesLookLikeANewScreen() throws {
        for seed in 0..<8 {
            var random = Random(state: UInt64(seed + 1)), next = 2, live: [Int: String] = [1: "ts:box"]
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
                        while let last = gone.popLast() { live[last] = nil; gone += stage.host.tree.nodes[last]?.children ?? [] }
                    default: ops.append(props(random.pick([1, id])))
                    }
                    if live[id] == nil { break }
                }
                try stage.apply(ops.joined(separator: ","))
                // SwiftUI may lay out the same tree in one of two ways that differ by a point, so give it a few tries.
                var isSame = false
                for _ in 0..<8 where !isSame {
                    let fresh = Stage()
                    try fresh.apply(whole(stage.host.tree))
                    for _ in 0..<10 where stage.picture != fresh.picture { stage.draw(); fresh.draw() }
                    isSame = stage.picture == fresh.picture
                    fresh.close()
                }
                XCTAssertTrue(isSame, "seed \(seed), step \(step): \(ops)")
            }
        }
    }

    private func whole(_ tree: Tree) throws -> String {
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
        func add(_ node: Node) {
            if node.id != 0 { ops.append(["create", node.id, node.tag.rawValue]) }
            ops.append(["props", node.id, node.props.mapValues(plain)])
            if node.tag == .literal { ops.append(["text", node.id, node.text]) }
            for child in tree.children(of: node) { add(child); ops.append(["insert", node.id, child.id, NSNull()]) }
        }
        add(tree.nodes[0]!)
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
