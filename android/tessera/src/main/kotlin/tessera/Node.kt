package tessera

import androidx.compose.runtime.Stable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.text.input.TextFieldValue

/**
 * One element of the script's view. Composables read only what they draw, so a change redraws only those that show it.
 *
 * A node that was removed keeps its children, so a page or a sheet on its way out can still be drawn.
 */
@Stable
class TesseraNode internal constructor(
    val id: Int,
    /** The element's name on the wire, such as `ts:box`. Text itself is `#text`. */
    val tag: String,
    val host: TesseraHost?,
) {
    /** Every prop but the style, which [TesseraElement] resolves. */
    var props: Map<String, Value> by mutableStateOf(emptyMap())
        internal set

    /** The events the script listens to. */
    var events: Set<String> by mutableStateOf(emptySet())
        internal set

    /** The words of a `#text`. */
    var text: String by mutableStateOf("")
        internal set
    var children: List<TesseraNode> by mutableStateOf(emptyList())
        internal set

    /** Whether this element or one inside it has the keyboard's focus. */
    var holdsFocus: Boolean by mutableStateOf(false)
        internal set
    internal var sheet: StyleSheet? by mutableStateOf(null)

    /** The `bar`s of a page and its headings, in reading order. [Pages] notes them once a batch is applied. */
    internal var bars: List<TesseraNode> by mutableStateOf(emptyList())
    internal var headings: List<TesseraNode> by mutableStateOf(emptyList())

    /** What the script asked of it and its view has not done yet. */
    internal var command: Command? by mutableStateOf(null)
    var parent: TesseraNode? = null
        internal set

    /** Whether `autofocus` was done. A row that comes back into view must not take the focus again. */
    internal var wasFocused = false

    /** Whether it has the focus itself. */
    private var isFocused = false

    /** What was typed into a field, for when it is drawn anew, and the `value` that was there before. */
    internal var typed: TextFieldValue? = null
    internal var editing: Editing? = null
    internal var valueBefore: String? = null

    /** How high it was the last time it was drawn in a long list. */
    internal var shownHeight: Float? = null

    /** The rows it told the script someone is near. */
    private val toldNear = HashSet<Int>()

    fun string(key: String): String = props[key]?.string.orEmpty()
    fun flag(key: String): Boolean = props[key]?.boolean == true
    fun number(key: String): Float? = props[key]?.float

    /** All the text inside this element, in reading order. */
    val words: String get() = if (tag == "#text") text else children.joinToString("") { it.words }

    /** The first match in reading order, starting with this node. Nothing inside what `skipping` matches is looked at. */
    fun first(skipping: (TesseraNode) -> Boolean = { false }, matches: (TesseraNode) -> Boolean): TesseraNode? = when {
        skipping(this) -> null
        matches(this) -> this
        else -> children.firstNotNullOfOrNull { it.first(skipping, matches) }
    }

    /** Tells the script about an event it listens to. Others go nowhere. */
    fun emit(event: String, payload: Map<String, Any?> = emptyMap()) {
        host?.fire(this, event, payload)
    }

    /** Does what pressing it does: tells the script, or goes where it leads. */
    fun press() {
        if ("press" in events) return emit("press")
        val address = string("href")
        if (address.isNotEmpty() && host?.onLink?.invoke(address) != true) host?.leaveFor(address)
    }

    /** Has a press felt, then does what it does. */
    internal fun pressFelt() {
        pressFeedback?.let { host?.play(it) }
        press()
    }

    /**
     * What a press on it feels like: what the script says, or else what the system's own controls do. A choice ticks, a
     * button taps, and a link that only opens a page is silent.
     */
    private val pressFeedback: TesseraFeedback?
        get() {
            props["feedback"]?.string?.let { return TesseraFeedback.of(it) }
            if (props["selected"]?.boolean != null) return TesseraFeedback.Selection
            return TesseraFeedback.Light.takeIf { "press" in events }
        }

    /** Whether some state of its style pins it, which no cell of a long list could do. */
    internal val mayBePinned get() = sheet?.properties?.contains("pin") == true

    /** Whether it may take a share of the room its siblings leave, which only a list that is all there can tell. */
    internal val mayGrow get() = sheet?.properties?.contains("grow") == true

    /** Whether it is drawn in the bar of its page and not where it stands. */
    internal val isBar get() = tag == "ts:bar" && host?.renderer(tag) == null
    internal val isModal get() = tag == "ts:box" && flag("modal")
    internal val takesText get() = string("kind") !in setOf("range", "date", "dateTime", "time", "file")
    internal val isLocked get() = flag("disabled") || flag("readOnly")
    internal val content get() = children.filter { it.tag != "ts:slot" }
    internal val choices get() = children.filter { it.tag == "ts:choice" }

    internal fun slot(name: String) =
        children.filter { it.tag == "ts:slot" && it.string("name") == name }.flatMap { it.children }

    internal fun setFocus(focused: Boolean) {
        if (focused == isFocused) return
        isFocused = focused
        noteFocus()
    }

    /** Marks this node and those around it, but leaves alone what still holds the focus elsewhere. */
    private fun noteFocus() {
        var node: TesseraNode? = this
        while (node != null) {
            node.holdsFocus = node.isFocused || node.children.any { it.holdsFocus }
            node = node.parent
        }
    }

    /** The focus is lost with what was taken out of `parent`. */
    internal fun dropFocus(parent: TesseraNode?) {
        fun forget(node: TesseraNode) {
            if (!node.holdsFocus) return
            node.isFocused = false
            node.holdsFocus = false
            node.children.forEach(::forget)
        }
        forget(this)
        parent?.noteFocus()
    }

    /** Tells it once of each row, so that a scroll does not send a message for every row it passes. */
    internal fun tellNear(rows: IntRange) {
        if ("near" !in events || rows.isEmpty() || !toldNear.addAll(rows)) return
        emit("near", mapOf("first" to rows.first, "last" to rows.last))
    }

    /** The script takes no event from before it moved the list, so it may not have heard of these rows. */
    internal fun tellNearAgain() {
        var first: Int? = null
        for (row in toldNear.sorted()) {
            if (first == null) first = row
            if (row + 1 in toldNear) continue
            emit("near", mapOf("first" to first, "last" to row))
            first = null
        }
        children.forEach { it.tellNearAgain() }
    }

    /** Its view did what the script asked, with this outcome. */
    internal fun finish(result: Any? = null) {
        val done = command ?: return
        command = null
        host?.post(listOf("reply", done.request, true, result))
    }

    /** Its view will not do what the script asked, if anything. */
    internal fun refuse(reason: String) {
        val refused = command ?: return
        command = null
        host?.answer(refused, reason)
    }

    /** Why it cannot do that, or null where its view can. */
    internal fun refusal(command: Command): String? = when (command.name) {
        "focus", "blur" -> when {
            tag != "ts:input" || !takesText -> "unsupported"
            command.name == "focus" && isLocked -> "the field is locked"
            else -> null
        }
        "scrollTo" -> "unsupported".takeIf {
            (command.arguments["to"] == null && command.arguments["page"] == null) || !scrolls
        }
        else -> "unsupported"
    }

    private val scrolls
        get() = when (tag) {
            "ts:screen" -> !flag("fixed")
            "ts:box" -> string("scroll") in setOf("vertical", "horizontal") || sheet?.mayScroll == true
            else -> false
        }
}

