package tessera

import kotlin.math.abs
import kotlin.math.cbrt
import kotlin.math.pow
import kotlin.math.sign

/** A colour in extended sRGB, with its tokens looked up. */
data class TesseraColor(val r: Float, val g: Float, val b: Float, val a: Float) {
    fun withAlpha(factor: Float) = copy(a = (a * factor).coerceIn(0f, 1f))

    companion object {
        val Clear = TesseraColor(0f, 0f, 0f, 0f)

        internal fun of(value: Value?): TesseraColor? {
            val parts = value?.list?.mapNotNull { it.float } ?: return null
            return if (parts.size == 4) TesseraColor(parts[0], parts[1], parts[2], parts[3]) else null
        }

        internal fun mixSrgb(one: TesseraColor, other: TesseraColor, t: Float): TesseraColor {
            val alpha = one.a * (1 - t) + other.a * t
            if (alpha <= 0) return Clear
            fun mix(a: Float, b: Float) = (a * one.a * (1 - t) + b * other.a * t) / alpha
            return TesseraColor(mix(one.r, other.r), mix(one.g, other.g), mix(one.b, other.b), alpha)
        }

        internal fun mixOklab(one: TesseraColor, other: TesseraColor, t: Float): TesseraColor {
            val alpha = one.a * (1 - t) + other.a * t
            if (alpha <= 0) return Clear
            val (x, y) = one.oklab() to other.oklab()
            val mixed = DoubleArray(3) { (x[it] * one.a * (1 - t) + y[it] * other.a * t) / alpha }
            return ofOklab(mixed, alpha)
        }

        private fun linear(channel: Float): Double {
            val value = abs(channel.toDouble())
            return sign(channel) * (if (value <= 0.04045) value / 12.92 else ((value + 0.055) / 1.055).pow(2.4))
        }

        private fun gamma(channel: Double): Float {
            val value = abs(channel)
            return (sign(channel) * (if (value <= 0.0031308) 12.92 * value else 1.055 * value.pow(1 / 2.4) - 0.055)).toFloat()
        }

        private fun ofOklab(lab: DoubleArray, alpha: Float): TesseraColor {
            val (light, a, b) = lab
            val l = (light + 0.3963377774 * a + 0.2158037573 * b).pow(3)
            val m = (light - 0.1055613458 * a - 0.0638541728 * b).pow(3)
            val s = (light - 0.0894841775 * a - 1.291485548 * b).pow(3)
            return TesseraColor(
                gamma(4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s),
                gamma(-1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s),
                gamma(-0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s),
                alpha,
            )
        }
    }

    private fun oklab(): DoubleArray {
        val (red, green, blue) = Triple(linear(r), linear(g), linear(b))
        val l = cbrt(0.4122214708 * red + 0.5363325363 * green + 0.0514459929 * blue)
        val m = cbrt(0.2119034982 * red + 0.6806995451 * green + 0.1073969566 * blue)
        val s = cbrt(0.0883024619 * red + 0.2817188376 * green + 0.6299787005 * blue)
        return doubleArrayOf(
            0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
            1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
            0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
        )
    }
}

internal class Themed(val light: TesseraColor, val dark: TesseraColor) {
    fun pick(isDark: Boolean) = if (isDark) dark else light

    companion object {
        fun of(value: Value): Themed? {
            return Themed(TesseraColor.of(value["light"]) ?: return null, TesseraColor.of(value["dark"]) ?: return null)
        }
    }
}

internal class TextMetrics(val size: Float, val lineHeight: Float, val tracking: Float?) {
    companion object {
        fun of(value: Value?): TextMetrics? =
            TextMetrics(value?.get("size")?.float ?: return null, value["lineHeight"]?.float ?: return null, value["tracking"]?.float)
    }
}

internal class TextRole(
    val compact: TextMetrics, val regular: TextMetrics, val font: String?, val weight: Int?, val isUppercase: Boolean,
    val isNumeric: Boolean,
) {
    companion object {
        fun of(value: Value): TextRole? = TextRole(
            TextMetrics.of(value["compact"]) ?: return null, TextMetrics.of(value["regular"]) ?: return null,
            value["font"]?.string, value["weight"]?.int, value["uppercase"]?.boolean == true, value["numeric"]?.boolean == true,
        )
    }
}

internal class MaterialSpec(val fallback: Themed, val tint: Themed?)

