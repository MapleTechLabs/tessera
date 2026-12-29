package tessera

import android.content.Context
import android.content.Intent
import android.net.Uri
import android.provider.Settings
import android.util.Log
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.foundation.clickable
import androidx.compose.foundation.combinedClickable
import androidx.compose.foundation.hoverable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.collectIsFocusedAsState
import androidx.compose.foundation.interaction.collectIsHoveredAsState
import androidx.compose.foundation.interaction.collectIsPressedAsState
import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.absolutePadding
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.ripple
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.input.pointer.PointerEventPass
import androidx.compose.ui.input.pointer.changedToDown
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalView
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.isTraversalGroup
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.unit.dp

/** Draws the view of a script. `text` is the type of words whose style does not say, such as the app's own face. */
@Composable
fun TesseraView(host: TesseraHost, modifier: Modifier = Modifier, text: TesseraTextStyle = TesseraTextStyle()) {
    val (context, view) = LocalContext.current to LocalView.current
    DisposableEffect(host, view) {
        host.view = view
        onDispose { if (host.view === view) host.view = null }
    }
    val isStill = remember(context) { Settings.Global.getFloat(context.contentResolver, Settings.Global.ANIMATOR_DURATION_SCALE, 1f) == 0f }
    val top = host.root.children.firstOrNull { it.isNavigation }
    val isDark = when (host.root.first({ it.tag == "ts:stack" }) { it.tag == "ts:tabs" }?.string("scheme")) {
        "light" -> false
        "dark" -> true
        else -> isSystemInDarkTheme()
    }
    val inherited = TesseraInherited(
        text = text.over(TesseraTextStyle(color = if (isDark) TesseraColor(1f, 1f, 1f, 1f) else TesseraColor(0f, 0f, 0f, 1f))),
        isDark = isDark, isRegular = LocalConfiguration.current.screenWidthDp >= 600, isStill = isStill,
    )
    Passing(inherited) {
        val root = resolve(host.root)
        SystemMaterial(root, null) {
            if (top != null) Passing(root.passedDown) { androidx.compose.foundation.layout.Box(modifier.fillMaxSize()) { ElementView(top) } }
            else Contents(root, host.root.children, modifier)
        }
    }
}

/** Has the system open an address, if anything there can. */
internal fun Context.openAddress(address: String) {
    // Also what may not be shared, or is somebody else's: the address may come from anywhere.
    runCatching { startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(address)).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)) }
        .onFailure { Log.w("Tessera", "Nothing opens this address", it) }
}

/** Draws one element: by the view registered for its tag, or as Tessera does. */
@Composable
internal fun ElementView(node: TesseraNode) {
    val renderer = node.host?.renderer(node.tag)
    if (renderer != null) return Registered(node, renderer)
    when (node.tag) {
        "#text" -> BareText(node)
        "ts:text" -> TextView(node)
        "ts:pressable" -> PressableView(node)
        "ts:image" -> PictureView(node)
        "ts:input" -> InputView(node)
        "ts:slot" -> Nodes(node.children)
        "ts:tabs" -> TabsView(node)
        "ts:stack" -> StackView(node)
        "ts:screen" -> ScreenView(node, depth = 1, isShown = true)
        // The page it is on draws it in its bar.
        "ts:bar" -> {}
        else -> Controls.views[node.tag]?.let { Registered(node, it) } ?: if (node.isModal) Modal(node) else BoxView(node)
    }
}

@Composable
private fun Registered(node: TesseraNode, renderer: TesseraRenderer) {
    val element = resolve(node)
    if (element.style.isHidden == true) return
    Passing(element.passedDown) {
        // One that is no box is not a thing of its own: its children stand where it does.
        renderer(element, if (node.host?.isBox(node.tag) == false) Modifier else Modifier.stylePlacement(element.style.placement))
    }
}

/** Makes any view of Compose this element's box: its background and border, and its padding inside of them. */
@Composable
fun Modifier.tesseraSurface(element: TesseraElement): Modifier {
    val inset = element.style.arrangement.inset
    return paint(element).padding(inset.start.dp, inset.top.dp, inset.end.dp, inset.bottom.dp)
}

/** The type of the element's words, for texts of Compose. */
fun TesseraElement.composeTextStyle() = textStyle.compose(node.host)

private fun TesseraNode.tracksHover() = props["group"] != null || (sheet?.states ?: 0) and States.HOVER != 0

