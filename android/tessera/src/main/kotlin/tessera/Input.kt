package tessera

import android.net.Uri
import android.webkit.MimeTypeMap
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.Button
import androidx.compose.material3.DatePicker
import androidx.compose.material3.DatePickerDialog
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.SelectableDates
import androidx.compose.material3.Slider
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.TimePicker
import androidx.compose.material3.rememberDatePickerState
import androidx.compose.material3.rememberTimePickerState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.autofill.ContentType
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.layout.IntrinsicMeasurable
import androidx.compose.ui.layout.IntrinsicMeasureScope
import androidx.compose.ui.layout.Layout
import androidx.compose.ui.layout.Measurable
import androidx.compose.ui.layout.MeasurePolicy
import androidx.compose.ui.layout.MeasureScope
import androidx.compose.ui.platform.LocalFocusManager
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.contentType
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.TextRange
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.text.input.TextFieldValue
import androidx.compose.ui.text.input.VisualTransformation
import androidx.compose.ui.unit.Constraints
import androidx.compose.ui.unit.dp
import java.math.BigDecimal
import java.math.RoundingMode
import java.time.Instant
import java.time.LocalDate
import java.time.LocalDateTime
import java.time.LocalTime
import java.time.ZoneOffset
import java.time.format.DateTimeFormatter
import kotlinx.coroutines.delay

/** Padding that the layout of Tessera sees through: the view inside is asked for its size without it. */
internal fun Modifier.tesseraInset(inset: Edges) = padding(inset.start.dp, inset.top.dp, inset.end.dp, inset.bottom.dp)

/** `ts:input`, painted by its style. */
@Composable
internal fun InputView(node: TesseraNode) {
    val (tracking, states) = hovering(node)
    val element = resolve(node, states)
    if (element.style.isHidden == true) return
    val modifier = Modifier.stand(element).then(tracking)
    when (node.string("kind")) {
        "range" -> Range(node, modifier.tesseraInset(element.style.arrangement.inset).untouched(element, isDragged = true))
        "date", "time", "dateTime" -> Moment(node, modifier.tesseraInset(element.style.arrangement.inset).untouched(element))
        "file" -> Files(node, modifier.tesseraInset(element.style.arrangement.inset).untouched(element))
        else -> Field(node, element, modifier)
    }
}