/** The tokens of one theme as the script sent them. */
internal class ThemeTable(value: Value) {
    val id = value["id"]?.string.orEmpty()
    val parent = value["parentId"]?.string
    val isDark = value["colorScheme"]?.string?.let { mapOf("dark" to true, "light" to false)[it] }
    val radiusScale = value["radiusScale"]?.float
    val colors = value.table("color", Themed::of)
    val hostColors = value.table("hostColor", Themed::of)
    val space = value.table("space") { it.float }
    val radius = value.table("radius") { it.float }
    val duration = value.table("duration") { it.float }
    val weight = value.table("weight") { it.int }
    val text = value.table("text", TextRole::of)
    val material = value.table("material") { spec ->
        spec["fallback"]?.let(Themed::of)?.let { MaterialSpec(it, spec["tint"]?.let(Themed::of)) }
    }
    val lightShadows = value.table("shadow") { it["light"]?.list?.mapNotNull(::shadow) }
    val darkShadows = value.table("shadow") { it["dark"]?.list?.mapNotNull(::shadow) }

    private fun shadow(layer: Value) = TesseraColor.of(layer["color"])?.let { TesseraShadow.of(layer, it) }

    private fun <T : Any> Value.table(name: String, read: (Value) -> T?): Map<String, T> =
        get(name)?.fields.orEmpty().mapNotNull { (key, value) -> read(value)?.let { key to it } }.toMap()
}

/** The theme tables of one view. A new set is a new object, so what was resolved against an old one is not reused. */
internal class ThemeTables(themes: Value?) {
    val tables = themes?.fields.orEmpty().mapValues { ThemeTable(it.value) }

    /** The tables every other one falls back to: one for each design system in the view. */
    val roots = tables.values.filter { it.parent == null }.sortedBy { it.id }

    companion object { val None = ThemeTables(null) }
}

/** The themes in force somewhere in the view: the innermost one's values first, then those around it. */
data class TesseraTheme internal constructor(internal val tables: ThemeTables, internal val chain: List<String> = emptyList()) {
    internal fun scoped(theme: String) = if (chain.lastOrNull() == theme) this else copy(chain = chain + theme)

    private inline fun <T : Any> look(read: (ThemeTable) -> T?): T? {
        for (id in chain.asReversed()) {
            var table = tables.tables[id]
            var hops = 0
            // The root tables come last, after the themes around this one.
            while (table?.parent != null && hops++ < 16) {
                read(table)?.let { return it }
                table = tables.tables[table.parent]
            }
        }
        for (root in tables.roots) read(root)?.let { return it }
        return null
    }

    private val radiusScale get() = look { it.radiusScale } ?: 1f
    internal val isDark: Boolean? get() = look { it.isDark }

    fun color(name: String, isDark: Boolean): TesseraColor? = look { it.colors[name] }?.pick(isDark)
    fun space(name: String): Float? = look { it.space[name] }
    fun radius(name: String): Float? = look { it.radius[name] }?.let(::scaled)
    fun duration(name: String): Float? = look { it.duration[name] }
    internal fun weight(name: String) = look { it.weight[name] }
    internal fun textRole(name: String) = look { it.text[name] }
    internal fun material(name: String) = look { it.material[name] }
    internal fun shadow(name: String, isDark: Boolean) = look { if (isDark) it.darkShadows[name] else it.lightShadows[name] }

    private fun scaled(radius: Float) = if (radius >= 9999) radius else radius * radiusScale

    internal fun resolveColor(value: Value, isDark: Boolean): TesseraColor? {
        TesseraColor.of(value)?.let { return it }
        val name = value["name"]?.string
        when (value["\$token"]?.string) {
            "color" -> return name?.let { color(it, isDark) }
            "hostColor" -> return name?.let { key -> look { it.hostColors[key] } }?.pick(isDark)
        }
        val (light, dark) = value["light"] to value["dark"]
        if (light != null && dark != null) return resolveColor(if (isDark) dark else light, isDark)
        fun part(key: String) = value[key]?.let { resolveColor(it, isDark) }
        return when (value["\$op"]?.string) {
            "alpha" -> part("of")?.withAlpha(value["alpha"]?.float ?: return null)
            "mix" -> {
                val (one, other) = (part("a") ?: return null) to (part("b") ?: return null)
                val share = value["t"]?.float ?: return null
                if (value["space"]?.string == "srgb") TesseraColor.mixSrgb(one, other, share)
                else TesseraColor.mixOklab(one, other, share)
            }
            else -> null
        }
    }

    internal fun resolveLength(value: Value): Float? {
        value.float?.let { return it }
        if (value["\$token"]?.string == "space") return value["name"]?.string?.let(::space)
        val base = value["token"]?.let(::resolveLength) ?: return null
        return when (value["\$op"]?.string) {
            "offset" -> value["px"]?.float?.let { base + it }
            "neg" -> -base
            else -> null
        }
    }

    internal fun resolveRadius(value: Value): Float? = value.float?.let(::scaled)
        ?: value["name"]?.string?.takeIf { value["\$token"]?.string == "radius" }?.let(::radius)
}
