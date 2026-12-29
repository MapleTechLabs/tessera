package tessera

import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.Immutable
import androidx.compose.runtime.compositionLocalOf
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color

/** What an element takes over from the ones around it, and from the device. */
@Immutable
data class TesseraInherited(
    /** The type of the words around it, which its own style changes only in part. */
    val text: TesseraTextStyle = TesseraTextStyle(),
    val isDark: Boolean = false,
    /** Whether there is the room of a tablet. */
    val isRegular: Boolean = false,
    /** Whether someone asked for less motion. */
    val isStill: Boolean = false,
    /** Whether touches go through what is drawn here, unless its own style says otherwise. */
    val ignoresTouches: Boolean = false,
    /** Changes to the styles of everything drawn here, the outermost first. */
    val restyles: List<TesseraRestyle> = emptyList(),
    /** The themes set around it, outermost first. */
    internal val themes: List<String> = emptyList(),
    /** The states of the groups around it, by name. The nearest one also goes by `*`. */
    internal val groups: Map<String, Int> = emptyMap(),
)

/**
 * A change to the style of every element in a part of the view, such as to draw it as blanks while it loads. Two with the
 * same name count as the same change, so name one by all that it depends on.
 */
class TesseraRestyle(val name: String, internal val change: (TesseraNode, TesseraStyle) -> Unit) {
    override fun equals(other: Any?) = other is TesseraRestyle && other.name == name
    override fun hashCode() = name.hashCode()
}

/** What the elements around this place pass down. Set it to change what is drawn inside a view. */
val LocalTesseraInherited = compositionLocalOf { TesseraInherited() }

/**
 * One element as it is drawn: its node, its resolved style and what it inherits.
 *
 * This is what a view registered with [TesseraHost.register] gets, and all that Tessera's own elements use.
 */
@Immutable
class TesseraElement internal constructor(
    val node: TesseraNode,
    /** The style with its tokens looked up and its conditions decided. */
    val style: TesseraStyle,
    val inherited: TesseraInherited,
    val theme: TesseraTheme,
    val isDark: Boolean,
    /** What is happening to it now, as its style sees it: a sum of [States]. */
    val states: Int,
) {
    val id get() = node.id
    val isDisabled get() = node.flag("disabled")
    val isSelected get() = node.flag("selected")

    fun string(key: String) = node.string(key)
    fun flag(key: String) = node.flag(key)
    fun number(key: String) = node.number(key)
    fun emit(event: String, payload: Map<String, Any?> = emptyMap()) = node.emit(event, payload)

    /** The tokens of the themes in force here. */
    fun color(name: String): Color? = theme.color(name, isDark)?.color
    fun space(name: String): Float? = theme.space(name)
    fun radius(name: String): Float? = theme.radius(name)

    /** Has someone feel something, for a view of your own. It goes through the host's `feedback`, as Tessera's do. */
    fun play(feedback: TesseraFeedback) = node.host?.play(feedback)

    /** The type its own words are set in. */
    val textStyle: TesseraTextStyle get() = style.text.over(inherited.text)

    /** Whether touches go through it: `pointerEvents`, its own or that of the elements around it. */
    val ignoresTouches: Boolean get() = style.ignoresTouches ?: inherited.ignoresTouches

    /** This element with another style. */
    fun with(style: TesseraStyle) = TesseraElement(node, style, inherited, theme, isDark, states)

    /** This element with a change to what everything inside of it inherits. */
    fun passingDown(change: (TesseraInherited) -> TesseraInherited) =
        TesseraElement(node, style, change(inherited), theme, isDark, states)

    /** What its children inherit. */
    val passedDown: TesseraInherited
        get() {
            var text = textStyle
            // A web button centres its words, whatever is around it. A link does not.
            if (node.tag == "ts:pressable" && style.text.alignment == null && string("href").isEmpty()) {
                text = text.copy(alignment = Side.Center)
            }
            var groups = inherited.groups
            val group = node.props["group"]
            val name = group?.string ?: if (group?.boolean == true) StyleSheet.NEAREST else null
            if (name != null) {
                val shown = states and if (isDisabled) States.SELECTED
                else States.HOVER or States.PRESS or States.FOCUS_WITHIN or States.SELECTED
                groups = groups + mapOf(StyleSheet.NEAREST to shown, name to shown)
            }
            return inherited.copy(
                text = text, isDark = isDark, ignoresTouches = ignoresTouches, themes = theme.chain, groups = groups,
            )
        }

    /**
     * Draws the element as Tessera draws a box: its own children, or `nodes`, laid out and painted by its style.
     */
    @Composable
    fun Box(modifier: Modifier = Modifier, nodes: List<TesseraNode> = node.children) {
        Contents(this, nodes, modifier.paint(this))
    }

    /** Its children, without those in a slot. They may stand in any container, each as large as its style says. */
    @Composable
    fun Children(modifier: Modifier = Modifier) = Held(node.content, modifier)

    /** The children in the slot `name`. */
    @Composable
    fun Slot(name: String, modifier: Modifier = Modifier) = Held(node.slot(name), modifier)

    fun hasSlot(name: String) = node.slot(name).any { it.tag != "#text" || it.text.isNotEmpty() }

    /** Its children as if they stood in its place, for an element registered as no box. */
    @Composable
    fun Passthrough() = Passing(passedDown) { Nodes(node.children) }

    @Composable
    private fun Held(nodes: List<TesseraNode>, modifier: Modifier) =
        Passing(passedDown) { for (node in nodes) androidx.compose.runtime.key(node.id) { Alone(node, modifier) } }
}

