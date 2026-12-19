@file:OptIn(androidx.compose.ui.ExperimentalComposeUiApi::class)
import androidx.compose.foundation.*
import androidx.compose.foundation.interaction.*
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.*
import androidx.compose.runtime.*
import androidx.compose.ui.*
import androidx.compose.ui.draw.*
import androidx.compose.ui.focus.*
import androidx.compose.ui.graphics.*
import androidx.compose.ui.input.key.*
import androidx.compose.ui.layout.*
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.*
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.*
import androidx.compose.ui.window.*
import com.sun.jna.Library
import com.sun.jna.Native
import java.io.File
import java.util.Base64
import org.json.JSONObject

interface NativePlayer : Library {
    fun slice_frame(now: Double, w: Double, h: Double, event: String): String
}

class Host {
    private val player = Native.load("tessera_slice", NativePlayer::class.java)
    var replayTime: Double? = null
    var width = 880.0
    var height = 584.0
    private val assets = JSONObject(File("out/assets.json").readText())
    val art = assets.keys().asSequence().associateWith {
        org.jetbrains.skia.Image.makeFromEncoded(Base64.getDecoder().decode(assets.getString(it))).toComposeImageBitmap()
    }
    var frame by mutableStateOf(JSONObject())
    var hover = ""
    var focus = ""
    init { dispatch("load:" + File("out/program.json").readText()) }
    fun dispatch(event: String = "") {
        frame = JSONObject(player.slice_frame(replayTime ?: System.nanoTime()/1e6, width, height, event))
    }
    fun handle(e: KeyEvent): Boolean {
        if (e.type != KeyEventType.KeyDown) return false
        if ((e.isMetaPressed || e.isCtrlPressed) && e.key == Key.K) {
            dispatch("click:commands")
            return true
        }
        if (!frame.getBoolean("modal") && !(e.key == Key.Enter && focus == "draft")) return false
        val name = when (e.key) {
            Key.DirectionDown -> "ArrowDown"
            Key.DirectionUp -> "ArrowUp"
            Key.Enter -> "Enter"
            Key.Escape -> "Escape"
            Key.Tab -> "Tab"
            else -> return false
        }
        dispatch("key:" + name)
        return true
    }
}

fun JSONObject.color(key: String): Color {
    val n = getLong(key)
    return Color((((n and 255) shl 24) or (n shr 8)).toInt())
}

@Composable fun Part(p: JSONObject, host: Host) {
    val id = p.getString("id")
    val action = p.getString("action")
    val input = p.getString("input")
    val label = p.getString("label")
    val value = p.getString("text")
    val enabled = !p.getBoolean("disabled")
    val shape = RoundedCornerShape(p.getDouble("radius").dp)
    val style = TextStyle(color = p.color("ink"), fontSize = p.getDouble("size").sp,
        fontWeight = if (p.getBoolean("bold")) FontWeight.SemiBold else FontWeight.Normal)
    val interaction = remember { MutableInteractionSource() }
    val clickable = action.isNotEmpty() && enabled
    if (clickable) {
        LaunchedEffect(id) {
            interaction.interactions.collect { change ->
                when (change) {
                    is HoverInteraction.Enter -> { host.hover = id; host.dispatch("hover:" + id) }
                    is HoverInteraction.Exit -> if (host.hover == id) { host.hover = ""; host.dispatch("hover:") }
                    is PressInteraction.Press -> host.dispatch("press:" + id)
                    is PressInteraction.Release, is PressInteraction.Cancel -> host.dispatch("press:")
                }
            }
        }
    }
    val target = if (clickable) Modifier.semantics { contentDescription = label }
        .clickable(interactionSource = interaction, indication = null, role = Role.Button) {
            host.dispatch("click:" + action)
        } else Modifier
    Box(Modifier.offset(p.getDouble("x").dp, p.getDouble("y").dp)
        .requiredSize(p.getDouble("w").dp, p.getDouble("h").dp)
        .graphicsLayer {
            alpha = p.getFloat("opacity")
            scaleX = p.getFloat("scale"); scaleY = scaleX
            rotationZ = p.getFloat("turn")
        }.clip(shape).background(p.color("fill"))
        .border(1.dp, p.color("stroke"), shape).then(target).padding(start = p.getDouble("inset").dp),
        contentAlignment = if (p.getBoolean("centered")) Alignment.Center else Alignment.CenterStart) {
        val bitmap = host.art[p.getString("image")]
        when {
            bitmap != null -> Image(bitmap, null, Modifier.fillMaxSize(), contentScale = ContentScale.Crop)
            input.isNotEmpty() -> {
                val requester = remember { FocusRequester() }
                val ghost = if (value.isEmpty()) label else p.getString("completion")
                BasicText(ghost, Modifier.alpha(.34f), style, maxLines = 1)
                BasicTextField(value, { host.dispatch(input + ":" + it) },
                    Modifier.fillMaxWidth().focusRequester(requester).onFocusChanged {
                        if (it.isFocused || host.focus == input) {
                            host.focus = if (it.isFocused) input else ""
                            host.dispatch("focus:" + host.focus)
                        }
                    }.semantics { contentDescription = label },
                    textStyle = style, singleLine = true, enabled = enabled, cursorBrush = SolidColor(style.color))
                LaunchedEffect(enabled) { if (input == "query" && enabled) requester.requestFocus() }
            }
            value.isNotEmpty() -> BasicText(value, style = style, maxLines = 1, overflow = TextOverflow.Ellipsis)
        }
    }
}

@Composable fun Surface(host: Host) {
    val density = LocalDensity.current.density
    Box(Modifier.fillMaxSize().onSizeChanged {
        val w = it.width / density.toDouble()
        val h = it.height / density.toDouble()
        if (host.width != w || host.height != h) { host.width = w; host.height = h; host.dispatch() }
    }) {
        val parts = host.frame.getJSONArray("nodes")
        for (i in 0 until parts.length()) {
            val p = parts.getJSONObject(i)
            key(p.getString("id")) { Part(p, host) }
        }
    }
    LaunchedEffect(host.frame.getBoolean("more")) {
        while (host.replayTime == null && host.frame.getBoolean("more")) withFrameNanos { host.dispatch() }
    }
}

fun main(args: Array<String>) {
    if (args.firstOrNull() == "--replay") return replay(Host())
    if (args.firstOrNull() == "--smoke") return smoke(Host())
    if (args.firstOrNull() == "--snap") {
        val host = Host()
        for (event in args.drop(2)) host.dispatch(event)
        Thread.sleep(300)
        host.dispatch()
        val scene = ImageComposeScene(880, 584) { Surface(host) }
        val picture = scene.render()
        File(args[1]).writeBytes(picture.encodeToData()!!.bytes)
        scene.close()
        return
    }
    application {
        val host = remember { Host() }
        Window(onCloseRequest = ::exitApplication, title = "Tessera · Compose",
            state = rememberWindowState(width = 880.dp, height = 612.dp),
            onPreviewKeyEvent = host::handle) {
            window.minimumSize = java.awt.Dimension(420, 508)
            Surface(host)
            if (args.firstOrNull() == "--window-smoke") LaunchedEffect(Unit) {
                windowSmoke(host)
                exitApplication()
            }
        }
    }
}
