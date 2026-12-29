package tessera

import androidx.compose.foundation.MutatePriority
import androidx.compose.foundation.gestures.Orientation
import androidx.compose.foundation.gestures.ScrollScope
import androidx.compose.foundation.gestures.ScrollableState
import androidx.compose.foundation.gestures.ScrollableDefaults
import androidx.compose.foundation.gestures.animateScrollBy
import androidx.compose.foundation.gestures.scrollBy
import androidx.compose.foundation.gestures.scrollable
import androidx.compose.foundation.overscroll
import androidx.compose.foundation.rememberOverscrollEffect
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.Stable
import androidx.compose.runtime.compositionLocalOf
import androidx.compose.runtime.derivedStateOf
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.listSaver
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.saveable.rememberSaveableStateHolder
import androidx.compose.runtime.setValue
import androidx.compose.runtime.snapshotFlow
import androidx.compose.runtime.snapshots.Snapshot
import androidx.compose.runtime.withFrameNanos
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clipToBounds
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.layout.IntrinsicMeasurable
import androidx.compose.ui.layout.IntrinsicMeasureScope
import androidx.compose.ui.layout.Layout
import androidx.compose.ui.layout.LayoutCoordinates
import androidx.compose.ui.layout.Measurable
import androidx.compose.ui.layout.MeasurePolicy
import androidx.compose.ui.layout.MeasureResult
import androidx.compose.ui.layout.MeasureScope
import androidx.compose.ui.layout.onGloballyPositioned
import androidx.compose.ui.layout.positionInWindow
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalLayoutDirection
import androidx.compose.ui.platform.LocalWindowInfo
import androidx.compose.ui.semantics.ScrollAxisRange
import androidx.compose.ui.semantics.horizontalScrollAxisRange
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.verticalScrollAxisRange
import androidx.compose.ui.unit.Constraints
import androidx.compose.ui.unit.LayoutDirection
import androidx.compose.ui.unit.constrainHeight
import androidx.compose.ui.unit.constrainWidth
import androidx.compose.ui.unit.dp
import kotlin.math.roundToInt
import kotlinx.coroutines.flow.drop
import kotlinx.coroutines.flow.filterNotNull
import kotlinx.coroutines.flow.first

/** The children of an element, arranged as its style says. `modifier` goes on the box itself. */
@Composable
internal fun Contents(element: TesseraElement, nodes: List<TesseraNode>, modifier: Modifier, place: ScrollPlace? = null) {
    val style = element.style
    val drawn = nodes.filter { !it.isBar }
    Passing(element.passedDown) {
        when {
            place != null || style.overflow !in setOf(Overflow.Visible, Overflow.Clip) ->
                Scrolling(element, drawn, modifier, place ?: rememberScrollPlace())
            else -> Arranged(style, style.arrangement, drawn, modifier)
        }
    }
}

/** Boxes in a box. */
@Composable
private fun Arranged(style: TesseraStyle, arrangement: Arrangement, nodes: List<TesseraNode>, modifier: Modifier, inner: Inner? = null) {
    val parent = nodes.firstOrNull()?.parent
    val isLong = arrangement.direction != Arrangement.Direction.Row && nodes.size > MANY &&
        (parent == null || remember(parent) { parent.mayBeLong() }) && nodes.none { it.mayBePinned }
    if (isLong) return LongContents(style, arrangement, nodes, modifier, inner)
    if (parent != null && "near" in parent.events) LaunchedEffect(parent, nodes.size) { parent.tellNear(nodes.indices) }
    val policy = remember(arrangement) { BoxPolicy(arrangement) }
    inner?.policy = policy
    Layout(
        {
            Nodes(nodes)
            val line = style.divider
            if (line != null && arrangement.direction == Arrangement.Direction.Column) {
                for (index in 1 until nodes.size) key(-index) { Line(style, line, DividerAbove(index)) }
            }
        },
        modifier.known(policy), policy,
    )
}

@Composable
private fun Line(style: TesseraStyle, line: TesseraLine, modifier: Modifier) = Layout(
    modifier.drawBehind {
        divide(style, line, size.height)
    },
) { _, constraints -> layout(constraints.minWidth, constraints.minHeight) {} }

