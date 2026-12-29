package tessera

import android.net.Uri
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
import androidx.compose.material3.Slider
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.TimePicker
import androidx.compose.material3.rememberDatePickerState
import androidx.compose.material3.rememberTimePickerState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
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
import java.time.Instant
import java.time.LocalDate
import java.time.LocalDateTime
import java.time.LocalTime
import java.time.ZoneOffset
import java.time.format.DateTimeFormatter

/** Padding that the layout of Tessera sees through: the view inside is asked for its size without it. */
internal fun Modifier.tesseraInset(inset: Edges) = padding(inset.start.dp, inset.top.dp, inset.end.dp, inset.bottom.dp)

/** `ts:input`, painted by its style. */
@Composable
internal fun InputView(node: TesseraNode) {
    val element = resolve(node)
    if (element.style.isHidden == true) return
    val modifier = Modifier.stand(element)
    when (node.string("kind")) {
        "range" -> Range(node, modifier.tesseraInset(element.style.arrangement.inset))
        "date", "time", "dateTime" -> Moment(node, modifier.tesseraInset(element.style.arrangement.inset))
        "file" -> Files(node, modifier.tesseraInset(element.style.arrangement.inset))
        else -> Field(node, element, modifier)
    }
}

@Composable
private fun Field(node: TesseraNode, element: TesseraElement, modifier: Modifier) {
    val state = InputState.of(node)
    var editing by remember { mutableStateOf(state?.let(::Editing)) }
    var draft by remember { mutableStateOf(TextFieldValue(state?.text ?: node.string("value")).atEnd()) }
    val focus = remember { FocusRequester() }
    val manager = LocalFocusManager.current
    var isFocused by remember { mutableStateOf(false) }
    val kind = node.string("kind")

    fun show(text: String) {
        if (text != draft.text) draft = TextFieldValue(text).atEnd()
    }

    fun type(value: TextFieldValue) {
        val limit = node.number("maxLength")?.toInt()?.takeIf { it > 0 }
        val next = if (limit != null && value.text.length > limit) value.copy(value.text.take(limit)) else value
        val isNew = next.text != draft.text
        draft = next
        if (!isNew) return
        val field = editing
        if (field != null) {
            field.change(next.text)
            node.emit("edit", field.current.payload)
        } else {
            node.emit("change", mapOf("value" to next.text))
        }
        if (kind != "password") node.emit("cursor", mapOf("before" to next.text.take(next.selection.end)))
    }

    LaunchedEffect(state) {
        if (state == null) {
            editing = null
            return@LaunchedEffect show(node.string("value"))
        }
        val field = editing ?: Editing(state).also { editing = it }
        val isRebased = field.receive(state)
        show(field.current.text)
        if (isRebased) node.emit("edit", field.current.payload)
    }
    val value = node.string("value")
    LaunchedEffect(value) { if (state == null) show(value) }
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
                    if (!isFocused && editing == null && kind == "number" && "change" in node.events) show(node.string("value"))
                    node.setFocus(isFocused)
                    node.emit(if (isFocused) "focus" else "blur")
                    if (node.command?.name == (if (isFocused) "focus" else "blur")) node.finish(mapOf("focused" to isFocused))
                }.semantics { if (label.isNotEmpty()) contentDescription = label },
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
                    editing?.let { node.emit("commit", it.current.payload) } ?: node.emit("submit", mapOf("value" to draft.text))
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
    val low = node.string("min").toFloatOrNull() ?: 0f
    val high = maxOf(low, node.string("max").toFloatOrNull() ?: 100f)
    val step = node.number("step") ?: 1f
    var draft by remember(node.string("value")) { mutableStateOf(node.string("value").toFloatOrNull() ?: low) }
    val steps = if (step > 0) ((high - low) / step).toInt() - 1 else 0
    Slider(
        draft.coerceIn(low, high),
        {
            draft = it
            node.emit("change", mapOf("value" to if (it == Math.rint(it.toDouble()).toFloat()) it.toInt().toString() else it.toString()))
        },
        modifier, enabled = !node.isLocked, valueRange = low..high, steps = if (steps in 1..100) steps else 0,
    )
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun Moment(node: TesseraNode, modifier: Modifier) {
    val kind = node.string("kind")
    val value = node.string("value")
    val now = remember(value) {
        runCatching {
            when (kind) {
                "date" -> LocalDate.parse(value).atStartOfDay()
                "time" -> LocalDate.now().atTime(LocalTime.parse(value))
                else -> LocalDateTime.parse(value)
            }
        }.getOrElse { LocalDateTime.now() }
    }
    var picking by remember { mutableStateOf("") }
    val day = rememberDatePickerState(now.toLocalDate().atStartOfDay().toInstant(ZoneOffset.UTC).toEpochMilli())
    val time = rememberTimePickerState(now.hour, now.minute)
    fun tell() {
        val date = day.selectedDateMillis?.let { Instant.ofEpochMilli(it).atZone(ZoneOffset.UTC).toLocalDate() } ?: now.toLocalDate()
        val at = LocalTime.of(time.hour, time.minute)
        val format = DateTimeFormatter.ofPattern("HH:mm")
        node.emit("change", mapOf("value" to when (kind) {
            "date" -> "$date"
            "time" -> at.format(format)
            else -> "${date}T${at.format(format)}"
        }))
    }
    OutlinedButton({ picking = if (kind == "time") "time" else "date" }, modifier, enabled = !node.isLocked) {
        Text(value.replace('T', ' ').ifEmpty { node.string("placeholder").ifEmpty { node.string("label") } })
    }
    if (picking.isEmpty()) return
    val isDate = picking == "date"
    DatePickerDialog({ picking = "" }, {
        TextButton({
            picking = if (isDate && kind == "dateTime") "time" else "".also { tell() }
        }) { Text(androidx.compose.ui.res.stringResource(android.R.string.ok)) }
    }) { if (isDate) DatePicker(day) else TimePicker(time, Modifier.padding(24.dp).align(Alignment.CenterHorizontally)) }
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
        // An extension is no type that Android knows, so those leave the choice open.
        val types = node.string("accept").split(",").map { it.trim() }.filter { "/" in it }.ifEmpty { listOf("*/*") }.toTypedArray()
        if (node.flag("multiple")) many.launch(types) else one.launch(types)
    }, modifier, enabled = !node.isLocked) { Text(node.string("label").ifEmpty { "Choose files" }) }
}
