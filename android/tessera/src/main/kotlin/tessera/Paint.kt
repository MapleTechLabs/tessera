package tessera

import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.AnimationSpec
import androidx.compose.animation.core.EaseOut
import androidx.compose.animation.core.spring
import androidx.compose.animation.core.tween
import androidx.compose.foundation.gestures.awaitEachGesture
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.zIndex
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.draw.drawWithContent
import androidx.compose.ui.draw.dropShadow
import androidx.compose.ui.draw.innerShadow
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.geometry.RoundRect
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.geometry.center
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.ClipOp
import androidx.compose.ui.graphics.Outline
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.PathEffect
import androidx.compose.ui.graphics.Shape
import androidx.compose.ui.graphics.addOutline
import androidx.compose.ui.graphics.drawOutline
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.clipPath
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.graphics.shadow.Shadow
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.LocalGraphicsContext
import androidx.compose.ui.unit.Density
import androidx.compose.ui.unit.DpOffset
import androidx.compose.ui.unit.LayoutDirection
import androidx.compose.ui.unit.dp
import kotlin.math.abs
import kotlin.math.cos
import kotlin.math.sin
import kotlin.math.sqrt

/** What of a style moves from one state to the next. */
private data class Look(
    val background: TesseraColor?, val overlay: TesseraColor?, val border: TesseraLine?, val ring: TesseraLine?,
    val corners: Corners, val opacity: Float, val scale: Float, val rotation: Float,
    /** In points, and in parts of the element itself. */
    val x: Float, val y: Float, val shareX: Float, val shareY: Float,
) {
    constructor(style: TesseraStyle, border: TesseraLine?) : this(
        style.background, style.backgroundOverlay, border, style.ring, style.corners, style.opacity, style.scale, style.rotation,
        points(style.translateX), points(style.translateY), share(style.translateX), share(style.translateY),
    )

    fun toward(next: Look, t: Float): Look {
        fun mix(a: Float, b: Float) = a + (b - a) * t
        fun mix(a: TesseraColor?, b: TesseraColor?): TesseraColor? =
            if (a == null && b == null) null
            else TesseraColor.mixSrgb(a ?: b!!.withAlpha(0f), b ?: a!!.withAlpha(0f), t.coerceIn(0f, 1f))
        fun mix(a: TesseraLine?, b: TesseraLine?) = b?.let { if (a == null) it else it.copy(color = mix(a.color, it.color)!!) }
        return Look(
            mix(background, next.background), mix(overlay, next.overlay), mix(border, next.border), mix(ring, next.ring),
            Corners(
                mix(corners.topStart, next.corners.topStart), mix(corners.topEnd, next.corners.topEnd),
                mix(corners.bottomStart, next.corners.bottomStart), mix(corners.bottomEnd, next.corners.bottomEnd),
            ),
            mix(opacity, next.opacity), mix(scale, next.scale), mix(rotation, next.rotation),
            mix(x, next.x), mix(y, next.y), mix(shareX, next.shareX), mix(shareY, next.shareY),
        )
    }

    private companion object {
        fun points(length: Length) = (length as? Length.Points)?.points ?: 0f
        fun share(length: Length) = (length as? Length.Fraction)?.share ?: 0f
    }
}

private val Transition.spec: AnimationSpec<Float>
    get() = when (this) {
        is Transition.Ease -> tween(milliseconds, easing = EaseOut)
        is Transition.Spring -> spring(damping / (2 * sqrt(stiffness * mass)), stiffness / mass)
    }

/** Paints an element's background, border and shadow, moves it, and says how its parent places it. */
@Composable
internal fun Modifier.stand(element: TesseraElement): Modifier {
    val style = element.style
    val depth = style.depth
    val placed = stylePlacement(style.placement)
    return (if (depth != 0f) placed.zIndex(depth) else placed).paint(element)
}


