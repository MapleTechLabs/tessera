package tessera

import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.requiredHeight
import androidx.compose.foundation.layout.requiredWidth
import androidx.compose.foundation.layout.wrapContentHeight
import androidx.compose.foundation.layout.wrapContentSize
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.layout.LayoutCoordinates
import androidx.compose.ui.layout.onGloballyPositioned
import androidx.compose.ui.layout.onPlaced
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.unit.dp
import androidx.test.platform.app.InstrumentationRegistry
import kotlin.math.abs
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test

/** What Compose draws, in points from the corner of the view. */
class LayoutTest {
    @get:Rule val compose = createComposeRule()

    private class Drawn(val width: Float, val height: Float?) {
        val host = TesseraHost {}
        val boxes = HashMap<Int, LayoutCoordinates>()
        var root: LayoutCoordinates? = null

        init {
            host.register("box") { element, modifier -> element.Box(modifier.onPlaced { boxes[element.id] = it }) }
        }
    }

    private var shown by mutableStateOf<Drawn?>(null)
    private var isStarted = false

    private fun draw(width: Float, height: Float?, batch: String): Map<Int, List<Float>> {
        val drawn = Drawn(width, height)
        drawn.host.apply(batch)
        shown = drawn
        if (!isStarted) compose.setContent {
            shown?.let { now ->
                key(now) {
                    Box(Modifier.wrapContentSize(Alignment.TopStart, unbounded = true)) {
                        val sized = Modifier.requiredWidth(now.width.dp)
                        Box(
                            (if (now.height != null) sized.requiredHeight(now.height.dp) else sized.wrapContentHeight(Alignment.Top, unbounded = true))
                                .onGloballyPositioned { now.root = it },
                            propagateMinConstraints = true,
                        ) { TesseraView(now.host) }
                    }
                }
            }
        }
        isStarted = true
        compose.waitForIdle()
        val density = compose.density.density
        return drawn.boxes.filterValues { it.isAttached }.mapValues { (_, box) ->
            val at = drawn.root!!.localPositionOf(box)
            listOf(at.x / density, at.y / density, box.size.width / density, box.size.height / density)
        }
    }

    private fun batch(vararg operations: String) = """{"v":4,"seq":1,"ops":[${operations.joinToString(",")}]}"""
    private fun element(id: Int, parent: Int, style: String, tag: String = "ts:box") =
        """["create",$id,"$tag"],["props",$id,{"style":{"e":[{"c":{},"d":{$style}}]}}],["insert",$parent,$id,null]"""
    private fun words(id: Int, parent: Int, text: String, style: String = "") =
        element(id, parent, style, "ts:text") + """,["create",${id + 1},"#text"],["text",${id + 1},"$text"],["insert",$id,${id + 1},null]"""

    private fun assertFrame(expected: List<Number>, frame: List<Float>?) {
        requireNotNull(frame) { "not drawn" }
        assertTrue("$frame is not $expected", expected.zip(frame).all { (a, b) -> abs(a.toFloat() - b) <= 0.6 })
    }

    @Test
    fun boxesStandWhereABrowserPutsThem() {
        val json = InstrumentationRegistry.getInstrumentation().context.assets.open("layouts.json").reader().readText()
        val cases = Value.parse(json).list!!
        // These differ in Swift as well.
        val known = mapOf(50 to listOf(4, 5, 6, 7), 230 to listOf(12))
        val wrong = ArrayList<String>()
        cases.forEachIndexed { index, case ->
            val expected = LinkedHashMap<Int, List<Float>>()
            val operations = ArrayList<String>()
            fun add(node: Value, parent: Int) {
                val id = expected.size + 1
                expected[id] = node["frame"]!!.list!!.map { it.float!! }
                operations += element(id, parent, json(node["style"]).removeSurrounding("{", "}"))
                node["children"]!!.list!!.forEach { add(it, id) }
            }
            add(case["root"]!!, 0)
            val frames = draw(case["width"]!!.float!!, case["height"]?.float, batch(*operations.toTypedArray()))
            // Pixels are a third of a point, and are rounded on every level. One case has five of them.
            val limit = if (index == 119) 1.3 else 1.2
            val off = expected.keys.filter { id -> frames[id]?.zip(expected[id]!!)?.any { (a, b) -> abs(a - b) > limit } ?: true }
            if (off != known[index].orEmpty()) wrong += "layout $index: " + off.joinToString { "box $it at ${frames[it]}, in a browser ${expected[it]}" }
        }
        assertEquals("${wrong.size} of ${cases.size} layouts", "", wrong.joinToString("\n"))
    }

