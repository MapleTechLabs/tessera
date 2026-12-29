package tessera

import java.io.File
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertThrows
import org.junit.Assert.assertTrue
import org.junit.Test

class HostTest {
    private val sent = ArrayList<String>()
    private val host = TesseraHost { sent += it }

    private fun outline(node: TesseraNode, depth: Int, out: MutableList<String>) {
        val value = { it: Value -> spell(it) }
        val props = node.props.toSortedMap().map { (key, item) -> "$key=${value(item)}" }
        out += "  ".repeat(depth) + "${node.tag}#${node.id}" +
            (if (node.tag == "#text") " ${json(node.text)}" else "") +
            (if (props.isEmpty()) "" else props.joinToString(",", " {", "}")) +
            (if (node.events.isEmpty()) "" else node.events.sorted().joinToString(",", " on[", "]"))
        node.children.forEach { outline(it, depth + 1, out) }
    }

    private fun spell(value: Value): String = when (value) {
        is Value.Fields -> value.value.toSortedMap().entries.joinToString(",", "{", "}") { (key, item) -> "$key:${spell(item)}" }
        is Value.Items -> value.value.joinToString(",", "[", "]") { spell(it) }
        else -> json(value)
    }

    /** The trees that the TypeScript host and the Swift one make of the same batches. */
    @Test
    fun goldensMakeTheSameTrees() {
        val files = File(System.getProperty("tessera.root"), "test/native/__goldens__").listFiles()!!.filter { it.extension == "json" }
        var steps = 0
        for (file in files) {
            val host = TesseraHost {}
            for (step in Value.parse(file.readText())["steps"]?.list.orEmpty()) {
                host.apply(json(step["batch"]))
                val tree = ArrayList<String>().also { outline(host.root, 0, it) }
                assertEquals(file.name, step["tree"]!!.list!!.map { it.string }, tree)
                assertEquals(file.name, step["count"]!!.int, host.nodes.size)
                steps++
            }
        }
        assertTrue(steps >= 10)
    }

    @Test
    fun refusesWhatItCannotRead() {
        for (case in fixture("test/native/__goldens__/rejects.json")["rejects"]!!.list!!) {
            assertThrows(json(case), Exception::class.java) { TesseraHost {}.apply(json(case["batch"])) }
        }
        // The one before had props that nothing here reads any more.
        assertThrows(WireError::class.java) { host.apply("""{"v":3,"seq":1,"ops":[]}""") }
    }

    @Test
    fun aBatchThatCannotBeAppliedChangesNothing() {
        host.apply(
            """{"v":4,"seq":1,"ops":[["create",1,"ts:box"],["create",2,"ts:image"],["create",3,"ts:input"],
            ["events",3,["change","submit"]],["insert",1,3,null],["insert",1,2,3],["insert",0,1,null]]}""",
        )
        assertEquals(listOf(2, 3), host.nodes[1]!!.children.map { it.id })
        val field = host.nodes[3]!!
        field.emit("change", mapOf("value" to "Ana"))
        field.emit("blur")
        assertEquals(listOf("""["fire",3,"change",{"value":"Ana"},1]"""), sent)
        assertThrows(WireError::class.java) { host.apply("""{"v":4,"seq":2,"ops":[["remove",2],["insert",1,1,null]]}""") }
        assertEquals(1, host.sequence)
        assertEquals(listOf(2, 3), host.nodes[1]!!.children.map { it.id })
        host.apply("""{"v":4,"seq":2,"ops":[["remove",1]]}""")
        field.emit("submit", mapOf("value" to "Ana"))
        assertEquals(1, sent.size)
        host.apply("""{"v":4,"seq":4,"ops":[]}""")
        assertEquals("""["resync",2]""", sent.last())
        host.apply("""{"v":4,"seq":5,"reset":true,"ops":[]}""")
        assertEquals(1, host.nodes.size)
    }

    @Test
    fun theFocusGoesWithWhatHadIt() {
        host.apply("""{"v":4,"seq":1,"ops":[["create",1,"ts:box"],["create",2,"ts:input"],["create",3,"ts:input"],
            ["insert",1,2,null],["insert",1,3,null],["insert",0,1,null]]}""")
        val (group, field, other) = listOf(1, 2, 3).map { host.nodes[it]!! }
        field.setFocus(true)
        assertTrue(group.holdsFocus && host.root.holdsFocus)
        other.setFocus(true)
        field.setFocus(false)
        assertTrue(group.holdsFocus)
        host.apply("""{"v":4,"seq":2,"ops":[["remove",3]]}""")
        assertFalse(group.holdsFocus || host.root.holdsFocus || other.holdsFocus)
    }