/** Hands on what is inherited. Also where nothing changes: what is inside would lose its state if this came and went. */
@Composable
internal fun Passing(inherited: TesseraInherited, content: @Composable () -> Unit) =
    CompositionLocalProvider(LocalTesseraInherited provides inherited, content = content)

/** Resolves an element where a view stands. `states` are those only the view knows of: hover, press and its own focus. */
@Composable
fun resolve(node: TesseraNode, states: Int = 0): TesseraElement = resolve(node, states, LocalTesseraInherited.current)

/** The same for a node that stands somewhere else than this view, inside of what `inherited` comes from. */
internal fun resolve(node: TesseraNode, states: Int, inherited: TesseraInherited): TesseraElement {
    var theme = TesseraTheme(node.host?.themes ?: ThemeTables.None, inherited.themes)
    node.props["theme"]?.string?.let { theme = theme.scoped(it) }
    val sheet = node.sheet
    val asked = sheet?.states ?: 0
    var all = states
    if (node.flag("selected")) all = all or States.SELECTED
    if (node.flag("disabled")) all = all or States.DISABLED
    if (node.tag == "ts:input" && node.host?.renderer(node.tag) == null && asked and States.FOCUS != 0 && node.holdsFocus) all = all or States.FOCUS
    // Asked only where it matters, or every element around a field would be drawn again with it.
    if ((node.props["group"] != null || asked and States.FOCUS_WITHIN != 0) && node.holdsFocus) all = all or States.FOCUS_WITHIN
    // A theme may be for one scheme only, such as a picture of the dark one in some settings.
    val isDark = theme.isDark ?: inherited.isDark
    val style = sheet?.resolve(StyleContext(theme, isDark, inherited.isRegular, inherited.isStill, all, inherited.groups))
        ?: TesseraStyle()
    style.read(node)
    for (restyle in inherited.restyles) restyle.change(node, style)
    return TesseraElement(node, style, inherited, theme, isDark, all)
}

/** What the props of Tessera's own elements say of their style. */
private fun TesseraStyle.read(node: TesseraNode) {
    when (node.tag) {
        "ts:box" -> {
            if (isHidden == null && node.flag("hidden")) isHidden = true
            if (node.flag("grow")) placement = placement.copy(grow = 1f, shrink = 1f, growsFromZero = true)
            if (node.string("axis") == "horizontal" && arrangement.direction != Arrangement.Direction.Grid) {
                arrangement = arrangement.copy(direction = Arrangement.Direction.Row)
                hasLayout = true
            }
            node.props["align"]?.string?.let(Side::of)?.let { arrangement = arrangement.copy(align = it) }
            when (node.string("scroll")) {
                "vertical" -> overflow = Overflow.ScrollY
                "horizontal" -> overflow = Overflow.ScrollX
                else -> return
            }
            placement = placement.copy(collapses = true)
        }
        "ts:text" -> {
            if (node.flag("strong")) text = text.copy(weight = 700)
            if (node.flag("italic")) text = text.copy(isItalic = true)
            if (node.flag("strike")) text = text.copy(isStruck = true)
            if (node.flag("mono")) text = text.copy(font = "mono")
            if (node.flag("truncate")) {
                lineLimit = 1
                placement = placement.copy(collapses = true)
            }
        }
        "ts:input" -> if (node.flag("mono")) text = text.copy(font = "mono")
    }
}

val TesseraColor.color: Color get() = Color(r.coerceIn(0f, 1f), g.coerceIn(0f, 1f), b.coerceIn(0f, 1f), a.coerceIn(0f, 1f))
