import SwiftUI
#if os(iOS)
import UIKit
#endif

/// What someone feels in the phone when they do something. Someone who turned the system's haptics off feels none.
public enum TesseraFeedback: String, CaseIterable, Sendable {
    /// Another one of some choices.
    case selection
    /// Something was pressed or put down, from a small thing to a large one.
    case light, medium, heavy
    /// The same, of something that gives, and of something that does not.
    case soft, rigid
    /// How something ended.
    case success, warning, error

    /// Plays it now. A Mac and a simulator play nothing.
    @MainActor public func play() {
        #if os(iOS)
        switch self {
        case .selection: Generators.selection.selectionChanged()
        case .success: Generators.outcome.notificationOccurred(.success)
        case .warning: Generators.outcome.notificationOccurred(.warning)
        case .error: Generators.outcome.notificationOccurred(.error)
        case .light, .medium, .heavy, .soft, .rigid: Generators.impact(self).impactOccurred()
        }
        #endif
    }

    /// Wakes the motor, which takes long enough to be felt after the press and not with it.
    @MainActor func prepare() {
        #if os(iOS)
        switch self {
        case .selection: Generators.selection.prepare()
        case .success, .warning, .error: Generators.outcome.prepare()
        case .light, .medium, .heavy, .soft, .rigid: Generators.impact(self).prepare()
        }
        #endif
    }
}

#if os(iOS)
/// One of each for the whole app. A modifier on every button would cost each page that has many.
@MainActor
private enum Generators {
    static let selection = UISelectionFeedbackGenerator()
    static let outcome = UINotificationFeedbackGenerator()
    private static var impacts: [TesseraFeedback: UIImpactFeedbackGenerator] = [:]

    static func impact(_ feedback: TesseraFeedback) -> UIImpactFeedbackGenerator {
        if let made = impacts[feedback] { return made }
        let style: UIImpactFeedbackGenerator.FeedbackStyle = switch feedback {
        case .medium: .medium
        case .heavy: .heavy
        case .soft: .soft
        case .rigid: .rigid
        default: .light
        }
        let made = UIImpactFeedbackGenerator(style: style)
        impacts[feedback] = made
        return made
    }
}
#endif

extension TesseraNode {
    /// What a press on it feels like: what the script says, or else what the system's own controls do. A choice ticks,
    /// a button taps, and a link that only opens a page is silent.
    var pressFeedback: TesseraFeedback? {
        // `none` is none of them.
        if let named = props["feedback"]?.stringValue { return TesseraFeedback(rawValue: named) }
        if props["selected"]?.boolValue != nil { return .selection }
        return events.contains("press") ? .light : nil
    }

    /// Unless the script wants none at all of it.
    var longPressFeedback: TesseraFeedback? { string("feedback") == "none" ? nil : .medium }

    /// Gets ready for the end of a press that has begun.
    func preparePress() {
        if host?.feedback != nil { pressFeedback?.prepare() }
    }
}

extension TesseraElement {
    /// Has someone feel something, for a view of your own. It goes through the host's `feedback`, as Tessera's do.
    public func play(_ feedback: TesseraFeedback) { node.host?.feedback?(feedback) }
}
