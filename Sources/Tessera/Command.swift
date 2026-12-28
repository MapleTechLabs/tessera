import SwiftUI

/// Something the script asks one element to do, such as to take the focus. The view of the element does it.
struct Command: Equatable, Sendable {
    let request: Int
    let name: String
    let arguments: Value
}

extension TesseraHost {
    /// How long an element has to do what it is asked. The script waits as long: `CommandTimeout` in `src/vocabulary`.
    private static let patience = Duration.milliseconds(2500)

    /// Hands a command to the element's view, and says so where there is none that could do it.
    func ask(_ command: Command, of node: TesseraNode) {
        if let reason = node.refusal(of: command) { return answer(command, reason) }
        node.refuse("replaced")
        node.command = command
        asked.append(node)
        // An element that comes on screen later must not take the focus for something long past.
        Task { [weak node] in
            try? await Task.sleep(for: TesseraHost.patience)
            guard let node, node.command == command else { return }
            node.refuse("timedOut")
        }
    }

    /// Says why a command was not done.
    func answer(_ command: Command, _ reason: String) { post(["reply", command.request, false, reason]) }
}

extension TesseraNode {
    var takesText: Bool { !["range", "date", "dateTime", "time", "file"].contains(string("kind")) }
    var isLocked: Bool { flag("disabled") || flag("readOnly") }

    /// Its view did what the script asked, with this outcome.
    func finish(_ result: Any = NSNull()) {
        guard let command else { return }
        self.command = nil
        host?.post(["reply", command.request, true, result])
    }

    /// Its view will not do what the script asked, if anything.
    func refuse(_ reason: String) {
        guard let command else { return }
        self.command = nil
        host?.answer(command, reason)
    }

    /// Why it cannot do that, or nil where its view can.
    fileprivate func refusal(of command: Command) -> String? {
        guard host?.renderer(for: tag) == nil else { return "unsupported" }
        switch command.name {
        case "focus", "blur":
            guard tag == "ts:input", takesText else { return "unsupported" }
            return command.name == "focus" && isLocked ? "the field is locked" : nil
        case "scrollTo":
            guard command.arguments["to"] != nil || command.arguments["page"] != nil else { return "unsupported" }
            return scrolls ? nil : "unsupported"
        default: return "unsupported"
        }
    }

    /// Whether it has a scroll view of its own, in some state of it.
    private var scrolls: Bool {
        switch tag {
        case "ts:screen": !flag("fixed")
        case "ts:box": ["vertical", "horizontal"].contains(string("scroll")) || sheet?.mayScroll == true
        default: false
        }
    }
}

/// Moves a scroll view as the script asks: to one of its ends, or on by about what is in view.
struct Scrolled: ViewModifier {
    /// As much as a browser moves on, which leaves a line or two in view.
    private static let share = 0.875

    /// Where it is now. It changes with every frame of a scroll, so no view may observe it.
    @MainActor private final class Place {
        var start: CGPoint = .zero
        var room: CGSize = .zero
        var content: CGSize = .zero
    }

    let node: TesseraNode
    let axes: Axis.Set
    @State private var position = ScrollPosition()
    @State private var place = Place()
    @Environment(\.accessibilityReduceMotion) private var reducesMotion

    func body(content: Content) -> some View {
        content
            .scrollPosition($position)
            .onScrollGeometryChange(for: ScrollGeometry.self, of: \.self) { [place] _, now in
                let insets = now.contentInsets
                place.start = CGPoint(x: now.contentOffset.x + insets.leading, y: now.contentOffset.y + insets.top)
                place.room = CGSize(
                    width: now.containerSize.width - insets.leading - insets.trailing,
                    height: now.containerSize.height - insets.top - insets.bottom
                )
                place.content = now.contentSize
            }
            .onChange(of: node.command, initial: true) { _, command in
                guard let command, command.name == "scrollTo" else { return }
                move(command.arguments)
                node.finish()
            }
    }

    private func move(_ target: Value) {
        let isAcross = axes == .horizontal
        withAnimation(reducesMotion ? nil : .default) {
            switch target["to"]?.stringValue {
            case "start": position.scrollTo(edge: isAcross ? .leading : .top)
            case "end": position.scrollTo(edge: isAcross ? .trailing : .bottom)
            default:
                let way = target["page"]?.stringValue == "up" ? -Scrolled.share : Scrolled.share
                func moved(_ start: CGFloat, _ room: CGFloat, _ content: CGFloat) -> CGFloat {
                    min(max(start + room * way, 0), max(content - room, 0))
                }
                if isAcross { position.scrollTo(x: moved(place.start.x, place.room.width, place.content.width)) }
                else { position.scrollTo(y: moved(place.start.y, place.room.height, place.content.height)) }
            }
        }
    }
}
