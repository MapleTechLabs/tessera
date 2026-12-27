import Foundation
#if os(iOS)
import UIKit
#endif

/// Draws a large batch a screen at a time: what one sees first at once, and the rest while the main thread has nothing
/// else to do. SwiftUI makes a whole screen of any list at first, since it does not know yet how far down that is, so
/// lists wait too. A page is on the screen sooner, and one that is left again was never drawn whole.
@MainActor
final class Reveal {
    /// Boxes of which only the first children are drawn yet, in reading order.
    private var waiting: [TesseraNode] = []
    private var isPlanned = false

    /// About how many elements a screen shows.
    private static let screen: Int = {
        #if os(macOS)
        900
        #else
        UIDevice.current.userInterfaceIdiom == .pad ? 600 : 240
        #endif
    }()
    /// How many of those a strip shows that scrolls sideways.
    private static let strip = screen / 4

    /// `tops` are the new elements that stand in ones that were there before.
    func start(_ tops: [TesseraNode]) {
        var left = Reveal.screen
        for top in tops { show(top, &left) }
        plan()
    }

    /// Draws as much of a new element as there is room for.
    private func show(_ node: TesseraNode, _ left: inout Int) {
        guard let children = node.parts else { return left -= node.count(upTo: max(left, 1)) }
        show(children, of: node, from: 0, &left)
    }

    private func show(_ children: [TesseraNode], of node: TesseraNode, from start: Int, _ left: inout Int) {
        guard node.isStrip else { return add(children, of: node, from: start, &left) }
        let most = min(Reveal.strip, max(left, 0))
        var own = most
        add(children, of: node, from: start, &own)
        left -= most - max(own, 0)
    }

    private func add(_ children: [TesseraNode], of node: TesseraNode, from start: Int, _ left: inout Int) {
        for index in start..<children.count {
            // A page is never left out, only what stands in it.
            guard left > 0 || !node.mayWait else {
                node.shownFirst = index
                return waiting.append(node)
            }
            show(children[index], &left)
        }
        if node.shownFirst != nil { node.shownFirst = nil }
    }

    /// Goes on once SwiftUI has drawn what it was given, which is when the main thread would rest.
    private func plan() {
        guard !waiting.isEmpty, !isPlanned else { return }
        isPlanned = true
        let observer = CFRunLoopObserverCreateWithHandler(nil, CFRunLoopActivity.beforeWaiting.rawValue, false, .max) {
            [weak self] _, _ in MainActor.assumeIsolated { self?.goOn() }
        }
        CFRunLoopAddObserver(CFRunLoopGetMain(), observer, .commonModes)
    }

    private func goOn() {
        isPlanned = false
        var left = Reveal.screen / 2
        let nodes = waiting
        waiting = []
        for (index, node) in nodes.enumerated() {
            // One whose children changed in the meantime is drawn whole, and one that is gone not at all.
            guard let start = node.shownFirst, node.host?.node(node.id) === node else { continue }
            guard left > 0 else {
                waiting += nodes[index...]
                break
            }
            if node.isLazy {
                // The rest of its rows are made as they come into view, now that it knows where it stands.
                node.shownFirst = nil
                left -= Reveal.strip
            } else {
                show(node.children, of: node, from: start, &left)
            }
        }
        plan()
    }
}
