package tessera

import androidx.compose.foundation.text.selection.SelectionContainer
import androidx.compose.foundation.text.BasicText
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.graphics.drawscope.drawIntoCanvas
import androidx.compose.ui.graphics.drawscope.translate
import androidx.compose.ui.layout.IntrinsicMeasurable
import androidx.compose.ui.layout.IntrinsicMeasureScope
import androidx.compose.ui.layout.Layout
import androidx.compose.ui.layout.Measurable
import androidx.compose.ui.layout.MeasurePolicy
import androidx.compose.ui.layout.MeasureScope
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalFontFamilyResolver
import androidx.compose.ui.platform.LocalLayoutDirection
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.text
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.MultiParagraph
import androidx.compose.ui.text.MultiParagraphIntrinsics
import androidx.compose.ui.text.PlatformTextStyle
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.LineHeightStyle
import androidx.compose.ui.text.intl.LocaleList
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextDecoration
import androidx.compose.ui.text.style.TextDirection
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Constraints
import androidx.compose.ui.unit.constrainHeight
import androidx.compose.ui.unit.constrainWidth
import androidx.compose.ui.unit.Density
import androidx.compose.ui.unit.LayoutDirection
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.em
import androidx.compose.ui.unit.sp
import kotlin.math.ceil

/** The type of the words here in the terms of Compose. A point is one `sp`, so it follows the size someone set. */
internal fun TesseraTextStyle.compose(host: TesseraHost?): TextStyle {
    val (lines, multiple) = lineHeight to lineMultiple
    val (points, ems) = tracking to trackingEms
    return TextStyle(
        color = color?.color ?: Color.Unspecified,
        fontSize = (size ?: 16f).sp,
        fontWeight = FontWeight((weight ?: 400).coerceIn(1, 1000)),
        fontStyle = if (isItalic == true) FontStyle.Italic else null,
        fontFamily = host?.font?.invoke(this) ?: if (font == "mono") FontFamily.Monospace else FontFamily.Default,
        fontFeatureSettings = if (isNumeric == true) "tnum" else null,
        localeList = language?.let(::LocaleList),
        letterSpacing = when {
            points != null -> points.sp
            ems != null -> ems.em
            else -> 0.sp
        },
        textDecoration = if (isStruck == true) TextDecoration.LineThrough else null,
        textAlign = when (alignment) {
            Side.Center -> TextAlign.Center
            Side.End -> TextAlign.End
            else -> TextAlign.Start
        },
        lineHeight = when {
            lines != null -> lines.sp
            multiple != null -> multiple.em
            else -> 1.2.em
        },
        platformStyle = PlatformTextStyle(includeFontPadding = false),
        // As on the web, a line is as high as it says, with the words in its middle.
        lineHeightStyle = LineHeightStyle(LineHeightStyle.Alignment.Center, LineHeightStyle.Trim.None),
    )
}

/** Words in the type a style describes, laid out as the web would. It is measured without being drawn. */
internal class Words(
    val words: AnnotatedString, private val type: TesseraTextStyle, private val lineLimit: Int?, style: TextStyle,
    private val density: Density, resolver: FontFamily.Resolver,
    private val isMirrored: Boolean = false,
) : MeasurePolicy, Known {
    private val intrinsics = MultiParagraphIntrinsics(
        // As on the web, the page says which way it reads, and not the first letter.
        words, style.copy(textDirection = if (isMirrored) TextDirection.Rtl else TextDirection.Ltr), emptyList(), density, resolver,
    )

    /** Text that stays on one line, however long. */
    private val isRigid = type.staysOnOneLine == true && lineLimit == null
    private val limit = lineLimit ?: if (type.staysOnOneLine == true) 1 else Int.MAX_VALUE
    private val laid = HashMap<Int, MultiParagraph>()
    val widest = ceil(intrinsics.maxIntrinsicWidth).toInt()
    private val narrowest = ceil(intrinsics.minIntrinsicWidth).toInt()

    /** The lines at a width. A pixel less than what was asked before must not break them elsewhere. */
    fun lines(width: Int): MultiParagraph {
        val room = if (isRigid) maxOf(width, widest) else width
        laid[room]?.let { return it }
        (laid[room - 1] ?: laid[room + 1]?.takeIf { room + 1 != widest })?.let { return it }
        if (laid.size > 6) laid.clear()
        val made = lay(if (type.isBalanced == true && !isRigid) balanced(room) else room)
        laid[room] = made
        return made
    }

    private fun lay(width: Int) = MultiParagraph(
        intrinsics, Constraints(maxWidth = width.coerceIn(1, LONGEST)), limit, if (lineLimit != null) TextOverflow.Ellipsis else TextOverflow.Clip,
    )

    /** The least width at which the words take no more lines. */
    private fun balanced(width: Int): Int {
        if (widest <= width) return width
        val whole = lay(width).lineCount
        var (narrow, wide) = width / 2 to width
        repeat(7) {
            val middle = (narrow + wide) / 2
            if (lay(middle).lineCount > whole) narrow = middle else wide = middle
        }
        return wide
    }

    override fun baseline(width: Float, height: Float): Float =
        lines((width * density.density).toInt()).firstBaseline / density.density

    override fun IntrinsicMeasureScope.maxIntrinsicWidth(measurables: List<IntrinsicMeasurable>, height: Int) = widest
    override fun IntrinsicMeasureScope.minIntrinsicWidth(measurables: List<IntrinsicMeasurable>, height: Int) =
        if (type.staysOnOneLine == true) widest else narrowest
    override fun IntrinsicMeasureScope.minIntrinsicHeight(measurables: List<IntrinsicMeasurable>, width: Int) = height(width)
    override fun IntrinsicMeasureScope.maxIntrinsicHeight(measurables: List<IntrinsicMeasurable>, width: Int) = height(width)
    private fun height(width: Int) = ceil(lines(if (width == Constraints.Infinity) widest else width).height).toInt()

    override fun MeasureScope.measure(measurables: List<Measurable>, constraints: Constraints) = run {
        val width = if (constraints.hasBoundedWidth) constraints.constrainWidth(if (constraints.hasFixedWidth) constraints.maxWidth else widest)
        else widest
        layout(width, constraints.constrainHeight(height(width))) {}
    }

    fun DrawScope.draw(color: Color) {
        val lines = lines(size.width.toInt())
        // Balanced lines are laid out in less than the whole width.
        val spare = size.width - lines.width
        val left = when {
            !isRigid && type.isBalanced != true -> 0f
            type.alignment == Side.Center -> spare / 2
            (type.alignment == Side.End) != isMirrored -> spare
            else -> 0f
        }
        val bars = type.bars
        if (bars == null) return translate(left) { drawIntoCanvas { lines.paint(it, color) } }
        for (line in 0 until lines.lineCount) {
            val (top, height) = lines.getLineTop(line) to lines.getLineHeight(line)
            drawRoundRect(
                bars.color, Offset(left + lines.getLineLeft(line), top + height * 0.18f),
                Size(lines.getLineWidth(line), height * 0.64f), CornerRadius(4.dp.toPx()),
            )
        }
    }
}

