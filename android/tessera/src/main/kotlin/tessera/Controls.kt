package tessera

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement as Lines
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.selection.toggleable
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ColorScheme
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.FilledTonalButton
import androidx.compose.material3.FilledTonalIconButton
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.SegmentedButton
import androidx.compose.material3.SegmentedButtonDefaults
import androidx.compose.material3.SingleChoiceSegmentedButtonRow
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.compositionLocalOf
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.compositeOver
import androidx.compose.ui.graphics.luminance
import androidx.compose.ui.layout.layout
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.delay

/** Material's colours, made of the app's: what its pages lie on, its words and its accent. */
@Composable
internal fun SystemMaterial(element: TesseraElement, accent: TesseraColor?, content: @Composable () -> Unit) {
    val scheme = remember(element.isDark, element.style.background, element.textStyle.color, accent) {
        scheme(element.isDark, element.style.background?.color, element.textStyle.color?.color, accent?.color)
    }
    MaterialTheme(scheme, content = content)
}

private fun scheme(isDark: Boolean, background: Color?, text: Color?, accent: Color?): ColorScheme {
    val base = if (isDark) darkColorScheme() else lightColorScheme()
    val under = background?.takeIf { it.alpha > 0 }?.compositeOver(if (isDark) Color.Black else Color.White) ?: base.background
    val over = text?.compositeOver(under) ?: base.onBackground
    val main = accent ?: over
    fun raised(share: Float) = over.copy(alpha = share).compositeOver(under)
    val onMain = if (main.luminance() > 0.5f) Color.Black else Color.White
    val soft = main.copy(alpha = 0.16f).compositeOver(under)
    return base.copy(
        primary = main, onPrimary = onMain, primaryContainer = soft, onPrimaryContainer = over, secondary = main,
        onSecondary = onMain, secondaryContainer = soft, onSecondaryContainer = over, background = under, onBackground = over,
        surface = under, onSurface = over, surfaceVariant = raised(0.08f), onSurfaceVariant = over.copy(alpha = 0.65f).compositeOver(under),
        surfaceTint = Color.Transparent, surfaceContainerLowest = under, surfaceContainerLow = raised(0.03f),
        surfaceContainer = raised(0.05f), surfaceContainerHigh = raised(0.07f), surfaceContainerHighest = raised(0.1f),
        outline = raised(0.3f), outlineVariant = raised(0.12f),
    )
}

/** Whether it only holds the place of something that is still loading. */
private val TesseraElement.isBlank get() = textStyle.bars != null
private val TesseraElement.isOff get() = isDisabled || isBlank

/** The app's own face at one of a control's sizes. */
private fun TesseraElement.type(size: Float, weight: Int = 500, color: Color? = null): TextStyle =
    TesseraTextStyle(size = size, weight = weight, font = textStyle.font).compose(node.host).copy(color = color ?: Color.Unspecified)

private val inRows = compositionLocalOf { false }

/** Whether the page around is the one that shows. A sheet is a window of its own, and would stay on top of the next page. */
internal val LocalPageShown = compositionLocalOf { true }
private val corner = RoundedCornerShape(24.dp)

/** The system's own controls, for the elements of `src/native/controls.ts`. An app may register its own view for any. */
internal object Controls {
    /** How long a control shows what someone chose before the script has. */
    const val PATIENCE = 1000L

    val views: Map<String, TesseraRenderer> = mapOf(
        "ts:button" to { element, modifier -> ButtonView(element, modifier.inset(element).untouched(element)) },
        "ts:picker" to { element, modifier -> PickerView(element, modifier.inset(element).untouched(element)) },
        "ts:rows" to { element, modifier -> RowsView(element, modifier.inset(element)) },
        "ts:row" to { element, modifier -> RowView(element, modifier.inset(element).untouched(element)) },
        "ts:toggle" to { element, modifier -> ToggleView(element, modifier.inset(element).untouched(element)) },
        "ts:stepper" to { element, modifier -> StepperView(element, modifier.inset(element).untouched(element)) },
        "ts:confirm" to { element, _ -> ConfirmView(element) },
    )

    /** Their own look has no use for the padding of a style, so it goes around it. */
    private fun Modifier.inset(element: TesseraElement) = tesseraInset(element.style.arrangement.inset)
}

private fun Modifier.named(label: String) = if (label.isEmpty()) this else semantics { contentDescription = label }