/** Notices a mouse over an element whose style shows that. */
@Composable
internal fun hovering(node: TesseraNode): Pair<Modifier, Int> {
    if (!node.tracksHover()) return Modifier to 0
    val source = remember { MutableInteractionSource() }
    return Modifier.hoverable(source) to if (source.collectIsHoveredAsState().value) States.HOVER else 0
}

/** Lets no touch reach what is in it where the style says so, while a finger can still scroll the page from there. */
internal fun Modifier.untouched(element: TesseraElement, isDragged: Boolean = false): Modifier =
    if (!element.ignoresTouches) this else pointerInput(isDragged) {
        awaitPointerEventScope {
            while (true) for (touch in awaitPointerEvent(PointerEventPass.Initial).changes) {
                if (isDragged || touch.changedToDown()) touch.consume()
            }
        }
    }

/** A box with its children, and every element that nothing else is known of. */
@Composable
private fun BoxView(node: TesseraNode) {
    val (tracking, states) = hovering(node)
    val element = resolve(node, states)
    if (element.style.isHidden == true) return
    if (element.style.isContents) return Passing(element.passedDown) { Nodes(node.children) }
    val label = node.string("label")
    var modifier = Modifier.stand(element).then(tracking)
    if (label.isNotEmpty()) modifier = modifier.semantics { contentDescription = label; isTraversalGroup = true }
    val disclosure = node.string("disclosure")
    if (disclosure.isEmpty()) return Contents(element, node.children, modifier)
    var isOpen by rememberSaveable { mutableStateOf(false) }
    Column(modifier) {
        val type = element.textStyle
        WordsView(
            rememberWords(AnnotatedString((if (isOpen) "▾  " else "▸  ") + disclosure), type, node.host), type,
            Modifier.untouched(element).clickable { isOpen = !isOpen }.padding(vertical = 8.dp),
        )
        AnimatedVisibility(isOpen) { Contents(element, node.children, Modifier) }
    }
}

/** Anything that can be pressed: a button, a link, or a card that is one. */
@Composable
private fun PressableView(node: TesseraNode) {
    val source = remember { MutableInteractionSource() }
    val isPressed by source.collectIsPressedAsState()
    val isFocused by source.collectIsFocusedAsState()
    val isHovered by source.collectIsHoveredAsState()
    var states = if (isPressed) States.PRESS else 0
    if (isHovered) states = states or States.HOVER
    if (isFocused) states = states or States.FOCUS
    var wasHovered by remember { mutableStateOf(false) }
    LaunchedEffect(isHovered) {
        if (isHovered == wasHovered) return@LaunchedEffect
        wasHovered = isHovered
        node.emit("hover", mapOf("active" to isHovered))
    }
    DisposableEffect(isFocused) {
        node.setFocus(isFocused)
        onDispose { node.setFocus(false) }
    }
    val element = resolve(node, states).arrangedInline()
    if (element.style.isHidden == true) return
    // A style that shows the press itself has no use for the system's.
    val showsPress = (node.sheet?.states ?: 0) and States.PRESS != 0 || node.props["group"] != null
    var modifier = Modifier.stand(element)
    if (!showsPress) modifier = modifier.clip(CornersShape(element.style.corners))
    val (label, isOpen) = node.string("label") to node.props["expanded"]?.boolean
    modifier = modifier.combinedClickable(
        source, if (showsPress) null else ripple(), enabled = !element.isDisabled && !element.ignoresTouches,
        role = if (node.string("href").isEmpty()) Role.Button else null, hapticFeedbackEnabled = false,
        onLongClick = if ("longPress" !in node.events) null else ({
            if (node.string("feedback") != "none") node.host?.play(TesseraFeedback.Medium)
            node.emit("longPress")
        }),
        onClick = node::pressFelt,
    ).semantics(mergeDescendants = true) {
        if (label.isNotEmpty()) contentDescription = label
        if (element.isSelected) selected = true
        if (node.flag("mixed")) stateDescription = "Mixed"
        else if (isOpen != null) stateDescription = if (isOpen) "Expanded" else "Collapsed"
    }
    Contents(element, node.children, modifier)
}

/** A pressable that names no layout holds its children as a line of text would. */
private fun TesseraElement.arrangedInline(): TesseraElement {
    if (style.hasLayout) return this
    val isLine = node.children.size > 1 && node.children.all { it.tag in setOf("ts:text", "ts:image", "#text") }
    style.arrangement = if (isLine) {
        style.arrangement.copy(direction = Arrangement.Direction.Row, align = Side.Center, justify = Side.Center, wraps = true)
    } else {
        style.arrangement.copy(justify = Side.Center)
    }
    return this
}
