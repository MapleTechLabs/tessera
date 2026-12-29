package tessera

class WireError(message: String) : Exception(message)

/** Something the script asks one element to do, such as to take the focus. The view of the element does it. */
internal data class Command(val request: Int, val name: String, val arguments: Value, val patience: Long)

/** One change to the tree. `src/native/wire.ts` describes them. */
internal sealed interface Operation {
    class Create(val id: Int, val tag: String) : Operation
    class Text(val id: Int, val text: String) : Operation
    /** `style` is null where the batch says nothing of it, and holds null where it takes it away. */
    class Props(val id: Int, val changed: Map<String, Value>, val style: Array<StyleSheet?>?) : Operation
    class Events(val id: Int, val names: Set<String>) : Operation
    class Insert(val parent: Int, val child: Int, val before: Int?) : Operation
    class Remove(val id: Int) : Operation
    class Ask(val id: Int, val command: Command) : Operation
}

/** Everything one flush of the script changed, read and ready for [TesseraHost.apply]. */
class TesseraBatch internal constructor(internal val sequence: Int, internal val resets: Boolean, internal val operations: List<Operation>)

/**
 * Reads batches, on any thread: a script reads its own, and leaves only the changes themselves to the main one. Keep one
 * reader for one host: it remembers the styles it was sent.
 */
class TesseraBatchReader {
    /** The styles by the numbers the script gave them. */
    private val sheets = HashMap<Int, StyleSheet>()

    /** Those of the batch that is being read. They count once all of it could be. */
    private val fresh = HashMap<Int, StyleSheet>()
    private var forgets = false

    fun read(json: String): TesseraBatch {
        val root = Value.parse(json)
        val version = root["v"]?.int ?: throw WireError("a batch without a version")
        // The script was built with another release of Tessera than this package.
        if (version != VERSION) throw WireError("the script writes version $version, and this package reads $VERSION")
        val sequence = root["seq"]?.int ?: throw WireError("a batch without a number")
        val resets = root["reset"]?.boolean == true
        fresh.clear()
        forgets = resets
        val operations = (root["ops"]?.list ?: throw WireError("a batch without operations")).mapNotNull(::operation)
        if (resets) sheets.clear()
        sheets += fresh
        return TesseraBatch(sequence, resets, operations)
    }

    /** Null for a style, which is kept here and changes nothing by itself. */
    private fun operation(raw: Value): Operation? {
        val parts = raw.list ?: refuse()
        fun int(at: Int) = parts.getOrNull(at)?.int ?: refuse()
        fun text(at: Int) = parts.getOrNull(at)?.string ?: refuse()
        fun fields(at: Int) = parts.getOrNull(at)?.fields ?: refuse()
        val id = int(1)
        return when (text(0)) {
            "create" -> Operation.Create(id, text(2))
            "text" -> Operation.Text(id, text(2))
            "events" -> Operation.Events(id, parts.getOrNull(2)?.list?.mapNotNull { it.string }?.toSet() ?: refuse())
            "insert" -> Operation.Insert(id, int(2), parts.getOrNull(3)?.takeIf { it != Value.Null }?.let { it.int ?: refuse() })
            "remove" -> Operation.Remove(id)
            "command" -> Operation.Ask(int(2), Command(id, text(3), parts.getOrNull(4) ?: Value.Null, parts.getOrNull(5)?.int?.toLong() ?: 2500))
            "props" -> {
                val props = fields(2)
                Operation.Props(id, props - "style", props["style"]?.let { arrayOf(sheet(it)) })
            }
            "style" -> null.also { fresh[id] = StyleSheet.of(Value.Fields(fields(2))) }
            else -> refuse()
        }
    }

    /**
     * The style behind a prop: a number, or `{s, d}` with the values set while rendering. One written out whole works as
     * well, which is for batches written by hand.
     */
    private fun sheet(style: Value): StyleSheet? {
        if (style == Value.Null) return null
        if (style["e"] != null) return StyleSheet.of(style)
        val number = style.int ?: style["s"]?.int
        val known = fresh[number] ?: sheets[number].takeIf { !forgets } ?: refuse()
        return style["d"]?.fields?.let(known::setting) ?: known
    }

    private fun refuse(): Nothing = throw WireError("an operation that is none")

    private companion object {
        /** `WIRE_VERSION` in `src/native/wire.ts`. */
        const val VERSION = 4
    }
}