private fun DrawScope.divide(style: TesseraStyle, line: TesseraLine, height: Float) {
    val (start, end) = style.dividerStart.dp.toPx() to style.dividerEnd.dp.toPx()
    val left = if (layoutDirection == LayoutDirection.Rtl) end else start
    drawRect(line.color.color, Offset(left, 0f), Size(maxOf(size.width - start - end, 0f), height))
}

/** Draws nodes inside of a Tessera layout, which places them by their styles. */
@Composable
internal fun Nodes(nodes: List<TesseraNode>) {
    for (node in nodes) key(node.id) { ElementView(node) }
}

/** An element that stands in a container of Compose, where it is as large as its style says, or as its content. */
@Composable
internal fun Alone(node: TesseraNode, modifier: Modifier = Modifier, isStretched: Boolean = false) {
    val policy = remember(isStretched) { BoxPolicy(Arrangement(align = if (isStretched) Side.Stretch else Side.Start), hugs = !isStretched) }
    Layout({ ElementView(node) }, modifier.known(policy), policy)
}

/** Draws nodes in a view of the app, one after another. */
@Composable
fun TesseraChildren(nodes: List<TesseraNode>, modifier: Modifier = Modifier) {
    for (node in nodes) key(node.id) { Alone(node, modifier) }
}

/** More children than this are made only once they are near the screen. */
internal const val MANY = 8

/** A field that scrolls out of a long list would lose the focus, so a list with one is not long. */
private fun TesseraNode.mayBeLong(): Boolean =
    Snapshot.withoutReadObservation { first { it.tag == "ts:input" || it.tag == "ts:tabs" || it.tag == "ts:stack" } == null }

// Long lists

/** What is known of a list that is not all there. */
@Stable
internal class LongList(nodes: List<TesseraNode>, private val place: ScrollPlace?) {
    var nodes by mutableStateOf(nodes)
    var shown by mutableStateOf(0 until minOf(nodes.size, FIRST))

    /** What the box that scrolls shows of it at once. */
    var window: Offer? = null
    private var frames: Frames? = null
    private var framed: List<TesseraNode>? = null

    /** How far its beginning is above the screen. */
    private var top = 0f

    // The nodes keep their heights, so that a list that is made anew is as high as it was.
    private var total = 0f
    private var count = 0

    init {
        for (node in nodes) node.shownHeight?.let { add(it) }
    }

    private fun add(height: Float) {
        total += height
        count++
    }

    fun height(node: TesseraNode) = node.shownHeight ?: if (count == 0) 100f else total / count

    fun note(node: TesseraNode, height: Float) {
        node.shownHeight?.let { total += height - it } ?: add(height)
        node.shownHeight = height
    }

    /** Rows above the screen may turn out higher than they were thought to be. What one looks at stays where it is. */
    fun settle(next: Frames, density: Float) {
        val (before, isSame) = frames to (framed === nodes)
        frames = next
        framed = nodes
        if (before == null || place == null || !isSame || top <= 0) return
        val at = before.frames.indexOfFirst { it != null && it.y + it.height > top }
        val moved = (next.frames.getOrNull(at)?.y ?: return) - before.frames[at]!!.y
        val pixels = (moved * density).roundToInt()
        if (pixels == 0) return
        top += moved
        place.shift(pixels)
    }

    /** Makes what is less than a screen away. */
    fun look(coordinates: LayoutCoordinates, density: Float, screen: Int) {
        val frames = frames?.frames ?: return
        if (!coordinates.isAttached || frames.size != nodes.size) return
        top = -coordinates.positionInWindow().y / density
        val height = screen / density
        val (low, high) = top - height to top + 2 * height
        var first = frames.binarySearchBy(low) { it?.let { frame -> frame.y + frame.height } ?: 0f }.let { if (it < 0) -it - 1 else it }
        // The cells of a row may be of different heights, so the row begins before the first that is near.
        while (first > 0 && first < frames.size && frames[first - 1]?.y == frames[first]?.y) first--
        var last = first
        while (last < frames.size && (frames[last]?.y ?: 0f) <= high) last++
        // A list above or below the screen keeps some, for the size of the others.
        val range = if (first >= last) first.coerceAtMost(frames.size - 1).coerceAtLeast(0).let { it..it } else first until last
        if (range == shown) return
        // A few more or less are not worth it while someone scrolls.
        if (range.first >= shown.first && range.last <= shown.last && shown.count() <= range.count() + SLACK) return
        shown = range
    }