/** What a style paints around its content: background, border, shadow, and how it is moved. */
@Composable
internal fun Modifier.paint(element: TesseraElement): Modifier {
    val style = element.style
    val border = style.border ?: style.textBorder?.copy(color = element.textStyle.color ?: TesseraColor(0f, 0f, 0f, 1f))
    val next = Look(style, border)
    val moves = style.transition != null && !element.inherited.isStill
    val look = if (moves) moving(next, style.transition!!) else ({ next })
    val isTransformed = style.opacity != 1f || style.isMoved || moves
    val clips = when (style.overflow) {
        Overflow.Visible -> false
        Overflow.ScrollX -> style.isBox
        else -> true
    }
    val hasFace = style.background != null || style.backgroundOverlay != null || style.gradient != null || moves
    val hasEdge = border != null || style.ring != null || style.focusRing != null || style.borderTop != null ||
        style.borderBottom != null || style.borderStart != null || style.borderEnd != null
    var painted = this
    if (isTransformed) painted = painted.graphicsLayer {
        val now = look()
        alpha = now.opacity.coerceIn(0f, 1f)
        scaleX = now.scale
        scaleY = now.scale
        rotationZ = now.rotation
        // Percentages are of the element itself.
        translationX = now.x.dp.toPx() + now.shareX * size.width
        translationY = now.y.dp.toPx() + now.shareY * size.height
        clip = false
    }
    val shape = if (style.shadows.isEmpty() && !clips) null else CornersShape(style.corners)
    // On the web a shadow is only around its element, which shows where one can see through that.
    val isOpaque = style.gradient == null && !moves && style.background?.a == 1f
    for (shadow in style.shadows) if (!shadow.isInset) {
        painted = if (isOpaque) painted.dropShadow(shape!!, shadow.compose) else painted.shadowAround(shape!!, shadow.compose)
    }
    if (hasFace || hasEdge) painted = painted.drawWithContent {
        val now = look()
        if (hasFace) face(style, now)
        drawContent()
        if (hasEdge) edges(style, now)
    }
    for (shadow in style.shadows) if (shadow.isInset) painted = painted.innerShadow(shape!!, shadow.compose)
    if (clips && !style.corners.areSquare) painted = painted.clip(shape!!)
    else if (clips && style.overflow == Overflow.Clip) painted = painted.clip(shape!!)
    // What lies over others keeps touches from them, where one sees that it does.
    if (style.placement.pin != null && style.background != null && !element.ignoresTouches) painted = painted.pointerInput(Unit) {
        awaitEachGesture { awaitPointerEvent() }
    }
    return painted
}

@Composable
private fun Modifier.shadowAround(shape: Shape, shadow: Shadow): Modifier {
    val shadows = LocalGraphicsContext.current.shadowContext
    val painter = remember(shape, shadow, shadows) { shadows.createDropShadowPainter(shape, shadow) }
    return drawBehind {
        val inside = Path().apply { addOutline(shape.createOutline(size, layoutDirection, this@drawBehind)) }
        clipPath(inside, ClipOp.Difference) { with(painter) { draw(size) } }
    }
}

/** The look on its way to the next, from wherever it is now. */
@Composable
private fun moving(next: Look, transition: Transition): () -> Look {
    var from by remember { mutableStateOf(next) }
    var to by remember { mutableStateOf(next) }
    val progress = remember { Animatable(1f) }
    LaunchedEffect(next) {
        if (next == to) return@LaunchedEffect
        from = from.toward(to, progress.value)
        to = next
        progress.snapTo(0f)
        progress.animateTo(1f, transition.spec)
    }
    return { from.toward(to, progress.value) }
}

/** A blur of CSS is twice the deviation, and one of Android is a little less than that. */
private val TesseraShadow.compose: Shadow
    get() = Shadow(radius = (blur * 0.87f).dp, color = color.color, spread = spread.dp, offset = DpOffset(x.dp, y.dp))

internal class CornersShape(private val corners: Corners) : Shape {
    override fun createOutline(size: Size, layoutDirection: LayoutDirection, density: Density): Outline =
        with(density) { corners.outline(Rect(Offset.Zero, size), density.density, layoutDirection == LayoutDirection.Rtl) }

    override fun equals(other: Any?) = other is CornersShape && other.corners == corners
    override fun hashCode() = corners.hashCode()
}