@Composable
private fun Field(node: TesseraNode, element: TesseraElement, modifier: Modifier) {
    val state = InputState.of(node)
    val value = node.string("value")
    // The node keeps what was typed, for when the field is made anew: as the phone turns, or after it was hidden.
    var draft by remember {
        if (node.typed == null) node.valueBefore = value
        if (state != null && node.editing == null) node.editing = Editing(state)
        mutableStateOf(node.typed ?: TextFieldValue(state?.text ?: value).atEnd())
    }
    val told = remember { Told<String>() }
    val focus = remember { FocusRequester() }
    val manager = LocalFocusManager.current
    var isFocused by remember { mutableStateOf(false) }
    val kind = node.string("kind")

    fun keep(next: TextFieldValue) {
        draft = next
        node.typed = next
    }

    fun show(text: String) {
        if (text != draft.text) keep(TextFieldValue(text).atEnd())
    }

    fun type(value: TextFieldValue) {
        val limit = node.number("maxLength")?.toInt()?.takeIf { it > 0 }
        val next = if (limit != null && value.text.length > limit) value.copy(value.text.take(limit)) else value
        val isNew = next.text != draft.text
        keep(next)
        if (!isNew) return
        val field = node.editing
        if (field != null) {
            field.change(next.text)
            node.emit("edit", field.current.payload)
        } else {
            if ("change" in node.events) told.add(next.text)
            node.emit("change", mapOf("value" to next.text))
        }
        if (kind != "password") node.emit("cursor", mapOf("before" to next.text.take(next.selection.end)))
    }

    LaunchedEffect(state) {
        if (state == null) {
            node.editing = null
            return@LaunchedEffect
        }
        val field = node.editing ?: Editing(state).also { node.editing = it }
        val isRebased = field.receive(state)
        show(field.current.text)
        if (isRebased) node.emit("edit", field.current.payload)
    }
    LaunchedEffect(value) {
        if (state != null || value == node.valueBefore) return@LaunchedEffect
        node.valueBefore = value
        // A late answer must not undo what was typed since.
        if (told.takesBack(value)) return@LaunchedEffect
        told.clear()
        show(value)
    }
    // The script may take several in one turn and repeat only the last, or repeat none.
    LaunchedEffect(draft.text) {
        delay(Controls.PATIENCE)
        told.clear()
    }
    DisposableEffect(Unit) { onDispose { node.setFocus(false) } }
    LaunchedEffect(Unit) {
        if (!node.flag("autofocus") || node.wasFocused) return@LaunchedEffect
        node.wasFocused = true
        focus.requestFocus()
    }
    val command = node.command
    LaunchedEffect(command) {
        if (command?.name != "focus" && command?.name != "blur") return@LaunchedEffect
        val isWanted = command.name == "focus"
        if (isFocused == isWanted) node.finish(mapOf("focused" to isWanted))
        else if (isWanted) focus.requestFocus() else manager.clearFocus()
    }

    val type = element.textStyle
    val style = type.compose(node.host)
    val isMultiline = kind == "multiline"
    val sample = rememberWords(AnnotatedString(LETTERS), type.copy(staysOnOneLine = true, alignment = null), node.host)
    val inset = element.style.arrangement.inset
    val policy = remember(sample, inset) { FieldPolicy(sample, inset) }
    val label = node.string("label")
    val isProse = kind.isEmpty() || kind == "text" || isMultiline
    Layout(
        {
            BasicTextField(
                draft, ::type,
                Modifier.focusRequester(focus).onFocusChanged {
                    if (it.isFocused == isFocused) return@onFocusChanged
                    isFocused = it.isFocused
                    // Back to what the script made of it, where the script holds the value at all.
                    val isHeld = node.props["value"] != null && "change" in node.events
                    if (!isFocused && node.editing == null && kind == "number" && isHeld) show(node.string("value"))
                    node.setFocus(isFocused)
                    node.emit(if (isFocused) "focus" else "blur")
                    if (node.command?.name == (if (isFocused) "focus" else "blur")) node.finish(mapOf("focused" to isFocused))
                }.semantics {
                    if (label.isNotEmpty()) contentDescription = label
                    fills[node.string("autocomplete")]?.let { contentType = it }
                },
                enabled = !node.flag("disabled") && !element.ignoresTouches, readOnly = node.flag("readOnly"), textStyle = style,
                singleLine = !isMultiline,
                keyboardOptions = KeyboardOptions(
                    // Only prose is corrected, as in a browser.
                    capitalization = if (isProse) KeyboardCapitalization.Sentences else KeyboardCapitalization.None,
                    autoCorrectEnabled = isProse,
                    keyboardType = when (kind) {
                        "email" -> KeyboardType.Email
                        "url" -> KeyboardType.Uri
                        "number" -> KeyboardType.Decimal
                        "password" -> KeyboardType.Password
                        else -> KeyboardType.Text
                    },
                    imeAction = if (isMultiline) ImeAction.Default else when (node.string("submitLabel")) {
                        "search" -> ImeAction.Search
                        "send" -> ImeAction.Send
                        "next" -> ImeAction.Next
                        "go" -> ImeAction.Go
                        else -> ImeAction.Done
                    },
                ),
                keyboardActions = KeyboardActions {
                    node.editing?.let { node.emit("commit", it.current.payload) } ?: node.emit("submit", mapOf("value" to draft.text))
                    if (node.string("submitLabel") != "next") manager.clearFocus() else defaultKeyboardAction(ImeAction.Next)
                },
                visualTransformation = if (kind == "password") PasswordVisualTransformation() else VisualTransformation.None,
                cursorBrush = SolidColor(element.style.caretColor?.color ?: MaterialTheme.colorScheme.primary),
                decorationBox = { field ->
                    // All of the field takes a tap, not only its line of text.
                    Box(Modifier.tesseraInset(inset), if (isMultiline) Alignment.TopStart else Alignment.CenterStart, propagateMinConstraints = false) {
                        if (draft.text.isEmpty()) {
                            val faint = element.style.placeholderColor ?: type.color?.withAlpha(0.4f)
                            val words = type.copy(color = faint, staysOnOneLine = !isMultiline)
                            WordsView(rememberWords(AnnotatedString(node.string("placeholder")), words, node.host, if (isMultiline) null else 1), words)
                        }
                        field()
                    }
                },
            )
        },
        modifier.known(policy), policy,
    )
}

