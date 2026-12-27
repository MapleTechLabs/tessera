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

    init() {
        overlaysScrollBars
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
        try host.apply(#"{"v":2,"seq":\#(host.sequence + 1),"reset":\#(reset),"ops":[\#(ops)]}"#)
        draw()
    }

    var picture: Data {
        let bitmap = view.bitmapImageRepForCachingDisplay(in: view.bounds)!
        view.cacheDisplay(in: view.bounds, to: bitmap)
        return Data(bytes: bitmap.bitmapData!, count: bitmap.bytesPerRow * bitmap.pixelsHigh)
    }
}
#endif
