package tessera

import kotlin.math.abs
import kotlin.math.ceil

/** One of the things to lay out. All sizes are in points. */
internal interface Piece {
    val placement: Placement

    /** For the line above child `divider`, which is no child itself. */
    val divider: Int? get() = null

    /** How wide it is with nothing around it, at a height if it has one. */
    fun widest(height: Float?): Float

    /** The narrowest it can be: the web's `min-content`. */
    fun narrowest(): Float
    fun heightAt(width: Float): Float

    /** How far its first line of text is down at a size. It is the bottom of what has no text. */
    fun baseline(width: Float, height: Float): Float
}

internal data class Offer(val width: Float?, val height: Float?)

internal class Frame(val x: Float, val y: Float, val width: Float, val height: Float)

internal class Frames(val width: Float, val height: Float, val frames: Array<Frame?>)

/**
 * Lays things out by the web's flex and grid rules, so a page written once reads the same everywhere. It is
 * `Sources/Tessera/BoxLayout.swift` in Kotlin, and both are held to `Tests/TesseraTests/Fixtures/layouts.json`.
 *
 * `window` is the room a scrolling box shows at once, along the axes it scrolls: percentages are of it, and the content
 * fills at least that much where it `fills`.
 */
internal class Flex(
    private val arrangement: Arrangement, private val pieces: List<Piece>, private val window: Offer? = null,
    private val fills: Boolean = true,
    /** Two heights that are no further apart than this are the same: about a pixel. */
    private val precision: Float = 0.01f,
) {
    private val known = HashMap<Offer, Frames>()

    private class Item(val index: Int, val piece: Piece, var place: Placement) {
        var x = 0f
        var y = 0f
        var width = 0f
        var height = 0f

        /** Whether the height came from the style and must not be stretched. */
        var hasHeight = false

        /** The height before its own limits, which is what it shrinks and grows from. */
        var fullHeight = 0f

        val marginX get() = place.margin.across
        val marginY get() = place.margin.down
        val outerWidth get() = width + marginX
        val outerHeight get() = height + marginY
    }

    /** Offered no width or height, it is as big as its content. */
    fun frames(offer: Offer): Frames = known.getOrPut(offer) { natural(offer) ?: arrange(offer) }

    fun narrowest(): Float = narrowest(items().filter { it.place.pin == null }) + arrangement.inset.across

    fun baseline(width: Float, height: Float): Float? {
        val first = pieces.indices.firstOrNull { pieces[it].divider == null && pieces[it].placement.pin == null } ?: return null
        val frame = frames(Offer(width, height)).frames[first] ?: return null
        return frame.y + pieces[first].baseline(frame.width, frame.height)
    }

    /** What is known for the height the content takes by itself, if that is the height it is offered. */
    private fun natural(offer: Offer): Frames? {
        if (arrangement.direction == Arrangement.Direction.Row || offer.height == null) return null
        val found = known[Offer(offer.width, null)]?.takeIf { abs(it.height - offer.height) < precision } ?: return null
        return found.takeIf {
            pieces.none { piece ->
                val place = piece.placement
                place.growsFromZero || listOf(place.height, place.minHeight, place.maxHeight).any { it is Length.Fraction }
            }
        }
    }

    private fun items(): List<Item> {
        val hasDividers = pieces.any { it.divider != null }
        var flowing = 0
        return pieces.mapIndexedNotNull { index, piece ->
            if (piece.divider != null) return@mapIndexedNotNull null
            val item = Item(index, piece, piece.placement)
            if (item.place.pin == null) {
                // The web draws the line as a border of the child below it.
                if (hasDividers && flowing > 0) item.place = item.place.let { it.copy(margin = it.margin.copy(top = it.margin.top + 1)) }
                flowing++
            }
            item
        }
    }

    private fun arrange(offer: Offer): Frames {
        val inset = arrangement.inset
        var inner = Offer(offer.width?.let { maxOf(it - inset.across, 0f) }, offer.height?.let { maxOf(it - inset.down, 0f) })
        val room = window?.let { shown ->
            Offer(shown.width?.let { maxOf(it - inset.across, 0f) }, shown.height?.let { maxOf(it - inset.down, 0f) })
        }
        val all = items()
        val pinned = all.filter { it.place.pin != null }
        var flowing = all.filter { it.place.pin == null }
        var content = content(flowing, inner, room)
        if (room != null && fills) {
            // A page shorter than its window still has the window's room to share out.
            val asked = inner
            if (inner.width == null && room.width != null && content.first < room.width) inner = inner.copy(width = room.width)
            if (inner.height == null && room.height != null && content.second < room.height) inner = inner.copy(height = room.height)
            if (inner != asked) {
                flowing = items().filter { it.place.pin == null }
                content = content(flowing, inner, room)
            }
        }
        val width = offer.width ?: (maxOf(content.first, inner.width ?: 0f) + inset.across)
        val height = offer.height ?: (maxOf(content.second, inner.height ?: 0f) + inset.down)
        val frames = arrayOfNulls<Frame>(pieces.size)
        for (item in flowing) frames[item.index] = Frame(inset.start + item.x, inset.top + item.y, item.width, item.height)
        // Lines are all alike, and what is hidden or pinned has none, so each goes above the next child that flows.
        pieces.forEachIndexed { index, piece ->
            val below = piece.divider?.let(flowing::getOrNull) ?: return@forEachIndexed
            frames[index] = Frame(inset.start + below.x, inset.top + below.y - 1, below.width, 1f)
        }
        // What is pinned stands inside of the borders, over the padding.
        val borders = arrangement.borders
        for (item in pinned) {
            frames[item.index] = pinned(item, maxOf(width - borders.across, 0f), maxOf(height - borders.down, 0f))
        }
        return Frames(width, height, frames)
    }

    private fun content(items: List<Item>, inner: Offer, room: Offer?): Pair<Float, Float> = when (arrangement.direction) {
        Arrangement.Direction.Row -> row(items, inner, room)
        Arrangement.Direction.Column -> column(items, inner, room)
        Arrangement.Direction.Grid -> grid(items, inner)
    }

    private fun narrowest(items: List<Item>): Float {
        val columns = arrangement.columns
        if (arrangement.direction == Arrangement.Direction.Grid) return when (columns) {
            is Arrangement.Columns.AtLeast -> if (items.isEmpty() && columns.collapses) 0f else columns.least
            // Such columns may shrink to nothing.
            is Arrangement.Columns.Count -> arrangement.columnGap * (columns.count - 1)
        }
        val widths = items.map { item ->
            val own = (item.place.width as? Length.Points)?.points ?: least(item.piece)
            clampWidth(own, item.place, null) + item.marginX
        }
        if (arrangement.direction != Arrangement.Direction.Row || arrangement.wraps) return widths.maxOrNull() ?: 0f
        return widths.sum() + arrangement.columnGap * maxOf(items.size - 1, 0)
    }

    /** The width of the widest item, where each may be as wide as it likes. */
    private fun widest(items: List<Item>, whole: Float?): Float = items.maxOfOrNull { item ->
        clampWidth(item.place.width?.within(whole) ?: natural(item.piece, null), item.place, whole) + item.marginX
    } ?: 0f

    // Rows

    private class Line(val items: List<Item>, var height: Float)

    private fun row(items: List<Item>, inner: Offer, room: Offer?): Pair<Float, Float> {
        val whole = room?.width ?: inner.width
        for (item in items) {
            val place = item.place
            val height = place.height?.within(inner.height)
            val shaped = place.aspectRatio?.let { ratio -> height?.let { it * ratio } }
            // A picture is as wide as the height it will be stretched to makes it.
            val stretches = !arrangement.wraps && (place.alignSelf ?: arrangement.align) == Side.Stretch
            item.width = place.width?.within(whole) ?: shaped
                ?: natural(item.piece, height ?: if (stretches) inner.height else null)
        }
        val lines = ArrayList<Line>()
        var start = 0
        while (start < items.size) {
            val line = items.subList(start, lineEnd(items, start, inner.width, whole))
            val taken = arrangement.columnGap * (line.size - 1) + sum(line) { it.marginX }
            val widths = flex(
                line.map { item ->
                    Flexible(
                        base = if (item.place.growsFromZero && inner.width != null) 0f else item.width,
                        grow = item.place.grow, shrink = item.place.shrink,
                        // Asked only when a line is too long, since asking measures.
                        least = { leastWidth(item, whole) },
                        floor = maxOf(item.place.minWidth?.within(whole) ?: 0f, item.place.edgeWidth),
                        most = item.place.maxWidth?.within(whole) ?: Float.POSITIVE_INFINITY,
                    )
                },
                inner.width?.let { it - taken },
            )
            line.forEachIndexed { index, item ->
                item.width = widths[index]
                setHeight(item, inner.height)
            }
            lines += Line(line, tallest(line))
            start += line.size
        }
        val gaps = arrangement.rowGap * maxOf(lines.size - 1, 0)
        if (inner.height != null && lines.isNotEmpty()) {
            if (arrangement.wraps) {
                // Lines share what is left. One that is too high stays so.
                val extra = maxOf(inner.height - gaps - sum(lines) { it.height }, 0f) / lines.size
                for (line in lines) line.height += extra
            } else {
                lines[0].height = inner.height
            }
        }
        var top = 0f
        for (line in lines) {
            place(line, inner, top)
            top += line.height + arrangement.rowGap
        }
        return (lines.maxOfOrNull { lineWidth(it.items) } ?: 0f) to gaps + sum(lines) { it.height }
    }

    private fun lineWidth(line: List<Item>) = sum(line) { it.outerWidth } + arrangement.columnGap * maxOf(line.size - 1, 0)

    private fun lineEnd(items: List<Item>, start: Int, width: Float?, whole: Float?): Int {
        if (!arrangement.wraps || width == null) return items.size
        var used = 0f
        for (index in start until items.size) {
            val item = items[index]
            val own = clampWidth(item.width, item.place, whole) + item.marginX
            val next = used + own + if (index == start) 0f else arrangement.columnGap
            if (index > start && next > width + 0.5f) return index
            used = next
        }
        return items.size
    }

    /** The web's `min-width: auto`: no narrower than what cannot wrap in it. */
    private fun leastWidth(item: Item, whole: Float?): Float {
        item.place.minWidth?.within(whole)?.let { return it }
        if (item.place.collapses) return 0f
        return minOf(
            least(item.piece), item.place.width?.within(whole) ?: Float.POSITIVE_INFINITY,
            item.place.maxWidth?.within(whole) ?: Float.POSITIVE_INFINITY,
        )
    }

    /** How far the first line of text is down in each item that stands on one. */
    private fun baselines(line: List<Item>): Map<Item, Float> =
        line.filter { (it.place.alignSelf ?: arrangement.align) == Side.Baseline }
            .associateWith { it.piece.baseline(it.width, it.height) + it.place.margin.top }

    private fun tallest(line: List<Item>): Float {
        val baselines = baselines(line)
        val deepest = baselines.values.maxOrNull() ?: 0f
        return line.maxOfOrNull { it.outerHeight + (baselines[it]?.let { own -> deepest - own } ?: 0f) } ?: 0f
    }

    private fun place(line: Line, inner: Offer, top: Float) {
        val baselines = baselines(line.items)
        val deepest = baselines.values.maxOrNull() ?: 0f
        var (x, between) = spread(inner.width?.let { it - lineWidth(line.items) } ?: 0f, line.items.size)
        for (item in line.items) {
            val side = item.place.alignSelf ?: arrangement.align
            if (side == Side.Stretch && !item.hasHeight) {
                item.height = clampHeight(line.height - item.marginY, item.place, inner.height)
            }
            val y = baselines[item]?.let { deepest - it } ?: offset(side, line.height - item.outerHeight)
            item.x = x + item.place.margin.start
            item.y = top + y + item.place.margin.top
            x += item.outerWidth + arrangement.columnGap + between
        }
    }

    private fun offset(side: Side, room: Float) = when (side) {
        Side.Center -> room / 2
        Side.End -> room
        else -> 0f
    }

    /** Where a line starts, and what goes between its items on top of the gap. */
    private fun spread(free: Float, count: Int): Pair<Float, Float> = when {
        // What does not fit runs out at both ends, or at the start. Only gaps are never less than nothing.
        arrangement.justify == Side.Center -> free / 2 to 0f
        arrangement.justify == Side.End -> free to 0f
        free < 0 -> 0f to 0f
        arrangement.justify == Side.Between -> 0f to if (count > 1) free / (count - 1) else 0f
        arrangement.justify == Side.Around -> free / maxOf(count, 1) / 2 to free / maxOf(count, 1)
        arrangement.justify == Side.Evenly -> free / (count + 1) to free / (count + 1)
        else -> 0f to 0f
    }

    // Columns

    private fun column(items: List<Item>, inner: Offer, room: Offer?): Pair<Float, Float> {
        val width = inner.width ?: widest(items, room?.width)
        val whole = room?.height ?: inner.height
        for (item in items) {
            setWidth(item, width, inner.height)
            setHeight(item, whole)
        }
        val gaps = arrangement.rowGap * maxOf(items.size - 1, 0)
        if (inner.height != null) {
            val heights = flex(
                items.map { item ->
                    val floor = item.place.minHeight?.within(whole)
                    Flexible(
                        base = if (item.place.growsFromZero) 0f else item.fullHeight, grow = item.place.grow, shrink = item.place.shrink,
                        least = { floor ?: leastHeight(item) }, floor = maxOf(floor ?: 0f, item.place.edgeHeight),
                        most = item.place.maxHeight?.within(whole) ?: Float.POSITIVE_INFINITY,
                    )
                },
                inner.height - gaps - sum(items) { it.marginY },
            )
            items.forEachIndexed { index, item -> item.height = heights[index] }
        }
        val used = gaps + sum(items) { it.outerHeight }
        var (y, between) = spread((inner.height ?: used) - used, items.size)
        for (item in items) {
            item.x = offset(item.place.alignSelf ?: arrangement.align, width - item.outerWidth) + item.place.margin.start
            item.y = y + item.place.margin.top
            y += item.outerHeight + arrangement.rowGap + between
        }
        return width to used
    }

    /** The least height of an item: its content's, or its own where that is less. */
    private fun leastHeight(item: Item): Float = when {
        item.place.collapses -> 0f
        !item.hasHeight -> item.height
        else -> minOf(item.height, item.piece.heightAt(item.width))
    }

    // Sharing out a line

    private class Flexible(
        val base: Float, val grow: Float, val shrink: Float, val least: () -> Float, val floor: Float, val most: Float,
    )

    /** Shares out what is left of a line, or takes back what is too much: CSS Flexible Box Layout, 9.7. */
    private fun flex(items: List<Flexible>, room: Float?): FloatArray {
        // A view of the app's own may ask for no end of room. It starts from all there is, as `100%` does.
        val bases = FloatArray(items.size) { if (items[it].base.isFinite()) items[it].base else maxOf(room ?: 0f, 0f) }
        val sizes = FloatArray(items.size) { maxOf(minOf(bases[it], items[it].most), items[it].floor, 0f) }
        if (room == null) return sizes
        val grows = sizes.sum() < room - 0.01f
        if (!grows && sizes.sum() <= room + 0.01f) return sizes
        val factors = FloatArray(items.size) { if (grows) items[it].grow else items[it].shrink }
        if (factors.none { it > 0 }) return sizes
        val least = FloatArray(items.size) {
            if (grows) items[it].floor
            else if (factors[it] <= 0) 0f
            else maxOf(items[it].least().takeIf(Float::isFinite) ?: 0f, items[it].floor)
        }
        val open = items.indices.filter { factors[it] > 0 && if (grows) bases[it] <= sizes[it] else bases[it] >= sizes[it] }.toMutableSet()
        while (open.isNotEmpty()) {
            val taken = sum(items.indices) { if (it in open) bases[it] else sizes[it] }
            val free = (room - taken) * minOf(sum(open) { factors[it] }, 1f)
            val weights = sum(open) { factors[it] * if (grows) 1f else bases[it] }
            if (weights <= 0) break
            var violation = 0f
            val (over, under) = HashSet<Int>() to HashSet<Int>()
            for (index in open) {
                val wanted = bases[index] + free * factors[index] * (if (grows) 1f else bases[index]) / weights
                sizes[index] = maxOf(minOf(wanted, items[index].most), least[index], 0f)
                violation += sizes[index] - wanted
                if (sizes[index] < wanted) over += index else if (sizes[index] > wanted) under += index
            }
            val settled = if (violation > 0) under else over
            // Without any, every round would be like this one.
            if (abs(violation) < 0.01f || settled.isEmpty()) break
            open -= settled
        }
        return sizes
    }

    // Grids

    private fun grid(items: List<Item>, inner: Offer): Pair<Float, Float> {
        val columns = arrangement.columns
        if (items.isEmpty() && columns is Arrangement.Columns.AtLeast && columns.collapses) return (inner.width ?: 0f) to 0f
        val gap = arrangement.columnGap
        val count = columns.count(inner.width, gap, items.size)
        val least = (columns as? Arrangement.Columns.AtLeast)?.least ?: 0f
        val width = maxOf(inner.width?.let { (it - gap * (count - 1)) / count } ?: widest(items, null), least)
        val rows = items.chunked(count)
        val heights = FloatArray(rows.size) { row ->
            rows[row].maxOf {
                setWidth(it, width, null)
                setHeight(it, null)
                it.outerHeight
            }
        }
        val gaps = arrangement.rowGap * maxOf(rows.size - 1, 0)
        // Rows without a height of their own share what is left, as on the web.
        if (inner.height != null && rows.isNotEmpty()) {
            val extra = maxOf(inner.height - gaps - heights.sum(), 0f) / rows.size
            for (row in heights.indices) heights[row] += extra
        }
        var y = 0f
        rows.forEachIndexed { row, line ->
            line.forEachIndexed { index, item ->
                val (place, side) = item.place to (item.place.alignSelf ?: arrangement.align)
                val share = place.height as? Length.Fraction
                if (share != null) item.height = clampHeight(heights[row] * share.share, place, heights[row])
                else if (side == Side.Stretch && !item.hasHeight) {
                    item.height = clampHeight(heights[row] - item.marginY, place, heights[row])
                }
                item.x = index * (width + gap) + place.margin.start
                item.y = y + place.margin.top + offset(side, heights[row] - item.outerHeight)
            }
            y += heights[row] + arrangement.rowGap
        }
        return width * count + gap * (count - 1) to gaps + heights.sum()
    }

    // One item

    /** The size content has with nothing around it, rounded up so that its text does not wrap at that width. */
    private fun natural(piece: Piece, height: Float?) = up(piece.widest(height))
    private fun least(piece: Piece) = up(piece.narrowest())

    /** What was a whole number before it went through pixels stays one. */
    private fun up(size: Float) = ceil(size - 0.01f)

    /** As wide as its content, unless that is wider than the room and can be made narrower. */
    private fun fitting(item: Item, room: Float, height: Float?): Float {
        val natural = natural(item.piece, height)
        return if (natural <= room) natural else minOf(natural, maxOf(room, least(item.piece)))
    }

    private fun setWidth(item: Item, whole: Float, height: Float?) {
        val place = item.place
        val room = maxOf(whole - item.marginX, 0f)
        val own = place.height?.within(height)
        val shaped = place.aspectRatio?.let { ratio -> own?.let { it * ratio } }
        // A grid's `align` is about heights: its cells are always as wide as their column.
        val stretches = arrangement.direction == Arrangement.Direction.Grid || (place.alignSelf ?: arrangement.align) == Side.Stretch
        val width = place.width?.within(whole) ?: shaped ?: if (stretches) room else fitting(item, room, own)
        item.width = clampWidth(width, place, whole)
    }

    private fun setHeight(item: Item, whole: Float?) {
        val place = item.place
        val own = place.height?.within(whole) ?: place.aspectRatio?.let { item.width / it }
        item.hasHeight = own != null
        item.fullHeight = own ?: item.piece.heightAt(item.width)
        item.height = clampHeight(item.fullHeight, place, whole)
    }

    /** A width within the item's own limits. It never gets smaller than its padding and borders. */
    private fun clampWidth(width: Float, place: Placement, whole: Float?) = maxOf(
        minOf(width, place.maxWidth?.within(whole) ?: Float.POSITIVE_INFINITY), place.minWidth?.within(whole) ?: 0f, place.edgeWidth,
    )

    private fun clampHeight(height: Float, place: Placement, whole: Float?) = maxOf(
        minOf(height, place.maxHeight?.within(whole) ?: Float.POSITIVE_INFINITY), place.minHeight?.within(whole) ?: 0f, place.edgeHeight,
    )

    private fun pinned(item: Item, wholeWidth: Float, wholeHeight: Float): Frame {
        val place = item.place
        val pin = place.pin!!
        val margin = place.margin
        val ownHeight = place.height?.within(wholeHeight)
        /** The room between two edges, where it is pinned to both. */
        fun between(one: Float?, other: Float?, room: Float) = if (one != null && other != null) room - one - other else null
        val filledHeight = between(pin.top, pin.bottom, wholeHeight - item.marginY)
        val shaped = place.aspectRatio?.let { ratio -> (ownHeight ?: filledHeight)?.let { it * ratio } }
        // The web puts the start of a centred element in the middle, which leaves it half of the room.
        val room = if (pin.centerX != null) wholeWidth / 2 else wholeWidth - (pin.start ?: pin.end ?: 0f)
        val width = clampWidth(
            place.width?.within(wholeWidth) ?: between(pin.start, pin.end, wholeWidth - item.marginX) ?: shaped
                ?: fitting(item, room - item.marginX, ownHeight),
            place, wholeWidth,
        )
        val height = clampHeight(
            ownHeight ?: filledHeight ?: place.aspectRatio?.let { width / it } ?: item.piece.heightAt(width), place, wholeHeight,
        )
        val (inset, borders) = arrangement.inset to arrangement.borders
        val x = when {
            pin.start != null -> pin.start + margin.start
            pin.end != null -> wholeWidth - pin.end - width - margin.end
            pin.centerX != null -> (wholeWidth - width) / 2 + pin.centerX + margin.start
            else -> inset.start - borders.start + margin.start
        }
        val y = when {
            pin.top != null -> pin.top + margin.top
            pin.bottom != null -> wholeHeight - pin.bottom - height - margin.bottom
            pin.centerY != null -> (wholeHeight - height) / 2 + pin.centerY + margin.top
            else -> inset.top - borders.top + margin.top
        }
        return Frame(borders.start + x, borders.top + y, width, height)
    }
}

internal fun Arrangement.Columns.count(width: Float?, gap: Float, items: Int): Int = when (this) {
    is Arrangement.Columns.Count -> maxOf(count, 1)
    is Arrangement.Columns.AtLeast -> {
        // Half a point is forgiven, as at the end of a line: the width went through whole pixels.
        val fitting = if (width == null) 1 else maxOf(((width + 0.5f + gap) / (maxOf(least, 1f) + gap)).toInt(), 1)
        if (collapses) minOf(fitting, maxOf(items, 1)) else fitting
    }
}

private inline fun <T> sum(items: Iterable<T>, size: (T) -> Float): Float {
    var total = 0f
    for (item in items) total += size(item)
    return total
}
