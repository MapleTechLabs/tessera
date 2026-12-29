package tessera

import android.app.Activity
import android.content.Context
import android.content.ContextWrapper
import androidx.activity.compose.BackHandler
import androidx.activity.compose.PredictiveBackHandler
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.FastOutSlowInEasing
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxScope
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.WindowInsetsSides
import androidx.compose.foundation.layout.consumeWindowInsets
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.isImeVisible
import androidx.compose.foundation.layout.navigationBars
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.only
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawing
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBars
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.foundation.layout.windowInsetsTopHeight
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.Badge
import androidx.compose.material3.BadgedBox
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.FilledIconButton
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.LocalContentColor
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.ModalBottomSheetProperties
import androidx.compose.material3.NavigationBar
import androidx.compose.material3.NavigationBarItem
import androidx.compose.material3.NavigationBarItemDefaults
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.TopAppBar
import androidx.compose.material3.TopAppBarDefaults
import androidx.compose.material3.pulltorefresh.PullToRefreshBox
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.SideEffect
import androidx.compose.runtime.derivedStateOf
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.runtime.mutableStateMapOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.runtime.snapshots.SnapshotStateMap
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.layout.layout
import androidx.compose.ui.platform.LocalFocusManager
import androidx.compose.ui.platform.LocalView
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.TextRange
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.TextFieldValue
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.core.view.WindowCompat
import kotlin.coroutines.cancellation.CancellationException
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

/** What each page has in its bar, and the headings that may name it. */
internal object Pages {
    /** Known once a batch is applied, so a page has its bar the first time it is drawn. */
    fun note(nodes: Collection<TesseraNode>) {
        val pages = nodes.filter { it.isPage }
        if (pages.isEmpty()) return
        val (bars, headings) = HashMap<TesseraNode, MutableList<Found>>() to HashMap<TesseraNode, MutableList<Found>>()
        for (node in nodes) {
            val into = if (node.isBar) bars else if (node.props["heading"].let { it?.string == "1" || it?.int == 1 }) headings else continue
            val path = ArrayList<Int>()
            var current: TesseraNode? = node
            while (current != null && !current.isPage && !current.isModal) {
                val inner = current
                path += inner.parent?.children?.indexOfFirst { it === inner } ?: 0
                current = inner.parent
            }
            if (current?.isPage == true) into.getOrPut(current) { ArrayList() } += Found(node, path.asReversed())
        }
        for (page in pages) {
            val (its, names) = bars[page].ordered() to headings[page].ordered()
            if (its != page.bars) page.bars = its
            if (names != page.headings) page.headings = names
        }
    }

    private class Found(val node: TesseraNode, val path: List<Int>)

    private fun List<Found>?.ordered() = orEmpty().sortedWith { one, other ->
        one.path.zip(other.path).firstOrNull { (a, b) -> a != b }?.let { (a, b) -> a - b } ?: (one.path.size - other.path.size)
    }.map { it.node }
}

/** Whether this fills the window by itself, under its bars and all. */
internal val TesseraNode.isNavigation get() = (tag == "ts:tabs" || tag == "ts:stack") && host?.renderer(tag) == null
private val TesseraNode.isPage get() = tag == "ts:screen" || parent?.tag == "ts:stack"

/** Those that do not only stand in for content that is still loading. */
private fun TesseraNode.ready(nodes: List<TesseraNode>): List<TesseraNode> {
    val isPlaceholder = host?.isPlaceholder ?: return nodes
    return nodes.filter { node ->
        var next: TesseraNode? = node
        while (next != null && next !== this) {
            if (isPlaceholder(next)) return@filter false
            next = next.parent
        }
        true
    }
}

private fun Context.activity(): Activity? = when (this) {
    is Activity -> this
    is ContextWrapper -> baseContext.activity()
    else -> null
}

