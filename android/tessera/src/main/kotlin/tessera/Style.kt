package tessera

/** What is happening to an element, or to the group around it. */
object States {
    const val HOVER = 1
    const val PRESS = 2
    const val FOCUS = 4
    const val FOCUS_WITHIN = 8
    const val SELECTED = 16
    const val DISABLED = 32

    /** One this version does not know. No element is ever in it. */
    private const val UNKNOWN = 64

    internal fun of(name: String?): Int = when (name) {
        "hover" -> HOVER
        "press" -> PRESS
        "focus", "focusVisible" -> FOCUS
        "focusWithin" -> FOCUS_WITHIN
        "selected" -> SELECTED
        "disabled" -> DISABLED
        else -> UNKNOWN
    }
}

/** A length of the element itself, or a share of the room its parent has. */
sealed interface Length {
    data class Points(val points: Float) : Length
    data class Fraction(val share: Float) : Length

    fun within(room: Float?): Float? = when (this) {
        is Points -> points
        is Fraction -> room?.let { it * share }
    }
}

enum class Side {
    Start, Center, End, Stretch, Baseline, Between, Around, Evenly;

    companion object {
        internal fun of(name: String?) = entries.firstOrNull { it.name.equals(name, ignoreCase = true) }
    }
}

data class Edges(val top: Float = 0f, val start: Float = 0f, val bottom: Float = 0f, val end: Float = 0f) {
    val across get() = start + end
    val down get() = top + bottom

    operator fun plus(other: Edges) = Edges(top + other.top, start + other.start, bottom + other.bottom, end + other.end)
    operator fun minus(other: Edges) = Edges(top - other.top, start - other.start, bottom - other.bottom, end - other.end)
}

/** `pin`: an element that lies over its parent instead of standing in line with its siblings. */
data class Pin(
    val top: Float? = null, val bottom: Float? = null, val start: Float? = null, val end: Float? = null,
    /** How far from the parent's middle, for an `anchor` in the middle. */
    val centerX: Float? = null, val centerY: Float? = null,
)

/** What an element's parent has to know to give it a size and a place. */
data class Placement(
    val width: Length? = null, val height: Length? = null, val minWidth: Length? = null, val maxWidth: Length? = null,
    val minHeight: Length? = null, val maxHeight: Length? = null,
    /** Width divided by height. */
    val aspectRatio: Float? = null,
    val grow: Float = 0f, val shrink: Float = 1f,
    /** Whether what grows starts from nothing instead of from the size of its content. */
    val growsFromZero: Boolean = false,
    val alignSelf: Side? = null, val margin: Edges = Edges(), val pin: Pin? = null,
    /** Whether it may be smaller than its content, which it cuts off or scrolls. */
    val collapses: Boolean = false,
    /** The room its padding and borders take, which is the least it needs. */
    val edgeWidth: Float = 0f, val edgeHeight: Float = 0f,
) {
    companion object {
        /** Takes no room, wherever it stands. */
        val None = Placement(width = Length.Points(0f), height = Length.Points(0f), pin = Pin(top = 0f, start = 0f))
    }
}

/** How an element arranges its children. */
data class Arrangement(
    val direction: Direction = Direction.Column, val align: Side = Side.Stretch, val justify: Side = Side.Start,
    val columnGap: Float = 0f, val rowGap: Float = 0f, val wraps: Boolean = false, val columns: Columns = Columns.Count(1),
    /** Padding and borders together: what is between the edge and the children. */
    val inset: Edges = Edges(),
    /** The part of the inset that is border. */
    val borders: Edges = Edges(),
) {
    enum class Direction { Row, Column, Grid }

    sealed interface Columns {
        data class Count(val count: Int) : Columns
        /** As many as fit. `collapses` gives the room of columns nothing stands in to the others. */
        data class AtLeast(val least: Float, val collapses: Boolean) : Columns
    }
}

