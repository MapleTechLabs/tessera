package tessera

import androidx.test.platform.app.InstrumentationRegistry
import java.io.DataInputStream
import java.net.ServerSocket
import java.util.concurrent.LinkedBlockingQueue
import java.util.concurrent.TimeUnit
import kotlin.concurrent.thread
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.flow
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test

/** The engine and the bridge, with scripts of a few lines. */
class ScriptTest {
    private val context = InstrumentationRegistry.getInstrumentation().targetContext
    private val told = LinkedBlockingQueue<String>()
    private val values = MutableStateFlow<Any?>("first")
    private lateinit var script: TesseraScript

    @Before
    fun make() {
        InstrumentationRegistry.getInstrumentation().runOnMainSync {
            script = TesseraScript(context, mapOf("name" to "Ada", "list" to listOf(1, null)), TesseraStorage.locked(context, "test"))
            script.expose("test", mapOf(
                "tell" to TesseraScript.Function.Action { told += json(it) },
                "twice" to TesseraScript.Function.Answer { given ->
                    given[0].double?.times(2) ?: throw IllegalArgumentException("no number")
                },
                "watch" to TesseraScript.Function.Events { values },
                "forget" to TesseraScript.Function.Answer { },
                "fail" to TesseraScript.Function.Events { flow { emit(1); throw IllegalStateException("no events") } },
            ))
            script.onError = { error, _ -> told += "error: $error" }
        }
    }

    @After fun stop() = script.stop()

    private fun run(source: String) = script.start("const { settings, app, ...tessera } = __tessera; const tell = app.test.tell; $source")
    private fun next() = told.poll(10, TimeUnit.SECONDS)

    @Test
    fun hasWhatABrowserHas() {
        run("""
            tell(settings, typeof Intl.NumberFormat, new Intl.NumberFormat("de-DE").format(1234.5))
            const bytes = tessera.encodeUtf8("Pokémon ✨")
            tell(bytes.length, tessera.decodeUtf8(bytes), tessera.decodeUtf8(bytes.subarray(0, 4)), tessera.randomBytes(16).byteLength)
            tell(performance.now() > 0, tessera.decodeUtf8(new Uint8Array(0)))
        """)
        assertEquals("""[{"name":"Ada","list":[1,null]},"function","1.234,5"]""", next())
        assertEquals("""[12,"Pokémon ✨","Pok${'\uFFFD'}",16]""", next())
        assertEquals("""[true,""]""", next())
    }

    @Test
    fun runsThingsInOrder() {
        run("""
            const order = []
            tessera.whenIdle(() => tell("idle", ...order))
            setTimeout((word) => order.push(word), 0, "timer")
            const stopped = setTimeout(() => order.push("stopped"), 0)
            clearTimeout(stopped)
            Promise.resolve().then(() => order.push("promise"))
            order.push("now")
            let ticks = 0
            const every = setInterval(() => { if (++ticks === 3) { clearInterval(every); tell("ticks", ticks) } }, 5)
        """)
        assertEquals("""["idle","now","promise","timer"]""", next())
        assertEquals("""["ticks",3]""", next())
    }

    @Test
    fun callsTheAppAndHearsFromIt() {
        run("""
            app.test.twice(21).then((it) => tell("twice", it))
                .then(() => app.test.twice("x")).catch((error) => tell(error instanceof Error, error.message))
                .then(() => { const stop = app.test.watch((it) => { tell("event", it); if (it === "last") stop() }) })
        """)
        assertEquals("""["twice",42]""", next())
        assertEquals("""[true,"no number"]""", next())
        assertEquals("""["event","first"]""", next())
        values.value = "last"
        assertEquals("""["event","last"]""", next())
        values.value = "more"
        assertEquals(null, told.poll(300, TimeUnit.MILLISECONDS))
    }

    @Test
    fun keepsWhatItStores() {
        run("""
            const { storage } = tessera
            for (const key of storage.keys()) storage.remove(key)
            storage.set("a", "é ✨"); storage.set("b", "2"); storage.remove("b")
            tell(storage.keys(), storage.get("a"), storage.get("b"))
        """)
        assertEquals("""[["a"],"é ✨",null]""", next())
        val raw = context.getSharedPreferences("test", 0).getString("a", null)
        assertTrue("stored as it is", raw != null && "✨" !in raw)
    }

    @Test
    fun handsOverWhatCameEarly() {
        script.open("/early")
        run("""tessera.connect({ receive: (it) => tell("receive", it), receiveMany: (it) => tell("many", it), open: (it) => tell("open", it), leave: (done) => { tell("leave"); done() } })""")
        assertEquals("""["open","/early"]""", next())
        script.leave { told += "left" }
        assertEquals("""["leave"]""", next())
        assertEquals("left", next())
    }