/** Keeps what is not shown as it is: it stays composed, and is neither measured nor drawn. */
private fun Modifier.shownIf(isShown: Boolean) = if (isShown) this else layout { _, constraints ->
    layout(constraints.maxWidth, constraints.maxHeight) {}
}

/** `ts:tabs`: the system's navigation bar, under the pages of each tab that was opened. */
@OptIn(ExperimentalLayoutApi::class)
@Composable
internal fun TabsView(node: TesseraNode) {
    val element = resolve(node)
    val view = LocalView.current
    SideEffect {
        val window = view.context.activity()?.window ?: return@SideEffect
        val bars = WindowCompat.getInsetsController(window, view)
        bars.isAppearanceLightStatusBars = !element.isDark
        bars.isAppearanceLightNavigationBars = !element.isDark
    }
    val active = node.string("active")
    val manager = LocalFocusManager.current
    // Or the keyboard would stay for a field on a page that does not show any more.
    var before by remember { mutableStateOf(active) }
    LaunchedEffect(active) {
        if (active != before) manager.clearFocus()
        before = active
    }
    val items = node.props["items"]?.list.orEmpty()
    // As everywhere on Android, going back leads to the first tab before it leaves the app. A stack with pages comes first.
    val first = items.firstOrNull()?.get("name")?.string
    BackHandler(first != null && first != active) { node.emit("select", mapOf("tab" to first)) }
    SystemMaterial(element, element.style.caretColor) {
        Passing(element.passedDown) {
            Box(Modifier.fillMaxSize().background(MaterialTheme.colorScheme.background)) {
                Column(Modifier.fillMaxSize()) {
                    val hasBar = !WindowInsets.isImeVisible && items.isNotEmpty()
                    Box(Modifier.weight(1f).then(if (hasBar) Modifier.consumeWindowInsets(WindowInsets.navigationBars) else Modifier)) {
                        for (stack in node.children) if (stack.tag == "ts:stack") key(stack.id) {
                            val isShown = stack.string("name") == active
                            Box(Modifier.fillMaxSize().shownIf(isShown)) { StackView(stack, isShown) }
                        }
                    }
                    if (hasBar) NavigationBar(containerColor = MaterialTheme.colorScheme.surfaceContainerLow) {
                        for (item in items) {
                            val name = item["name"]?.string.orEmpty()
                            val isActive = name == active
                            val badge = item["badge"]?.string
                            NavigationBarItem(
                                isActive,
                                {
                                    if (!isActive) node.host?.play(TesseraFeedback.Selection)
                                    node.emit("select", mapOf("tab" to name))
                                },
                                {
                                    BadgedBox({ if (badge != null) Badge { Text(badge) } }) { TabIcon(node, item, isActive) }
                                },
                                colors = NavigationBarItemDefaults.colors(selectedIconColor = MaterialTheme.colorScheme.primary),
                                label = {
                                    Text(
                                        item["label"]?.string.orEmpty(), maxLines = 1, overflow = TextOverflow.Ellipsis,
                                        style = MaterialTheme.typography.labelMedium.copy(fontFamily = element.composeTextStyle().fontFamily),
                                    )
                                },
                            )
                        }
                    }
                }
                val overlay = node.slot("overlay")
                if (overlay.isNotEmpty()) Below(overlay, Modifier.align(Alignment.TopCenter).fillMaxWidth())
            }
        }
    }
}

@Composable
private fun TabIcon(node: TesseraNode, item: Value, isActive: Boolean) {
    val symbol = item["symbol"]?.string
    if (symbol != null) return TesseraSymbol(symbol, node.host, size = 24.dp)
    val address = (if (isActive) item["selectedIcon"]?.string else null) ?: item["icon"]?.string ?: return
    TesseraPicture(address, Modifier.size(24.dp), tint = LocalContentColor.current)
}

/** Nodes one below the other, as wide as there is room. */
@Composable
private fun Below(nodes: List<TesseraNode>, modifier: Modifier = Modifier) {
    val policy = remember { BoxPolicy(Arrangement()) }
    androidx.compose.ui.layout.Layout({ Nodes(nodes) }, modifier, policy)
}

