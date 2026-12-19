import SwiftUI
import UIKit
import XCTest
@testable import HazelUI

/// Run inside the extracted HazelUI test target. No replacement wire decoder or mock renderer.
@MainActor
final class AdaptiveTests: XCTestCase {
    private func find<V: UIView>(_ type: V.Type, in view: UIView) -> V? {
        if let match = view as? V { return match }
        for child in view.subviews { if let match = find(type, in: child) { return match } }
        return nil
    }
    private func stack(_ vc: UIViewController) -> UINavigationController? {
        if let nav = vc as? UINavigationController { return nav }
        for child in vc.children { if let found = stack(child) { return found } }
        return nil
    }

    func testUnknownOptionalValueDoesNotDiscardOtherHints() throws {
        let json = #"{"tessera.presentation":"system","apple.navigationTitle":"automatic","apple.toolbarBackground":"future"}"#
        let hints = try JSONDecoder().decode(PresentationHints.self, from: Data(json.utf8))
        XCTAssertEqual(hints.mode, .system)
        XCTAssertEqual(hints.title, .automatic)
        XCTAssertEqual(hints.titleMode, .automatic)
        XCTAssertNil(hints.background)
    }

    func testAnnotatedPhoneShell() async throws {
        let url = try XCTUnwrap(Bundle.module.url(forResource: "v3", withExtension: "js", subdirectory: "JS"))
        let script = try String(contentsOf: url, encoding: .utf8)
        let host = TreeHost(engine: JSEngine())
        defer { host.engine.stop() }
        let tree = host.tree
        var sent: [Inbound] = []
        let forward = tree.outbound
        tree.outbound = { sent.append($0); forward?($0) }
        host.engine.perform("mount") { engine in
            engine.boot(ready: [])
            engine.evaluate(script, url: url)
        }
        for _ in 0..<250 where host.batches == 0 && host.exceptions == 0 {
            try await Task.sleep(for: .milliseconds(20))
        }
        XCTAssertNil(host.lastException)
        XCTAssertEqual(host.batches, 1)
        let bar = try XCTUnwrap(tree.content(of: tree.root).first)
        var controller: UIViewController = UIHostingController(rootView: TreeView(tree: tree))
        let window = UIApplication.shared.connectedScenes.compactMap { $0 as? UIWindowScene }.first
            .map { UIWindow(windowScene: $0) } ?? UIWindow()
        defer { window.isHidden = true }
        window.frame = CGRect(x: 0, y: 0, width: 390, height: 844)
        window.rootViewController = controller
        window.makeKeyAndVisible()
        func settle() async throws {
            for _ in 0..<7 {
                controller.view.setNeedsLayout()
                controller.view.layoutIfNeeded()
                try await Task.sleep(for: .milliseconds(100))
            }
        }
        try await settle()
        let tabBar = try XCTUnwrap(find(UITabBar.self, in: controller.view))
        XCTAssertEqual(tabBar.items?.map { $0.title }, ["Home", "DMs", "Activity", "More"])
        XCTAssertEqual(tabBar.selectedItem?.title, "Home")
        XCTAssertTrue(tree.fire(bar.id, "change", ["id": "more"]))
        try await settle()
        XCTAssertEqual(tabBar.selectedItem?.title, "More")
        // A package test window has no active scene. TabView selects a tab but defers
        // its body. Mount that exact child in the same window and retain the same tree.
        let navigation = try XCTUnwrap(tree.content(of: bar).first)
        controller = UIHostingController(rootView: NodeView(tree: tree, node: navigation))
        window.rootViewController = controller
        try await settle()
        let nav = try XCTUnwrap(stack(controller))
        XCTAssertEqual(nav.topViewController?.navigationItem.title, "More")
        XCTAssertTrue(nav.navigationBar.prefersLargeTitles)
        let root = try XCTUnwrap(tree.content(of: navigation).first)
        let item = try XCTUnwrap(tree.content(of: root).first)
        XCTAssertTrue(tree.fire(item.id, "press"))
        try await settle()
        XCTAssertEqual(nav.viewControllers.count, 2)
        XCTAssertEqual(nav.topViewController?.navigationItem.title, "Appearance")
        let control = try XCTUnwrap(find(UISwitch.self, in: nav.view))
        XCTAssertFalse(control.isOn)
        let detail = try XCTUnwrap(tree.content(of: navigation).last)
        func keyed(_ key: String, in node: Node) -> Node? {
            if node.string("key") == key { return node }
            for child in tree.content(of: node) {
                if let match = keyed(key, in: child) { return match }
            }
            return nil
        }
        let toggle = try XCTUnwrap(keyed("dark-mode", in: detail))
        sent.removeAll()
        // The package runner has no UIApplication for target/action. Drive the same
        // change event through Hazel's outbox and wait for JS to update the real UISwitch.
        XCTAssertTrue(tree.fire(toggle.id, "change", ["checked": true]))
        try await settle()
        XCTAssertTrue(control.isOn)
        XCTAssertEqual(toggle[prop: "checked"]?.bool, true)
        XCTAssertEqual(sent, [.fire(id: toggle.id, event: "change", payload: ["checked": true], seq: 3)])
        sent.removeAll()
        // Change just the presentation of a mounted, checked toggle. Neither change may
        // feed another 'change' back to JS or replace the logical control.
        let swap = try XCTUnwrap(keyed("swap", in: detail))
        XCTAssertTrue(tree.fire(swap.id, "press"))
        try await settle()
        XCTAssertNil(find(UISwitch.self, in: nav.view))
        XCTAssertTrue(keyed("dark-mode", in: detail) === toggle)
        XCTAssertEqual(toggle[prop: "checked"]?.bool, true)
        XCTAssertTrue(tree.fire(swap.id, "press"))
        try await settle()
        XCTAssertTrue(try XCTUnwrap(find(UISwitch.self, in: nav.view)).isOn)
        XCTAssertTrue(keyed("dark-mode", in: detail) === toggle)
        XCTAssertEqual(sent.count, 2)
        sent.removeAll()
        nav.popViewController(animated: false)
        try await settle()
        let expected: [Inbound] = [.fire(id: navigation.id, event: "pop", payload: ["depth": 1], seq: 6)]
        XCTAssertEqual(sent, expected)
        XCTAssertEqual(tree.content(of: navigation).count, 1)
        XCTAssertEqual(host.batches, 7)
        XCTAssertEqual(host.refusals, 0)
        XCTAssertNil(host.lastException)
        try await settle()
        XCTAssertEqual(nav.viewControllers.count, 1)
        XCTAssertEqual(sent, expected, "The model acknowledgement must not cause another pop")
    }
}
