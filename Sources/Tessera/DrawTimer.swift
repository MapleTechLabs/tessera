import Foundation
import os

/// Times how long the main thread is busy with what a script sent: applying it, and all SwiftUI does before the
/// thread rests again. Instruments shows the same as `draw` under the subsystem `Tessera`.
@MainActor
final class DrawTimer {
    private static let signposter = OSSignposter(subsystem: "Tessera", category: "draw")
    private static let log = Logger(subsystem: "Tessera", category: "draw")
    /// Told of the milliseconds one draw took, and of how many changes it was for.
    var drew: (Double, Int) -> Void = { _, _ in }
    private var started: (at: ContinuousClock.Instant, computed: UInt64)?
    private var changes = 0

    /// Runs `apply`, which starts a draw or is one more part of the one under way.
    func time(_ batch: TesseraBatch, apply: () -> Void) {
        changes += batch.operations.count
        guard started == nil else { return apply() }
        started = (.now, Self.computed)
        let interval = Self.signposter.beginInterval("draw")
        apply()
        whenIdle(interval)
    }

    private func whenIdle(_ interval: OSSignpostIntervalState) {
        // Last of all observers, so after SwiftUI and Core Animation did their part.
        let observer = CFRunLoopObserverCreateWithHandler(nil, CFRunLoopActivity.beforeWaiting.rawValue, false, .max) {
            [weak self] _, _ in MainActor.assumeIsolated { self?.finish(interval) }
        }
        CFRunLoopAddObserver(CFRunLoopGetMain(), observer, .commonModes)
    }

    private func finish(_ interval: OSSignpostIntervalState) {
        Self.signposter.endInterval("draw", interval)
        guard let started else { return }
        let took = (ContinuousClock.now - started.at) / .milliseconds(1)
        let own = Double(Self.computed - started.computed) / 1_000_000
        let count = changes
        (self.started, changes) = (nil, 0)
        // What the thread itself computed stays the same on a busy machine, so it is the one to compare.
        Self.log.debug("\(took, format: .fixed(precision: 1)) ms, \(own, format: .fixed(precision: 1)) computing, for \(count) changes")
        drew(took, count)
    }

    /// The nanoseconds this thread has run.
    private static var computed: UInt64 { clock_gettime_nsec_np(CLOCK_THREAD_CPUTIME_ID) }
}