/** A page, and how far it has come: 0 is not there yet or gone, and 1 is in its place. */
private class Shown(val node: TesseraNode, start: Float) {
    val place = Animatable(start)
    var isLeaving by mutableStateOf(false)
}

/** `ts:stack`: pages over each other. The script says which there are, and hears when someone goes back. */
@Composable
internal fun StackView(node: TesseraNode, isShown: Boolean = true) {
    val pages = remember { mutableStateListOf<Shown>() }
    val scope = rememberCoroutineScope()
    val wanted = node.content
    val isStill = LocalTesseraInherited.current.isStill
    val manager = LocalFocusManager.current
    val move = tween<Float>(if (isStill) 0 else 300, easing = FastOutSlowInEasing)
    if (pages.isEmpty()) wanted.forEach { pages += Shown(it, 1f) }
    LaunchedEffect(wanted, isShown) {
        // The script may send all of the tree again, with other nodes for the pages there are. They stay where they are.
        for (page in wanted) {
            val known = pages.indexOfFirst { it.node.id == page.id }
            if (known < 0 || pages[known].node === page && !pages[known].isLeaving) continue
            val again = Shown(page, pages[known].place.value)
            pages[known] = again
            scope.launch { again.place.animateTo(1f, move) }
        }
        for (page in wanted) if (pages.none { it.node === page }) {
            // Whatever is not on top is there at once.
            val added = Shown(page, if (page === wanted.last() && isShown && wanted.size > 1) 0f else 1f)
            if (added.place.value == 0f) manager.clearFocus()
            pages.add(pages.indexOfLast { !it.isLeaving } + 1, added)
            scope.launch { added.place.animateTo(1f, move) }
        }
        val order = wanted.withIndex().associate { (index, page) -> page.id to index }
        for (page in pages.toList()) if (page.node.id !in order && !page.isLeaving) {
            page.isLeaving = true
            val isOnTop = page === pages.lastOrNull { !it.isLeaving || it === page }
            scope.launch {
                if (isOnTop && isShown) page.place.animateTo(0f, move)
                pages.remove(page)
            }
        }
        // The script may put a page between two others, or change their places. One that leaves goes from where it is.
        val staying = wanted.mapNotNull { page -> pages.firstOrNull { it.node === page && !it.isLeaving } }.iterator()
        for (index in pages.indices) if (!pages[index].isLeaving && staying.hasNext()) {
            val page = staying.next()
            if (pages[index] !== page) pages[index] = page
        }
    }
    val depth = wanted.size
    PredictiveBackHandler(isShown && depth > 1) { gesture ->
        val top = pages.lastOrNull { !it.isLeaving }
        try {
            gesture.collect { top?.place?.snapTo(1f - it.progress * 0.25f) }
            node.emit("popped", mapOf("depth" to depth - 1))
            // The script may keep a page, such as one with changes that are not saved.
            scope.launch {
                delay(500)
                if (top?.isLeaving == false) top.place.animateTo(1f, move)
            }
        } catch (stopped: CancellationException) {
            scope.launch { top?.place?.animateTo(1f, move) }
            throw stopped
        }
    }
    Box(Modifier.fillMaxSize()) {
        pages.forEachIndexed { index, page ->
            key(page.node.id) {
                val isCovered by remember(index, pages.size) {
                    derivedStateOf { pages.drop(index + 1).any { it.place.value >= 1f && !it.isLeaving } }
                }
                Box(
                    Modifier.fillMaxSize().shownIf(!isCovered).graphicsLayer {
                        val place = page.place.value
                        translationX = (1 - place) * size.width * 0.3f
                        alpha = (place * 1.6f - 0.6f).coerceIn(0f, 1f)
                    },
                ) { ScreenView(page.node, index + 1, isShown && !isCovered && !page.isLeaving) { node.emit("popped", mapOf("depth" to depth - 1)) } }
            }
        }
    }
}