/** Works a batch out next to the tree, so that one that cannot be applied leaves the tree as it was. */
internal class Staging(private val known: Map<Int, TesseraNode>, private val resets: Boolean) {
    /** What a batch makes of one node. Null is left as it was. */
    private class Draft(val tag: String, val node: TesseraNode?) {
        var props: MutableMap<String, Value>? = null
        var style: Array<StyleSheet?>? = null
        var text: String? = null
        var events: Set<String>? = null
        var children: MutableList<Int> = node?.children?.mapTo(ArrayList()) { it.id } ?: ArrayList()
        var parent: Int? = node?.parent?.id
        var movesChildren = false
        var isMoved = false
    }

    private val drafts = LinkedHashMap<Int, Draft>()
    private val removed = HashSet<Int>()
    val commands = ArrayList<Operation.Ask>()

    private fun refuse(why: String): Nothing = throw WireError(why)

    private fun draft(id: Int): Draft {
        if (id in removed) refuse("element $id is gone")
        return drafts[id] ?: known[id]?.let { node -> Draft(node.tag, node).also { drafts[id] = it } } ?: refuse("no element $id")
    }

    /** The parent, without making a draft of every ancestor on the way up. */
    private fun parentOf(id: Int): Int? {
        if (id in removed) refuse("element $id is gone")
        drafts[id]?.let { return it.parent }
        return (known[id] ?: refuse("no element $id")).parent?.id
    }

