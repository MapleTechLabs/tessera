package tessera

import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.requiredSize
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.material3.Text
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.asAndroidBitmap
import androidx.compose.ui.platform.LocalLayoutDirection
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.test.SemanticsMatcher
import androidx.compose.ui.test.assert
import androidx.compose.ui.test.assertCountEquals
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.assertIsFocused
import androidx.compose.ui.test.assertIsNotDisplayed
import androidx.compose.ui.test.assertIsOn
import androidx.compose.ui.test.assertTextEquals
import androidx.compose.ui.test.captureToImage
import androidx.compose.ui.test.hasScrollAction
import androidx.compose.ui.test.hasSetTextAction
import androidx.compose.ui.test.junit4.StateRestorationTester
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onAllNodesWithText
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performTextInput
import androidx.compose.ui.test.performTouchInput
import androidx.compose.ui.test.swipe
import androidx.compose.ui.test.swipeDown
import androidx.compose.ui.unit.LayoutDirection
import androidx.compose.ui.unit.dp
import java.util.concurrent.CopyOnWriteArrayList
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test

/** What someone does with a view, and what the script asks of it. */
class BehaviourTest {
    @get:Rule val compose = createComposeRule()
    private val sent = CopyOnWriteArrayList<String>()
    private val host = TesseraHost { sent += it }
    private var sequence = 0

    private fun apply(vararg operations: String) =
        compose.runOnUiThread { host.apply("""{"v":4,"seq":${++sequence},"ops":[${operations.joinToString(",")}]}""") }

    private fun element(id: Int, parent: Int, tag: String, props: String = "", style: String = "", events: String = "") = listOfNotNull(
        """["create",$id,"ts:$tag"]""",
        """["props",$id,{${listOf(props, """"style":{"e":[{"c":{},"d":{$style}}]}""").filter { it.isNotEmpty() }.joinToString(",")}}]""",
        if (events.isEmpty()) null else """["events",$id,[$events]]""", """["insert",$parent,$id,null]""",
    ).joinToString(",")

    private fun words(id: Int, parent: Int, text: String) =
        element(id, parent, "text") + """,["create",${id + 5000},"#text"],["text",${id + 5000},"$text"],["insert",$id,${id + 5000},null]"""

    private fun show() = compose.setContent { Box(Modifier.requiredSize(300.dp, 600.dp).testTag("all")) { TesseraView(host) } }

