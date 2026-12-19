@file:OptIn(androidx.compose.ui.ExperimentalComposeUiApi::class)
import androidx.compose.ui.ImageComposeScene
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.input.pointer.PointerEventType
import org.json.JSONObject

fun smoke(host: Host) {
    val scene = ImageComposeScene(880, 584) { Surface(host) }
    fun step() { scene.render().close() }
    fun part(id: String) = host.frame.getJSONArray("nodes")
        .map { it as JSONObject }.first { it.getString("id") == id }
    fun tap(id: String) {
        val n = part(id)
        val point = Offset(n.getFloat("x") + n.getFloat("w")/2, n.getFloat("y") + n.getFloat("h")/2)
        for (type in listOf(PointerEventType.Move, PointerEventType.Press, PointerEventType.Release)) {
            scene.sendPointerEvent(type, point)
            step()
        }
    }
    try {
        step()
        tap("messages")
        check(part("heading").getString("text") == "Messages")
        tap("appearance")
        tap("theme:Tide")
        tap("dark")
        Thread.sleep(200)
        step()
        check(part("send").getLong("fill") == 0x269fa5ffL)
        tap("commands")
        check(host.frame.getBoolean("modal"))
        Thread.sleep(250)
        step()
        tap("row:2")
        check(!host.frame.getBoolean("modal"))
        check(part("heading").getString("text") == "Keyboard shortcuts")
        println("Compose: native pointer routing, navigation, palette and modal selection passed")
    } finally { scene.close() }
}

fun replay(host: Host) {
    host.replayTime = 0.0
    host.dispatch("load:" + java.io.File("out/program.json").readText())
    val events = org.json.JSONArray(java.io.File("out/events.json").readText())
    val scene = ImageComposeScene(880, 584) { Surface(host) }
    try {
        for (i in 0 until events.length()) {
            host.replayTime = i * 1000.0 / 30
            host.dispatch(events.getString(i))
            // Flush pending recomposition before reading pixels at this fixed instant.
            scene.render().close()
            scene.render().use {
                java.io.File("out/compose/frame_%04d.png".format(i)).writeBytes(it.encodeToData()!!.bytes)
            }
        }
    } finally { scene.close() }
}

suspend fun windowSmoke(host: Host) {
    // Drive the real desktop frame pump, including the hand-off to the editor.
    kotlinx.coroutines.delay(360)
    host.dispatch("click:commands")
    kotlinx.coroutines.delay(520)
    check(host.frame.getBoolean("modal") && !host.frame.getBoolean("more"))
    check(host.focus == "query")
    host.dispatch("key:Escape")
    kotlinx.coroutines.delay(350)
    check(host.frame.getInt("releases") == 1 && !host.frame.getBoolean("more"))
    println("Compose window: editor focus, frame scheduling and exit release passed")
}