/** The type an element's words are set in. What is null comes from the elements around it. */
data class TesseraTextStyle(
    val size: Float? = null,
    /** In points, unless `lineMultiple` says how many times the size. */
    val lineHeight: Float? = null, val lineMultiple: Float? = null,
    val tracking: Float? = null, val trackingEms: Float? = null,
    /** From 100 to 900. */
    val weight: Int? = null,
    /** `sans`, `mono` or the name of a font token. */
    val font: String? = null,
    val color: TesseraColor? = null, val alignment: Side? = null, val isItalic: Boolean? = null, val isStruck: Boolean? = null,
    val isUppercase: Boolean? = null,
    /** Digits that are all as wide. */
    val isNumeric: Boolean? = null,
    val staysOnOneLine: Boolean? = null,
    /** Lines that are about as long as each other. */
    val isBalanced: Boolean? = null,
    /** Draws a bar of this colour for each line, in place of the words. For text that is still loading. */
    val bars: TesseraColor? = null,
    /** The code of the language, which decides between the faces for characters that several share. */
    val language: String? = null,
) {
    /** This style, with what it leaves open taken from `outer`. */
    fun over(outer: TesseraTextStyle): TesseraTextStyle {
        val (hasLine, hasTracking) = (lineHeight != null || lineMultiple != null) to (tracking != null || trackingEms != null)
        return TesseraTextStyle(
            size ?: outer.size,
            if (hasLine) lineHeight else outer.lineHeight, if (hasLine) lineMultiple else outer.lineMultiple,
            if (hasTracking) tracking else outer.tracking, if (hasTracking) trackingEms else outer.trackingEms,
            weight ?: outer.weight, font ?: outer.font, color ?: outer.color, alignment ?: outer.alignment,
            isItalic ?: outer.isItalic, isStruck ?: outer.isStruck, isUppercase ?: outer.isUppercase,
            isNumeric ?: outer.isNumeric, staysOnOneLine ?: outer.staysOnOneLine, isBalanced ?: outer.isBalanced,
            bars ?: outer.bars, language ?: outer.language,
        )
    }
}

data class TesseraLine(val color: TesseraColor, val width: Float = 1f, val isDashed: Boolean = false)

data class TesseraShadow(
    val color: TesseraColor, val x: Float = 0f, val y: Float = 0f, val blur: Float = 0f, val spread: Float = 0f,
    val isInset: Boolean = false,
) {
    companion object {
        internal fun of(layer: Value, color: TesseraColor): TesseraShadow {
            fun points(key: String) = layer[key]?.float ?: 0f
            return TesseraShadow(color, points("x"), points("y"), points("blur"), points("spread"), layer["inset"]?.boolean == true)
        }
    }
}

data class Corners(val topStart: Float = 0f, val topEnd: Float = 0f, val bottomStart: Float = 0f, val bottomEnd: Float = 0f) {
    val areSquare get() = topStart <= 0 && topEnd <= 0 && bottomStart <= 0 && bottomEnd <= 0

    /** The corners of an outline `width` further out. Square ones stay square. */
    internal fun grown(width: Float): Corners {
        fun grow(radius: Float) = if (radius > 0) maxOf(radius + width, 0f) else 0f
        return Corners(grow(topStart), grow(topEnd), grow(bottomStart), grow(bottomEnd))
    }
}

/** In degrees, clockwise from pointing up. */
data class Gradient(val angle: Float, val stops: List<Pair<Float, TesseraColor>>)

data class FocusRing(val line: TesseraLine, val offset: Float)

/** How a change of the style is animated. */
sealed interface Transition {
    data class Ease(val milliseconds: Int) : Transition
    data class Spring(val stiffness: Float, val damping: Float, val mass: Float) : Transition
}

enum class Overflow { Visible, Clip, ScrollX, ScrollY, Scroll }
enum class ImageFit { Cover, Contain, Fill, None }

