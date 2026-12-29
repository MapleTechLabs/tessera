package tessera

import java.text.BreakIterator

/** The host owns the draft until the model acknowledges its revision. Mirrors `src/native/revisions.ts`. */
internal data class InputState(val text: String, val rev: Int, val edit: Int) {
    val payload get() = mapOf("value" to text, "rev" to rev, "edit" to edit)

    companion object {
        fun of(node: TesseraNode): InputState? {
            val state = node.props["state"] ?: return null
            return InputState(state["text"]?.string ?: return null, state["rev"]?.int ?: return null, state["edit"]?.int ?: return null)
        }
    }
}

internal class Editing(initial: InputState) {
    var current = initial
        private set
    private var history = hashMapOf(initial.rev to initial.text)

    fun change(text: String) {
        current = InputState(text, current.rev + 1, current.edit)
        history[current.rev] = text
    }

    /** Returns true if an overlapping model edit needs a new change event. */
    fun receive(state: InputState): Boolean {
        if (state.edit < current.edit) return false
        if (state.rev >= current.rev) {
            current = state
            history = hashMapOf(state.rev to state.text)
            return false
        }
        if (state.edit == current.edit) return false
        history.keys.removeAll { it < state.rev }
        var text = current.text
        val base = history[state.rev]
        if (base != null && text.startsWith(base) && endsLetter(text, base.length)) {
            text = state.text + text.drop(base.length)
            // A second replacement at this revision must preserve only the local suffix.
            history[state.rev] = state.text
        }
        current = InputState(text, current.rev + 1, state.edit)
        history[current.rev] = text
        return true
    }

    /** Whether a letter ends there. An accent that was typed after it belongs to it, and to no other. */
    private fun endsLetter(text: String, at: Int) =
        BreakIterator.getCharacterInstance().apply { setText(text) }.isBoundary(at)
}

/**
 * What the script was told and has not repeated yet, the earliest first. A late answer must not undo what was typed or
 * chosen since.
 */
internal class Told<T> {
    private val values = ArrayList<T>()
    val last: T? get() = values.lastOrNull()

    fun add(value: T) = values.add(value)
    fun clear() = values.clear()

    /** Whether the script only repeats what it was told. What it was told after that is still on its way. */
    fun takesBack(value: T): Boolean {
        val known = values.indexOf(value)
        if (known < 0) return false
        values.subList(0, known + 1).clear()
        return true
    }
}
