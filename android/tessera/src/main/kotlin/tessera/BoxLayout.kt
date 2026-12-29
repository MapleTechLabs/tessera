package tessera

import androidx.compose.ui.Modifier
import androidx.compose.ui.layout.IntrinsicMeasurable
import androidx.compose.ui.layout.IntrinsicMeasureScope
import androidx.compose.ui.layout.Measurable
import androidx.compose.ui.layout.MeasurePolicy
import androidx.compose.ui.layout.MeasureResult
import androidx.compose.ui.layout.MeasureScope
import androidx.compose.ui.layout.ParentDataModifier
import androidx.compose.ui.unit.Constraints
import androidx.compose.ui.unit.constrainHeight
import androidx.compose.ui.unit.constrainWidth
import androidx.compose.ui.unit.Density
import kotlin.math.abs
import kotlin.math.ceil
import kotlin.math.roundToInt

/** What a view of Tessera's knows of itself that Compose has no way to say. All of it is in points. */
internal interface Known {
    /** Where its first line of text stands at a size. Null where it has none. */
    fun baseline(width: Float, height: Float): Float?

    /** The size it answered last, before that became whole pixels. Those would add up from box to box. */
    val exact: Float? get() = null
}

/** What a view tells the box around it. Each modifier adds its part. */
internal data class ElementData(
    /** What the style says, and what the view itself says instead. */
    val placement: Placement = Placement(), val own: Placement? = null, val divider: Int? = null, val cell: Int? = null,
    val known: Known? = null,
) {
    companion object { val None = ElementData() }
}

private data class Placed(val placement: Placement) : ParentDataModifier {
    override fun Density.modifyParentData(parentData: Any?) = data(parentData).copy(placement = placement)
}

private data class OwnPlaced(val placement: Placement) : ParentDataModifier {
    override fun Density.modifyParentData(parentData: Any?) = data(parentData).copy(own = placement)
}

private data class KnownBy(val known: Known) : ParentDataModifier {
    override fun Density.modifyParentData(parentData: Any?) = data(parentData).copy(known = known)
}

internal data class DividerAbove(val index: Int) : ParentDataModifier {
    override fun Density.modifyParentData(parentData: Any?) = data(parentData).copy(divider = index)
}

internal data class CellAt(val index: Int) : ParentDataModifier {
    override fun Density.modifyParentData(parentData: Any?) = data(parentData).copy(cell = index)
}

private fun data(parentData: Any?) = parentData as? ElementData ?: ElementData.None

/** Tells the Tessera element around this view how to size and place it, in place of its element's style. */
fun Modifier.tesseraPlacement(placement: Placement): Modifier = then(OwnPlaced(placement))

internal fun Modifier.stylePlacement(placement: Placement): Modifier = then(Placed(placement))
internal fun Modifier.known(known: Known): Modifier = then(KnownBy(known))

/**
 * One pass of the layout, from the outermost box that is measured. Within one nothing changes, so what a box found out
 * about itself holds until the next. Boxes ask theirs for their size several times over, on every level of the page.
 */
internal object Pass {
    var number = 0
        private set
    private var depth = 0

    inline fun <T> run(block: () -> T): T {
        begin()
        try {
            return block()
        } finally {
            end()
        }
    }

    fun begin() { if (depth++ == 0) number++ }
    fun end() { depth-- }
}

/** A view as the layout sees it. */
private class Measured(private val view: IntrinsicMeasurable, private val density: Float) : Piece {
    private val data = view.parentData as? ElementData ?: ElementData.None
    override val placement get() = data.own ?: data.placement
    override val divider get() = data.divider

    private fun points(pixels: Int): Float {
        if (pixels >= Constraints.Infinity) return Float.POSITIVE_INFINITY
        // Unless something between the two, such as a padding, made another size of it.
        return data.known?.exact?.takeIf { abs(it * density - pixels) <= 1 } ?: (pixels / density)
    }

    private fun pixels(points: Float) = (points * density).roundToInt().coerceIn(0, LONGEST)