    private fun detach(id: Int) {
        if (id == 0) refuse("the root stays")
        val child = draft(id)
        val list = draft(child.parent ?: return)
        list.children.remove(id)
        list.movesChildren = true
        child.parent = null
    }

    private fun forget(id: Int) {
        val children = drafts[id]?.children ?: known[id]?.children?.map { it.id }.orEmpty()
        removed += id
        children.toList().forEach(::forget)
    }

    fun apply(operations: List<Operation>) = operations.forEach { operation ->
        when (operation) {
            is Operation.Create -> {
                val id = operation.id
                val isTaken = (id in drafts || id in known) && id !in removed
                if (id <= 0 || operation.tag == "#root" || isTaken) refuse("element $id cannot be made")
                removed -= id
                drafts[id] = Draft(operation.tag, null)
            }
            is Operation.Text -> draft(operation.id).let {
                if (it.tag != "#text") refuse("${it.tag} has no words of its own")
                it.text = operation.text
            }
            is Operation.Props -> {
                val draft = draft(operation.id)
                operation.style?.let { draft.style = it }
                if (operation.changed.isNotEmpty()) {
                    val props = draft.props ?: HashMap(draft.node?.props.orEmpty()).also { draft.props = it }
                    for ((key, value) in operation.changed) if (value == Value.Null) props -= key else props[key] = value
                }
            }
            is Operation.Events -> draft(operation.id).events = operation.names
            is Operation.Insert -> insert(operation)
            is Operation.Remove -> {
                if (resets) refuse("nothing to remove yet")
                detach(operation.id)
                forget(operation.id)
            }
            is Operation.Ask -> {
                draft(operation.id)
                if (commands.any { it.command.request == operation.command.request }) refuse("the same command twice")
                commands += operation
            }
        }
    }

    private fun insert(operation: Operation.Insert) {
        var ancestor: Int? = operation.parent
        while (ancestor != null) {
            if (ancestor == operation.child) refuse("element ${operation.child} cannot stand in itself")
            ancestor = parentOf(ancestor)
        }
        detach(operation.child)
        val list = draft(operation.parent)
        val index = operation.before?.let { list.children.indexOf(it).also { at -> if (at < 0) refuse("no sibling $it") } }
        if (index == null) list.children += operation.child else list.children.add(index, operation.child)
        list.movesChildren = true
        val child = draft(operation.child)
        child.parent = operation.parent
        child.isMoved = child.node != null
    }

    /** Writes the drafts to the nodes, each property once and only where it changed. */
    fun commit(host: TesseraHost?): Map<Int, TesseraNode> {
        val unfocused = drafts.values.mapNotNull { draft ->
            draft.node?.takeIf { it.holdsFocus && it.parent?.id != draft.parent }?.let { it to it.parent }
        }
        val nodes = HashMap(known)
        // A node made and removed in one batch was never seen by anyone.
        nodes.keys -= removed
        for ((id, draft) in drafts) if (draft.node == null && id !in removed) nodes[id] = TesseraNode(id, draft.tag, host)
        for ((id, draft) in drafts) {
            // What was removed keeps all it had, but is nobody's child any more.
            if (id in removed) {
                if (draft.parent == null) draft.node?.parent = null
                continue
            }
            val node = nodes[id] ?: continue
            draft.props?.let { if (it != node.props) node.props = it }
            draft.style?.let { (sheet) -> if (sheet !== node.sheet) node.sheet = sheet }
            draft.text?.let { if (it != node.text) node.text = it }
            draft.events?.let { if (it != node.events) node.events = it }
            if (draft.movesChildren) {
                val children = draft.children.mapNotNull(nodes::get)
                if (children != node.children) node.children = children
            }
            node.parent = draft.parent?.let(nodes::get)
        }
        for ((node, parent) in unfocused) node.dropFocus(parent)
        return nodes
    }

    /** What stands somewhere else now, for once the host has the number of this batch. */
    val moved get() = drafts.values.filter { it.isMoved }.mapNotNull { it.node }
}
