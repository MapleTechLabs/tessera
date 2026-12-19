import SwiftUI
import XCTest
@testable import Tessera

final class HostTests: XCTestCase {
    @MainActor
    func testSharedButton() async throws {
        let url = try XCTUnwrap(Bundle.module.url(forResource: "button", withExtension: "json", subdirectory: "Fixtures"))
        let fixture = try XCTUnwrap(JSONSerialization.jsonObject(with: Data(contentsOf: url)) as? [String: Any])
        func json(_ name: String) throws -> String {
            let value = try XCTUnwrap(fixture[name])
            return String(decoding: try JSONSerialization.data(withJSONObject: value), as: UTF8.self)
        }
        var sent = [String]()
        let host = TesseraHost { sent.append($0) }
        try host.apply(json("initial"))
        XCTAssertEqual(host.tree.nodes[3]?.text, "Save")
        XCTAssertEqual(host.tree.nodes[1]?.tag, .pressable)
        let view = TesseraView(host: host)
        XCTAssertNotNil(ImageRenderer(content: view).cgImage)
        host.fire(1, "press", [:], observed: host.tree.sequence)
        let event = try JSONSerialization.jsonObject(with: Data(XCTUnwrap(sent.first).utf8)) as? NSArray
        XCTAssertEqual(event, fixture["press"] as? NSArray)
        try host.apply(json("updated"))
        XCTAssertEqual(host.tree.nodes[3]?.text, "Saved")
        host.fire(1, "press", [:], observed: host.tree.sequence)
        XCTAssertEqual(sent.count, 1)
    }

    @MainActor
    func testSnapshotAndInputs() async throws {
        var sent = [String]()
        let host = TesseraHost { sent.append($0) }
        try host.apply(#"""
        {"v":2,"seq":1,"ops":[
          ["create",1,"ts:box"],["props",1,{"axis":"horizontal","padding":5}],
          ["create",2,"ts:image"],["props",2,{"alt":"Portrait","width":40,"height":40}],
          ["create",3,"ts:input"],["props",3,{"label":"Name","value":"Ada"}],
          ["events",3,["change","submit"]],["insert",1,3,null],["insert",1,2,3],["insert",0,1,null]
        ]}
        """#)
        XCTAssertEqual(host.tree.nodes[1]?.children, [2,3])
        #if os(macOS)
        let view = NSHostingView(rootView: TesseraView(host: host).frame(width: 240, height: 80))
        XCTAssertEqual(view.fittingSize.width, 240)
        #else
        let view = UIHostingController(rootView: TesseraView(host: host).frame(width: 240, height: 80))
        XCTAssertEqual(view.sizeThatFits(in: CGSize(width: 240, height: 80)).width, 240)
        #endif
        host.fire(3, "change", ["value": "Ana"], observed: 1)
        XCTAssertTrue(sent.first?.contains("Ana") == true)
        XCTAssertThrowsError(try host.apply(#"{"v":2,"seq":2,"ops":[["remove",2],["insert",1,1,null]]}"#))
        XCTAssertEqual(host.tree.sequence, 1)
        XCTAssertEqual(host.tree.nodes[1]?.children, [2,3])
        try host.apply(#"{"v":2,"seq":2,"ops":[["detach",1]]}"#)
        host.fire(3, "submit", ["value": "Ana"], observed: 1)
        XCTAssertEqual(sent.count, 1)
        try host.apply(#"{"v":2,"seq":4,"ops":[]}"#)
        XCTAssertEqual(sent.last, #"["resync",2]"#)
        try host.apply(#"{"v":2,"seq":5,"reset":true,"ops":[]}"#)
        XCTAssertEqual(host.tree.nodes.count, 1)
    }
}

extension HostTests {
    @MainActor
    func testSharedSettings() async throws {
        let url = try XCTUnwrap(Bundle.module.url(forResource: "settings", withExtension: "json", subdirectory: "Fixtures"))
        let fixture = try XCTUnwrap(JSONSerialization.jsonObject(with: Data(contentsOf: url)) as? [String: Any])
        func json(_ name: String) throws -> String {
            String(decoding: try JSONSerialization.data(withJSONObject: XCTUnwrap(fixture[name])), as: UTF8.self)
        }
        var sent = [String]()
        let host = TesseraHost { sent.append($0) }
        try host.apply(json("initial"))
        let toggle = try XCTUnwrap(host.tree.nodes.values.first { $0.string("label") == "Email" })
        XCTAssertEqual(toggle.tag, .pressable)
        XCTAssertFalse(toggle.flag("selected"))
        XCTAssertTrue(host.tree.nodes.values.contains { $0.tag == .input && $0.string("kind") == "password" })
        XCTAssertTrue(host.tree.nodes.values.contains { $0.string("disclosure") == "More" })
        let form = TesseraView(host: host).frame(width: 350, height: 480)
        #if os(macOS)
        XCTAssertEqual(NSHostingView(rootView: form).fittingSize.width, 350)
        #else
        let controller = UIHostingController(rootView: form)
        XCTAssertEqual(controller.sizeThatFits(in: CGSize(width: 350, height: 480)).width, 350)
        #endif
        host.fire(toggle.id, "press", [:], observed: host.tree.sequence)
        let event = try JSONSerialization.jsonObject(with: Data(XCTUnwrap(sent.first).utf8)) as? NSArray
        XCTAssertEqual(event, fixture["press"] as? NSArray)
        try host.apply(json("updated"))
        XCTAssertEqual(host.tree.nodes[toggle.id]?.flag("selected"), true)
    }
}

extension HostTests {
    func testRebaseWhileTyping() {
        var field = Editing(InputState(text: "hello", rev: 0, edit: 0))
        field.change("hello!")
        XCTAssertFalse(field.receive(InputState(text: "hello", rev: 0, edit: 0)))
        XCTAssertEqual(field.current.text, "hello!")
        XCTAssertTrue(field.receive(InputState(text: "Hello", rev: 0, edit: 1)))
        XCTAssertEqual(field.current, InputState(text: "Hello!", rev: 2, edit: 1))
        XCTAssertFalse(field.receive(InputState(text: "stale", rev: 2, edit: 0)))
        XCTAssertEqual(field.current.text, "Hello!")
    }
}
