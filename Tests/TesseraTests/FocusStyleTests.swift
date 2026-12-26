import SwiftUI
import XCTest
@testable import Tessera

final class FocusStyleTests: XCTestCase {
    /// The rules inputs and pressables share. SwiftUI buttons refuse focus in a test process, so no test focuses a pressable.
    func testFocusInsideIsNotFocus() throws {
        let style = try JSONDecoder().decode(Value.self, from: Data(#"""
        {"e":[{"c":{"interaction":"focus"},"d":{"paddingTop":1}},
              {"c":{"interaction":"focusWithin"},"d":{"paddingBottom":2}},
              {"c":{"interaction":"focusVisible"},"d":{"paddingStart":3}}]}
        """#.utf8))
        func paddings(focused: Bool, within: Bool, disabled: Bool = false) -> [CGFloat?] {
            let resolved = resolveWireStyle(
                style, theme: TesseraThemeContext(), scheme: .light, isRegular: true, reduceMotion: false,
                isDisabled: disabled, isSelected: false, isHovered: false, isPressed: false,
                isFocused: focused, isFocusWithin: within, groups: [:]
            )
            return [resolved.paddingTop, resolved.paddingBottom, resolved.paddingStart]
        }
        XCTAssertEqual(paddings(focused: true, within: true), [1, 2, 3])
        XCTAssertEqual(paddings(focused: false, within: true), [nil, 2, nil])
        XCTAssertEqual(paddings(focused: false, within: false), [nil, nil, nil])
        XCTAssertEqual(paddings(focused: true, within: true, disabled: true), [nil, nil, nil])
    }

    /// Adding a text colour rebuilds the view, which would take the focus away. Changing one does not.
    func testFocusChangesValuesButNotStructure() throws {
        func resolve(_ resting: String, focused: Bool) throws -> ResolvedSwiftStyle {
            let style = try JSONDecoder().decode(Value.self, from: Data(#"""
            {"e":[{"c":{},"d":{\#(resting)}},{"c":{"interaction":"focus"},"d":{"color":[1,0,0,1],"layout":"row","paddingTop":1}}]}
            """#.utf8))
            return resolveWireStyle(
                style, theme: TesseraThemeContext(), scheme: .light, isRegular: true, reduceMotion: false,
                isDisabled: false, isSelected: false, isHovered: false, isPressed: false, isFocused: focused, groups: [:]
            )
        }
        let plain = try resolve("", focused: true)
        XCTAssertNil(plain.foreground)
        XCTAssertNil(plain.layout)
        XCTAssertEqual(plain.paddingTop, 1)
        XCTAssertEqual(try resolve(#""color":[0,0,1,1]"#, focused: true).foreground?.r, 1)
        XCTAssertEqual(try resolve(#""color":[0,0,1,1]"#, focused: false).foreground?.r, 0)
    }
}

#if os(macOS)
/// Real focus, seen through layout: each style adds its own amount of height when it applies.
extension FocusStyleTests {
    @MainActor
    private final class Screen {
        let window: NSWindow
        private let view: NSView
        private var resting: CGFloat = 0
        private(set) var sent = [String]()

        init(_ ops: String, setup: (TesseraHost) -> Void = { _ in }) throws {
            var receive: (String) -> Void = { _ in }
            let host = TesseraHost { receive($0) }
            setup(host)
            try host.apply(#"{"v":2,"seq":1,"ops":["# + ops + "]}")
            view = NSHostingView(rootView: TesseraView(host: host).frame(width: 200))
            window = NSWindow(contentRect: CGRect(x: 0, y: 0, width: 200, height: 400),
                              styleMask: [.titled], backing: .buffered, defer: false)
            window.isReleasedWhenClosed = false
            window.contentView = view
            receive = { [weak self] in self?.sent.append($0) }
            window.makeKeyAndOrderFront(nil)
            window.makeFirstResponder(nil)
            wait(0.5)
            resting = view.fittingSize.height
        }

        func wait(_ seconds: Double) { RunLoop.main.run(until: Date().addingTimeInterval(seconds)) }

        /// The height styles have added, once it is `expected` or five seconds have passed.
        func added(expecting expected: CGFloat) -> CGFloat {
            for _ in 0..<50 where view.fittingSize.height - resting != expected { wait(0.1) }
            return view.fittingSize.height - resting
        }
    }

    @MainActor
    func testInputAndItsAncestorReactToFocus() throws {
        let screen = try Screen(#"""
        ["create",1,"ts:box"],["props",1,{"style":{"h":"a","e":[{"c":{"interaction":"focusWithin"},"d":{"paddingTop":100}}]}}],
        ["create",2,"ts:box"],["props",2,{"style":{"h":"b","e":[{"c":{"interaction":"focus"},"d":{"paddingTop":1000}}]}}],
        ["create",3,"ts:input"],["props",3,{"label":"Name","style":{"h":"c","e":[
          {"c":{"interaction":"focus"},"d":{"paddingTop":10}},{"c":{"interaction":"focusVisible"},"d":{"paddingBottom":20}}]}}],
        ["events",3,["focus","blur"]],
        ["insert",2,3,null],["insert",1,2,null],["insert",0,1,null]
        """#)
        defer { screen.window.close() }
        screen.window.selectNextKeyView(nil)
        // 10 and 20 from the input and 100 from the ancestor. The box between them is not focused itself.
        XCTAssertEqual(screen.added(expecting: 130), 130)
        XCTAssertTrue(screen.sent.contains { $0.contains(#""focus""#) })
        screen.window.makeFirstResponder(nil)
        XCTAssertEqual(screen.added(expecting: 0), 0)
        XCTAssertTrue(screen.sent.contains { $0.contains(#""blur""#) })
    }

    /// A style that would rebuild the focused input must not cost it the focus, or the rest of its focus style.
    @MainActor
    func testStylesThatWouldRebuildKeepTheFocus() throws {
        for style in [#""color":[1,0,0,1]"#, #""fontSize":20"#, #""zIndex":2"#, #""layout":"row""#, #""justify":"between""#, #""hidden":true"#] {
            let screen = try Screen(##"""
            ["create",1,"ts:box"],["props",1,{"style":{"h":"b","e":[{"c":{"interaction":"focusWithin"},"d":{\##(style),"marginTop":100}}]}}],
            ["create",2,"ts:input"],["props",2,{"label":"Name","style":{"h":"i","e":[{"c":{"interaction":"focus"},"d":{\##(style),"marginTop":10}}]}}],
            ["events",2,["focus","blur"]],["create",3,"ts:text"],["create",4,"#text"],["text",4,"Below"],
            ["insert",3,4,null],["insert",1,2,null],["insert",1,3,null],["insert",0,1,null]
            """##)
            defer { screen.window.close() }
            screen.window.selectNextKeyView(nil)
            XCTAssertEqual(screen.added(expecting: 110), 110, style)
            screen.wait(0.2)
            XCTAssertEqual(screen.added(expecting: 110), 110, style)
            XCTAssertFalse(screen.sent.contains { $0.contains(#""blur""#) }, style)
        }
    }

    @MainActor
    func testPressableAroundTheFocusIsNotFocused() throws {
        let screen = try Screen(#"""
        ["create",1,"ts:pressable"],["props",1,{"style":{"h":"p","e":[
          {"c":{"interaction":"focus"},"d":{"paddingTop":1000}},{"c":{"interaction":"focusWithin"},"d":{"paddingBottom":100}}]}}],
        ["create",2,"ts:input"],["props",2,{"label":"Name","style":{"h":"i","e":[{"c":{"interaction":"focus"},"d":{"paddingTop":10}}]}}],
        ["insert",1,2,null],["insert",0,1,null]
        """#)
        defer { screen.window.close() }
        screen.window.selectNextKeyView(nil)
        XCTAssertEqual(screen.added(expecting: 110), 110)
    }

    /// Two screens number their elements independently, so the same id can mean two elements.
    @MainActor
    func testFocusInANestedScreenIsOnlyFocusInside() throws {
        let inner = TesseraHost { _ in }
        try inner.apply(#"{"v":2,"seq":1,"ops":[["create",1,"ts:input"],["props",1,{"label":"Inner"}],["insert",0,1,null]]}"#)
        let screen = try Screen(#"""
        ["create",1,"ts:input"],["props",1,{"style":{"h":"o","e":[
          {"c":{"interaction":"focus"},"d":{"paddingTop":1000}},{"c":{"interaction":"focusWithin"},"d":{"paddingBottom":100}}]}}],
        ["insert",0,1,null]
        """#) { $0.register("input") { ctx in TesseraView(host: inner).modifier(ctx.styleModifier) } }
        defer { screen.window.close() }
        screen.window.selectNextKeyView(nil)
        XCTAssertEqual(screen.added(expecting: 100), 100)
    }

    @MainActor
    func testGroupReactsToFocusInsideIt() throws {
        let screen = try Screen(#"""
        ["create",1,"ts:box"],["props",1,{"group":"field"}],
        ["create",2,"ts:box"],["props",2,{"style":{"h":"g","e":[{"c":{"group":{"name":"field","state":"focusWithin"}},"d":{"paddingTop":50}}]}}],
        ["create",3,"ts:input"],["props",3,{"label":"Name"}],
        ["insert",1,2,null],["insert",1,3,null],["insert",0,1,null]
        """#)
        defer { screen.window.close() }
        screen.window.selectNextKeyView(nil)
        XCTAssertEqual(screen.added(expecting: 50), 50)
    }

    @MainActor
    func testFocusStylesMakeNothingFocusable() throws {
        let screen = try Screen(#"""
        ["create",1,"ts:box"],["props",1,{"style":{"h":"a","e":[
          {"c":{"interaction":"focus"},"d":{"paddingTop":10}},{"c":{"interaction":"focusWithin"},"d":{"paddingBottom":100}}]}}],
        ["create",2,"ts:text"],["props",2,{"style":{"h":"b","e":[{"c":{"interaction":"focus"},"d":{"paddingTop":10}}]}}],
        ["create",3,"#text"],["text",3,"Label"],
        ["insert",2,3,null],["insert",1,2,null],["insert",0,1,null]
        """#)
        defer { screen.window.close() }
        screen.window.selectNextKeyView(nil)
        screen.wait(1)
        XCTAssertEqual(screen.added(expecting: 0), 0)
        XCTAssertTrue(screen.window.firstResponder === screen.window)
    }
}
#endif
