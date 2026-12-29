package tessera

import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Canvas
import android.graphics.RectF
import android.net.Uri
import android.util.Base64
import android.util.LruCache
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.clipToBounds
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.ColorFilter
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.graphics.drawscope.translate
import androidx.compose.ui.graphics.painter.BitmapPainter
import androidx.compose.ui.graphics.painter.Painter
import androidx.compose.ui.layout.IntrinsicMeasurable
import androidx.compose.ui.layout.IntrinsicMeasureScope
import androidx.compose.ui.layout.Layout
import androidx.compose.ui.layout.Measurable
import androidx.compose.ui.layout.MeasurePolicy
import androidx.compose.ui.layout.MeasureScope
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.role
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.Constraints
import androidx.compose.ui.unit.constrainHeight
import androidx.compose.ui.unit.constrainWidth
import androidx.compose.ui.unit.IntSize
import coil3.compose.AsyncImagePainter
import coil3.compose.rememberAsyncImagePainter
import coil3.request.ImageRequest
import coil3.request.crossfade
import coil3.size.Dimension
import coil3.size.Precision
import coil3.size.Scale
import coil3.size.SizeResolver
import com.caverock.androidsvg.SVG
import kotlin.math.roundToInt
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.first

/** A drawing, made of as many pixels as it takes where it stands. */
internal class Drawing(private val svg: SVG) : Painter() {
    override val intrinsicSize: Size = run {
        val box = svg.documentViewBox
        when {
            svg.documentWidth > 0 && svg.documentHeight > 0 -> Size(svg.documentWidth, svg.documentHeight)
            box != null && box.width() > 0 && box.height() > 0 -> Size(box.width(), box.height())
            else -> Size(300f, 150f)
        }
    }
    private var made: Bitmap? = null
    private var filter: ColorFilter? = null

    init {
        if (svg.documentViewBox == null) svg.setDocumentViewBox(0f, 0f, intrinsicSize.width, intrinsicSize.height)
        svg.setDocumentWidth("100%")
        svg.setDocumentHeight("100%")
    }

    override fun applyColorFilter(colorFilter: ColorFilter?): Boolean {
        filter = colorFilter
        return true
    }

    override fun DrawScope.onDraw() {
        val (width, height) = size.width.roundToInt() to size.height.roundToInt()
        if (width <= 0 || height <= 0) return
        val bitmap = made?.takeIf { it.width == width && it.height == height } ?: Bitmap.createBitmap(width, height, Bitmap.Config.ARGB_8888).also {
            svg.renderToCanvas(Canvas(it), RectF(0f, 0f, width.toFloat(), height.toFloat()))
            made = it
        }
        drawImage(bitmap.asImageBitmap(), colorFilter = filter)
    }
}

/** Pictures written into their address, which are there from the start and never flash. */
internal object InlinePictures {
    /** The parsed drawing or the bitmap. False for one that cannot be read. */
    private val known = LruCache<String, Any>(300)

    fun painter(address: String): Painter? {
        val found = known[address] ?: (read(address) ?: false).also { known.put(address, it) }
        // Each place it stands in draws it at a size of its own.
        return when (found) {
            is String -> runCatching { Drawing(SVG.getFromString(found)) }.getOrNull()
            is Bitmap -> BitmapPainter(found.asImageBitmap())
            else -> null
        }
    }

    private fun read(address: String): Any? {
        val comma = address.indexOf(',')
        if (!address.startsWith("data:image/") || comma < 0) return null
        val plain = Uri.decode(address.substring(comma + 1))
        val isBase64 = address.substring(0, comma).endsWith(";base64")
        return runCatching {
            val data = if (isBase64) Base64.decode(plain, Base64.DEFAULT) else plain.toByteArray()
            if ("svg" in address.substring(0, comma)) String(data).also { SVG.getFromString(it) }
            else BitmapFactory.decodeByteArray(data, 0, data.size)
        }.getOrNull()
    }
}

/**
 * A picture by its address: a web address, a file, or a `data:` one. It is faded in when it had to be loaded.
 *
 * Given only a width or a height it keeps its shape, and given neither it is as large as the picture. `tint` draws all of
 * it in one colour. `missing` stands in for one that is not there.
 */