/** What the system may fill in, from the web's word for it. */
private val fills = mapOf(
    "username" to ContentType.Username, "email" to ContentType.EmailAddress, "current-password" to ContentType.Password,
    "new-password" to ContentType.NewPassword, "one-time-code" to ContentType.SmsOtpCode,
)

private fun TextFieldValue.atEnd() = copy(selection = TextRange(text.length))

private const val LETTERS = "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ"

/** Holds a field. Where nothing gives it a width, HTML makes it 20 average letters wide whatever it holds. */
private class FieldPolicy(private val sample: Words, private val inset: Edges) : MeasurePolicy, Known {
    private fun IntrinsicMeasureScope.width() = sample.widest * 20 / LETTERS.length + (inset.across * density).toInt()

    override fun IntrinsicMeasureScope.maxIntrinsicWidth(measurables: List<IntrinsicMeasurable>, height: Int) = width()
    override fun IntrinsicMeasureScope.minIntrinsicWidth(measurables: List<IntrinsicMeasurable>, height: Int) = width()
    override fun IntrinsicMeasureScope.minIntrinsicHeight(measurables: List<IntrinsicMeasurable>, width: Int) =
        measurables[0].minIntrinsicHeight(width)
    override fun IntrinsicMeasureScope.maxIntrinsicHeight(measurables: List<IntrinsicMeasurable>, width: Int) =
        measurables[0].minIntrinsicHeight(width)

    override fun MeasureScope.measure(measurables: List<Measurable>, constraints: Constraints) = run {
        val width = if (constraints.hasBoundedWidth) constraints.maxWidth else width()
        val field = measurables[0].measure(constraints.copy(minWidth = width, maxWidth = width))
        layout(field.width, field.height) { field.place(0, 0) }
    }

    override fun baseline(width: Float, height: Float): Float {
        val line = sample.baseline(width, height)
        return inset.top + line
    }
}

@Composable
private fun Range(node: TesseraNode, modifier: Modifier) {
    val low = node.string("min").toDoubleOrNull() ?: 0.0
    val high = maxOf(low, node.string("max").toDoubleOrNull() ?: 100.0)
    val step = node.props["step"]?.double ?: 1.0
    val label = node.string("label")
    var draft by remember(node.string("value")) { mutableStateOf(node.string("value").toDoubleOrNull() ?: low) }
    val steps = if (step > 0) (high - low) / step else 0.0
    Slider(
        draft.coerceIn(low, high).toFloat(),
        {
            val next = onStep(it.toDouble(), low, high, step)
            if (next == draft) return@Slider
            draft = next
            node.emit("change", mapOf("value" to spell(next)))
        },
        modifier.semantics { if (label.isNotEmpty()) contentDescription = label }, enabled = !node.isLocked,
        valueRange = low.toFloat()..high.toFloat(),
        // Marks, where all steps are alike and there are few enough to see. The others are kept to above.
        steps = if (steps in 2.0..100.0 && steps == Math.rint(steps)) steps.toInt() - 1 else 0,
    )
}

/** The step of a range that is nearest to a value. They are counted from its low end, and the last may be before the high one. */
internal fun onStep(value: Double, low: Double, high: Double, step: Double): Double {
    if (step <= 0) return value.coerceIn(low, high)
    val last = Math.floor((high - low) / step + 1e-9)
    return low + Math.rint((value - low) / step).coerceIn(0.0, last) * step
}

