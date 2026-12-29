package tessera

import androidx.compose.foundation.layout.size
import androidx.compose.material3.Icon
import androidx.compose.material3.LocalContentColor
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.painter.Painter
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.graphics.vector.addPathNodes
import androidx.compose.ui.graphics.vector.rememberVectorPainter
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp

/**
 * The script names symbols as Apple does. These are Android's for the most common of them, and `host.symbol` draws the
 * others, or these in another way.
 */
internal object Symbols {
    private val paths = mapOf(
        "arrow.left" to "M20,11H7.83l5.59,-5.59L12,4l-8,8 8,8 1.41,-1.41L7.83,13H20v-2z",
        "arrow.right" to "M12,4l-1.41,1.41L16.17,11H4v2h12.17l-5.58,5.59L12,20l8,-8z",
        "arrow.up.right" to "M9,5v2h6.59L4,18.59 5.41,20 17,8.41V15h2V5z",
        "bookmark" to "M17,3H7c-1.1,0 -2,0.9 -2,2v16l7,-3 7,3V5c0,-1.1 -0.9,-2 -2,-2zM17,18l-5,-2.18L7,18V5h10z",
        "camera.viewfinder" to "M4,4h5v2H6v3H4zM15,4h5v5h-2V6h-3zM4,15h2v3h3v2H4zM18,15h2v5h-5v-2h3zM12,8a4,4 0,1 0,0 8a4,4 0,1 0,0 -8zM12,10a2,2 0,1 1,0 4a2,2 0,1 1,0 -4z",
        "checkmark" to "M9,16.17L4.83,12l-1.42,1.41L9,19 21,7l-1.41,-1.41z",
        "chevron.down" to "M7.41,8.59L12,13.17l4.59,-4.58L18,10l-6,6 -6,-6z",
        "chevron.left" to "M15.41,7.41L14,6l-6,6 6,6 1.41,-1.41L10.83,12z",
        "chevron.right" to "M10,6L8.59,7.41 13.17,12l-4.58,4.59L10,18l6,-6z",
        "chevron.up" to "M12,8l-6,6 1.41,1.41L12,10.83l4.59,4.58L18,14z",
        "doc.on.doc" to "M16,1H4c-1.1,0 -2,0.9 -2,2v14h2V3h12zM19,5H8c-1.1,0 -2,0.9 -2,2v14c0,1.1 0.9,2 2,2h11c1.1,0 2,-0.9 2,-2V7c0,-1.1 -0.9,-2 -2,-2zM19,21H8V7h11z",
        // Upright, as Android draws what has more behind it.
        "ellipsis" to "M12,8c1.1,0 2,-0.9 2,-2s-0.9,-2 -2,-2 -2,0.9 -2,2 0.9,2 2,2zM12,10c-1.1,0 -2,0.9 -2,2s0.9,2 2,2 2,-0.9 2,-2 -0.9,-2 -2,-2zM12,16c-1.1,0 -2,0.9 -2,2s0.9,2 2,2 2,-0.9 2,-2 -0.9,-2 -2,-2z",
        "gearshape" to "M19.14,12.94c0.04,-0.3 0.06,-0.61 0.06,-0.94 0,-0.32 -0.02,-0.64 -0.07,-0.94l2.03,-1.58c0.18,-0.14 0.23,-0.41 0.12,-0.61l-1.92,-3.32c-0.12,-0.22 -0.37,-0.29 -0.59,-0.22l-2.39,0.96c-0.5,-0.38 -1.03,-0.7 -1.62,-0.94L14.4,2.81c-0.04,-0.24 -0.24,-0.41 -0.48,-0.41h-3.84c-0.24,0 -0.43,0.17 -0.47,0.41L9.25,5.35C8.66,5.59 8.12,5.92 7.63,6.29L5.24,5.33c-0.22,-0.08 -0.47,0 -0.59,0.22L2.74,8.87C2.62,9.08 2.66,9.34 2.86,9.48l2.03,1.58C4.84,11.36 4.8,11.69 4.8,12s0.02,0.64 0.07,0.94l-2.03,1.58c-0.18,0.14 -0.23,0.41 -0.12,0.61l1.92,3.32c0.12,0.22 0.37,0.29 0.59,0.22l2.39,-0.96c0.5,0.38 1.03,0.7 1.62,0.94l0.36,2.54c0.05,0.24 0.24,0.41 0.48,0.41h3.84c0.24,0 0.44,-0.17 0.47,-0.41l0.36,-2.54c0.59,-0.24 1.13,-0.56 1.62,-0.94l2.39,0.96c0.22,0.08 0.47,0 0.59,-0.22l1.92,-3.32c0.12,-0.22 0.07,-0.47 -0.12,-0.61zM12,15.6c-1.98,0 -3.6,-1.62 -3.6,-3.6s1.62,-3.6 3.6,-3.6 3.6,1.62 3.6,3.6 -1.62,3.6 -3.6,3.6z",
        "hand.raised" to "M13,24c-3.26,0 -6.19,-1.99 -7.4,-5.02l-3.03,-7.61C2.26,10.58 3,9.79 3.81,10.05l0.79,0.26c0.56,0.18 1.02,0.61 1.24,1.16L7.25,15H8V3.25C8,2.56 8.56,2 9.25,2s1.25,0.56 1.25,1.25V12h1V1.25C11.5,0.56 12.06,0 12.75,0S14,0.56 14,1.25V12h1V2.75c0,-0.69 0.56,-1.25 1.25,-1.25c0.69,0 1.25,0.56 1.25,1.25V12h1V5.75c0,-0.69 0.56,-1.25 1.25,-1.25S21,5.06 21,5.75V16C21,20.42 17.42,24 13,24z",
        "house" to "M10,20v-6h4v6h5v-8h3L12,3 2,12h3v8z",
        "line.3.horizontal.decrease" to "M10,18h4v-2h-4zM3,6v2h18V6zM6,13h12v-2H6z",
        "magnifyingglass" to "M15.5,14h-0.79l-0.28,-0.27C15.41,12.59 16,11.11 16,9.5 16,5.91 13.09,3 9.5,3S3,5.91 3,9.5 5.91,16 9.5,16c1.61,0 3.09,-0.59 4.23,-1.57l0.27,0.28v0.79l5,4.99L20.49,19zM9.5,14C7.01,14 5,11.99 5,9.5S7.01,5 9.5,5 14,7.01 14,9.5 11.99,14 9.5,14z",
        "minus" to "M19,13H5v-2h14z",
        "person.crop.circle" to "M12,2C6.48,2 2,6.48 2,12s4.48,10 10,10 10,-4.48 10,-10S17.52,2 12,2zM12,5c1.66,0 3,1.34 3,3s-1.34,3 -3,3 -3,-1.34 -3,-3 1.34,-3 3,-3zM12,19.2c-2.5,0 -4.71,-1.28 -6,-3.22 0.03,-1.99 4,-3.08 6,-3.08 1.99,0 5.97,1.09 6,3.08 -1.29,1.94 -3.5,3.22 -6,3.22z",
        "plus" to "M19,13h-6v6h-2v-6H5v-2h6V5h2v6h6z",
        "rectangle.portrait.and.arrow.right" to "M17,7l-1.41,1.41L18.17,11H8v2h10.17l-2.58,2.58L17,17l5,-5zM4,5h8V3H4c-1.1,0 -2,0.9 -2,2v14c0,1.1 0.9,2 2,2h8v-2H4z",
        "slider.horizontal.3" to "M3,17v2h6v-2zM3,5v2h10V5zM13,21v-2h8v-2h-8v-2h-2v6zM7,9v2H3v2h4v2h2V9zM21,13v-2H11v2zM15,9h2V7h4V5h-4V3h-2z",
        "square.and.arrow.up" to "M16,5l-1.42,1.42 -1.59,-1.59V16h-1.98V4.83L9.42,6.42 8,5l4,-4zM20,10v11c0,1.1 -0.9,2 -2,2H6c-1.1,0 -2,-0.9 -2,-2V10c0,-1.1 0.9,-2 2,-2h3v2H6v11h12V10h-3V8h3c1.1,0 2,0.9 2,2z",
        "square.stack" to "M11.99,18.54l-7.37,-5.73L3,14.07l9,7 9,-7 -1.63,-1.27zM12,16l7.36,-5.73L21,9l-9,-7 -9,7 1.63,1.27zM12,4.53L17.74,9 12,13.47 6.26,9z",
        "trash" to "M16,9v10H8V9zM14.5,3h-5l-1,1H5v2h14V4h-3.5zM18,7H6v12c0,1.1 0.9,2 2,2h8c1.1,0 2,-0.9 2,-2z",
        "xmark" to "M19,6.41L17.59,5 12,10.59 6.41,5 5,6.41 10.59,12 5,17.59 6.41,19 12,13.41 17.59,19 19,17.59 13.41,12z",
    )
    private val others = mapOf("chevron.forward" to "chevron.right", "chevron.backward" to "chevron.left", "gear" to "gearshape")
    private val mirrored = setOf("arrow.left", "arrow.right", "chevron.left", "chevron.right", "rectangle.portrait.and.arrow.right")
    private val made = HashMap<String, ImageVector>()

    fun find(name: String): ImageVector? {
        val known = name.removeSuffix(".fill").let { others[it] ?: it }
        val path = paths[known] ?: return null
        return made.getOrPut(known) {
            ImageVector.Builder(known, 24.dp, 24.dp, 24f, 24f, autoMirror = known in mirrored)
                .addPath(addPathNodes(path), fill = SolidColor(Color.Black)).build()
        }
    }
}

/** The app's picture for a symbol, or Tessera's own. Null for one nobody knows. */
@Composable
internal fun symbol(name: String, host: TesseraHost?): Painter? {
    if (name.isEmpty()) return null
    host?.symbol?.invoke(name)?.let { return it }
    return Symbols.find(name)?.let { rememberVectorPainter(it) }
}

/** The picture for one of Apple's symbol names, as large as the system's own. Nothing for a name nobody knows. */
@Composable
fun TesseraSymbol(name: String, host: TesseraHost?, modifier: Modifier = Modifier, size: Dp = 20.dp, tint: Color = LocalContentColor.current) {
    symbol(name, host)?.let { Icon(it, null, modifier.size(size), tint) }
}