@Composable
private fun ButtonView(element: TesseraElement, modifier: Modifier) {
    val node = element.node
    val words = element.string("words")
    val (symbol, trailing) = element.string("symbol") to element.string("trailingSymbol")
    val isDestructive = element.string("role") == "destructive"
    val isSmall = element.string("size") == "small"
    val content: @Composable () -> Unit = {
        if (element.flag("busy")) CircularProgressIndicator(Modifier.size(18.dp), color = androidx.compose.material3.LocalContentColor.current, strokeWidth = 2.dp)
        else TesseraSymbol(symbol, node.host)
        if (words.isNotEmpty()) Text(words, style = element.type(15f), maxLines = 1, overflow = TextOverflow.Ellipsis)
        TesseraSymbol(trailing, node.host)
    }
    val colors = MaterialTheme.colorScheme
    val wide = if (element.flag("wide")) Modifier.tesseraPlacement(element.style.placement.copy(width = Length.Fraction(1f))) else Modifier
    val placed = modifier.then(wide).named(element.string("label")).alpha(if (element.isBlank) 0.4f else 1f)
    if (words.isEmpty()) return when (element.string("look")) {
        "plain" -> IconButton(node::pressFelt, placed, enabled = !element.isOff) { content() }
        else -> FilledTonalIconButton(node::pressFelt, placed, enabled = !element.isOff) { content() }
    }
    val sized = placed.heightIn(min = if (isSmall) 36.dp else 48.dp)
    val padding = if (isSmall) ButtonDefaults.TextButtonContentPadding else ButtonDefaults.ContentPadding
    val row: @Composable () -> Unit = {
        Row(horizontalArrangement = Lines.spacedBy(6.dp), verticalAlignment = Alignment.CenterVertically) { content() }
    }
    when (element.string("look")) {
        "plain" -> TextButton(
            node::pressFelt, sized, enabled = !element.isOff, contentPadding = padding,
            colors = ButtonDefaults.textButtonColors(contentColor = if (isDestructive) colors.error else colors.primary),
        ) { row() }
        "bordered" -> FilledTonalButton(
            node::pressFelt, sized, enabled = !element.isOff, contentPadding = padding,
            colors = ButtonDefaults.filledTonalButtonColors(contentColor = if (isDestructive) colors.error else colors.primary),
        ) { row() }
        else -> Button(
            node::pressFelt, sized, enabled = !element.isOff, contentPadding = padding,
            colors = if (isDestructive) ButtonDefaults.buttonColors(colors.error, colors.onError) else ButtonDefaults.buttonColors(),
        ) { row() }
    }
}

/** What someone chose of the `choice`s of an element. One shows at once, before the script has drawn it. */
internal class Chosen(val shown: TesseraNode?, val choose: (TesseraNode) -> Unit)

@Composable
internal fun rememberChosen(node: TesseraNode): Chosen {
    // By their ids, since the choices may change places meanwhile.
    val told = remember { Told<Int>() }
    var asked by remember { mutableIntStateOf(0) }
    val chosen = node.choices.firstOrNull { it.flag("selected") }?.id
    LaunchedEffect(chosen) {
        if (chosen == null || !told.takesBack(chosen)) told.clear()
        asked++
    }
    LaunchedEffect(asked) {
        if (told.last == null) return@LaunchedEffect
        delay(Controls.PATIENCE)
        told.clear()
        asked++
    }
    val id = asked.let { told.last } ?: chosen
    val shown = node.choices.firstOrNull { it.id == id } ?: node.choices.firstOrNull { it.id == chosen }
    return Chosen(shown) { choice ->
        if (choice === shown) return@Chosen
        told.add(choice.id)
        asked++
        choice.press()
    }
}