/** What a page keeps in view at its bottom, by the elements that asked for it. */
private val dock = staticCompositionLocalOf<SnapshotStateMap<Int, Docked>?> { null }

private class Docked(val element: TesseraElement, val padding: Edges)

/**
 * Keeps an element's children in view at the bottom of the `screen` it stands on, and takes no room in the page. It is for
 * an element of your own that is sticky or fixed on the web.
 */
@Composable
fun TesseraDocked(element: TesseraElement, padding: Edges = Edges()) {
    val docked = dock.current ?: return
    SideEffect {
        val known = docked[element.id]
        if (known?.element?.node !== element.node || known.padding != padding || known.element.passedDown != element.passedDown) {
            docked[element.id] = Docked(element, padding)
        }
    }
    DisposableEffect(element.id) { onDispose { docked.remove(element.id) } }
}

/** `ts:screen`: one page under the system's bar. */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
internal fun ScreenView(node: TesseraNode, depth: Int, isShown: Boolean, back: () -> Unit = {}) {
    val element = resolve(node)
    val docked = remember { mutableStateMapOf<Int, Docked>() }
    val place = rememberScrollPlace()
    val passed = element.passedDown
    // The page is a box without a place of its own, and its style paints all of the screen.
    val sides = WindowInsets.safeDrawing.only(WindowInsetsSides.Horizontal)
    Column(Modifier.fillMaxSize().paint(element).windowInsetsPadding(sides).imePadding()) {
        CompositionLocalProvider(dock provides docked, LocalPageShown provides isShown) {
            Passing(passed) {
                PageBar(node, passed, place, depth, back)
                Box(Modifier.weight(1f).fillMaxWidth()) { Page(node, element, place) }
                for (part in docked.values.sortedBy { it.element.id }) key(part.element.id) {
                    Passing(part.element.passedDown) { Below(part.element.node.children, Modifier.tesseraInset(part.padding)) }
                }
                val bottom = node.slot("bottom")
                if (bottom.isNotEmpty()) Below(bottom)
                Spacer(Modifier.navigationBarsPadding())
            }
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun BoxScope.Page(node: TesseraNode, element: TesseraElement, place: ScrollPlace) {
    val content = node.content
    if (node.flag("fixed")) return Contents(element.with(element.style.copy(overflow = Overflow.Visible)), content, Modifier.fillMaxSize())
    val page = @Composable { Contents(element, content, Modifier.fillMaxSize(), place) }
    val refresh = node.host?.onRefresh ?: return page()
    var isBusy by remember { mutableStateOf(false) }
    val scope = rememberCoroutineScope()
    PullToRefreshBox(isBusy, {
        scope.launch {
            isBusy = true
            try {
                refresh()
            } finally {
                isBusy = false
            }
        }
    }, Modifier.fillMaxSize()) { page() }
}

/** About how far a page scrolls until its heading is out of view. */
private val HEADING = 72.dp

/** The bar over a page. It alone reads the page's heading, so a change to that does not draw the page again. */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun PageBar(node: TesseraNode, inherited: TesseraInherited, place: ScrollPlace, depth: Int, back: () -> Unit) {
    val bars = node.ready(node.bars)
    val named = bars.map { it.string("title") }.firstOrNull { it.isNotEmpty() } ?: node.string("title")
    val headings = node.ready(node.headings)
    val title = named.ifEmpty { headings.firstOrNull()?.words.orEmpty() }
    fun tools(side: String) = bars.filter { it.string("place").ifEmpty { "trailing" } == side }.flatMap { it.tools(inherited) }
    val (leading, trailing) = tools("leading") to tools("trailing")
    val (first, last) = node.slot("leading") to node.slot("trailing")
    val search = node.ready(node.bars).ifEmpty { node.bars }.firstNotNullOfOrNull { it.search(inherited) }
    val isBare = depth < 2 && named.isEmpty() && leading.isEmpty() && trailing.isEmpty() && first.isEmpty() && last.isEmpty()
    if (isBare && node.bars.isEmpty()) Spacer(Modifier.fillMaxWidth().windowInsetsTopHeight(WindowInsets.statusBars))
    else TopAppBar(
        {
            val density = androidx.compose.ui.platform.LocalDensity.current
            val isScrolled by remember(place) { derivedStateOf { place.y > with(density) { HEADING.toPx() } } }
            AnimatedVisibility(named.isNotEmpty() || isScrolled, enter = fadeIn(), exit = fadeOut()) {
                Text(
                    title, Modifier.semantics { heading() }, maxLines = 1, overflow = TextOverflow.Ellipsis,
                    style = MaterialTheme.typography.titleLarge.copy(
                        fontFamily = inherited.text.compose(node.host).fontFamily, fontWeight = FontWeight.SemiBold,
                    ),
                )
            }
        },
        navigationIcon = {
            Row(verticalAlignment = Alignment.CenterVertically) {
                if (depth > 1) IconButton(back, Modifier.semantics { contentDescription = "Back" }) { TesseraSymbol("arrow.left", node.host, size = 24.dp) }
                TesseraChildren(first)
                BarTools(leading)
            }
        },
        actions = {
            TesseraChildren(last)
            BarTools(trailing)
        },
        colors = TopAppBarDefaults.topAppBarColors(
            containerColor = androidx.compose.ui.graphics.Color.Transparent, scrolledContainerColor = androidx.compose.ui.graphics.Color.Transparent,
        ),
    )
    if (search != null) SearchField(search)
}

/** An element of a bar, with what it takes over from the boxes around it, which are not drawn themselves. */
private class BarTool(val nodes: List<TesseraNode>, val inherited: TesseraInherited)

private val TesseraNode.isRegistered get() = host?.renderer(tag) != null

/** What a `bar` holds for the system's bar, also where boxes stand around it. */
private fun TesseraNode.tools(inherited: TesseraInherited): List<BarTool> = children.flatMap { child ->
    if (child.isBar || (child.tag == "ts:search" && !child.isRegistered)) return@flatMap emptyList()
    val element = resolve(child, 0, inherited)
    when {
        element.style.isHidden == true -> emptyList()
        child.tag == "ts:box" && !child.isModal && !child.isRegistered -> child.tools(element.passedDown)
        else -> listOf(BarTool(listOf(child), inherited))
    }
}

/** The page's search field, which there can be only one of. */
private fun TesseraNode.search(inherited: TesseraInherited): TesseraNode? {
    val element = resolve(this, 0, inherited)
    if (isModal || element.style.isHidden == true) return null
    if (tag == "ts:search" && !isRegistered) return this
    return children.filter { !it.isBar }.firstNotNullOfOrNull { it.search(element.passedDown) }
}

@Composable
private fun BarTools(tools: List<BarTool>) {
    // Menus of the same name are one, wherever in the page their parts stand.
    val joined = ArrayList<BarTool>()
    for (tool in tools) {
        val node = tool.nodes[0]
        val same = joined.indexOfFirst {
            node.tag == "ts:menu" && !node.isRegistered && it.nodes[0].tag == "ts:menu" && node.string("label").isNotEmpty() &&
                it.nodes[0].string("label") == node.string("label")
        }
        if (same < 0) joined += tool else joined[same] = BarTool(joined[same].nodes + node, joined[same].inherited)
    }
    for (tool in joined) key(tool.nodes[0].id) {
        val node = tool.nodes[0]
        Passing(tool.inherited) {
            when (if (node.isRegistered) "" else node.tag) {
                "ts:action" -> BarButton(node, node.string("label"), "", node.string("role") == "prominent", node::press)
                "ts:button" -> BarButton(node, node.string("label"), node.string("words"), false, node::pressFelt)
                "ts:menu" -> BarMenu(tool.nodes)
                else -> TesseraChildren(listOf(node))
            }
        }
    }
}

/** Its symbol, or its words where it has none. */
@Composable
private fun BarButton(node: TesseraNode, label: String, words: String, isProminent: Boolean, press: () -> Unit) {
    val painter = symbol(node.string("symbol"), node.host)
    val isDestructive = node.string("role") == "destructive"
    val tint = if (isDestructive) MaterialTheme.colorScheme.error else MaterialTheme.colorScheme.onSurface
    val named = Modifier.semantics { contentDescription = label.ifEmpty { words } }
    val isOn = !node.flag("disabled")
    when {
        node.flag("busy") -> IconButton(press, named, enabled = isOn) { CircularProgressIndicator(Modifier.size(20.dp), tint, strokeWidth = 2.dp) }
        painter == null -> TextButton(press, enabled = isOn) {
            Text(words.ifEmpty { label }, color = if (isProminent) MaterialTheme.colorScheme.primary else tint, maxLines = 1)
        }
        isProminent -> FilledIconButton(press, named, enabled = isOn) { Icon(painter, null, Modifier.size(24.dp)) }
        else -> IconButton(press, named, enabled = isOn) { Icon(painter, null, Modifier.size(24.dp), tint) }
    }
}

@Composable
private fun BarMenu(nodes: List<TesseraNode>) {
    val inherited = LocalTesseraInherited.current
    var isOpen by remember { mutableStateOf(false) }
    // Whether one of its pickers leaves something out.
    val isActive = nodes.any { node ->
        node.flag("active") || node.children.any { child ->
            child.tag == "ts:picker" && child.flag("narrows") && child.choices.indexOfFirst { it.flag("selected") } > 0
        }
    }
    Box {
        BarButton(nodes[0], nodes[0].string("label"), "", isActive) { isOpen = true }
        DropdownMenu(isOpen, { isOpen = false }) {
            val parts = nodes.flatMap { it.children }.filter { resolve(it, 0, inherited).style.isHidden != true }
            parts.forEachIndexed { index, part ->
                key(part.id) {
                    val isGroup = part.tag == "ts:picker" || part.tag == "ts:choices"
                    if (index > 0 && (isGroup || parts[index - 1].tag != part.tag)) HorizontalDivider()
                    if (isGroup && part.string("label").isNotEmpty()) Text(
                        part.string("label"), Modifier.padding(16.dp, 8.dp), MaterialTheme.colorScheme.onSurfaceVariant,
                        style = MaterialTheme.typography.labelMedium,
                    )
                    when (if (part.isRegistered) "" else part.tag) {
                        "ts:action" -> MenuItem(
                            part.string("label"), part.string("symbol"), part.host,
                            isDestructive = part.string("role") == "destructive", isEnabled = !part.flag("disabled"),
                        ) {
                            isOpen = false
                            part.press()
                        }
                        "ts:picker" -> {
                            val chosen = rememberChosen(part)
                            for (choice in part.choices) ChoiceItem(choice, choice === chosen.shown, !part.flag("disabled")) { chosen.choose(choice) }
                        }
                        "ts:choices" -> for (option in part.props["options"]?.list.orEmpty()) {
                            val value = option["value"]?.string.orEmpty()
                            MenuItem(option["label"]?.string.orEmpty(), option["symbol"]?.string.orEmpty(), part.host, value == part.string("value")) {
                                if (value != part.string("value")) part.emit("select", mapOf("value" to value))
                            }
                        }
                        else -> TesseraChildren(listOf(part))
                    }
                }
            }
        }
    }
}

/** What is typed shows at once, before the script knows of it. */
@Composable
private fun SearchField(node: TesseraNode) {
    val value = node.string("value")
    var typed by remember(node.id) { mutableStateOf(TextFieldValue(value, TextRange(value.length))) }
    val told = remember(node.id) { Told<String>() }
    val focus = LocalFocusManager.current
    LaunchedEffect(node.id, value) {
        if (told.takesBack(value)) return@LaunchedEffect
        told.clear()
        if (typed.text != value) typed = TextFieldValue(value, TextRange(value.length))
    }
    // The script may take several in one turn and repeat only the last.
    LaunchedEffect(node.id, typed.text) {
        delay(Controls.PATIENCE)
        if (told.last == node.string("value")) told.clear()
    }
    fun type(next: TextFieldValue) {
        val isNew = next.text != typed.text
        typed = next
        if (!isNew) return
        told.add(next.text)
        node.emit("change", mapOf("value" to next.text))
    }
    val colors = MaterialTheme.colorScheme
    val style = TesseraTextStyle(size = 16f, font = LocalTesseraInherited.current.text.font).compose(node.host)
    BasicTextField(
        typed, ::type, Modifier.fillMaxWidth().padding(16.dp, 4.dp, 16.dp, 8.dp), textStyle = style.copy(color = colors.onSurface),
        singleLine = true, cursorBrush = SolidColor(colors.primary),
        keyboardOptions = KeyboardOptions(autoCorrectEnabled = false, imeAction = ImeAction.Search),
        keyboardActions = KeyboardActions {
            node.emit("submit", mapOf("value" to typed.text))
            focus.clearFocus()
        },
        decorationBox = { field ->
            Row(
                Modifier.fillMaxWidth().clip(CircleShape).background(colors.surfaceContainerHigh).padding(start = 16.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                TesseraSymbol("magnifyingglass", node.host, tint = colors.onSurfaceVariant)
                Box(Modifier.weight(1f).padding(12.dp, 0.dp), Alignment.CenterStart) {
                    if (typed.text.isEmpty()) Text(node.string("placeholder"), color = colors.onSurfaceVariant, style = style, maxLines = 1)
                    field()
                }
                // It keeps its room, so that the field is as high with words and without.
                IconButton({ type(TextFieldValue("")) }, Modifier.semantics { contentDescription = "Clear" }, enabled = typed.text.isNotEmpty()) {
                    if (typed.text.isNotEmpty()) TesseraSymbol("xmark", node.host, tint = colors.onSurfaceVariant)
                }
            }
        },
    )
}

/** A sheet the script opens and closes. Someone can only ask it to close. */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
internal fun Modal(node: TesseraNode) {
    val element = resolve(node)
    val isOpen = element.style.isHidden != true
    val isPersistent = node.flag("persistent")
    var isShown by remember { mutableStateOf(isOpen) }
    // What it said last: the script may take that away before the sheet is gone.
    var said by remember { mutableStateOf(node.children) }
    if (node.children.isNotEmpty() && said != node.children) said = node.children
    val state = rememberModalBottomSheetState(skipPartiallyExpanded = true, confirmValueChange = {
        it != androidx.compose.material3.SheetValue.Hidden || !isPersistent
    })
    LaunchedEffect(isOpen) {
        if (isOpen) isShown = true
        else if (isShown) {
            state.hide()
            isShown = false
        }
    }
    if (!isShown || !LocalPageShown.current) return
    val scope = rememberCoroutineScope()
    ModalBottomSheet(
        {
            if (isOpen && !isPersistent) node.emit("dismiss")
            // The script may keep it open, and then it comes back.
            scope.launch {
                delay(500)
                if (resolve(node, 0, element.inherited).style.isHidden != true) state.show()
            }
        },
        sheetState = state, containerColor = element.style.background?.color ?: MaterialTheme.colorScheme.surfaceContainerLow,
        properties = ModalBottomSheetProperties(shouldDismissOnBackPress = !isPersistent),
        dragHandle = if (isPersistent) null else ({ androidx.compose.material3.BottomSheetDefaults.DragHandle() }),
    ) { Contents(element, said, Modifier.fillMaxWidth(), rememberScrollPlace()) }
}