private fun Corners.outline(rect: Rect, density: Float, isMirrored: Boolean): Outline {
    if (areSquare) return Outline.Rectangle(rect)
    // Corners that do not fit are all made smaller by as much, as on the web.
    val fit = minOf(
        1f, rect.width / (maxOf(topStart + topEnd, bottomStart + bottomEnd, 0.01f) * density),
        rect.height / (maxOf(topStart + bottomStart, topEnd + bottomEnd, 0.01f) * density),
    )
    fun corner(radius: Float) = CornerRadius(maxOf(radius * density * fit, 0f))
    val (left, right) = (topStart to bottomStart) to (topEnd to bottomEnd)
    val (one, other) = if (isMirrored) right to left else left to right
    return Outline.Rounded(RoundRect(rect, corner(one.first), corner(other.first), corner(other.second), corner(one.second)))
}

private fun DrawScope.outline(corners: Corners, inset: Float = 0f): Outline = corners.outline(
    Rect(inset, inset, maxOf(size.width - inset, inset), maxOf(size.height - inset, inset)), density,
    layoutDirection == LayoutDirection.Rtl,
)

private fun DrawScope.face(style: TesseraStyle, look: Look) {
    val shape = outline(look.corners)
    look.background?.let { if (it.a > 0) drawOutline(shape, it.color) }
    style.gradient?.let { gradient ->
        val angle = (gradient.angle - 90) * Math.PI.toFloat() / 180
        // As long as CSS makes it: the corners it points to and from have the last and the first colour.
        val reach = (abs(cos(angle)) * size.width + abs(sin(angle)) * size.height) / 2
        val way = Offset(cos(angle), sin(angle)) * reach
        val brush = Brush.linearGradient(
            *gradient.stops.map { (at, color) -> at to color.color }.toTypedArray(),
            start = size.center - way, end = size.center + way,
        )
        if (gradient.stops.size > 1) drawOutline(shape, brush) else drawOutline(shape, gradient.stops[0].second.color)
    }
    look.overlay?.let { if (it.a > 0) drawOutline(shape, it.color) }
}

private fun DrawScope.stroke(line: TesseraLine): Stroke {
    val width = line.width.dp.toPx()
    return Stroke(width, pathEffect = if (line.isDashed) PathEffect.dashPathEffect(floatArrayOf(width * 3, width * 2)) else null)
}

/** A line along the inside of an outline that is `out` points larger than the element. */
private fun DrawScope.frame(corners: Corners, line: TesseraLine, out: Float = 0f) {
    val inset = line.width / 2 - out
    drawOutline(outline(corners.grown(-inset), inset.dp.toPx()), line.color.color, style = stroke(line))
}

/** Everything drawn over the edge of an element. */
private fun DrawScope.edges(style: TesseraStyle, look: Look) {
    look.border?.let { frame(look.corners, it) }
    val sides = listOf(style.borderTop, style.borderBottom, style.borderStart, style.borderEnd)
    if (sides.any { it != null }) {
        val path = Path().apply {
            when (val shape = outline(look.corners)) {
                is Outline.Rounded -> addRoundRect(shape.roundRect)
                else -> addRect(Rect(Offset.Zero, size))
            }
        }
        clipPath(path) {
            sides.forEachIndexed { side, line ->
                if (line == null) return@forEachIndexed
                val half = line.width.dp.toPx() / 2
                val isLeft = (side == 2) != (layoutDirection == LayoutDirection.Rtl)
                val (from, to) = when {
                    side == 0 -> Offset(0f, half) to Offset(size.width, half)
                    side == 1 -> Offset(0f, size.height - half) to Offset(size.width, size.height - half)
                    isLeft -> Offset(half, 0f) to Offset(half, size.height)
                    else -> Offset(size.width - half, 0f) to Offset(size.width - half, size.height)
                }
                drawLine(line.color.color, from, to, half * 2, pathEffect = stroke(line).pathEffect)
            }
        }
    }
    look.ring?.let { frame(look.corners, it, if (style.isRingInset) 0f else it.width) }
    style.focusRing?.let { frame(look.corners, it.line, it.offset + it.line.width) }
}