    private fun Array<Frame?>.binarySearchBy(key: Float, value: (Frame?) -> Float): Int {
        var (low, high) = 0 to size - 1
        while (low <= high) {
            val middle = (low + high) / 2
            if (value(this[middle]) < key) low = middle + 1 else high = middle - 1
        }
        return -low - 1
    }

    private companion object {
        const val FIRST = 16
        const val SLACK = 12
    }
}

@Composable
private fun LongContents(
    style: TesseraStyle, arrangement: Arrangement, nodes: List<TesseraNode>, modifier: Modifier, inner: Inner?,
) {
    val inherited = LocalTesseraInherited.current
    // One that is hidden must not leave a gap.
    val standing = nodes.filter { node ->
        val mayHide = node.flag("hidden") || node.sheet?.properties?.contains("hidden") == true
        !mayHide || resolve(node, 0, inherited).style.isHidden != true
    }
    val place = LocalScrollPlace.current
    val list = remember(place) { LongList(standing, place) }
    val kept = rememberSaveableStateHolder()
    if (list.nodes != standing) {
        list.nodes = standing
        list.shown = list.shown.first.coerceIn(0, maxOf(standing.size - 1, 0))..minOf(maxOf(list.shown.last, 15), standing.size - 1)
    }
    val density = LocalDensity.current.density
    val screen = LocalWindowInfo.current.containerSize.height
    val policy = remember(arrangement, list) { LongPolicy(arrangement, list) }
    inner?.policy = policy
    val line = style.divider?.takeIf { arrangement.direction == Arrangement.Direction.Column }
    val shown = list.shown.first.coerceAtLeast(0)..minOf(list.shown.last, standing.size - 1)
    val parent = standing.firstOrNull()?.parent
    if (parent != null && "near" in parent.events) LaunchedEffect(shown, standing.size) { parent.tellNear(near(shown, standing.size)) }
    Layout(
        {
            for (index in shown) key(standing[index].id) {
                val hasLine = line != null && index > 0
                val inside = remember(arrangement, list, hasLine) {
                    CellPolicy(Arrangement(cellDirection(arrangement), arrangement.align, inset = if (hasLine) Edges(top = 1f) else Edges()), list)
                }
                val lined = if (!hasLine) Modifier else Modifier.drawBehind { divide(style, line, 1.dp.toPx()) }
                // A strip in it stays where it was, though the row is made anew each time it comes back.
                Layout({ kept.SaveableStateProvider(standing[index].id) { ElementView(standing[index]) } }, CellAt(index).then(lined), inside)
            }
        },
        modifier.onGloballyPositioned { list.look(it, density, screen) }, policy,
    )
}

private fun cellDirection(arrangement: Arrangement) =
    if (arrangement.direction == Arrangement.Direction.Grid) Arrangement.Direction.Grid else Arrangement.Direction.Column

/** In steps, or the rows of one screen would each send a message of their own. */
private fun near(shown: IntRange, count: Int): IntRange {
    val step = 12
    return maxOf(shown.first - step, 0) / step * step..minOf((shown.last + step) / step * step + step - 1, count - 1)
}

// Scrolling

/** Lets the box that scrolls tell its content what is shown of it. */
internal class Inner { var policy: BoxPolicy? = null }

/** The nearest box around that scrolls down. */
private val LocalScrollPlace = compositionLocalOf<ScrollPlace?> { null }

/** Where a box is scrolled to, in pixels. */
@Stable
class ScrollPlace internal constructor(x: Int, y: Int) {
    var x by mutableIntStateOf(x)
        private set
    var y by mutableIntStateOf(y)
        private set
    internal var mostX by mutableIntStateOf(0)
    internal var mostY by mutableIntStateOf(0)
    internal var roomX = 0
    internal var roomY = 0

    /** Whether it was measured, before which nothing is known of where its end is. */
    internal var isReady by mutableStateOf(false)
    internal val across = Way({ this.x }, { mostX }, { this.x = it })
    internal val down = Way({ this.y }, { mostY }, { this.y = it })

    internal fun note(content: Int, room: Int, isDown: Boolean) {
        val most = maxOf(content - room, 0)
        if (isDown) {
            mostY = most
            roomY = room
            if (y > most) y = most
        } else {
            mostX = most
            roomX = room
            if (x > most) x = most
        }
    }