/** Everything an element's style says, with its tokens looked up and its conditions decided. */
data class TesseraStyle(
    /** Null where the style does not say. */
    var isHidden: Boolean? = null,
    var placement: Placement = Placement(), var arrangement: Arrangement = Arrangement(),
    /** Whether the style names a layout, so its own default does not apply. */
    var hasLayout: Boolean = false,
    /** `layout: contents`: no box of its own, only its children in its place. */
    var isContents: Boolean = false,
    var overflow: Overflow = Overflow.Visible, var zIndex: Float? = null,
    /** `pointerEvents`: null leaves it to the elements around this one. */
    var ignoresTouches: Boolean? = null,
    var text: TesseraTextStyle = TesseraTextStyle(), var lineLimit: Int? = null, var isSelectable: Boolean = false,
    var placeholderColor: TesseraColor? = null, var caretColor: TesseraColor? = null,
    var background: TesseraColor? = null, var backgroundOverlay: TesseraColor? = null, var gradient: Gradient? = null,
    var border: TesseraLine? = null,
    /** A border that names no colour, and so takes that of the text. */
    var textBorder: TesseraLine? = null,
    var borderTop: TesseraLine? = null, var borderBottom: TesseraLine? = null, var borderStart: TesseraLine? = null,
    var borderEnd: TesseraLine? = null,
    /** A line between the children of a column. */
    var divider: TesseraLine? = null, var dividerStart: Float = 0f, var dividerEnd: Float = 0f,
    var corners: Corners = Corners(), var ring: TesseraLine? = null, var isRingInset: Boolean = false,
    var focusRing: FocusRing? = null, var shadows: List<TesseraShadow> = emptyList(),
    var opacity: Float = 1f, var scale: Float = 1f,
    /** In degrees. */
    var rotation: Float = 0f,
    var translateX: Length = Length.Points(0f), var translateY: Length = Length.Points(0f),
    var imageFit: ImageFit? = null,
    /** From 0 to 1, across and down. */
    var imagePosition: Pair<Float, Float>? = null,
    var transition: Transition? = null,
) {
    internal val isMoved
        get() = scale != 1f || rotation != 0f || translateX != Length.Points(0f) || translateY != Length.Points(0f)

    /** The web draws what is pinned, moved or see-through over the siblings that are none of it. */
    internal val depth get() = zIndex ?: if (placement.pin != null || isMoved || opacity < 1) 0.5f else 0f

    /** Whether one sees where the element ends. */
    internal val isBox
        get() = background != null || gradient != null || border != null || textBorder != null || ring != null ||
            borderStart != null || borderEnd != null || shadows.isNotEmpty()
}

/** Everything that decides how a style resolves. */
internal data class StyleContext(
    val theme: TesseraTheme, val isDark: Boolean, val isRegular: Boolean, val isStill: Boolean, val states: Int,
    val groups: Map<String, Int>,
)

/** A style as the script wrote it: declarations, each with the condition it holds under, weakest first. */
internal class StyleSheet private constructor(private val base: Map<String, Value>, private val rules: List<Rule>) {
    private class Rule(val condition: Condition, val declarations: Map<String, Value>)

    private class Condition(value: Value?) {
        val isDark = value?.get("scheme")?.string?.let { it == "dark" }
        val isRegular = value?.get("sizeClass")?.string?.let { it == "regular" }
        val needsStill = value?.get("reducedMotion")?.boolean == true
        private val interaction = value?.get("interaction")?.string
        val states = (value?.get("state")?.string?.let(States::of) ?: 0) or (interaction?.let(States::of) ?: 0)
        private val around = value?.get("group")
        val group = around?.let { it["name"]?.string ?: NEAREST }
        private val groupStates =
            (around?.get("state")?.string?.let(States::of) ?: 0) or if (around?.get("selected")?.boolean == true) States.SELECTED else 0

        /** Hover, press and focus, which a disabled element does not show. */
        val isInteraction = interaction != null || (around != null && groupStates != States.SELECTED)
        val isEmpty = isDark == null && isRegular == null && !needsStill && states == 0 && group == null

        fun holds(context: StyleContext): Boolean = when {
            isDark != null && isDark != context.isDark -> false
            isRegular != null && isRegular != context.isRegular -> false
            needsStill && !context.isStill -> false
            isInteraction && context.states and States.DISABLED != 0 -> false
            group != null && (context.groups[group] ?: -1).let { it < 0 || it and groupStates != groupStates } -> false
            else -> context.states and states == states
        }
    }

    /** The states and groups this style asks about. Nothing else can change how it resolves. */
    val states = rules.fold(0) { all, rule -> all or rule.condition.states } or
        if (rules.any { it.condition.isInteraction }) States.DISABLED else 0
    private val groups = rules.mapNotNull { it.condition.group }.toSet()

    /** Every property it sets, under any condition. */
    val properties = rules.fold(base.keys) { all, rule -> all + rule.declarations.keys }

    /** Whether it scrolls in some state, either way. */
    val mayScroll by lazy {
        (rules.map { it.declarations } + base).any { it["overflow"]?.string in setOf("scrollX", "scrollY", "scroll") }
    }
    private val resolved = HashMap<StyleContext, TesseraStyle>()