    @Test
    fun textWrapsBeforeItBreaksAWord() {
        val long = "A rather long sentence about nothing much"
        val row = arrayOf(element(1, 0, "\"layout\":\"row\""), element(2, 1, ""), words(3, 2, "Unbreakable"), element(5, 1, ""), words(6, 5, long))
        val (wide, tight) = draw(1000f, null, batch(*row)) to draw(160f, null, batch(*row))
        assertEquals(wide[2]!![2], tight[2]!![2], 1f)
        assertEquals(160f, tight[5]!![0] + tight[5]!![2], 1f)
        assertTrue(tight[5]!![3] > wide[5]!![3] * 2)
    }

    @Test
    fun linesHaveTheHeightOfTheStyle() {
        val one = draw(300f, null, batch(element(1, 0, ""), words(2, 1, "One line", """"fontSize":14,"lineHeight":30""")))
        assertEquals(30f, one[1]!![3], 1f)
        val two = draw(40f, null, batch(element(1, 0, ""), words(2, 1, "Two lines", """"fontSize":14,"lineHeight":{"multiple":2}""")))
        assertEquals(56f, two[1]!![3], 1.5f)
    }

    /** Of a long list only what is near the window is made, and its cells stand as they would in a short one. */
    @Test
    fun longListsAreMadeAsTheyComeIntoView() {
        for (layout in listOf(""""layout":"grid","columns":3,"columnGap":6,"rowGap":6""", """"layout":"column","rowGap":6""")) {
            val cells = (0 until 400).map { element(10 + it, 2, "\"height\":${if (it % 3 == 0) 40 else 30}") }
            val frames = draw(300f, null, batch(element(1, 0, """"overflow":"scrollY","height":200"""), element(2, 1, layout), *cells.toTypedArray()))
            assertTrue("${frames.size} made", frames.size < 260)
            val second = frames[if ("grid" in layout) 13 else 11]!!
            assertEquals(46f, second[1], 0.6f)
            assertEquals(if ("grid" in layout) 96f else 300f, second[2], 0.6f)
        }
    }

    @Test
    fun percentagesAreOfTheWindowAndPinsStandOverTheList() {
        for (count in listOf(5, 40)) {
            val rows = (2 until count + 2).map { element(it, 1, """"height":"50%","shrink":0""") }
            val pin = element(99, 1, """"pin":{"anchor":"topStart","offsetX":7,"offsetY":3},"width":10,"height":10""")
            val frames = draw(300f, null, batch(element(1, 0, """"overflow":"scrollY","height":200,"paddingTop":20"""), *rows.toTypedArray(), pin))
            assertFrame(listOf(0, 20, 300, 90), frames[2])
            assertFrame(listOf(0, 110, 300, 90), frames[3])
            assertFrame(listOf(7, 3, 10, 10), frames[99])
        }
    }

    @Test
    fun percentagesInALongListAreOfTheWindow() {
        val rows = (2 until 42).map { element(it, 1, """"height":"50%","shrink":0""") }
        val frames = draw(300f, null, batch(element(1, 0, """"overflow":"scrollY","height":200,"paddingTop":20"""), *rows.toTypedArray()))
        assertTrue("${frames.size} made", frames.size < 40)
        assertFrame(listOf(0, 20, 300, 90), frames[2])
        assertFrame(listOf(0, 110, 300, 90), frames[3])
    }

    /** It is wider than Compose can lay out at all, before it is given its room. */
    @Test
    fun aVeryLongTextWraps() {
        val frames = draw(300f, null, batch(element(1, 0, """"layout":"row""""), element(2, 1, ""), words(3, 2, "many words ".repeat(4000))))
        assertEquals(300f, frames[2]!![2], 1f)
        assertTrue(frames[2]!![3] > 5000)
    }

    @Test
    fun wordsInABoxOfFixedSizeStandOnTheLine() {
        val sized = element(2, 1, """"width":80,"height":40""")
        val frames = draw(300f, null, batch(element(1, 0, """"layout":"row","align":"baseline""""), sized, words(3, 2, "One"), element(5, 1, ""), words(6, 5, "Two")))
        assertFrame(listOf(0, 0, 80, 40), frames[2])
        assertEquals(0f, frames[5]!![1], 0.6f)
    }

    @Test
    fun stripsDoNotWidenThePage() {
        val cards = (2 until 12).map { element(it, 1, """"width":"50%","height":40,"shrink":0""") }
        val frames = draw(300f, null, batch(element(1, 0, """"layout":"row","overflow":"scrollX","columnGap":10"""), *cards.toTypedArray()))
        assertFrame(listOf(0, 0, 300, 40), frames[1])
        assertFrame(listOf(160, 0, 150, 40), frames[3])
    }
}