    /** Moves with content that moved, so that nobody sees it. */
    internal fun shift(pixels: Int) = Snapshot.withoutReadObservation { y = maxOf(y + pixels, 0) }

    /** Moves as the script asks: to one of its ends, or on by about what is in view. */
    internal suspend fun move(target: Value, isAcross: Boolean) {
        snapshotFlow { isReady }.first { it }
        val (way, now, most) = if (isAcross) Triple(across, x, mostX) else Triple(down, y, mostY)
        val room = if (isAcross) roomX else roomY
        // As much as a browser moves on, which leaves a line or two in view.
        val page = room * 0.875f
        val wanted = when (target["to"]?.string) {
            "start" -> 0f
            "end" -> most.toFloat()
            else -> (now + if (target["page"]?.string == "up") -page else page).coerceIn(0f, most.toFloat())
        }
        way.animateScrollBy(wanted - now)
        // The rows of a long list may be higher than was known before one came to them.
        if (target["to"]?.string == "end") repeat(4) {
            withFrameNanos {}
            way.scrollBy((if (isAcross) mostX - x else mostY - y).toFloat())
        }
    }

    internal companion object {
        val Saver = listSaver<ScrollPlace, Int>({ listOf(it.x, it.y) }, { ScrollPlace(it[0], it[1]) })
    }
}

/** One way to scroll, for the gestures of Compose. */
internal class Way(private val now: () -> Int, private val most: () -> Int, private val move: (Int) -> Unit) : ScrollableState {
    /** The part of a pixel that is still to go. */
    private var rest = 0f
    private val state = ScrollableState { delta ->
        val wanted = now() + rest + delta
        val next = wanted.coerceIn(0f, most().toFloat())
        val whole = next.roundToInt()
        rest = next - whole
        move(whole)
        if (wanted == next) delta else delta - (wanted - next)
    }
    override val isScrollInProgress get() = state.isScrollInProgress
    override val canScrollForward by derivedStateOf { now() < most() }
    override val canScrollBackward by derivedStateOf { now() > 0 }
    override fun dispatchRawDelta(delta: Float) = state.dispatchRawDelta(delta)
    override suspend fun scroll(scrollPriority: MutatePriority, block: suspend ScrollScope.() -> Unit) = state.scroll(scrollPriority, block)
}

@Composable
internal fun rememberScrollPlace(): ScrollPlace = rememberSaveable(saver = ScrollPlace.Saver) { ScrollPlace(0, 0) }

/** A box that shows a window of its content. Its borders stay where they are while the content moves. */
@Composable
private fun Scrolling(element: TesseraElement, nodes: List<TesseraNode>, modifier: Modifier, place: ScrollPlace) {
    val style = element.style
    val node = element.node
    val isPage = style.overflow == Overflow.Visible || style.overflow == Overflow.Clip
    val isAcross = style.overflow == Overflow.ScrollX || style.overflow == Overflow.Scroll
    val isDown = isPage || style.overflow == Overflow.ScrollY || style.overflow == Overflow.Scroll
    val borders = style.arrangement.borders
    val arrangement = style.arrangement.let { it.copy(inset = it.inset - borders, borders = Edges()) }
    val inner = remember { Inner() }
    val policy = remember(isAcross, isDown, borders, place, inner) { ScrollPolicy(isAcross, isDown, borders, place, inner) }
    val command = node.command
    LaunchedEffect(command) {
        if (command?.name != "scrollTo") return@LaunchedEffect
        try {
            place.move(command.arguments, isAcross && !isDown)
        } finally {
            // Only then, since the answer ends this effect. Someone who touches the page meanwhile stops it, which is fine.
            if (node.command == command) node.finish()
        }
    }
    if ("reachStart" in node.events || "reachEnd" in node.events) {
        LaunchedEffect(node, place) {
            snapshotFlow { if (place.isReady) place.y <= 0 else null }.filterNotNull().drop(1).collect { if (it) node.emit("reachStart") }
        }
        LaunchedEffect(node, place) {
            // Only on the way there, and not where the page begins at its end.
            snapshotFlow { if (place.isReady) place.y >= place.mostY - 1 else null }.filterNotNull().drop(1).collect { if (it) node.emit("reachEnd") }
        }
    }
    var gestures: Modifier = Modifier
    // A strip runs on to the edge of the screen, unless one sees where it ends.
    if (isDown || style.isBox) gestures = gestures.clipToBounds()
    if (isDown) {
        val effect = rememberOverscrollEffect()
        gestures = gestures.overscroll(effect)
            .scrollable(place.down, Orientation.Vertical, effect, enabled = place.mostY > 0, reverseDirection = true)
            .semantics { verticalScrollAxisRange = ScrollAxisRange({ place.y.toFloat() }, { place.mostY.toFloat() }) }
    }
    if (isAcross) {
        val isReversed = ScrollableDefaults.reverseDirection(LocalLayoutDirection.current, Orientation.Horizontal, reverseScrolling = false)
        gestures = gestures.scrollable(place.across, Orientation.Horizontal, enabled = place.mostX > 0, reverseDirection = isReversed)
            .semantics { horizontalScrollAxisRange = ScrollAxisRange({ place.x.toFloat() }, { place.mostX.toFloat() }) }
    }
    CompositionLocalProvider(LocalScrollPlace provides if (isDown) place else LocalScrollPlace.current) {
        Layout({ Arranged(style, arrangement, nodes, Modifier, inner) }, modifier.then(gestures).known(policy), policy)
    }
}

