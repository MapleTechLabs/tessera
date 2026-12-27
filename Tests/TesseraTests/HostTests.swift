import SwiftUI
import XCTest
@testable import Tessera

/// Draws the whole view. Intel CI machines have no usable GPU and `ImageRenderer` aborts there, so AppKit draws it on the CPU.
@MainActor
private func renders(_ view: some View) -> Bool {
    #if os(macOS) && arch(x86_64)
    let host = NSHostingView(rootView: view)
    host.frame = CGRect(origin: .zero, size: host.fittingSize)
    host.layoutSubtreeIfNeeded()
    guard let bitmap = host.bitmapImageRepForCachingDisplay(in: host.bounds) else { return false }
    host.cacheDisplay(in: host.bounds, to: bitmap)
    return bitmap.cgImage != nil
    #else
    return ImageRenderer(content: view).cgImage != nil
    #endif
}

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
        XCTAssertEqual(host.nodes[3]?.text, "Save")
        XCTAssertEqual(host.nodes[1]?.tag, "ts:pressable")
        let view = TesseraView(host: host)
        XCTAssertTrue(renders(view))
        host.nodes[1]?.emit("press", [:])
        let event = try JSONSerialization.jsonObject(with: Data(XCTUnwrap(sent.first).utf8)) as? NSArray
        XCTAssertEqual(event, fixture["press"] as? NSArray)
        try host.apply(json("updated"))
        XCTAssertEqual(host.nodes[3]?.text, "Saved")
        host.nodes[1]?.emit("press", [:])
        XCTAssertEqual(sent.count, 1)
    }

    @MainActor
    func testSnapshotAndInputs() async throws {
        var sent = [String]()
        let host = TesseraHost { sent.append($0) }
        try host.apply(#"""
        {"v":3,"seq":1,"ops":[
          ["create",1,"ts:box"],["props",1,{"axis":"horizontal","padding":5}],
          ["create",2,"ts:image"],["props",2,{"alt":"Portrait","width":40,"height":40}],
          ["create",3,"ts:input"],["props",3,{"label":"Name","value":"Ada"}],
          ["events",3,["change","submit"]],["insert",1,3,null],["insert",1,2,3],["insert",0,1,null]
        ]}
        """#)
        XCTAssertEqual(host.nodes[1]?.children.map(\.id), [2,3])
        #if os(macOS)
        let view = NSHostingView(rootView: TesseraView(host: host).frame(width: 240, height: 80))
        XCTAssertEqual(view.fittingSize.width, 240)
        #else
        let view = UIHostingController(rootView: TesseraView(host: host).frame(width: 240, height: 80))
        XCTAssertEqual(view.sizeThatFits(in: CGSize(width: 240, height: 80)).width, 240)
        #endif
        host.nodes[3]?.emit("change", ["value": "Ana"])
        XCTAssertTrue(sent.first?.contains("Ana") == true)
        XCTAssertThrowsError(try host.apply(#"{"v":3,"seq":2,"ops":[["remove",2],["insert",1,1,null]]}"#))
        XCTAssertEqual(host.sequence, 1)
        XCTAssertEqual(host.nodes[1]?.children.map(\.id), [2,3])
        try host.apply(#"{"v":3,"seq":2,"ops":[["detach",1]]}"#)
        host.nodes[3]?.emit("submit", ["value": "Ana"])
        XCTAssertEqual(sent.count, 1)
        try host.apply(#"{"v":3,"seq":4,"ops":[]}"#)
        XCTAssertEqual(sent.last, #"["resync",2]"#)
        try host.apply(#"{"v":3,"seq":5,"reset":true,"ops":[]}"#)
        XCTAssertEqual(host.nodes.count, 1)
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
        let toggle = try XCTUnwrap(host.nodes.values.first { $0.string("label") == "Email" })
        XCTAssertEqual(toggle.tag, "ts:pressable")
        XCTAssertFalse(toggle.flag("selected"))
        XCTAssertTrue(host.nodes.values.contains { $0.tag == "ts:input" && $0.string("kind") == "password" })
        XCTAssertTrue(host.nodes.values.contains { $0.string("disclosure") == "More" })
        let form = TesseraView(host: host).frame(width: 350, height: 480)
        #if os(macOS)
        XCTAssertEqual(NSHostingView(rootView: form).fittingSize.width, 350)
        #else
        let controller = UIHostingController(rootView: form)
        XCTAssertEqual(controller.sizeThatFits(in: CGSize(width: 350, height: 480)).width, 350)
        #endif
        host.nodes[toggle.id]?.emit("press", [:])
        let event = try JSONSerialization.jsonObject(with: Data(XCTUnwrap(sent.first).utf8)) as? NSArray
        XCTAssertEqual(event, fixture["press"] as? NSArray)
        try host.apply(json("updated"))
        XCTAssertEqual(host.nodes[toggle.id]?.flag("selected"), true)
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

    @MainActor
    func testDynamicWireStyleAndScopedTheme() async throws {
        var sent = [String]()
        let host = TesseraHost { sent.append($0) }
        try host.apply(#"""
        {"v":3,"seq":1,"ops":[
          ["props",0,{"$themes":{
            "root":{"id":"root","space":{"2":8},"radius":{"lg":8,"full":9999},"color":{"primary":{"light":[0.411765,0.219608,0.937255,1],"dark":[0.478431,0.352941,0.972549,1]},"secondary":{"light":[0.96,0.96,0.96,1],"dark":[0.2,0.2,0.2,1]}}},
            "dense":{"id":"dense","parentId":"root","space":{"2":5}}
          }}],
          ["create",1,"ts:box"],["props",1,{"theme":"dense","group":"option"}],
          ["create",2,"ts:pressable"],["props",2,{"label":"Save","style":{"h":"abc","e":[
            {"c":{},"d":{"paddingStart":{"$token":"space","name":"2"},"background":{"$token":"color","name":"primary"},"radiusTopStart":{"$token":"radius","name":"lg"}}},
            {"c":{"interaction":"hover"},"d":{"background":{"$token":"color","name":"secondary"}}},
            {"c":{"state":"selected"},"d":{"opacity":0.9,"background":{"$token":"color","name":"primary"}}},
            {"c":{"state":"disabled"},"d":{"opacity":0.5}}
          ]}}],
          ["create",3,"ts:text"],["create",4,"#text"],["text",4,"Save"],
          ["insert",3,4,null],["insert",2,3,null],["insert",1,2,null],["insert",0,1,null]
        ]}
        """#)
        let registry = TesseraTheme(tables: host.themes)
        let dense = registry.scoped(to: "dense")
        let sheet = try XCTUnwrap(host.nodes[2]?.sheet)

        // Root vs dense space scoping
        let rootResolved = sheet.resolve(StyleContext(theme: registry, isRegular: true, states: []))
        let denseResolved = sheet.resolve(StyleContext(theme: dense, isRegular: true, states: []))
        XCTAssertEqual(rootResolved.arrangement.inset.leading, 8)
        XCTAssertEqual(denseResolved.arrangement.inset.leading, 5)

        // Hover applies when enabled, suppressed when disabled (inert), beaten by selected
        let hovered = sheet.resolve(StyleContext(theme: dense, isRegular: true, states: [.hover]))
        let disabledHover = sheet.resolve(StyleContext(theme: dense, isRegular: true, states: [.disabled, .hover]))
        let selectedHover = sheet.resolve(StyleContext(theme: dense, isRegular: true, states: [.selected, .hover]))
        XCTAssertEqual(hovered.background, registry.color("secondary", scheme: .light))
        XCTAssertEqual(disabledHover.background, registry.color("primary", scheme: .light))
        XCTAssertEqual(disabledHover.opacity, 0.5)
        XCTAssertEqual(selectedHover.background, registry.color("primary", scheme: .light))

        // Renders cleanly via SwiftUI ImageRenderer
        let view = TesseraView(host: host).frame(width: 200, height: 60)
        XCTAssertTrue(renders(view))
    }

    @MainActor
    func testStylesOfOtherVersionsAndOtherOrders() throws {
        func style(_ json: String, _ context: StyleContext = StyleContext()) throws -> TesseraStyle {
            StyleSheet(Value(json: try JSONSerialization.jsonObject(with: Data(json.utf8)))).resolve(context)
        }
        // A state this version does not know is one that no element is in.
        for condition in [#"{"state":"loading"}"#, #"{"interaction":"swipe"}"#, #"{"group":{"state":"loading"}}"#] {
            let context = StyleContext(states: [.hover, .selected], groups: [StyleSheet.nearestGroup: .selected])
            XCTAssertEqual(try style(#"{"e":[{"c":\#(condition),"d":{"opacity":0.5}}]}"#, context).opacity, 1, condition)
        }
        for (words, point) in [
            "top left": UnitPoint(x: 0, y: 0), "left top": UnitPoint(x: 0, y: 0), "top center": UnitPoint(x: 0.5, y: 0),
            "center right": UnitPoint(x: 1, y: 0.5), "right": UnitPoint(x: 1, y: 0.5), "10% 20%": UnitPoint(x: 0.1, y: 0.2),
        ] {
            XCTAssertEqual(try style(#"{"e":[{"c":{},"d":{"objectPosition":"\#(words)"}}]}"#).imagePosition, point, words)
        }
        // Two design systems in one view, each with tokens of its own.
        let themes = #"{"a":{"id":"a","space":{"one":4}},"b":{"id":"b","space":{"one":9,"two":30}}}"#
        let tables = ThemeTables(Value(json: try JSONSerialization.jsonObject(with: Data(themes.utf8))))
        XCTAssertEqual(TesseraTheme(tables: tables).space("one"), 4)
        XCTAssertEqual(TesseraTheme(tables: tables).space("two"), 30)
    }

    @MainActor
    func testOklabMixAndDynamicPrecedenceAndDarkTheme() async throws {
        // 1. Oklab mix parity with TS `mix(fg, bg, 0.28)` (`fg-3` light)
        let fg = TesseraColor(r: 0.035294, g: 0.035294, b: 0.043137, a: 1)
        let bg = TesseraColor(r: 1, g: 1, b: 1, a: 1)
        let mixed = TesseraColor.mixOklab(fg, bg, t: 0.28)
        XCTAssertEqual(Int(round(mixed.r * 255)), 0x42, accuracy: 2)
        XCTAssertEqual(Int(round(mixed.g * 255)), 0x42, accuracy: 2)
        XCTAssertEqual(Int(round(mixed.b * 255)), 0x45, accuracy: 2)

        // 2. Dynamic `d` beats base tier 0, disabled (tier 8) beats dynamic `d`, and `colorScheme: "dark"` forces `.dark`!
        let host = TesseraHost { _ in }
        try host.apply(#"""
        {"v":3,"seq":1,"ops":[
          ["props",0,{"$themes":{
            "root":{"id":"root"},
            "dark":{"id":"dark","parentId":"root","colorScheme":"dark"}
          }}],
          ["create",1,"ts:box"],["props",1,{"theme":"dark","style":{"h":"dyn","e":[
            {"c":{},"d":{"opacity":1,"paddingStart":8}},
            {"c":{"state":"disabled"},"d":{"opacity":0.4}}
          ],"d":{"opacity":0.85}}}],
          ["insert",0,1,null]
        ]}
        """#)
        let registry = TesseraTheme(tables: host.themes)
        XCTAssertEqual(registry.scoped(to: "dark").colorScheme, .dark)
        let sheet = try XCTUnwrap(host.nodes[1]?.sheet)

        let active = sheet.resolve(StyleContext(theme: registry, isRegular: true, states: []))
        let disabled = sheet.resolve(StyleContext(theme: registry, isRegular: true, states: [.disabled]))
        XCTAssertEqual(active.opacity, 0.85, accuracy: 0.001)
        XCTAssertEqual(disabled.opacity, 0.4, accuracy: 0.001)

        // 3. Nested `.theme(dark)` inside `.theme(dense)` inherits outer `dense` space BEFORE falling back to root!
        let nestedHost = TesseraHost { _ in }
        try nestedHost.apply(#"""
        {"v":3,"seq":1,"ops":[
          ["props",0,{"$themes":{
            "root":{"id":"root","space":{"2":8}},
            "dense":{"id":"dense","parentId":"root","space":{"2":5}},
            "dark":{"id":"dark","parentId":"root","colorScheme":"dark"}
          }}]
        ]}
        """#)
        let nestedCtx = TesseraTheme(tables: nestedHost.themes).scoped(to: "dense").scoped(to: "dark")
        XCTAssertEqual(nestedCtx.space("2"), 5)
        XCTAssertEqual(nestedCtx.colorScheme, .dark)
    }

    @MainActor
    func testCustomRegisteredNativeSwiftUIComponent() async throws {
        var sent = [String]()
        var seenEmptySlot = true
        var seenPrimaryColor = false
        var seenSpace2: CGFloat? = nil
        let host = TesseraHost { sent.append($0) }
            .register("nativeCard") { ctx in
                let _ = {
                    seenEmptySlot = ctx.hasSlot("footer")
                    seenPrimaryColor = ctx.color("primary") != nil
                    seenSpace2 = ctx.space("2")
                }()
                VStack(alignment: .leading, spacing: 8) {
                    Text(ctx.string("title")).font(.headline)
                    if ctx.hasSlot("header") {
                        ctx.slot("header")
                    }
                    ctx.children
                }
                .modifier(ctx.surface)
            }
            .register("nativeToggle") { ctx in
                Toggle(ctx.string("label"), isOn: Binding(
                    get: { ctx.bool("checked") },
                    set: { ctx.emit("change", ["checked": $0]) }
                ))
                .modifier(ctx.surface)
            }

        try host.apply(#"""
        {"v":3,"seq":1,"ops":[
          ["props",0,{"$themes":{
            "root":{"id":"root","space":{"2":8},"color":{"primary":{"light":[0.41,0.22,0.94,1],"dark":[0.48,0.35,0.97,1]}}}
          }}],
          ["create",1,"ts:nativeCard"],["props",1,{"title":"Preferences","style":{"h":"c","e":[{"c":{},"d":{"paddingTop":12,"paddingBottom":12,"borderTop":{"color":{"$token":"color","name":"primary"},"width":1,"style":"solid"}}}]}}],
          ["create",2,"ts:slot"],["props",2,{"name":"header"}],
          ["create",3,"ts:text"],["create",4,"#text"],["text",4,"Header Slot"],
          ["create",5,"ts:nativeToggle"],["props",5,{"label":"Dark mode","checked":false}],["events",5,["change"]],
          ["create",6,"ts:slot"],["props",6,{"name":"footer"}],
          ["create",7,"#text"],["text",7,""],
          ["create",8,"ts:box"],["props",8,{"style":{"h":"p","e":[{"c":{},"d":{"layout":"row","justify":"between","width":"50%","height":6,"background":{"$token":"color","name":"primary"}}}]}}],
          ["insert",3,4,null],["insert",2,3,null],["insert",6,7,null],["insert",1,2,null],["insert",1,5,null],["insert",1,6,null],["insert",1,8,null],["insert",0,1,null]
        ]}
        """#)

        XCTAssertEqual(host.nodes[1]?.tag, "ts:nativeCard")
        XCTAssertEqual(host.nodes[5]?.tag, "ts:nativeToggle")

        // Renders cleanly through SwiftUI ImageRenderer with real SwiftUI.Toggle + custom slot container + styleModifier + % width + borderTop!
        let view = TesseraView(host: host).frame(width: 280, height: 180)
        XCTAssertTrue(renders(view))
        XCTAssertFalse(seenEmptySlot)
        XCTAssertTrue(seenPrimaryColor)
        XCTAssertEqual(seenSpace2, 8)

        // Firing event from native SwiftUI component emits wire v2 JSON back to JS!
        host.nodes[5]?.emit("change", ["checked": true])
        let event = try JSONSerialization.jsonObject(with: Data(XCTUnwrap(sent.first).utf8)) as? NSArray
        XCTAssertEqual(event?[0] as? String, "fire")
        XCTAssertEqual(event?[1] as? Int, 5)
        XCTAssertEqual(event?[2] as? String, "change")
        XCTAssertEqual((event?[3] as? [String: Any])?["checked"] as? Bool, true)
    }

    @MainActor
    func testTesseraKitCrossPlatformScreen() async throws {
        let url = try XCTUnwrap(Bundle.module.url(forResource: "kit", withExtension: "json", subdirectory: "Fixtures"))
        let fixture = try XCTUnwrap(JSONSerialization.jsonObject(with: Data(contentsOf: url)) as? [String: Any])
        func json(_ name: String) throws -> String {
            String(decoding: try JSONSerialization.data(withJSONObject: XCTUnwrap(fixture[name])), as: UTF8.self)
        }
        var sent = [String]()
        let host = TesseraHost { sent.append($0) }
        try host.apply(json("initial"))

        let toggle = try XCTUnwrap(host.nodes.values.first { $0.string("label") == "Dark mode" })
        XCTAssertEqual(toggle.tag, "ts:pressable")
        XCTAssertFalse(toggle.flag("selected"))
        XCTAssertTrue(host.nodes.values.contains { $0.text == "Tessera UI" })
        XCTAssertTrue(host.nodes.values.contains { $0.text == "60%" })

        let view = TesseraView(host: host).frame(width: 360, height: 320)
        XCTAssertTrue(renders(view))

        host.nodes[toggle.id]?.emit("press", [:])
        let event = try JSONSerialization.jsonObject(with: Data(XCTUnwrap(sent.first).utf8)) as? NSArray
        XCTAssertEqual(event, fixture["press"] as? NSArray)

        try host.apply(json("updated"))
        XCTAssertEqual(host.nodes[toggle.id]?.flag("selected"), true)
        XCTAssertTrue(host.nodes.values.contains { $0.text == "Dark" })
        XCTAssertTrue(host.nodes.values.contains { $0.text == "100%" })
        XCTAssertTrue(renders(TesseraView(host: host).frame(width: 360, height: 320)))
    }
}

extension HostTests {
    func testRepeatedModelReplacements() throws {
        struct Scenario: Decodable {
            let initial, typed: String
            let replacements, expected: [String]
        }
        let url = try XCTUnwrap(Bundle.module.url(forResource: "edits", withExtension: "json", subdirectory: "Fixtures"))
        for scenario in try JSONDecoder().decode([Scenario].self, from: Data(contentsOf: url)) {
            var field = Editing(InputState(text: scenario.initial, rev: 0, edit: 0))
            field.change(scenario.typed)
            for (i, text) in scenario.replacements.enumerated() {
                let replacement = InputState(text: text, rev: 0, edit: i + 1)
                XCTAssertTrue(field.receive(replacement))
                XCTAssertEqual(field.current, InputState(text: scenario.expected[i], rev: i + 2, edit: i + 1))
                XCTAssertFalse(field.receive(replacement))
            }
        }
    }
}

extension HostTests {
    /// A style is read once, under a number, and most elements wear it by that alone.
    @MainActor
    func testStylesAreSentOnce() throws {
        let host = TesseraHost { _ in }
        try host.apply(#"""
        {"v":3,"seq":1,"ops":[
          ["style",1,{"e":[{"c":{},"d":{"width":10,"opacity":0.5}},{"c":{"state":"selected"},"d":{"width":30}}]}],
          ["create",1,"ts:box"],["props",1,{"style":1}],["create",2,"ts:box"],["props",2,{"style":1}],
          ["create",3,"ts:box"],["props",3,{"style":{"s":1,"d":{"width":20}}}],
          ["insert",0,1,null],["insert",0,2,null],["insert",0,3,null]
        ]}
        """#)
        let sheet = { host.nodes[$0]?.sheet }
        XCTAssertNotNil(sheet(1))
        XCTAssertTrue(sheet(1) === sheet(2))
        let width = { (id: Int, states: TesseraStates) in sheet(id)?.resolve(StyleContext(states: states)).placement.width }
        XCTAssertEqual(width(1, []), .points(10))
        XCTAssertEqual(width(3, []), .points(20))
        XCTAssertEqual(width(3, .selected), .points(30))
        XCTAssertEqual(sheet(3)?.resolve(StyleContext()).opacity, 0.5)
        XCTAssertThrowsError(try host.apply(#"{"v":2,"seq":2,"ops":[]}"#)) {
            XCTAssertEqual(String(describing: $0), "otherVersion(script: 2, package: 3)")
        }
        // Later batches know the styles of earlier ones, until a reset.
        try host.apply(#"{"v":3,"seq":2,"ops":[["props",3,{"style":1}]]}"#)
        XCTAssertTrue(sheet(1) === sheet(3))
        XCTAssertThrowsError(try host.apply(#"{"v":3,"seq":3,"ops":[["props",3,{"style":2}]]}"#))
        XCTAssertThrowsError(try host.apply(#"{"v":3,"seq":3,"reset":true,"ops":[["create",1,"ts:box"],["props",1,{"style":1}]]}"#))
    }
}