    /** `this` with values set while rendering, which beat the plain ones and lose to those with a condition. */
    fun setting(values: Map<String, Value>) = StyleSheet(base + values, rules)

    /** Resolves the style, or remembers how it did: most elements of a page share theirs with others. */
    fun resolve(context: StyleContext): TesseraStyle {
        val asked = context.copy(states = context.states and states, groups = context.groups.filterKeys { it in groups })
        resolved[asked]?.let { return it.copy() }
        // Styles of a theme that was replaced are not asked for again.
        if (resolved.keys.firstOrNull()?.theme?.tables.let { it != null && it !== asked.theme.tables }) resolved.clear()
        val values = HashMap(base)
        for (rule in rules) if (rule.condition.holds(asked)) values += rule.declarations
        val style = Declarations(values, asked).style()
        resolved[asked] = style
        return style.copy()
    }

    companion object {
        /** The key a group without a name goes by. */
        const val NEAREST = "*"

        fun of(style: Value): StyleSheet {
            var base = emptyMap<String, Value>()
            val rules = ArrayList<Rule>()
            for (entry in style["e"]?.list.orEmpty()) {
                val condition = Condition(entry["c"])
                var declarations = entry["d"]?.fields.orEmpty()
                // Hiding what has the focus takes it away, which would show it again at once.
                if (condition.states and (States.FOCUS or States.FOCUS_WITHIN) != 0) declarations = declarations - "hidden"
                if (condition.isEmpty) base = base + declarations else rules += Rule(condition, declarations)
            }
            return StyleSheet(base + style["d"]?.fields.orEmpty(), rules)
        }
    }
}

/** The values that hold in one context, read against its theme. */
private class Declarations(private val values: Map<String, Value>, private val context: StyleContext) {
    private val theme = context.theme

    /** A null clears what an earlier style set, so it counts as nothing. */
    private operator fun get(key: String): Value? = values[key]?.takeIf { it != Value.Null }

    private fun string(key: String) = get(key)?.string
    private fun flag(key: String) = get(key)?.boolean
    private fun number(key: String) = get(key)?.float
    private fun points(key: String) = get(key)?.let(theme::resolveLength)
    private fun radius(key: String) = get(key)?.let(theme::resolveRadius) ?: 0f
    private fun color(value: Value?) = value?.let { theme.resolveColor(it, context.isDark) }
    private fun color(key: String) = color(get(key))

    private fun length(key: String): Length? {
        val value = get(key) ?: return null
        val text = value.string ?: return theme.resolveLength(value)?.let(Length::Points)
        if (text == "full") return Length.Fraction(1f)
        return if (text.endsWith("%")) text.dropLast(1).toFloatOrNull()?.let { Length.Fraction(it / 100) } else null
    }

    private fun line(key: String): TesseraLine? {
        val value = get(key) ?: return null
        return TesseraLine(color(value["color"]) ?: return null, value["width"]?.float ?: 1f, value["style"]?.string == "dashed")
    }

    fun style() = TesseraStyle().also {
        layout(it)
        text(it)
        paint(it)
        it.transition = transition()
    }

