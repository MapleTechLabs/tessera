#if os(macOS)
import SwiftUI
import XCTest
@testable import Tessera

/// A large batch is drawn a screen at a time.
final class RevealTests: XCTestCase {
    /// `count` boxes, each with a text in it.
    private func page(_ id: Int, _ count: Int, in parent: Int) -> String {
        ([##"["create",\##(id),"ts:box"]"##] + (0..<count).flatMap { index -> [String] in
            let box = id + 1 + index * 3
            return [
                ##"["create",\##(box),"ts:box"],["create",\##(box + 1),"ts:text"],["create",\##(box + 2),"#text"],["text",\##(box + 2),"\##(index)"]"##,
                ##"["insert",\##(box + 1),\##(box + 2),null],["insert",\##(box),\##(box + 1),null],["insert",\##(id),\##(box),null]"##,
            ]
        } + [##"["insert",\##(parent),\##(id),null]"##]).joined(separator: ",")
    }

    @MainActor private func apply(_ stage: Stage, _ ops: String) throws {
        try stage.host.apply(##"{"v":4,"seq":\##(stage.host.sequence + 1),"ops":[\##(ops)]}"##)
    }

    @MainActor func testDrawsWhatOneSeesFirstAndThenTheRest() throws {
        let stage = Stage()
        defer { stage.close() }
        // Four parts, so that none of them is long enough to be a list.
        let parts = (0..<4).map { page(1000 * ($0 + 1), 7, in: 1) }
        let many = (0..<4).map { page(100_000 * ($0 + 1), 400, in: 1) }
        try apply(stage, #"["create",1,"ts:box"],["insert",0,1,null],"# + (parts + many).joined(separator: ","))
        let top = try XCTUnwrap(stage.host.nodes[1])
        XCTAssertNotNil(top.shownFirst)
        XCTAssertLessThan(top.shown.count, 8)
        // The page is whole before the last list in it is.
        for _ in 0..<100 where stage.host.nodes.values.contains(where: { $0.shownFirst != nil }) { stage.draw() }
        XCTAssertNil(top.shownFirst)
        XCTAssertEqual(top.shown.count, 8)
        XCTAssertEqual(stage.host.nodes.values.filter { $0.shownFirst != nil }.map(\.id), [])
    }

    /// Also one that is gone or changed before the rest of it was drawn.
    @MainActor func testForgetsWhatIsGone() throws {
        let stage = Stage()
        defer { stage.close() }
        let many = (0..<4).map { page(100_000 * ($0 + 1), 400, in: 1) }
        try apply(stage, #"["create",1,"ts:box"],["insert",0,1,null],"# + many.joined(separator: ","))
        let gone = try XCTUnwrap(stage.host.nodes[1])
        XCTAssertNotNil(gone.shownFirst)
        try stage.apply(#"["remove",1],["create",2,"ts:box"],["insert",0,2,null]"#)
        stage.draw(5)
        // Nobody went on with it.
        XCTAssertNotNil(gone.shownFirst)
        XCTAssertEqual(stage.host.root.shown.map(\.id), [2])
    }

    /// A strip has a part of the screen, so what stands below it is there at once.
    @MainActor func testGivesAStripOnlyItsPart() throws {
        let stage = Stage()
        defer { stage.close() }
        let strip = page(1000, 400, in: 1) + ##",["props",1000,{"scroll":"horizontal"}]"##
        try apply(stage, #"["create",1,"ts:box"],["insert",0,1,null],"# + strip + "," + page(100_000, 7, in: 1))
        XCTAssertNotNil(stage.host.nodes[1000]?.shownFirst)
        XCTAssertNil(stage.host.nodes[1]?.shownFirst)
        XCTAssertNil(stage.host.nodes[100_000]?.shownFirst)
    }

    /// A view of the app that draws a box makes no more of it than is shown yet.
    @MainActor func testShowsAViewOfTheAppOnlyAScreen() throws {
        let stage = Stage()
        defer { stage.close() }
        stage.host.register("box") { element in VStack { element.children } }
        var made: Set<Int> = []
        stage.host.onDraw = { made.insert($0) }
        try apply(stage, #"["create",1,"ts:box"],["insert",0,1,null],"# + (0..<4).map { page(100_000 * ($0 + 1), 400, in: 1) }.joined(separator: ","))
        stage.window.contentView?.layoutSubtreeIfNeeded()
        let first = made.count
        XCTAssertGreaterThan(first, 0)
        XCTAssertLessThan(first, 1000)
        for _ in 0..<100 where stage.host.nodes.values.contains(where: { $0.shownFirst != nil }) { stage.draw() }
        stage.draw()
        // The page, its parts, and the box and the text of each of theirs.
        XCTAssertEqual(made.count, 1 + 4 + 2 * 1600)
    }

    /// Strips of a few cards leave the room they did not need to those below.
    @MainActor func testDrawsManyShortStripsAtOnce() throws {
        let stage = Stage()
        defer { stage.close() }
        let strips = (0..<8).map { page(1000 * ($0 + 1), 30, in: 1) + ##",["props",\##(1000 * ($0 + 1)),{"scroll":"horizontal"}]"## }
        try apply(stage, #"["create",1,"ts:box"],["insert",0,1,null],"# + strips.joined(separator: ","))
        XCTAssertEqual(stage.host.nodes.values.filter { $0.shownFirst != nil }.map(\.id), [])
    }

    @MainActor func testDrawsASmallPageAtOnce() throws {
        let stage = Stage()
        defer { stage.close() }
        try apply(stage, #"["create",1,"ts:box"],["insert",0,1,null],"# + page(1000, 7, in: 1))
        XCTAssertEqual(stage.host.nodes.values.filter { $0.shownFirst != nil }.map(\.id), [])
    }
}
#endif