@Composable
private fun PickerView(element: TesseraElement, modifier: Modifier) {
    val node = element.node
    val choices = node.choices
    val chosen = rememberChosen(node)
    // About what fits side by side on the narrowest phone.
    val isShort = choices.size <= 5 && (choices.maxOfOrNull { it.string("label").length } ?: 0) * choices.size <= 36
    if (isShort) return SingleChoiceSegmentedButtonRow(modifier.named(element.string("label")).fillMaxWidth().alpha(if (element.isBlank) 0.4f else 1f)) {
        choices.forEachIndexed { index, choice ->
            SegmentedButton(
                choice === chosen.shown,
                {
                    element.play(TesseraFeedback.Selection)
                    chosen.choose(choice)
                },
                SegmentedButtonDefaults.itemShape(index, choices.size), enabled = !element.isOff, icon = {},
            ) { Text(choice.string("label"), style = element.type(14f), maxLines = 1, overflow = TextOverflow.Ellipsis) }
        }
    }
    var isOpen by remember { mutableStateOf(false) }
    Row(
        modifier.fillMaxWidth().clip(corner).background(MaterialTheme.colorScheme.surfaceContainer)
            .clickable(!element.isOff) { isOpen = true }.heightIn(min = 48.dp).padding(horizontal = 16.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Text(element.string("label"), Modifier.weight(1f), style = element.type(16f))
        // A long choice leaves room for the label.
        Box(Modifier.layout { view, room ->
            val shown = view.measure(if (room.hasBoundedWidth) room.copy(minWidth = 0, maxWidth = room.maxWidth * 3 / 5) else room)
            layout(shown.width, shown.height) { shown.place(0, 0) }
        }) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Text(
                    chosen.shown?.string("label").orEmpty(), Modifier.weight(1f, fill = false), MaterialTheme.colorScheme.primary,
                    maxLines = 1, overflow = TextOverflow.Ellipsis, style = element.type(16f),
                )
                TesseraSymbol("chevron.down", node.host, tint = MaterialTheme.colorScheme.primary)
            }
            DropdownMenu(isOpen, { isOpen = false }) {
                for (choice in choices) ChoiceItem(choice, choice === chosen.shown) {
                    isOpen = false
                    chosen.choose(choice)
                }
            }
        }
    }
}

@Composable
internal fun ChoiceItem(choice: TesseraNode, isChosen: Boolean, isEnabled: Boolean = true, choose: () -> Unit) =
    MenuItem(choice.string("label"), choice.string("symbol"), choice.host, isChosen, isEnabled = isEnabled, onClick = choose)

@Composable
internal fun MenuItem(
    label: String, symbol: String, host: TesseraHost?, isChosen: Boolean = false, isDestructive: Boolean = false, isEnabled: Boolean = true,
    onClick: () -> Unit,
) = DropdownMenuItem(
    { Text(label, color = if (isDestructive) MaterialTheme.colorScheme.error else Color.Unspecified) }, onClick,
    Modifier.semantics { if (isChosen) selected = true }, enabled = isEnabled,
    leadingIcon = if (symbol.isEmpty()) null else ({ TesseraSymbol(symbol, host) }),
    trailingIcon = if (!isChosen) null else ({ TesseraSymbol("checkmark", host, tint = MaterialTheme.colorScheme.primary) }),
)

/** Rows in one rounded group, as in the system's settings. */
@Composable
private fun RowsView(element: TesseraElement, modifier: Modifier) {
    val rows = element.node.children
    CompositionLocalProvider(inRows provides true) {
        Column(modifier.fillMaxWidth().clip(corner).background(MaterialTheme.colorScheme.surfaceContainer).named(element.string("label"))) {
            for (row in rows) androidx.compose.runtime.key(row.id) {
                Alone(row, Modifier.fillMaxWidth(), isStretched = true)
                if (row !== rows.last()) {
                    HorizontalDivider(Modifier.padding(start = if (row.string("symbol").isEmpty()) 16.dp else 54.dp))
                }
            }
        }
    }
}

/** The words of a row, over its explanation. */
@Composable
private fun RowWords(element: TesseraElement, modifier: Modifier) {
    val detail = element.string("detail")
    Column(modifier.alpha(if (element.isBlank) 0.3f else 1f), Lines.spacedBy(2.dp)) {
        Text(element.string("label"), style = element.type(16f), color = MaterialTheme.colorScheme.onSurface)
        if (detail.isNotEmpty()) {
            Text(detail, style = element.type(14f, 400), color = MaterialTheme.colorScheme.onSurfaceVariant)
        }
    }
}