    /** A lazy list, and all that is built like one, cannot say how large it is. Its style has to. */
    private inline fun asked(size: () -> Int): Float = points(
        try {
            size()
        } catch (error: IllegalStateException) {
            if ("intrinsic measurements" !in error.message.orEmpty()) throw error
            0
        },
    )

    override fun widest(height: Float?) = asked { view.maxIntrinsicWidth(height?.let(::pixels) ?: Constraints.Infinity) }
    override fun narrowest() = asked { view.minIntrinsicWidth(Constraints.Infinity) }
    override fun heightAt(width: Float) = asked { view.minIntrinsicHeight(pixels(width)) }
    override fun baseline(width: Float, height: Float): Float {
        val known = data.known ?: return height
        known.baseline(width, height)?.let { return it }
        // One whose size is fixed was not asked for it yet, and so has not looked at its words.
        heightAt(width)
        return known.baseline(width, height) ?: height
    }
}

/** A child of a long list that is not made yet, or not any more. */
private class Missing(private val height: Float) : Piece {
    override val placement = Placement()
    override fun widest(height: Float?) = 0f
    override fun narrowest() = 0f
    override fun heightAt(width: Float) = height
    override fun baseline(width: Float, height: Float) = height
}

/**
 * Lays out the children of a box. It takes the width it is offered, and the height it is given. Offered none it is as big
 * as its content.
 *
 * Constraints that have a least size and no greatest one are the window of a box that scrolls: see [ScrollPolicy].
 */
internal open class BoxPolicy(
    private val arrangement: Arrangement,
    /** Whether it is no wider than its content where it is offered more. */
    private val hugs: Boolean = false,
) : MeasurePolicy, Known {
    private var pass = -1
    private val flexes = HashMap<Offer?, Flex>()
    private var pieces = emptyList<Piece>()

    override var exact: Float? = null

    /** The width that is shown of a strip, which its height may depend on. */
    var strip: Float? = null

    /** What percentages are of, where that is not the box itself: see [CellPolicy]. */
    protected open val shown: Offer? get() = null
    protected open val fills get() = true

    protected open fun pieces(views: List<IntrinsicMeasurable>, density: Float): List<Piece> = views.map { Measured(it, density) }

    protected fun flex(views: List<IntrinsicMeasurable>, density: Float, window: Offer? = shown): Flex {
        if (pass != Pass.number) {
            pass = Pass.number
            flexes.clear()
            pieces = pieces(views, density)
        }
        return flexes.getOrPut(window) { Flex(arrangement, pieces, window, fills, precision = 1.01f / density) }
    }

    override fun IntrinsicMeasureScope.maxIntrinsicWidth(measurables: List<IntrinsicMeasurable>, height: Int) = Pass.run {
        up(flex(measurables, density).frames(Offer(null, points(height))).width.also { exact = it })
    }

    override fun IntrinsicMeasureScope.minIntrinsicWidth(measurables: List<IntrinsicMeasurable>, height: Int) = Pass.run {
        up(flex(measurables, density).narrowest().also { exact = it })
    }

    override fun IntrinsicMeasureScope.minIntrinsicHeight(measurables: List<IntrinsicMeasurable>, width: Int) = Pass.run {
        val strip = strip
        val frames = if (strip != null) flex(measurables, density, Offer(strip, null)).frames(Offer(null, null))
        else flex(measurables, density).frames(Offer(points(width), null))
        exact = frames.height
        (frames.height * density).roundToInt()
    }

    override fun IntrinsicMeasureScope.maxIntrinsicHeight(measurables: List<IntrinsicMeasurable>, width: Int) =
        minIntrinsicHeight(measurables, width)

    private fun Density.points(pixels: Int) = if (pixels == Constraints.Infinity) null else pixels / density
    private fun Density.up(points: Float) = ceil(points * density - 0.01f).toInt()

    override fun MeasureScope.measure(measurables: List<Measurable>, constraints: Constraints) = measureBox(measurables, constraints)

    protected fun MeasureScope.measureBox(measurables: List<Measurable>, constraints: Constraints): MeasureResult = Pass.run {
        val window = Offer(
            (constraints.minWidth / density).takeIf { !constraints.hasBoundedWidth && it > 0 },
            (constraints.minHeight / density).takeIf { !constraints.hasBoundedHeight && it > 0 },
        ).takeIf { it.width != null || it.height != null } ?: shown
        val flex = flex(measurables, density, window)
        val room = points(constraints.maxWidth)
        var frames = flex.frames(Offer(room, if (constraints.hasFixedHeight) points(constraints.maxHeight) else null))
        val height = constraints.constrainHeight((frames.height * density).roundToInt())
        if (constraints.hasBoundedHeight && (frames.height * density).roundToInt() != height) {
            frames = flex.frames(Offer(room, height / density))
        }
        val width = when {
            room == null -> constraints.constrainWidth(up(frames.width))
            // Laid out in all of the room, so that a share of it is one, and then as wide as that made it.
            hugs -> constraints.constrainWidth(up(measurables.indices.maxOfOrNull { index ->
                val margin = (measurables[index].parentData as? ElementData)?.placement?.margin?.end ?: 0f
                frames.frames[index]?.let { it.x + it.width + margin } ?: 0f
            } ?: 0f))
            else -> constraints.maxWidth
        }
        place(measurables, frames, width, height)
    }

    protected open fun MeasureScope.place(views: List<Measurable>, frames: Frames, width: Int, height: Int): MeasureResult {
        val placed = views.mapIndexed { index, view -> frames.frames[index]?.let { view.measure(it.constraints(density)) } }
        return layout(width, height) {
            placed.forEachIndexed { index, view ->
                val frame = frames.frames[index] ?: return@forEachIndexed
                view?.placeRelative((frame.x * density).roundToInt(), (frame.y * density).roundToInt())
            }
        }
    }

    override fun baseline(width: Float, height: Float): Float? =
        if (pass != Pass.number) null else (flexes[shown] ?: flexes.values.firstOrNull())?.baseline(width, height)
}