    /** The style around it changes as it gets the focus, which must not make the field anew. */
    @Test
    fun aFieldKeepsItsFocusAsWhatItInheritsChanges() {
        apply(
            """["create",1,"ts:box"],["props",1,{"style":{"e":[{"c":{},"d":{}},{"c":{"state":"focusWithin"},"d":{"color":[1,0,0,1]}}]}}],["insert",0,1,null]""",
            element(2, 1, "input", """"value":"","label":"Name""""),
        )
        show()
        compose.onNode(hasSetTextAction()).performClick()
        compose.onNode(hasSetTextAction()).assertIsFocused().performTextInput("Ana")
        compose.onNode(hasSetTextAction()).assertIsFocused().assertTextEquals("Ana")
        assertTrue(host.nodes[1]!!.holdsFocus)
    }

    @Test
    fun whatWasTypedOutlastsTheActivity() {
        apply(element(1, 0, "input", """"value":"""""))
        val restoring = StateRestorationTester(compose)
        restoring.setContent { TesseraView(host) }
        compose.onNode(hasSetTextAction()).performTextInput("Ana")
        restoring.emulateSavedInstanceStateRestore()
        compose.onNode(hasSetTextAction()).assertTextEquals("Ana")
        apply("""["props",1,{"value":"Bo"}]""")
        compose.onNode(hasSetTextAction()).assertTextEquals("Bo")
    }

    @Test
    fun aLateAnswerLeavesWhatWasTypedSince() {
        apply(element(1, 0, "input", """"value":""""", events = """"change""""))
        show()
        compose.mainClock.autoAdvance = false
        compose.onNode(hasSetTextAction()).performTextInput("a")
        compose.onNode(hasSetTextAction()).performTextInput("b")
        apply("""["props",1,{"value":"a"}]""")
        compose.mainClock.advanceTimeBy(100)
        compose.onNode(hasSetTextAction()).assertTextEquals("ab")
        apply("""["props",1,{"value":"AB"}]""")
        compose.mainClock.advanceTimeBy(100)
        compose.onNode(hasSetTextAction()).assertTextEquals("AB")
    }

    private fun list(rows: Int, height: Int = 300) = arrayOf(
        element(1, 0, "box", """"scroll":"vertical"""", """"height":600""", events = """"reachEnd""""),
        *(0 until rows).map { element(10 + it, 1, "box", style = """"height":$height,"shrink":0""") + "," + words(1000 + it, 10 + it, "Row $it") }.toTypedArray(),
    )

    @Test
    fun theScriptScrollsToTheEnd() {
        apply(*list(100))
        show()
        compose.waitForIdle()
        assertTrue("$sent", sent.none { "reachEnd" in it })
        apply("""["command",7,1,"scrollTo",{"to":"end"}]""")
        compose.waitForIdle()
        compose.onNodeWithText("Row 99").assertIsDisplayed()
        assertTrue("$sent", """["reply",7,true,null]""" in sent)
        assertEquals(1, sent.count { "reachEnd" in it })
    }

    /** The rows above were never drawn, and are three times as high as was thought. */
    @Test
    fun aListDoesNotJumpAsRowsAboveTurnOutHigher() {
        // The first are low, and everything after them is taken to be as well.
        apply(
            element(1, 0, "box", """"scroll":"vertical"""", """"height":600"""),
            *(0 until 100).map {
                element(10 + it, 1, "box", style = """"height":${if (it < 40) 60 else 180},"shrink":0""") + "," + words(1000 + it, 10 + it, "Row $it")
            }.toTypedArray(),
        )
        show()
        apply("""["command",7,1,"scrollTo",{"to":"end"}]""")
        compose.waitForIdle()
        var last = 99
        // Each pull is less than two rows, so the next one down is never more than a few before.
        repeat(20) {
            compose.onNodeWithTag("all").performTouchInput { swipeDown(startY = 100f, endY = 100f + 250.dp.toPx(), durationMillis = 800) }
            compose.waitForIdle()
            val seen = (0 until 100).filter { row ->
                compose.onAllNodesWithText("Row $row").fetchSemanticsNodes().any { it.boundsInRoot.height > 0 }
            }
            assertTrue("from $last to $seen", seen.first() in last - 6..last)
            last = seen.first()
        }
        assertTrue("still at $last", last < 80)
    }

    @Test
    fun aLongListKeepsItsPlace() {
        apply(*list(100))
        val restoring = StateRestorationTester(compose)
        restoring.setContent { Box(Modifier.requiredSize(300.dp, 600.dp)) { TesseraView(host) } }
        apply("""["command",7,1,"scrollTo",{"to":"end"}]""")
        compose.waitForIdle()
        compose.onNodeWithText("Row 99").assertIsDisplayed()
        restoring.emulateSavedInstanceStateRestore()
        compose.onNodeWithText("Row 99").assertIsDisplayed()
    }

    @Test
    fun aViewOfTheAppMayBeALazyList() {
        host.register("lazy") { _, modifier -> LazyColumn(modifier) { items(50) { Text("Item $it") } } }
        apply(element(1, 0, "box", style = """"layout":"row""""), element(2, 1, "lazy", style = """"height":200,"grow":1"""))
        show()
        compose.onNodeWithText("Item 0").assertIsDisplayed()
    }

    @Test
    fun aShareInAViewOfTheAppIsOfItsRoom() {
        host.register("card") { element, modifier -> Column(modifier) { element.Children() } }
        apply(element(1, 0, "card"), element(2, 1, "box", """"label":"Whole"""", """"width":"100%","height":20"""),
            element(3, 1, "box", """"label":"Half"""", """"width":"50%","height":20"""), element(4, 1, "box", """"label":"Own"""", """"height":20"""), words(5, 4, "Own"))
        show()
        fun width(label: String) = compose.onNodeWithContentDescription(label).fetchSemanticsNode().size.width / compose.density.density
        assertEquals(300f, width("Whole"), 1f)
        assertEquals(150f, width("Half"), 1f)
        assertTrue(width("Own") < 60)
    }

    @Test
    fun aRowThatIsMadeAnewKeepsItsState() {
        val rows = list(60)
        rows[1] = element(10, 1, "box", """"disclosure":"More"""", """"shrink":0""") + "," + words(1000, 10, "Inside")
        apply(*rows)
        show()
        compose.onNodeWithText("More", substring = true).performClick()
        compose.onNodeWithText("Inside").assertIsDisplayed()
        apply("""["command",7,1,"scrollTo",{"to":"end"}]""")
        compose.waitForIdle()
        compose.onAllNodesWithText("Inside").assertCountEquals(0)
        apply("""["command",8,1,"scrollTo",{"to":"start"}]""")
        compose.waitForIdle()
        compose.onNodeWithText("Inside").assertIsDisplayed()
    }

    @Test
    fun aScreenReaderKnowsTheControls() {
        apply(
            element(1, 0, "toggle", """"label":"Sound","checked":true""", events = """"change""""),
            element(2, 0, "stepper", """"label":"Copies","count":2""", events = """"add","remove""""),
            element(3, 0, "input", """"kind":"range","label":"Loudness","min":"0","max":"500","value":"10"""", events = """"change""""),
        )
        show()
        val toggle = compose.onNodeWithText("Sound")
        toggle.assertIsOn().assert(SemanticsMatcher.expectValue(SemanticsProperties.Role, Role.Switch)).performClick()
        assertTrue("$sent", sent.any { "\"checked\":false" in it })
        compose.onNodeWithContentDescription("Increase").performClick()
        assertTrue(sent.any { "\"add\"" in it })
        compose.onNodeWithContentDescription("Loudness").performTouchInput { down(center); up() }
        val value = sent.last { "\"value\"" in it }.substringAfter("\"value\":\"").substringBefore("\"")
        assertTrue(value, value.toInt() in 200..300)
    }

    @Test
    fun aScreenReaderCanScroll() {
        apply(*list(20))
        show()
        compose.onNode(hasScrollAction()).assert(SemanticsMatcher.keyIsDefined(SemanticsProperties.VerticalScrollAxisRange))
    }

    @Test
    fun aPersistentSheetStaysAndGoesWithItsPage() {
        apply(
            element(1, 0, "stack", events = """"popped""""), element(2, 1, "screen", """"title":"First""""),
            element(3, 2, "box", """"modal":true,"persistent":true""", events = """"dismiss""""), words(4, 3, "In the sheet"),
        )
        compose.setContent { TesseraView(host) }
        compose.onNodeWithText("In the sheet").assertIsDisplayed()
        androidx.test.platform.app.InstrumentationRegistry.getInstrumentation().sendKeyDownUpSync(android.view.KeyEvent.KEYCODE_BACK)
        compose.waitForIdle()
        assertTrue("$sent", sent.none { "dismiss" in it })
        apply(element(5, 1, "screen", """"title":"Second""""))
        compose.waitForIdle()
        compose.onAllNodesWithText("In the sheet").assertCountEquals(0)
    }

    /** Of a shadow only what is around the box is seen, also where the box itself is not. */
    @Test
    fun aShadowIsNotSeenThroughItsBox() {
        val shadow = """"shadow":[{"x":0,"y":0,"blur":0,"spread":10,"color":[1,0,0,1]}]"""
        apply(element(1, 0, "box", """"label":"Box"""", """"width":100,"height":100,"marginTop":50,"marginStart":50,$shadow"""))
        compose.setContent { Box(Modifier.requiredSize(200.dp).testTag("all")) { TesseraView(host) } }
        val drawn = compose.onNodeWithTag("all").captureToImage().asAndroidBitmap()
        fun red(points: Int) = drawn.getPixel((points * compose.density.density).toInt(), (100 * compose.density.density).toInt()).let {
            android.graphics.Color.red(it) > 200 && android.graphics.Color.green(it) < 60
        }
        assertTrue("around it", red(45))
        assertTrue("in it", !red(100))
    }

    @Test
    fun stripsAndWordsFollowTheDirectionOfThePage() {
        val cards = (0 until 7).map { element(10 + it, 1, "box", style = """"width":200,"height":60,"shrink":0""") + "," + words(1000 + it, 10 + it, "Card $it") }
        apply(element(1, 0, "box", """"scroll":"horizontal","axis":"horizontal"""", """"height":60"""), *cards.toTypedArray())
        compose.setContent {
            CompositionLocalProvider(LocalLayoutDirection provides LayoutDirection.Rtl) { Box(Modifier.requiredSize(300.dp, 60.dp).testTag("all")) { TesseraView(host) } }
        }
        val first = compose.onNodeWithText("Card 0").fetchSemanticsNode().boundsInRoot.center.x
        // To the right, where the next ones come from the left.
        compose.onNodeWithTag("all").performTouchInput { swipe(androidx.compose.ui.geometry.Offset(20f, centerY), androidx.compose.ui.geometry.Offset(20f + 150.dp.toPx(), centerY), 600) }
        compose.waitForIdle()
        val moved = compose.onNodeWithText("Card 0").fetchSemanticsNode().boundsInRoot.center.x
        assertTrue("$first to $moved", moved > first + 50)
    }

    @Test
    fun aPageMayComeBetweenTwoOthers() {
        fun page(id: Int, name: String) = element(id, 1, "screen", """"title":"$name"""")
        apply(element(1, 0, "stack", events = """"popped""""), page(2, "First"), page(3, "Last"))
        compose.setContent { TesseraView(host) }
        apply(page(4, "Between").replace("""["insert",1,4,null]""", """["insert",1,4,3]"""))
        compose.waitForIdle()
        compose.onNodeWithText("Last").assertIsDisplayed()
        compose.onNodeWithText("Between").assertIsNotDisplayed()
        apply("""["remove",3]""")
        compose.waitForIdle()
        compose.onNodeWithText("Between").assertIsDisplayed()
        apply("""["insert",1,4,2]""")
        compose.waitForIdle()
        compose.onNodeWithText("First").assertIsDisplayed()
    }

    private fun picture(points: Int, down: Int) = compose.onNodeWithTag("all").captureToImage().asAndroidBitmap()
        .getPixel((points * compose.density.density).toInt(), (down * compose.density.density).toInt())

    /** In a box of any shape, the line that runs through its middle across the angle has the middle colour. */
    @Test
    fun aGradientHasTheAngleOfTheWeb() {
        val stops = """[{"at":0,"color":[1,0,0,1]},{"at":0.5,"color":[1,0,0,1]},{"at":0.5,"color":[0,0,1,1]},{"at":1,"color":[0,0,1,1]}]"""
        apply(element(1, 0, "box", style = """"width":300,"height":100,"backgroundGradient":{"angle":135,"stops":$stops}"""))
        compose.setContent { Box(Modifier.requiredSize(300.dp, 100.dp).testTag("all")) { TesseraView(host) } }
        // At 135 degrees that line goes from (200, 0) to (100, 100), however wide the box is.
        fun isRed(points: Int, down: Int) = android.graphics.Color.red(picture(points, down)) > 200
        assertEquals(listOf(true, false, true, false), listOf(isRed(180, 10), isRed(200, 10), isRed(100, 90), isRed(120, 90)))
    }

    @Test
    fun aLoadedPictureFillsItsBox() {
        val file = java.io.File(androidx.test.platform.app.InstrumentationRegistry.getInstrumentation().targetContext.cacheDir, "wide.png")
        val wide = android.graphics.Bitmap.createBitmap(200, 20, android.graphics.Bitmap.Config.ARGB_8888).apply { eraseColor(android.graphics.Color.RED) }
        file.outputStream().use { wide.compress(android.graphics.Bitmap.CompressFormat.PNG, 100, it) }
        apply(element(1, 0, "image", """"src":"file://${file.path}"""", """"width":100,"height":100"""))
        compose.setContent { Box(Modifier.requiredSize(100.dp).testTag("all")) { TesseraView(host) } }
        fun isRed(down: Int) = picture(50, down).let { android.graphics.Color.red(it) > 200 && android.graphics.Color.green(it) < 60 }
        compose.waitUntil(10_000) { isRed(50) }
        assertTrue("above", isRed(5))
        assertTrue("below", isRed(95))
    }

    @Test
    fun whatIgnoresTouchesTakesNone() {
        val style = """"pointerEvents":"none""""
        apply(
            element(1, 0, "button", """"words":"Send"""", style, """"press""""),
            element(2, 0, "toggle", """"label":"Sound","checked":true""", style, """"change""""),
            element(3, 0, "input", """"kind":"range","label":"Loudness","min":"0","max":"500","value":"10"""", style, """"change""""),
            element(4, 0, "box", """"disclosure":"More"""", style) + "," + words(5, 4, "Inside"),
        )
        show()
        compose.onNodeWithText("Send").performTouchInput { down(center); up() }
        compose.onNodeWithText("Sound").performTouchInput { down(center); up() }
        compose.onNodeWithContentDescription("Loudness").performTouchInput { down(center); up() }
        compose.onNodeWithText("More", substring = true).performTouchInput { down(center); up() }
        compose.waitForIdle()
        assertEquals(emptyList<String>(), sent)
        compose.onAllNodesWithText("Inside").assertCountEquals(0)
    }

    /** From something that takes no touches the page still scrolls. */
    @Test
    fun aPageScrollsFromWhatIgnoresTouches() {
        val rows = list(20)
        rows[1] = element(10, 1, "button", """"words":"Send","wide":true""", """"pointerEvents":"none","shrink":0""", """"press"""")
        apply(*rows)
        show()
        val before = compose.onNodeWithText("Row 1").fetchSemanticsNode().positionInRoot.y
        compose.onNodeWithTag("all").performTouchInput { swipe(androidx.compose.ui.geometry.Offset(centerX, 20.dp.toPx()), androidx.compose.ui.geometry.Offset(centerX, -150.dp.toPx()), 600) }
        compose.waitForIdle()
        assertTrue(compose.onNodeWithText("Row 1").fetchSemanticsNode().positionInRoot.y < before - 50)
        assertEquals(emptyList<String>(), sent.filter { "press" in it })
    }

    @Test
    fun aListThatGainsAFieldKeepsIt() {
        apply(*list(40))
        show()
        apply(element(500, 10, "input", """"value":"","label":"Name""""))
        compose.onNode(hasSetTextAction()).performTextInput("Ana")
        apply("""["command",7,1,"scrollTo",{"to":"end"}]""")
        compose.waitForIdle()
        compose.onNodeWithText("Row 39").assertIsDisplayed()
        assertTrue(host.nodes[500]!!.holdsFocus)
    }

    @Test
    fun rowsOfAFullListShareItsRoom() {
        apply(element(1, 0, "box", style = """"height":600"""), *(0 until 12).map { element(10 + it, 1, "box", """"label":"Part $it"""", """"grow":1""") }.toTypedArray())
        show()
        assertEquals(50f, compose.onNodeWithContentDescription("Part 3").fetchSemanticsNode().size.height / compose.density.density, 1f)
    }

    /** The cells of one row end at different heights, and the highest is seen long after the others are gone. */
    @Test
    fun aHighCellStaysWhileItIsSeen() {
        apply(
            element(1, 0, "box", """"scroll":"vertical"""", """"height":600,"layout":"grid","columns":3,"align":"start""""),
            *(0 until 60).map { element(10 + it, 1, "box", style = """"height":${if (it == 0) 3000 else 100}""") + "," + words(1000 + it, 10 + it, "Cell $it") }.toTypedArray(),
        )
        show()
        repeat(6) {
            compose.onNodeWithTag("all").performTouchInput { swipe(androidx.compose.ui.geometry.Offset(centerX, 500.dp.toPx()), androidx.compose.ui.geometry.Offset(centerX, 100.dp.toPx()), 800) }
            compose.waitForIdle()
        }
        compose.onAllNodesWithText("Cell 0").assertCountEquals(1)
    }

    @Test
    fun wordsToSelectAreStillAHeadingOnOneLine() {
        val text = "A heading that is far too long for the narrow box it stands in"
        apply(element(1, 0, "box", style = """"width":100"""),
            element(2, 1, "text", """"heading":1""", """"selectable":true,"whiteSpace":"nowrap","fontSize":16""") + """,["create",3,"#text"],["text",3,"$text"],["insert",2,3,null]""")
        show()
        val words = compose.onNodeWithText(text).assert(SemanticsMatcher.keyIsDefined(SemanticsProperties.Heading)).fetchSemanticsNode()
        assertTrue("${words.size}", words.size.height / compose.density.density < 30)
    }

    @Test
    fun aNumberStaysWhereTheScriptDoesNotHoldIt() {
        apply(element(1, 0, "input", """"kind":"number","label":"Copies"""", events = """"change""""), element(2, 0, "input", """"value":"","label":"Name""""))
        show()
        compose.onNodeWithContentDescription("Copies").performClick()
        compose.onNodeWithContentDescription("Copies").performTextInput("12")
        compose.onNodeWithContentDescription("Name").performClick()
        compose.onNodeWithContentDescription("Name").assertIsFocused()
        compose.onNodeWithContentDescription("Copies").assertTextEquals("12")
    }

    @Test
    fun aFieldTakesNoMoreThanItMay() {
        apply(element(1, 0, "input", """"value":"","maxLength":3""", events = """"change""""))
        show()
        compose.onNode(hasSetTextAction()).performTextInput("ab")
        compose.onNode(hasSetTextAction()).performTextInput("cdef")
        compose.onNode(hasSetTextAction()).assertTextEquals("abc")
        compose.onNode(hasSetTextAction()).performTextInput("x")
        compose.onNode(hasSetTextAction()).assertTextEquals("abc")
    }

    @Test
    fun aLongChoiceLeavesRoomForTheLabel() {
        fun choice(id: Int, label: String, more: String = "") = element(id, 1, "choice", """"label":"$label"$more""", events = """"press"""")
        val long = "The one with a name that is far too long for the row it has to stand in"
        apply(element(1, 0, "picker", """"label":"Language""""), choice(2, long, ""","selected":true"""), choice(3, "Another that is long as well"))
        show()
        val label = compose.onNodeWithText("Language", useUnmergedTree = true).fetchSemanticsNode().size
        assertTrue("$label", label.width / compose.density.density > 80 && label.height / compose.density.density < 30)
    }

    @Test
    fun whatStandsInForAPictureHasItsOwnSize() {
        compose.setContent { Box { TesseraPicture("", Modifier.testTag("picture")) { Box(Modifier.requiredSize(40.dp, 30.dp)) } } }
        val size = compose.onNodeWithTag("picture").fetchSemanticsNode().size
        assertEquals(40f, size.width / compose.density.density, 1f)
        assertEquals(30f, size.height / compose.density.density, 1f)
    }

    /** As after a message was lost: all of the tree comes again, with the same numbers. */
    @Test
    fun pagesThatComeAgainStandOnce() {
        val tree = arrayOf(element(1, 0, "stack"), element(2, 1, "screen", """"title":"First""""), element(3, 1, "screen", """"title":"Last""""))
        apply(*tree)
        compose.setContent { TesseraView(host) }
        compose.runOnUiThread { host.apply("""{"v":4,"seq":${++sequence},"reset":true,"ops":[${tree.joinToString(",")}]}""") }
        compose.waitForIdle()
        compose.onAllNodesWithText("Last").assertCountEquals(1)
        compose.onAllNodesWithText("First").assertCountEquals(1)
        apply("""["remove",3]""")
        compose.waitForIdle()
        compose.onNodeWithText("First").assertIsDisplayed()
        compose.onAllNodesWithText("Last").assertCountEquals(0)
    }

    @Test
    fun theScriptHearsWhyNothingWasDone() {
        // Nothing is drawn, so no view can do it.
        apply(*list(3), """["command",7,1,"scrollTo",{"to":"end"}]""")
        apply("""["command",8,1,"scrollTo",{"to":"end"}]""")
        assertEquals("""["reply",7,false,"replaced"]""", sent.last())
        apply("""["remove",1]""")
        assertEquals("""["reply",8,false,"removed"]""", sent.last())
        apply(element(2, 0, "box", """"scroll":"vertical""""), """["command",9,2,"scrollTo",{"to":"end"},50]""")
        compose.waitUntil(5_000) { sent.last() == """["reply",9,false,"timedOut"]""" }
    }

    @Test
    fun childrenOfWhatIsNoBoxStandAmongItsSiblings() {
        host.register("group", isBox = false) { element, _ -> element.Passthrough() }
        fun part(id: Int, parent: Int) = element(id, parent, "box", """"label":"Part $id"""", """"height":20,"width":50""")
        apply(element(1, 0, "box", style = """"layout":"row""""), part(2, 1), element(3, 1, "group"), part(4, 3), part(5, 3), part(6, 1))
        show()
        val places = listOf(2, 4, 5, 6).map { compose.onNodeWithContentDescription("Part $it").fetchSemanticsNode().positionInRoot }
        assertEquals(listOf(0f, 50f, 100f, 150f), places.map { Math.round((it.x - places[0].x) / compose.density.density).toFloat() })
        assertEquals(1, places.map { it.y }.toSet().size)
    }
}