@Composable
private fun RowView(element: TesseraElement, modifier: Modifier) {
    val (node, symbol) = element.node to element.string("symbol")
    val leadsOn = element.string("kind") == "next"
    Row(
        modifier.fillMaxWidth().clickable(!element.isOff) {
            if (!leadsOn) element.play(TesseraFeedback.Selection)
            node.press()
        }.semantics { if (element.isSelected) selected = true }.alpha(if (element.isDisabled) 0.4f else 1f)
            .heightIn(min = 48.dp).padding(16.dp, 12.dp),
        Lines.spacedBy(12.dp), Alignment.CenterVertically,
    ) {
        if (symbol.isNotEmpty()) Box(Modifier.width(26.dp), Alignment.Center) { TesseraSymbol(symbol, node.host, size = 22.dp, tint = MaterialTheme.colorScheme.primary) }
        RowWords(element, Modifier.weight(1f))
        if (leadsOn) TesseraSymbol("chevron.right", node.host, tint = MaterialTheme.colorScheme.outline)
        else if (element.isSelected) TesseraSymbol("checkmark", node.host, tint = MaterialTheme.colorScheme.primary)
    }
}

@Composable
private fun ToggleView(element: TesseraElement, modifier: Modifier) {
    val isOn = element.flag("checked")
    val told = remember { Told<Boolean>() }
    var asked by remember { mutableIntStateOf(0) }
    LaunchedEffect(isOn) {
        if (!told.takesBack(isOn)) told.clear()
        asked++
    }
    LaunchedEffect(asked) {
        if (told.last == null) return@LaunchedEffect
        delay(Controls.PATIENCE)
        told.clear()
        asked++
    }
    val shown = asked.let { told.last } ?: isOn
    val turn = { next: Boolean ->
        told.add(next)
        asked++
        element.emit("change", mapOf("checked" to next))
    }
    val ground = if (inRows.current) Color.Transparent else MaterialTheme.colorScheme.surfaceContainer
    Row(
        modifier.fillMaxWidth().clip(corner).background(ground)
            .toggleable(shown, enabled = !element.isOff, role = Role.Switch, onValueChange = turn).padding(16.dp, 8.dp),
        Lines.spacedBy(12.dp), Alignment.CenterVertically,
    ) {
        RowWords(element, Modifier.weight(1f))
        Switch(shown, null, enabled = !element.isOff)
    }
}

/** A count and its two buttons. The script says what the next one is. */
@Composable
private fun StepperView(element: TesseraElement, modifier: Modifier) {
    val count = element.number("count")?.toInt() ?: 0
    val most = element.number("most")?.toInt() ?: Int.MAX_VALUE
    val label = element.string("label")
    Row(
        modifier.semantics { if (label.isNotEmpty()) contentDescription = label; stateDescription = "$count" }
            .alpha(if (element.isBlank) 0.4f else 1f),
        Lines.spacedBy(4.dp), Alignment.CenterVertically,
    ) {
        fun step(event: String) {
            element.play(TesseraFeedback.Selection)
            element.emit(event)
        }
        FilledTonalIconButton({ step("remove") }, Modifier.named("Decrease"), enabled = !element.isOff && count > 0) { TesseraSymbol("minus", element.node.host) }
        Text("$count", Modifier.padding(horizontal = 8.dp), style = element.type(18f, 600))
        FilledTonalIconButton({ step("add") }, Modifier.named("Increase"), enabled = !element.isOff && count < most) { TesseraSymbol("plus", element.node.host) }
    }
}

/** The system's dialog. It closes as someone answers, though the script may still be busy with the answer. */
@Composable
private fun ConfirmView(element: TesseraElement) {
    val isOpen = element.flag("open")
    var isAnswered by remember(isOpen) { mutableStateOf(false) }
    if (!isOpen || isAnswered || !LocalPageShown.current) return
    val answer = { event: String ->
        isAnswered = true
        element.emit(event)
    }
    val detail = element.string("detail")
    AlertDialog(
        { answer("dismiss") },
        {
            TextButton(
                { answer("confirm") },
                colors = ButtonDefaults.textButtonColors(
                    contentColor = if (element.flag("destructive")) MaterialTheme.colorScheme.error else MaterialTheme.colorScheme.primary,
                ),
            ) { Text(element.string("action")) }
        },
        dismissButton = {
            TextButton({ answer("dismiss") }) {
                Text(element.string("cancel").ifEmpty { androidx.compose.ui.res.stringResource(android.R.string.cancel) })
            }
        },
        title = { Text(element.string("title")) },
        text = if (detail.isEmpty()) null else ({ Text(detail) }),
    )
}
