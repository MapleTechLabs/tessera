import Foundation

/// The host owns the draft until the model acknowledges its revision. Mirrors native/revisions.ts.
struct InputState: Equatable {
    let text: String
    let rev: Int
    let edit: Int

    init(text: String, rev: Int, edit: Int) {
        self.text = text
        self.rev = rev
        self.edit = edit
    }

    @MainActor
    init?(_ node: TesseraNode) {
        guard case .object(let state) = node.props["state"],
              case .string(let text) = state["text"],
              case .number(let rev) = state["rev"], let r = Int(exactly: rev), r >= 0,
              case .number(let edit) = state["edit"], let e = Int(exactly: edit), e >= 0 else { return nil }
        self.init(text: text, rev: r, edit: e)
    }

    var payload: [String: Any] { ["value": text, "rev": rev, "edit": edit] }
}

/// What someone made of a field. It outlives the field's view, which goes when it is hidden or far out of sight.
struct Typed: Equatable {
    let text: String
    let editing: Editing?
    /// What the script had set at the time. A new value of its own beats what was typed before.
    let value: String
}

struct Editing: Equatable {
    private(set) var current: InputState
    private var history: [Int: String]

    init(_ initial: InputState) {
        current = initial
        history = [initial.rev: initial.text]
    }

    mutating func change(_ value: String) {
        current = InputState(text: value, rev: current.rev + 1, edit: current.edit)
        history[current.rev] = value
    }

    /// Returns true if an overlapping model edit needs a new change event.
    mutating func receive(_ state: InputState) -> Bool {
        guard state.edit >= current.edit else { return false }
        if state.rev >= current.rev {
            self = Editing(state)
            return false
        }
        guard state.edit > current.edit else { return false }
        history = history.filter { $0.key >= state.rev }
        var text = current.text
        if let base = history[state.rev], text.hasPrefix(base) {
            text = state.text + text.dropFirst(base.count)
            // A second replacement at this revision must preserve only the local suffix.
            history[state.rev] = state.text
        }
        current = InputState(text: text, rev: current.rev + 1, edit: state.edit)
        history[current.rev] = text
        return true
    }
}