/** Edge to edge with its neighbours: both sides are rounded, and not the size. */
private fun Frame.constraints(density: Float) = Constraints.fixed(
    (((x + width) * density).roundToInt() - (x * density).roundToInt()).coerceIn(0, LONGEST),
    (((y + height) * density).roundToInt() - (y * density).roundToInt()).coerceIn(0, LONGEST),
)

/** The most that fits in the constraints of Compose next to a width of some thousand. */
internal const val LONGEST = 262_000

/** Holds one child of a long list. Its percentages are of what the list's window shows, as in a short list. */
internal class CellPolicy(private val arrangement: Arrangement, private val list: LongList) : BoxPolicy(arrangement) {
    override val shown get() = list.window?.let { it.copy(height = it.height?.plus(arrangement.inset.down)) }
    override val fills get() = false
}

/** A list of which only the children near the screen are made. The others have the height they had, or a likely one. */
internal class LongPolicy(private val arrangement: Arrangement, private val list: LongList) : BoxPolicy(arrangement) {
    override fun pieces(views: List<IntrinsicMeasurable>, density: Float): List<Piece> {
        val made = views.associateBy { (it.parentData as? ElementData)?.cell }
        return list.nodes.mapIndexed { index, node ->
            made[index]?.let { Measured(it, density) } ?: Missing(list.height(node))
        }
    }

    override fun MeasureScope.measure(measurables: List<Measurable>, constraints: Constraints): MeasureResult {
        val height = constraints.minHeight / density - arrangement.inset.down
        list.window = if (constraints.hasBoundedHeight || height <= 0) null else Offer(null, height)
        return measureBox(measurables, constraints)
    }

    override fun MeasureScope.place(views: List<Measurable>, frames: Frames, width: Int, height: Int): MeasureResult {
        val placed = views.mapNotNull { view ->
            val index = (view.parentData as? ElementData)?.cell ?: return@mapNotNull null
            val frame = frames.frames.getOrNull(index) ?: return@mapNotNull null
            list.nodes.getOrNull(index)?.let { list.note(it, frame.height) }
            frame to view.measure(frame.constraints(density))
        }
        list.settle(frames, density)
        return layout(width, height) {
            for ((frame, view) in placed) view.placeRelative((frame.x * density).roundToInt(), (frame.y * density).roundToInt())
        }
    }
}