    @Test
    fun reportsWhatNobodyCaught() {
        run("""setTimeout(() => { throw new Error("late") }, 0); Promise.reject(new Error("dropped"))""")
        val both = listOf(next(), next())
        assertTrue("$both", both.any { it.orEmpty().contains("late") } && both.any { it.orEmpty().contains("dropped") })
    }

    /** An `await` listens only after the promise was rejected. */
    @Test
    fun reportsNothingThatWasCaught() {
        run("""
            async function fails() { throw new Error("caught") }
            async function tries() { try { await fails() } catch (error) { tell(error.message) } }
            tries(); Promise.race([Promise.resolve(1), Promise.reject(new Error("late"))]).then((it) => tell(it))
        """)
        assertEquals("""["caught"]""", next())
        assertEquals("[1]", next())
        assertEquals(null, told.poll(300, TimeUnit.MILLISECONDS))
    }

    @Test
    fun reportsAScriptThatCannotBeRead() {
        run("this is no script")
        assertTrue(next().orEmpty().startsWith("error: SyntaxError"))
        // It still runs on, and does not keep anybody waiting.
        script.leave { told += "left" }
        assertEquals("left", next())
    }

    @Test
    fun theAppMayGiveNothingAndFail() {
        run("""app.test.forget().then((it) => tell("forgot", it ?? null)); app.test.fail((it) => tell("event", it))""")
        val all = listOf(next(), next(), next())
        assertTrue("$all", """["forgot",null]""" in all && """["event",1]""" in all && all.any { "no events" in it.orEmpty() })
    }

    @Test
    fun nobodyWaitsForAScriptThatStopped() {
        run("""tessera.connect({ receive: () => {}, open: () => {}, leave: () => tell("leaving") })""")
        script.leave { told += "stopped" }
        assertEquals("""["leaving"]""", next())
        script.stop()
        assertEquals("stopped", next())
        script.leave { told += "after" }
        assertEquals("after", next())
    }

    /** Views may be nested deeply. The usual stack of V8 ends after about ten thousand calls. */
    @Test
    fun hasALargeStack() {
        run("""const deep = (n) => n === 0 ? 0 : 1 + deep(n - 1); tell(deep(40000))""")
        assertEquals("[40000]", next())
    }

    @Test
    fun sendsRequests() {
        val server = ServerSocket(0)
        thread {
            server.accept().use { socket ->
                val (head, asked) = StringBuilder() to DataInputStream(socket.getInputStream())
                // Ends with an error, and not never, where the request does.
                while (!head.endsWith("\r\n\r\n")) head.append(asked.readUnsignedByte().toChar())
                val body = ByteArray(3).also(asked::readFully)
                val answer = "${head.lines()[0]} ${head.contains("x-a: 1", ignoreCase = true)} ${body.toList()}"
                socket.getOutputStream().write("HTTP/1.1 201 Made\r\nX-B: 2\r\nContent-Length: ${answer.length}\r\n\r\n$answer".toByteArray())
            }
        }
        run("""
            tessera.request("POST", "http://127.0.0.1:${server.localPort}/a", { "x-a": "1" }, new Uint8Array([9, 1, 2, 3]).subarray(1),
                (status, headers, body) => tell(status, headers["x-b"], tessera.decodeUtf8(body)), (why) => tell("failed", why))
            tessera.request("GET", "nowhere", {}, null, () => tell("answered"), (why) => tell("failed", typeof why))
        """)
        val both = listOf(next(), next()).map { assertNotNull(it); it!! }.sorted()
        assertEquals(listOf("""["failed","string"]""", """[201,"2","POST /a HTTP/1.1 true [1, 2, 3]"]"""), both)
        server.close()
    }

    /** As after the app's data was moved to another device, which does not have the key. */
    @Test
    fun whatCannotBeUnlockedIsNotListed() {
        val context = InstrumentationRegistry.getInstrumentation().targetContext
        val kept = context.getSharedPreferences("locked", 0).apply { edit().clear().commit() }
        val storage = TesseraStorage.locked(context, "locked")
        storage.write("mine", "one")
        kept.edit().putString("moved", kept.getString("mine", null)).commit()
        assertEquals("one", storage.read("mine"))
        assertEquals(null, storage.read("moved"))
        assertEquals(listOf("mine"), storage.keys())
    }

    @Test
    fun drawsWhatItPosts() {
        run("""tessera.post(JSON.stringify({ v: 4, seq: 1, ops: [["create", 1, "ts:box"], ["events", 1, ["press"]], ["insert", 0, 1, null]] }))
            tessera.connect({ receive: (it) => tell("got", JSON.parse(it)), open: () => {}, drew: (ms, changes) => tell("drew", typeof ms, changes) })""")
        assertEquals("""["drew","number",3]""", next())
        InstrumentationRegistry.getInstrumentation().runOnMainSync { script.host.root.children.single().press() }
        assertEquals("""["got",["fire",1,"press",{},1]]""", next())
    }
}