private class ScrollPolicy(
    private val isAcross: Boolean, private val isDown: Boolean, private val borders: Edges, private val place: ScrollPlace,
    private val inner: Inner,
) : MeasurePolicy, Known {
    private fun IntrinsicMeasureScope.pixels(points: Float) = (points * density).roundToInt()

    override fun IntrinsicMeasureScope.maxIntrinsicWidth(measurables: List<IntrinsicMeasurable>, height: Int) = Pass.run {
        val room = if (isDown || height == Constraints.Infinity) Constraints.Infinity else maxOf(height - pixels(borders.down), 0)
        measurables[0].maxIntrinsicWidth(room) + pixels(borders.across)
    }

    override fun IntrinsicMeasureScope.minIntrinsicWidth(measurables: List<IntrinsicMeasurable>, height: Int) = Pass.run {
        (if (isAcross) 0 else measurables[0].minIntrinsicWidth(Constraints.Infinity)) + pixels(borders.across)
    }

    override fun IntrinsicMeasureScope.minIntrinsicHeight(measurables: List<IntrinsicMeasurable>, width: Int) = Pass.run {
        val room = maxOf(width - pixels(borders.across), 0)
        inner.policy?.strip = if (isAcross) room / density else null
        measurables[0].minIntrinsicHeight(room) + pixels(borders.down)
    }

    override fun IntrinsicMeasureScope.maxIntrinsicHeight(measurables: List<IntrinsicMeasurable>, width: Int) =
        minIntrinsicHeight(measurables, width)

    override fun MeasureScope.measure(measurables: List<Measurable>, constraints: Constraints): MeasureResult = Pass.run {
        val (left, top) = pixels(borders.start) to pixels(borders.top)
        val (edgeX, edgeY) = pixels(borders.across) to pixels(borders.down)
        val width = if (constraints.hasBoundedWidth) constraints.maxWidth
        else measurables[0].maxIntrinsicWidth(Constraints.Infinity) + edgeX
        val roomX = maxOf(width - edgeX, 0)
        val height = if (constraints.hasFixedHeight) constraints.maxHeight else {
            inner.policy?.strip = if (isAcross) roomX / density else null
            constraints.constrainHeight(measurables[0].minIntrinsicHeight(roomX) + edgeY)
        }
        val roomY = maxOf(height - edgeY, 0)
        val content = measurables[0].measure(
            Constraints(
                roomX, if (isAcross) Constraints.Infinity else roomX, roomY, if (isDown) Constraints.Infinity else roomY,
            ),
        )
        Snapshot.withoutReadObservation {
            if (isAcross) place.note(content.width, roomX, isDown = false)
            if (isDown) place.note(content.height, roomY, isDown = true)
            place.isReady = true
        }
        // Read only here, so that a scroll moves the content and measures nothing.
        layout(width, height) { content.placeRelativeWithLayer(left - place.x, top - place.y) }
    }

    override fun baseline(width: Float, height: Float): Float? =
        inner.policy?.baseline(width - borders.across, height - borders.down)?.plus(borders.top)
}
