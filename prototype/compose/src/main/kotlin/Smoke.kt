@file:OptIn(androidx.compose.ui.ExperimentalComposeUiApi::class)
import androidx.compose.runtime.snapshots.Snapshot
import androidx.compose.ui.ImageComposeScene
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.input.pointer.PointerEventType
import kotlinx.coroutines.delay
import kotlinx.coroutines.withTimeout

fun smoke(host: Host) {
    val scene = ImageComposeScene(880, 584) { Surface(host) }
    fun step() { scene.render().close() }
    fun part(id: String) = host.parts.first { it.props.getString("id") == id }
    fun tap(id: String) {
        val n = part(id).pose
        val point = Offset(n.getFloat("x") + n.getFloat("w")/2, n.getFloat("y") + n.getFloat("h")/2)
        for (type in listOf(PointerEventType.Move, PointerEventType.Press, PointerEventType.Release)) {
            scene.sendPointerEvent(type, point)
            step()
        }
    }
    try {
        step()
        tap("messages")
        check(part("heading").props.getString("text") == "Messages")
        tap("appearance")
        tap("theme:Tide")
        tap("dark")
        Thread.sleep(200)
        step()
        check(host.rgba(part("send").pose.get("fill")) == 0x269fa5ffL)
        tap("commands")
        check(host.frame.getBoolean("modal"))
        Thread.sleep(250)
        step()
        tap("row:2")
        check(!host.frame.getBoolean("modal"))
        check(part("heading").props.getString("text") == "Keyboard shortcuts")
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
            // There is no window dispatcher in the offscreen scene. Deliver
            // state changes before recomposing at this fixed timestamp.
            Snapshot.sendApplyNotifications()
            scene.render().close()
            scene.render().use {
                java.io.File("out/compose/frame_%04d.png".format(i)).writeBytes(it.encodeToData()!!.bytes)
            }
        }
    } finally { scene.close() }
}

suspend fun windowSmoke(host: Host) {
    // Observe the real frame pump. Never call dispatch("") to force completion.
    suspend fun settled() = withTimeout(4000L) {
        while (host.more) delay(10)
    }
    repeat(3) { i ->
        host.dispatch("click:commands")
        settled()
        withTimeout(4000L) { while (host.focus != "query") delay(10) }
        check(host.frame.getBoolean("modal"))
        host.dispatch("key:Escape")
        if (i == 1) {
            host.dispatch("click:commands")
            settled()
            check(host.frame.getInt("cancels") == 1 && host.frame.getInt("releases") == i)
            host.dispatch("key:Escape")
        }
        settled()
        check(host.frame.getInt("releases") == i + 1 && !host.frame.getBoolean("modal"))
    }
    println("Compose window: editor focus, frame scheduling, cancelled exit and three releases passed")
}
