package tessera

import android.net.Uri
import android.os.Handler
import android.os.Looper
import android.view.View
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.runtime.snapshots.Snapshot
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.painter.Painter
import androidx.compose.ui.text.font.FontFamily

/** Draws one element. The modifier places it and has to go on whatever it draws. */
typealias TesseraRenderer = @Composable (element: TesseraElement, modifier: Modifier) -> Unit

/**
 * Holds one view of a script: gives it the batches the script writes, and sends back what someone does in it.
 *
 * `send` gets each message for the script, for its `native.receive`.
 */
class TesseraHost(private val send: (String) -> Unit) {
    var root: TesseraNode by mutableStateOf(TesseraNode(0, "#root", this))
        private set
    internal var themes: ThemeTables by mutableStateOf(ThemeTables.None)
        private set
    internal var nodes: Map<Int, TesseraNode> = mapOf(0 to root)
        private set
    var sequence = 0
        private set
    private val renderers = HashMap<String, TesseraRenderer>()
    private val boxless = HashSet<String>()
    private val reader = TesseraBatchReader()
    private var asked = listOf<TesseraNode>()

    /** Made when it is first asked something, so that a host also runs in tests without Android. */
    private val clock by lazy { Handler(Looper.getMainLooper()) }

    /** The app's own faces, such as for the font tokens of its design system. Null leaves a style to the system's font. */
    var font: ((TesseraTextStyle) -> FontFamily?)? = null

    /** The app's pictures for the names of symbols, which the script takes from Apple's. */
    var symbol: (@Composable (name: String) -> Painter?)? = null

    /** Gets the address of a link that was pressed. True if it dealt with it. The system opens the others. */
    var onLink: ((String) -> Boolean)? = null

    /** Opens an address outside of the app. Null leaves it to the [TesseraView] that draws this. */
    var openUrl: ((String) -> Unit)? = null

    /** Plays what someone feels as they press something. Null leaves it to the [TesseraView] that draws this. */
    var feedback: ((TesseraFeedback) -> Unit)? = null

    /** The view that draws this now. It goes with its activity, which a host may outlive. */
    internal var view: View? = null

    internal fun play(feedback: TesseraFeedback) {
        this.feedback?.let { return it(feedback) }
        view?.let(feedback::play)
    }

    internal fun leaveFor(address: String) {
        openUrl?.let { return it(address) }
        view?.context?.openAddress(address)
    }

    /** Reads a page again as someone pulls it down. Without it, pages cannot be pulled. */
    var onRefresh: (suspend () -> Unit)? = null

    /** Gets what someone picked in an `input` for files. */
    var onFiles: ((List<Uri>) -> Unit)? = null

    /** Whether an element only stands in for content that is still loading. A `screen` takes no title from it. */
    var isPlaceholder: (TesseraNode) -> Boolean = { false }

    /**
     * Draws every element named `tag` with `content`, also one of Tessera's own such as `box` or `button`. Call it before
     * the first batch.
     *
     * One that is not a box takes no part in the layout. Draw its `element.Passthrough()`, and its children stand among
     * its siblings, like `display: contents` on the web.
     */
    fun register(tag: String, isBox: Boolean = true, content: TesseraRenderer) {
        val name = if (":" in tag) tag else "ts:$tag"
        renderers[name] = content
        if (isBox) boxless -= name else boxless += name
    }

    internal fun renderer(tag: String) = renderers[tag]
    internal fun isBox(tag: String) = tag !in boxless

    /** Reads and applies one batch. One that cannot be applied throws and changes nothing. */
    fun apply(json: String) = apply(reader.read(json))

    /** Applies a batch that was read before, such as on the script's own thread. */
    fun apply(batch: TesseraBatch) {
        if (batch.sequence <= sequence) throw WireError("batch ${batch.sequence} came after $sequence")
        if (!batch.resets && batch.sequence != sequence + 1) return post(listOf("resync", sequence))
        val start = if (batch.resets) mapOf(0 to TesseraNode(0, "#root", this)) else nodes
        val staging = Staging(start, batch.resets)
        staging.apply(batch.operations)
        // One snapshot, so that no frame shows half of it.
        Snapshot.withMutableSnapshot {
            nodes = staging.commit(this)
            sequence = batch.sequence
            if (batch.resets) root = nodes.getValue(0)
            val changesThemes = batch.operations.any { it is Operation.Props && it.id == 0 && "\$themes" in it.changed }
            if (changesThemes || batch.resets) themes = ThemeTables(root.props["\$themes"])
            Pages.note(nodes.values)
        }
        // The script takes no event from before it moved something.
        for (node in staging.moved) if (nodes[node.id] === node) node.tellNearAgain()
        asked.forEach { if (nodes[it.id] !== it) it.refuse("removed") }
        asked = asked.filter { it.command != null }
        for (ask in staging.commands) nodes[ask.id]?.let { ask(ask.command, it) } ?: answer(ask.command, "removed")
    }

    /** Hands a command to the element's view, and says so where there is none that could do it. */
    private fun ask(command: Command, node: TesseraNode) {
        val reason = if (renderer(node.tag) != null) "unsupported" else node.refusal(command)
        if (reason != null) return answer(command, reason)
        node.refuse("replaced")
        node.command = command
        asked = asked + node
        // An element that comes on screen later must not take the focus for something long past.
        clock.postDelayed({ if (node.command == command) node.refuse("timedOut") }, command.patience)
    }

    /** Says why a command was not done. */
    internal fun answer(command: Command, reason: String) = post(listOf("reply", command.request, false, reason))

    /** Reports an event, unless the script does not listen to it or the node is not in the tree any more. */
    internal fun fire(node: TesseraNode, event: String, payload: Map<String, Any?>) {
        if (nodes[node.id] !== node || event !in node.events || node.flag("disabled")) return
        post(listOf("fire", node.id, event, payload, sequence))
    }

    internal fun post(message: List<Any?>) = send(json(message))
}