    private fun layout(out: TesseraStyle) {
        out.isHidden = flag("hidden")
        val layout = string("layout")
        out.hasLayout = layout != null
        out.isContents = layout == "contents"
        val edge = number("borderWidth") ?: 0f
        out.borderTop = line("borderTop")
        out.borderBottom = line("borderBottom")
        out.borderStart = line("borderStart")
        out.borderEnd = line("borderEnd")
        val borders = Edges(
            out.borderTop?.width ?: edge, out.borderStart?.width ?: edge, out.borderBottom?.width ?: edge, out.borderEnd?.width ?: edge,
        )
        val inset = borders + Edges(
            points("paddingTop") ?: 0f, points("paddingStart") ?: 0f, points("paddingBottom") ?: 0f, points("paddingEnd") ?: 0f,
        )
        val columns = get("columns")
        val least = columns?.get("minWidth")?.let(theme::resolveLength)
        out.arrangement = Arrangement(
            direction = when (layout) {
                "row", "inline-row" -> Arrangement.Direction.Row
                "grid" -> Arrangement.Direction.Grid
                else -> Arrangement.Direction.Column
            },
            align = Side.of(string("align")) ?: Side.Stretch, justify = Side.of(string("justify")) ?: Side.Start,
            columnGap = points("columnGap") ?: 0f, rowGap = points("rowGap") ?: 0f, wraps = flag("wrap") == true,
            columns = when {
                columns?.float != null -> Arrangement.Columns.Count(columns.float!!.toInt().coerceIn(1, 1024))
                least != null -> Arrangement.Columns.AtLeast(maxOf(least, 1f), columns["mode"]?.string == "fit")
                else -> Arrangement.Columns.Count(1)
            },
            inset = inset, borders = borders,
        )
        out.overflow = Overflow.entries.firstOrNull { it.name.equals(string("overflow"), ignoreCase = true) } ?: Overflow.Visible
        out.placement = Placement(
            length("width"), length("height"), length("minWidth"), length("maxWidth"), length("minHeight"), length("maxHeight"),
            aspectRatio = number("aspectRatio")?.takeIf { it > 0 }, grow = number("grow") ?: 0f, shrink = number("shrink") ?: 1f,
            alignSelf = Side.of(string("alignSelf")),
            margin = Edges(points("marginTop") ?: 0f, points("marginStart") ?: 0f, points("marginBottom") ?: 0f, points("marginEnd") ?: 0f),
            pin = pin(), collapses = out.overflow != Overflow.Visible || flag("truncate") == true || get("lineClamp") != null,
            edgeWidth = inset.across, edgeHeight = inset.down,
        )
        out.zIndex = number("zIndex")
        out.ignoresTouches = string("pointerEvents")?.let { it == "none" }
        out.imageFit = ImageFit.entries.firstOrNull { it.name.equals(string("objectFit"), ignoreCase = true) }
        out.imagePosition = string("objectPosition")?.let(::position)
    }

    private fun pin(): Pin? {
        val value = get("pin") ?: return null
        if (value.string == "fill") return Pin(0f, 0f, 0f, 0f)
        fun points(key: String) = value[key]?.let(theme::resolveLength)
        val anchor = value["anchor"]?.string ?: return Pin(points("top"), points("bottom"), points("start"), points("end"))
        val (x, y) = (points("offsetX") ?: 0f) to (points("offsetY") ?: 0f)
        val (isTop, isBottom) = anchor.startsWith("top") to anchor.startsWith("bottom")
        val isStart = anchor == "start" || anchor.endsWith("Start")
        val isEnd = anchor == "end" || anchor.endsWith("End")
        return Pin(
            top = y.takeIf { isTop }, bottom = y.takeIf { isBottom }, start = x.takeIf { isStart }, end = x.takeIf { isEnd },
            centerX = x.takeIf { !isStart && !isEnd }, centerY = y.takeIf { !isTop && !isBottom },
        )
    }

    /** `object-position` in percentages or words. */
    private fun position(text: String): Pair<Float, Float> {
        val words = mapOf("left" to 0f, "top" to 0f, "center" to 0.5f, "right" to 1f, "bottom" to 1f)
        val parts = text.split(" ").mapNotNull { words[it] ?: it.takeIf { "%" in it }?.dropLast(1)?.toFloatOrNull()?.div(100) }
        return when {
            parts.isEmpty() -> 0.5f to 0.5f
            parts.size == 1 -> if (text == "top" || text == "bottom") 0.5f to parts[0] else parts[0] to 0.5f
            // Words may come in either order, such as `top left`.
            listOf("top", "bottom").any(text::startsWith) || listOf("left", "right").any(text::endsWith) -> parts[1] to parts[0]
            else -> parts[0] to parts[1]
        }
    }