    /** The script drops an event with a number from before it moved the list. */
    @Test
    fun rowsAreToldAgainAfterAMove() {
        host.apply("""{"v":4,"seq":1,"ops":[["create",1,"ts:box"],["create",2,"ts:box"],["create",3,"ts:box"],["events",3,["near"]],
            ["insert",1,3,null],["insert",0,1,null],["insert",0,2,null]]}""")
        val list = host.nodes[3]!!
        list.tellNear(0..3)
        list.tellNear(20..21)
        list.tellNear(1..2)
        assertEquals(2, sent.size)
        host.apply("""{"v":4,"seq":2,"ops":[["insert",2,3,null]]}""")
        assertEquals(listOf("""["fire",3,"near",{"first":0,"last":3},2]""", """["fire",3,"near",{"first":20,"last":21},2]"""), sent.drop(2))
    }

    @Test
    fun onlyWhatScrollsIsAskedTo() {
        host.apply("""{"v":4,"seq":1,"ops":[["create",1,"ts:box"],["props",1,{"style":{"e":[{"c":{},"d":{"overflow":"clip"}}]}}],
            ["insert",0,1,null],["command",9,1,"scrollTo",{"to":"end"}]]}""")
        assertEquals(listOf("""["reply",9,false,"unsupported"]"""), sent)
    }

    @Test
    fun aViewOfTheAppShowsItsOwnFocus() {
        val batch = """{"v":4,"seq":1,"ops":[["create",1,"ts:input"],["insert",0,1,null],
            ["props",1,{"style":{"e":[{"c":{"state":"focus"},"d":{"width":9}}]}}]]}"""
        fun width(host: TesseraHost) = host.run {
            apply(batch)
            nodes[1]!!.setFocus(true)
            resolve(nodes[1]!!, 0, TesseraInherited()).style.placement.width
        }
        assertEquals(Length.Points(9f), width(TesseraHost {}))
        assertEquals(null, width(TesseraHost {}.apply { register("input") { _, _ -> } }))
    }

    @Test
    fun aRangeStaysOnItsSteps() {
        assertEquals("127", spell(onStep(127.39, 0.0, 255.0, 1.0)))
        // As in a browser, the last step may be before the end.
        assertEquals("9", spell(onStep(10.0, 0.0, 10.0, 3.0)))
        assertEquals("0.3", spell(onStep(0.31, 0.0, 1.0, 0.1)))
        assertEquals("-5", spell(onStep(-5.2, -10.0, 10.0, 5.0)))
        assertEquals("100", spell(onStep(100.0, 0.0, 100.0, 1.0)))
    }

    @Test
    fun draftsAreRebased() {
        val field = Editing(InputState("hello", 0, 0))
        field.change("hello!")
        assertFalse(field.receive(InputState("hello", 0, 0)))
        assertEquals("hello!", field.current.text)
        assertTrue(field.receive(InputState("Hello", 0, 1)))
        assertEquals(InputState("Hello!", 2, 1), field.current)
        assertFalse(field.receive(InputState("stale", 2, 0)))
        assertEquals("Hello!", field.current.text)
        // The accent belongs to the letter that was cleared, so all of it stays.
        val accented = Editing(InputState("", 0, 0))
        accented.change("e")
        accented.change("e\u0301")
        assertTrue(accented.receive(InputState("", 1, 1)))
        assertEquals("e\u0301", accented.current.text)
    }