/** Without what adding up fractions leaves behind: 0.3, and not 0.30000000000000004. */
internal fun spell(value: Double): String =
    BigDecimal(value).setScale(6, RoundingMode.HALF_EVEN).let { if (it.signum() == 0) BigDecimal.ZERO else it.stripTrailingZeros() }.toPlainString()

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun Moment(node: TesseraNode, modifier: Modifier) {
    val kind = node.string("kind")
    val value = node.string("value")
    fun read(text: String) = runCatching {
        when (kind) {
            "date" -> LocalDate.parse(text).atStartOfDay()
            "time" -> LocalDate.now().atTime(LocalTime.parse(text))
            else -> LocalDateTime.parse(text)
        }
    }.getOrNull()
    var isOpen by remember { mutableStateOf(false) }
    val (label, shown) = node.string("label") to value.replace('T', ' ')
    OutlinedButton(
        { isOpen = true },
        modifier.semantics { if (label.isNotEmpty()) contentDescription = if (shown.isEmpty()) label else "$label, $shown" },
        enabled = !node.isLocked,
    ) { Text(shown.ifEmpty { node.string("placeholder").ifEmpty { label } }) }
    // Made as it opens, so that it begins at the value there is then.
    if (isOpen) key(value) {
        MomentDialog(kind, read(value) ?: LocalDateTime.now(), read(node.string("min")), read(node.string("max")), { isOpen = false }) {
            node.emit("change", mapOf("value" to it))
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun MomentDialog(
    kind: String, start: LocalDateTime, least: LocalDateTime?, most: LocalDateTime?, close: () -> Unit, tell: (String) -> Unit,
) {
    fun within(moment: LocalDateTime) = when {
        least != null && moment < least -> least
        most != null && moment > most -> most
        else -> moment
    }
    val now = within(start)
    var isDate by remember { mutableStateOf(kind != "time") }
    val (first, last) = least?.toLocalDate() to most?.toLocalDate()
    val day = rememberDatePickerState(
        now.toLocalDate().atStartOfDay().toInstant(ZoneOffset.UTC).toEpochMilli(),
        yearRange = (first?.year ?: minOf(1900, now.year))..(last?.year ?: maxOf(2100, now.year)),
        selectableDates = object : SelectableDates {
            override fun isSelectableDate(utcTimeMillis: Long) =
                utcTimeMillis.date.let { (first == null || it >= first) && (last == null || it <= last) }
        },
    )
    val time = rememberTimePickerState(now.hour, now.minute)
    fun answer() {
        val date = day.selectedDateMillis?.date ?: now.toLocalDate()
        val chosen = within(date.atTime(if (kind == "date") LocalTime.MIDNIGHT else LocalTime.of(time.hour, time.minute)))
        val at = chosen.format(DateTimeFormatter.ofPattern("HH:mm"))
        tell(when (kind) {
            "date" -> "${chosen.toLocalDate()}"
            "time" -> at
            else -> "${chosen.toLocalDate()}T$at"
        })
        close()
    }
    DatePickerDialog(close, {
        TextButton({
            if (isDate && kind == "dateTime") isDate = false else answer()
        }) { Text(androidx.compose.ui.res.stringResource(android.R.string.ok)) }
    }) { if (isDate) DatePicker(day) else TimePicker(time, Modifier.padding(24.dp).align(Alignment.CenterHorizontally)) }
}

/** Days are counted in UTC there. */
private val Long.date: LocalDate get() = Instant.ofEpochMilli(this).atZone(ZoneOffset.UTC).toLocalDate()

/** The types of an `accept`, which may also name them by the end of a file's name. One nobody knows leaves the choice open. */
private fun types(accept: String): Array<String> {
    val types = accept.split(",").map { it.trim() }.filter { it.isNotEmpty() }.map {
        if ("/" in it) it else MimeTypeMap.getSingleton().getMimeTypeFromExtension(it.removePrefix(".").lowercase()) ?: "*/*"
    }
    return if (types.isEmpty() || "*/*" in types) arrayOf("*/*") else types.toTypedArray()
}

@Composable
private fun Files(node: TesseraNode, modifier: Modifier) {
    fun chosen(files: List<Uri>) {
        if (files.isEmpty()) return
        node.host?.onFiles?.invoke(files)
        node.emit("files", mapOf("count" to files.size))
    }
    val one = rememberLauncherForActivityResult(ActivityResultContracts.OpenDocument()) { chosen(listOfNotNull(it)) }
    val many = rememberLauncherForActivityResult(ActivityResultContracts.OpenMultipleDocuments()) { chosen(it) }
    Button({
        val types = types(node.string("accept"))
        if (node.flag("multiple")) many.launch(types) else one.launch(types)
    }, modifier, enabled = !node.isLocked) { Text(node.string("label").ifEmpty { "Choose files" }) }
}