@Composable
internal fun rememberWords(words: AnnotatedString, type: TesseraTextStyle, host: TesseraHost?, lineLimit: Int? = null): Words {
    val (density, resolver) = LocalDensity.current to LocalFontFamilyResolver.current
    // A colour changes nothing about where the words go, but spans have theirs built in.
    val isMirrored = LocalLayoutDirection.current == LayoutDirection.Rtl
    return remember(words, type, density, resolver, lineLimit, isMirrored) {
        Words(words, type, lineLimit, type.compose(host), density, resolver, isMirrored)
    }
}

@Composable
internal fun WordsView(words: Words, type: TesseraTextStyle, modifier: Modifier = Modifier, isHeading: Boolean = false) {
    val color = type.color?.color ?: Color.Unspecified
    Layout(
        modifier.known(words).semantics {
            text = words.words
            if (isHeading) heading()
        }.drawBehind { with(words) { draw(color) } },
        words,
    )
}

private fun TesseraTextStyle.set(words: String) = if (isUppercase == true) words.uppercase() else words

/** `#text` that stands in a box. */
@Composable
internal fun BareText(node: TesseraNode) {
    if (node.text.isEmpty()) return
    val type = LocalTesseraInherited.current.text
    WordsView(rememberWords(AnnotatedString(type.set(node.text)), type, node.host), type)
}

/** `ts:text`, with the texts inside of it. */
@Composable
internal fun TextView(node: TesseraNode) {
    val (tracking, states) = hovering(node)
    val element = resolve(node, states)
    if (element.style.isHidden == true) return
    val type = element.textStyle
    val run = AnnotatedString.Builder()
    val modifier = Modifier.stand(element).then(tracking)
    val inset = element.style.arrangement.inset
    if (!gather(element, run)) {
        // Something that is no text stands between the words, which then flow around it one by one.
        val flow = remember(inset) {
            BoxPolicy(Arrangement(Arrangement.Direction.Row, Side.Baseline, wraps = true, inset = inset))
        }
        return Passing(element.passedDown) { Layout({ Flow(element) }, modifier.known(flow), flow) }
    }
    val words = rememberWords(run.toAnnotatedString(), type, node.host, element.style.lineLimit)
    val isHeading = node.props["heading"] != null
    if (inset == Edges() && !element.style.isSelectable) return WordsView(words, type, modifier, isHeading)
    val policy = remember(inset) { BoxPolicy(Arrangement(inset = inset)) }
    Layout(
        {
            if (element.style.isSelectable) SelectionContainer {
                BasicText(
                    words.words, Modifier.known(words).semantics { if (isHeading) heading() }, type.compose(node.host),
                    softWrap = type.staysOnOneLine != true, maxLines = element.style.lineLimit ?: Int.MAX_VALUE,
                    overflow = if (element.style.lineLimit != null) TextOverflow.Ellipsis else TextOverflow.Clip,
                )
            } else WordsView(words, type, isHeading = isHeading)
        },
        modifier.known(policy), policy,
    )
}

/** Whether there is nothing but text in it, which then is in `run`. */
private fun gather(element: TesseraElement, run: AnnotatedString.Builder, outer: TesseraTextStyle? = null): Boolean {
    val type = element.textStyle
    for (child in element.node.children) when {
        child.tag == "#text" -> {
            if (outer == null) run.append(type.set(child.text))
            else {
                val style = type.compose(element.node.host).toSpanStyle().copy(background = element.style.background?.color ?: Color.Unspecified)
                run.pushStyle(style)
                run.append(type.set(child.text))
                run.pop()
            }
        }
        child.tag == "ts:text" && child.host?.renderer("ts:text") == null -> {
            val inner = resolve(child, 0, element.passedDown)
            if (inner.style.isHidden != true && !gather(inner, run, type)) return false
        }
        else -> return false
    }
    return true
}

/** Words and what stands between them. */
@Composable
private fun Flow(element: TesseraElement) {
    val type = element.textStyle
    for (node in element.node.children) androidx.compose.runtime.key(node.id) {
        if (node.tag != "#text") ElementView(node)
        // Each word with the space after it.
        else for (word in WORD.findAll(node.text)) WordsView(rememberWords(AnnotatedString(type.set(word.value)), type, node.host), type)
    }
}

private val WORD = Regex("\\s*\\S+\\s*|\\s+")