    @Test
    fun aBatchThatCannotBeReadLeavesTheStyles() {
        host.apply("""{"v":4,"seq":1,"ops":[["style",7,{"e":[{"c":{},"d":{"width":1}}]}]]}""")
        for (start in listOf("", """"reset":true,""")) assertThrows(WireError::class.java) {
            host.apply("""{"v":4,"seq":2,$start"ops":[["style",7,{"e":[{"c":{},"d":{"width":2}}]}],["none",1]]}""")
        }
        host.apply("""{"v":4,"seq":2,"ops":[["create",1,"ts:box"],["props",1,{"style":7}],["insert",0,1,null]]}""")
        assertEquals(Length.Points(1f), resolve(host.nodes[1]!!, 0, TesseraInherited()).style.placement.width)
        host.apply("""{"v":4,"seq":3,"ops":[["props",1,{"style":null}]]}""")
        assertEquals(null, host.nodes[1]!!.sheet)
        assertThrows(WireError::class.java) {
            host.apply("""{"v":4,"seq":4,"reset":true,"ops":[["create",1,"ts:box"],["props",1,{"style":7}],["insert",0,1,null]]}""")
        }
    }

    @Test
    fun stylesFollowThemesAndStates() {
        host.apply(
            """{"v":4,"seq":1,"ops":[["props",0,{"${'$'}themes":{
            "root":{"id":"root","space":{"2":8},"color":{"a":{"light":[1,0,0,1],"dark":[0,1,0,1]},"b":{"light":[0,0,1,1],"dark":[0,0,0,1]}}},
            "dense":{"id":"dense","parentId":"root","space":{"2":5}}}}],
            ["style",7,{"e":[{"c":{},"d":{"paddingStart":{"${'$'}token":"space","name":"2"},"background":{"${'$'}token":"color","name":"a"}}},
            {"c":{"interaction":"hover"},"d":{"background":{"${'$'}token":"color","name":"b"}}},
            {"c":{"state":"selected"},"d":{"opacity":0.9,"background":{"${'$'}token":"color","name":"a"}}},
            {"c":{"state":"disabled"},"d":{"opacity":0.5}},{"c":{"state":"loading"},"d":{"opacity":0.1}},
            {"c":{"group":{"state":"press"}},"d":{"scale":2}}]}],
            ["create",1,"ts:box"],["props",1,{"style":7}],["create",2,"ts:box"],["props",2,{"style":{"s":7,"d":{"paddingStart":3}}}],
            ["insert",0,1,null],["insert",0,2,null]]}""",
        )
        val (red, blue) = TesseraColor(1f, 0f, 0f, 1f) to TesseraColor(0f, 0f, 1f, 1f)
        val plain = TesseraInherited()
        fun style(states: Int = 0, inherited: TesseraInherited = plain) = resolve(host.nodes[1]!!, states, inherited).style
        assertEquals(8f, style().arrangement.inset.start)
        assertEquals(5f, style(inherited = plain.copy(themes = listOf("dense"))).arrangement.inset.start)
        assertEquals(3f, resolve(host.nodes[2]!!, 0, plain).style.arrangement.inset.start)
        assertEquals(blue, style(States.HOVER).background)
        assertEquals(red, style(States.HOVER or States.DISABLED).background)
        assertEquals(0.5f, style(States.HOVER or States.DISABLED).opacity)
        assertEquals(red, style(States.HOVER or States.SELECTED).background)
        assertEquals(TesseraColor(0f, 1f, 0f, 1f), style(inherited = plain.copy(isDark = true)).background)
        assertEquals(1f, style(inherited = plain.copy(groups = mapOf("*" to 0))).scale)
        assertEquals(2f, style(inherited = plain.copy(groups = mapOf("*" to States.PRESS))).scale)
    }

    /** The same colour as `mix(fg, bg, 0.28)` of the kit, which `HostTests.swift` checks as well. */
    @Test
    fun mixesInOklab() {
        val mixed = TesseraColor.mixOklab(TesseraColor(0f, 0f, 0f, 1f), TesseraColor(1f, 1f, 1f, 1f), 0.5f)
        assertEquals(0.3885f, mixed.r, 0.002f)
        assertEquals(mixed.r, mixed.b, 0.001f)
    }

    /** A whole page of an app, with every kind of token, condition and prop. */
    @Test
    fun readsAPageOfTheKit() {
        val kit = fixture("Tests/TesseraTests/Fixtures/kit.json")
        for (step in listOf("initial", "press", "updated")) kit[step]?.takeIf { it["ops"] != null }?.let { host.apply(json(it)) }
        assertTrue(host.nodes.size > 20)
        for (node in host.nodes.values) assertNotNull(resolve(node, 0, TesseraInherited()))
    }
}
