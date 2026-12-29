package tessera

import kotlin.math.abs
import org.junit.Assert.assertEquals
import org.junit.Test

/** The layout alone, without Compose. `LayoutTest` in `androidTest` holds what Compose draws to the same cases. */
class FlexTest {
    private class Box(node: TesseraNode) : Piece {
        val id = node.id
        val style = resolve(node, 0, TesseraInherited()).style
        val children = node.children.map(::Box)
        private val scrollsX = style.overflow == Overflow.ScrollX || style.overflow == Overflow.Scroll
        private val scrollsY = style.overflow == Overflow.ScrollY || style.overflow == Overflow.Scroll
        private val borders = if (scrollsX || scrollsY) style.arrangement.borders else Edges()
        private val inner = style.arrangement.let { it.copy(inset = it.inset - borders, borders = it.borders - borders) }
        private val flexes = HashMap<Offer?, Flex>()
        private fun flex(window: Offer? = null) = flexes.getOrPut(window) { Flex(inner, children, window) }

        override val placement get() = style.placement
        override fun widest(height: Float?) =
            flex().frames(Offer(null, height?.takeIf { !scrollsY }?.minus(borders.down))).width + borders.across
        override fun narrowest() = borders.across + if (scrollsX) 0f else flex().narrowest()
        override fun heightAt(width: Float): Float {
            val room = maxOf(width - borders.across, 0f)
            val frames = if (scrollsX) flex(Offer(room, null)).frames(Offer(null, null)) else flex().frames(Offer(room, null))
            return frames.height + borders.down
        }
        override fun baseline(width: Float, height: Float) = flex().baseline(width - borders.across, height - borders.down) ?: height

        fun place(x: Float, y: Float, width: Float, height: Float?, into: MutableMap<Int, List<Float>>) {
            val room = Offer(maxOf(width - borders.across, 0f), height?.let { maxOf(it - borders.down, 0f) })
            val window = if (scrollsX || scrollsY) Offer(room.width.takeIf { scrollsX }, room.height.takeIf { scrollsY }) else null
            val found = flex(window).frames(Offer(room.width.takeIf { !scrollsX }, room.height.takeIf { !scrollsY }))
            into[id] = listOf(x, y, width, height ?: found.height)
            children.zip(found.frames) { child, frame ->
                child.place(x + borders.start + frame!!.x, y + borders.top + frame.y, frame.width, frame.height, into)
            }
        }
    }

    @Test
    fun boxesStandWhereABrowserPutsThem() {
        val wrong = ArrayList<String>()
        LayoutCase.all.forEachIndexed { index, case ->
            val host = TesseraHost {}
            host.apply(case.batch)
            val frames = HashMap<Int, List<Float>>()
            Box(host.root).place(0f, 0f, case.width, case.height, frames)
            val off = case.expected.keys.filter { id -> frames[id]!!.zip(case.expected[id]!!).any { (is_, should) -> abs(is_ - should) > 1 } }
            if (off != LayoutCase.known[index].orEmpty()) {
                wrong += "layout $index: " + off.joinToString { "box $it at ${frames[it]}, in a browser ${case.expected[it]}" }
            }
        }
        assertEquals("${wrong.size} of ${LayoutCase.all.size} layouts", "", wrong.joinToString("\n"))
    }
}