@Composable
fun TesseraPicture(
    address: String, modifier: Modifier = Modifier, fit: ImageFit = ImageFit.Contain, position: Pair<Float, Float> = 0.5f to 0.5f,
    tint: Color? = null, isSized: Boolean = true, missing: @Composable () -> Unit = {},
) {
    val room = remember(address) { MutableStateFlow(IntSize.Zero) }
    val inline = remember(address) { if (address.startsWith("data:")) InlinePictures.painter(address) else null }
    var isMissing = inline == null && (address.isEmpty() || address.startsWith("data:"))
    val painter: Painter? = inline ?: if (isMissing) null else {
        val context = LocalContext.current
        val request = remember(address, fit, isSized) {
            ImageRequest.Builder(context).data(address).crossfade(200).precision(Precision.INEXACT)
                .scale(if (fit == ImageFit.Contain) Scale.FIT else Scale.FILL)
                .size(if (isSized && fit != ImageFit.None) SizeResolver { room.first { it.width > 0 || it.height > 0 }.coil } else SizeResolver.ORIGINAL)
                .build()
        }
        rememberAsyncImagePainter(request).also { loading ->
            val state by loading.state.collectAsState()
            isMissing = state is AsyncImagePainter.State.Error
        }
    }
    val own = painter?.intrinsicSize?.takeIf { it != Size.Unspecified && it.width > 0 && it.height > 0 }
    val filter = remember(tint) { tint?.let { ColorFilter.tint(it) } }
    val policy = remember(own, room) { PicturePolicy(own, room) }
    Layout(
        { if (isMissing) missing() },
        modifier.clipToBounds().drawBehind {
            if (painter == null || own == null) return@drawBehind
            val (across, down) = size.width / own.width to size.height / own.height
            val drawn = when (fit) {
                ImageFit.Fill -> size
                ImageFit.None -> own * density
                ImageFit.Cover -> own * maxOf(across, down)
                ImageFit.Contain -> own * minOf(across, down)
            }
            translate((size.width - drawn.width) * position.first, (size.height - drawn.height) * position.second) {
                with(painter) { draw(drawn, colorFilter = filter) }
            }
        },
        policy,
    )
}

private val IntSize.coil: coil3.size.Size
    get() = coil3.size.Size(
        if (width > 0) Dimension(width) else Dimension.Undefined, if (height > 0) Dimension(height) else Dimension.Undefined,
    )

/** The size of a picture: what it is offered, and what its shape makes of the rest. A pixel of it is a point. */
private class PicturePolicy(private val own: Size?, private val room: MutableStateFlow<IntSize>) : MeasurePolicy {
    private fun IntrinsicMeasureScope.width(height: Int) = when {
        own == null -> 0
        height == Constraints.Infinity -> (own.width * density).roundToInt()
        else -> (height * own.width / own.height).roundToInt()
    }
    private fun height(width: Int) = if (own == null) 0 else (width * own.height / own.width).roundToInt()

    override fun IntrinsicMeasureScope.maxIntrinsicWidth(measurables: List<IntrinsicMeasurable>, height: Int) = width(height)
    override fun IntrinsicMeasureScope.minIntrinsicWidth(measurables: List<IntrinsicMeasurable>, height: Int) = width(height)
    override fun IntrinsicMeasureScope.minIntrinsicHeight(measurables: List<IntrinsicMeasurable>, width: Int) = height(width)
    override fun IntrinsicMeasureScope.maxIntrinsicHeight(measurables: List<IntrinsicMeasurable>, width: Int) = height(width)

    override fun MeasureScope.measure(measurables: List<Measurable>, constraints: Constraints) = run {
        val width = if (constraints.hasFixedWidth) constraints.maxWidth
        else constraints.constrainWidth(width(if (constraints.hasFixedHeight) constraints.maxHeight else Constraints.Infinity))
        val height = if (constraints.hasFixedHeight) constraints.maxHeight else constraints.constrainHeight(height(width))
        room.value = IntSize(width, height)
        val inside = measurables.map { it.measure(Constraints.fixed(width, height)) }
        layout(width, height) { inside.forEach { it.place(0, 0) } }
    }
}

/** `ts:image`. */
@Composable
internal fun PictureView(node: TesseraNode) {
    val element = resolve(node)
    val style = element.style
    if (style.isHidden == true) return
    val isTemplate = node.flag("template")
    val name = node.string("alt")
    val inset = style.arrangement.inset
    val place = style.placement
    var modifier = Modifier.stand(element)
    // A picture is cut to the corners of its element, as content of its own is on the web.
    if (!style.corners.areSquare) modifier = modifier.clip(CornersShape(style.corners))
    if (name.isNotEmpty()) modifier = modifier.semantics {
        contentDescription = name
        role = Role.Image
    }
    if (inset != Edges()) modifier = modifier.tesseraInset(inset)
    TesseraPicture(
        node.string("src"), modifier, style.imageFit ?: if (isTemplate) ImageFit.Contain else ImageFit.Fill,
        style.imagePosition ?: if (isTemplate) 0f to 0f else 0.5f to 0.5f,
        tint = if (isTemplate) element.textStyle.color?.color ?: Color.Black else null,
        isSized = place.width != null || place.height != null || place.pin != null || place.aspectRatio != null,
    )
}
