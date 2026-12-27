import SwiftUI
import XCTest
@testable import Tessera

/// The styles of what has the keyboard's focus, or holds it.
final class FocusTests: XCTestCase {
    /// SwiftUI buttons refuse the focus in a test process, so no test here focuses a pressable.
    @MainActor
    func testFocusInsideIsNotFocus() throws {
        let sheet = StyleSheet(Value(json: try JSONSerialization.jsonObject(with: Data(#"""
        {"e":[{"c":{"interaction":"focus"},"d":{"paddingTop":1}},
              {"c":{"interaction":"focusWithin"},"d":{"paddingBottom":2}},
              {"c":{"interaction":"focusVisible"},"d":{"paddingStart":3}}]}
        """#.utf8))))
        func inset(_ states: TesseraStates) -> EdgeInsets {
            sheet.resolve(StyleContext(states: states)).arrangement.inset
        }
        XCTAssertEqual(inset([.focus, .focusWithin]), EdgeInsets(top: 1, leading: 3, bottom: 2, trailing: 0))
        XCTAssertEqual(inset(.focusWithin), EdgeInsets(top: 0, leading: 0, bottom: 2, trailing: 0))
        XCTAssertEqual(inset([]), EdgeInsets())
        XCTAssertEqual(inset([.focus, .focusWithin, .disabled]), EdgeInsets())
    }
}

#if os(macOS)
/// Real focus, seen through layout: each style adds a height of its own when it applies.
extension FocusTests {
    @MainActor
    private final class Screen {
        let window: NSWindow
        private let view: NSView
        private var resting: CGFloat = 0
        private(set) var sent: [String] = []

        init(_ ops: String, setup: (TesseraHost) -> Void = { _ in }) throws {
            var receive: (String) -> Void = { _ in }
            let host = TesseraHost { receive($0) }
            setup(host)
            try host.apply(#"{"v":3,"seq":1,"ops":["# + ops + "]}")
            view = NSHostingView(rootView: TesseraView(host: host).frame(width: 200))
            window = NSWindow(
                contentRect: CGRect(x: 0, y: 0, width: 200, height: 400), styleMask: .titled, backing: .buffered, defer: false
            )
            window.isReleasedWhenClosed = false
            window.contentView = view
            receive = { [weak self] in self?.sent.append($0) }
            window.makeKeyAndOrderFront(nil)
            window.makeFirstResponder(nil)
            wait(0.3)
            resting = view.fittingSize.height
        }

        func wait(_ seconds: Double) { RunLoop.main.run(until: Date().addingTimeInterval(seconds)) }
        func focus() { window.selectNextKeyView(nil) }

        /// The height the styles have added, once it is `expected` or five seconds have passed.
        func added(expecting expected: CGFloat) -> CGFloat {
            for _ in 0..<100 where view.fittingSize.height - resting != expected { wait(0.05) }
            return view.fittingSize.height - resting
        }
    }

    @MainActor
    private func screen(_ ops: String, setup: (TesseraHost) -> Void = { _ in }) throws -> Screen {
        let screen = try Screen(ops, setup: setup)
        addTeardownBlock { @MainActor in screen.window.close() }
        return screen
    }

    @MainActor
    func testFieldAndWhatIsAroundItReact() throws {
        let screen = try screen(#"""
        ["create",1,"ts:box"],["props",1,{"style":{"h":"a","e":[{"c":{"interaction":"focusWithin"},"d":{"paddingTop":100}}]}}],
        ["create",2,"ts:box"],["props",2,{"style":{"h":"b","e":[{"c":{"interaction":"focus"},"d":{"paddingTop":1000}}]}}],
        ["create",3,"ts:input"],["props",3,{"label":"Name","style":{"h":"c","e":[
          {"c":{"interaction":"focus"},"d":{"paddingTop":10}},{"c":{"interaction":"focusVisible"},"d":{"paddingBottom":20}}]}}],
        ["events",3,["focus","blur"]],
        ["insert",2,3,null],["insert",1,2,null],["insert",0,1,null]
        """#)
        screen.focus()
        // 10 and 20 from the field and 100 from the outer box. The box between them has no focus of its own.
        XCTAssertEqual(screen.added(expecting: 130), 130)
        XCTAssertTrue(screen.sent.contains { $0.contains(#""focus""#) })
        screen.window.makeFirstResponder(nil)
        XCTAssertEqual(screen.added(expecting: 0), 0)
        XCTAssertTrue(screen.sent.contains { $0.contains(#""blur""#) })
    }

    /// A style that comes with the focus must not make the field anew, which would cost it the focus.
    @MainActor
    func testNoStyleCostsTheFocus() throws {
        for style in [
            #""color":[1,0,0,1]"#, #""fontSize":20"#, #""zIndex":2"#, #""layout":"row""#, #""justify":"between""#,
            #""hidden":true"#, #""background":[1,0,0,1]"#, #""ring":{"color":[1,0,0,1],"width":2}"#, #""opacity":0.5"#,
        ] {
            let screen = try screen(##"""
            ["create",1,"ts:box"],["props",1,{"style":{"h":"b","e":[{"c":{"interaction":"focusWithin"},"d":{\##(style),"marginTop":100}}]}}],
            ["create",2,"ts:input"],["props",2,{"label":"Name","style":{"h":"i","e":[{"c":{},"d":{"height":30}},{"c":{"interaction":"focus"},"d":{\##(style),"marginTop":10}}]}}],
            ["events",2,["focus","blur"]],["insert",1,2,null],["insert",0,1,null]
            """##)
            screen.focus()
            XCTAssertEqual(screen.added(expecting: 110), 110, style)
            screen.wait(0.1)
            XCTAssertEqual(screen.added(expecting: 110), 110, style)
            XCTAssertFalse(screen.sent.contains { $0.contains(#""blur""#) }, style)
        }
    }

    @MainActor
    func testPressableAroundTheFocusIsNotFocused() throws {
        let screen = try screen(#"""
        ["create",1,"ts:pressable"],["props",1,{"style":{"h":"p","e":[
          {"c":{"interaction":"focus"},"d":{"paddingTop":1000}},{"c":{"interaction":"focusWithin"},"d":{"paddingBottom":100}}]}}],
        ["create",2,"ts:input"],["props",2,{"label":"Name","style":{"h":"i","e":[{"c":{"interaction":"focus"},"d":{"paddingTop":10}}]}}],
        ["insert",1,2,null],["insert",0,1,null]
        """#)
        screen.focus()
        XCTAssertEqual(screen.added(expecting: 110), 110)
    }

    /// Two screens number their elements each for itself, so the same id can mean two elements.
    @MainActor
    func testFocusInAnotherScreenInsideIsOnlyFocusInside() throws {
        let inner = TesseraHost { _ in }
        try inner.apply(#"{"v":3,"seq":1,"ops":[["create",1,"ts:input"],["props",1,{"label":"Inner"}],["insert",0,1,null]]}"#)
        let screen = try screen(#"""
        ["create",1,"ts:input"],["props",1,{"style":{"h":"o","e":[
          {"c":{"interaction":"focus"},"d":{"paddingTop":1000}},{"c":{"interaction":"focusWithin"},"d":{"paddingBottom":100}}]}}],
        ["insert",0,1,null]
        """#) { $0.register("input") { TesseraView(host: inner).modifier($0.surface) } }
        screen.focus()
        XCTAssertEqual(screen.added(expecting: 100), 100)
    }

    @MainActor
    func testGroupReactsToTheFocusInsideIt() throws {
        let screen = try screen(#"""
        ["create",1,"ts:box"],["props",1,{"group":"field"}],
        ["create",2,"ts:box"],["props",2,{"style":{"h":"g","e":[{"c":{"group":{"name":"field","state":"focusWithin"}},"d":{"paddingTop":50}}]}}],
        ["create",3,"ts:input"],["props",3,{"label":"Name"}],
        ["insert",1,2,null],["insert",1,3,null],["insert",0,1,null]
        """#)
        screen.focus()
        XCTAssertEqual(screen.added(expecting: 50), 50)
    }

    @MainActor
    func testFocusStylesMakeNothingFocusable() throws {
        let screen = try screen(#"""
        ["create",1,"ts:box"],["props",1,{"style":{"h":"a","e":[
          {"c":{"interaction":"focus"},"d":{"paddingTop":10}},{"c":{"interaction":"focusWithin"},"d":{"paddingBottom":100}}]}}],
        ["create",2,"ts:text"],["props",2,{"style":{"h":"b","e":[{"c":{"interaction":"focus"},"d":{"paddingTop":10}}]}}],
        ["create",3,"#text"],["text",3,"Label"],
        ["insert",2,3,null],["insert",1,2,null],["insert",0,1,null]
        """#)
        screen.focus()
        screen.wait(0.5)
        XCTAssertEqual(screen.added(expecting: 0), 0)
        XCTAssertTrue(screen.window.firstResponder === screen.window)
    }
}
#endif