    private fun text(out: TesseraStyle) {
        var text = TesseraTextStyle()
        get("text")?.get("name")?.string?.let(theme::textRole)?.let { role ->
            val metrics = if (context.isRegular) role.regular else role.compact
            // As on the web, what a role leaves out is plain, but for the weight and the font around it.
            text = TesseraTextStyle(
                size = metrics.size, lineHeight = metrics.lineHeight, tracking = metrics.tracking ?: 0f, weight = role.weight,
                font = role.font, isUppercase = role.isUppercase, isNumeric = role.isNumeric,
            )
        }
        get("font")?.let { text = text.copy(font = it.string ?: it["name"]?.string) }
        number("fontSize")?.let { text = text.copy(size = it) }
        (get("fontWeight")?.int ?: get("fontWeight")?.get("name")?.string?.let(theme::weight))?.let { text = text.copy(weight = it) }
        number("lineHeight")?.let { text = text.copy(lineHeight = it, lineMultiple = null) }
        get("lineHeight")?.get("multiple")?.float?.let { text = text.copy(lineHeight = null, lineMultiple = it) }
        number("letterSpacing")?.let { text = text.copy(tracking = it, trackingEms = null) }
        if (string("letterSpacing") == "wider") text = text.copy(tracking = null, trackingEms = 0.05f)
        val truncates = flag("truncate") == true
        val clamp = number("lineClamp")?.toInt()?.coerceAtLeast(1)
        var isOneLine = string("whiteSpace")?.let { it == "nowrap" || it == "pre" }
        val wrap = string("textWrap")
        if (wrap != null) isOneLine = wrap == "nowrap"
        if (truncates) isOneLine = true else if (clamp != null) isOneLine = false
        out.text = text.copy(
            isItalic = flag("italic"), isUppercase = flag("uppercase") ?: text.isUppercase, isNumeric = flag("numeric") ?: text.isNumeric,
            color = color("color"), alignment = Side.of(string("textAlign")), staysOnOneLine = isOneLine,
            isBalanced = wrap?.let { it == "balance" },
        )
        out.lineLimit = clamp ?: if (truncates) 1 else null
        out.isSelectable = flag("selectable") == true
        out.placeholderColor = color("placeholderColor")
        out.caretColor = color("caretColor")
    }

    private fun paint(out: TesseraStyle) {
        out.background = color("background")
        out.backgroundOverlay = color("backgroundOverlay")
        // Android has no glass to look through, so a material is what the design system falls back to.
        get("material")?.get("name")?.string?.let(theme::material)?.let { out.background = it.fallback.pick(context.isDark) }
        get("backgroundGradient")?.let { gradient ->
            val stops = gradient["stops"]?.list.orEmpty()
            val read = stops.mapIndexedNotNull { index, stop ->
                color(stop["color"])?.let { (stop["at"]?.float ?: (index / maxOf(stops.size - 1f, 1f))) to it }
            }
            if (read.isNotEmpty()) out.gradient = Gradient(gradient["angle"]?.float ?: 180f, read)
        }
        val width = number("borderWidth") ?: 0f
        if (width > 0) {
            val (color, isDashed) = color("borderColor") to (string("borderStyle") == "dashed")
            if (color != null) out.border = TesseraLine(color, width, isDashed)
            else if ("borderColor" !in values) out.textBorder = TesseraLine(TesseraColor.Clear, width, isDashed)
        }
        out.divider = color("divideColor")?.let { TesseraLine(it) }
        out.dividerStart = points("divideInsetStart") ?: 0f
        out.dividerEnd = points("divideInsetEnd") ?: 0f
        out.corners = Corners(radius("radiusTopStart"), radius("radiusTopEnd"), radius("radiusBottomStart"), radius("radiusBottomEnd"))
        out.ring = line("ring")
        out.isRingInset = get("ring")?.get("inset")?.boolean == true
        get("focusRing")?.let { ring ->
            color(ring["color"])?.let { out.focusRing = FocusRing(TesseraLine(it, ring["width"]?.float ?: 2f), ring["offset"]?.float ?: 2f) }
        }
        val shadow = get("shadow")
        out.shadows = shadow?.get("name")?.string?.let { theme.shadow(it, context.isDark) }
            ?: shadow?.list.orEmpty().mapNotNull { layer -> color(layer["color"])?.let { TesseraShadow.of(layer, it) } }
        out.opacity = number("opacity") ?: 1f
        out.scale = number("scale") ?: 1f
        out.rotation = number("rotate") ?: 0f
        out.translateX = length("translateX") ?: Length.Points(0f)
        out.translateY = length("translateY") ?: Length.Points(0f)
    }

    private fun transition(): Transition? {
        val value = get("transition") ?: return null
        val (stiffness, damping) = value["easing"]?.get("stiffness")?.float to value["easing"]?.get("damping")?.float
        if (stiffness != null && damping != null) {
            return Transition.Spring(stiffness, damping, value["easing"]?.get("mass")?.float ?: 1f)
        }
        val duration = value["duration"]
        return (duration?.float ?: duration?.get("name")?.string?.let(theme::duration))?.let { Transition.Ease(it.toInt()) }
    }
}
