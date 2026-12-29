#if os(macOS)
import SwiftUI
@testable import Tessera

/// Has scroll bars lie over the content, as on a phone. A Mac without a trackpad, such as in CI, gives them room.
@MainActor
let overlaysScrollBars: Void = {
    let defaults = UserDefaults.standard
    var arguments = defaults.volatileDomain(forName: UserDefaults.argumentDomain)
    arguments["AppleShowScrollBars"] = "WhenScrolling"
    defaults.setVolatileDomain(arguments, forName: UserDefaults.argumentDomain)
}()

/// A screen in a window.
@MainActor
final class Stage {
    static let size = CGSize(width: 300, height: 400)
    let host: TesseraHost
    let window: NSWindow
    private let view: NSView
    private(set) var sent: [String] = []
    /// The nodes drawn since the last batch.
    private(set) var drawn: Set<Int> = []
    var title = "before"
    private(set) var context: TesseraElement?

    /// Animations stand still while the display sleeps, and on a Mac without one: `reducesMotion` does without them.
    init(reducesMotion: Bool = false, opens: Bool = true) {
        overlaysScrollBars
        var post: (String) -> Void = { _ in }
        host = TesseraHost { post($0) }
        let screen = NSHostingView(rootView: TesseraView(host: host)
            .environment(\._accessibilityReduceMotion, reducesMotion))
        // The window alone has the size, whatever is on the screen.
        screen.sizingOptions = []
        view = screen
        window = HiddenWindow(Self.size)
        post = { [unowned self] in sent.append($0) }
        host.onDraw = { [unowned self] in drawn.insert($0) }
        host.register("card") { [unowned self] ctx in
            let _ = context = ctx
            VStack { Text(ctx.string("title") + title); if ctx.hasSlot("header") { ctx.slot("header") }; ctx.children }
        }
        if opens { open() }
    }

    /// On macOS 15 a field takes the focus for sure only where it was there before the window opened.
    func open() {
        window.contentView = view
        window.orderBack(nil)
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
        try change(ops, reset: reset)
        draw()
    }

    /// Applies `ops` without drawing them.
    func change(_ ops: String, reset: Bool = false) throws {
        try host.apply(#"{"v":4,"seq":\#(host.sequence + 1),"reset":\#(reset),"ops":[\#(ops)]}"#)
    }

    /// The size, in points, of the part of the window whose colours match.
    func extent(_ matches: (NSColor) -> Bool) -> CGSize {
        let bitmap = view.bitmapImageRepForCachingDisplay(in: view.bounds)!
        view.cacheDisplay(in: view.bounds, to: bitmap)
        let scale = CGFloat(bitmap.pixelsWide) / view.bounds.width
        var (xs, ys) = (Set<Int>(), Set<Int>())
        for y in 0..<bitmap.pixelsHigh {
            for x in 0..<bitmap.pixelsWide where bitmap.colorAt(x: x, y: y).map(matches) == true {
                xs.insert(x)
                ys.insert(y)
            }
        }
        return CGSize(width: CGFloat(xs.count) / scale, height: CGFloat(ys.count) / scale)
    }

    /// Clicks at a point, from the top left.
    func click(_ x: CGFloat, _ y: CGFloat) {
        let point = NSPoint(x: x, y: Self.size.height - y)
        func event(_ type: NSEvent.EventType) -> NSEvent {
            NSEvent.mouseEvent(
                with: type, location: point, modifierFlags: [], timestamp: ProcessInfo.processInfo.systemUptime,
                windowNumber: window.windowNumber, context: nil, eventNumber: 0, clickCount: 1, pressure: 1
            )!
        }
        // A control of AppKit's, as macOS 15 has for a button, waits for the release before it returns from the press.
        let app = NSApplication.shared
        app.postEvent(event(.leftMouseUp), atStart: false)
        window.sendEvent(event(.leftMouseDown))
        draw()
        if let release = app.nextEvent(matching: .leftMouseUp, until: .distantPast, inMode: .default, dequeue: true) {
            window.sendEvent(release)
            draw()
        }
    }

    var picture: Data {
        let bitmap = view.bitmapImageRepForCachingDisplay(in: view.bounds)!
        view.cacheDisplay(in: view.bounds, to: bitmap)
        return Data(bytes: bitmap.bitmapData!, count: bitmap.bytesPerRow * bitmap.pixelsHigh)
    }
}
#endif
