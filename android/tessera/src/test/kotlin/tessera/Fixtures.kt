package tessera

import java.io.File

internal fun fixture(path: String) = Value.parse(File(System.getProperty("tessera.root"), path).readText())

/** The boxes of `layouts.json` as a script would send them, and where a browser put each. */
internal class LayoutCase(value: Value) {
    val width = value["width"]!!.float!!
    val height = value["height"]?.float
    val expected = LinkedHashMap<Int, List<Float>>()
    private val operations = ArrayList<Any?>()

    init {
        add(value["root"]!!, 0)
    }

    private fun add(node: Value, parent: Int) {
        val id = expected.size + 1
        expected[id] = node["frame"]!!.list!!.map { it.float!! }
        val style = mapOf("e" to listOf(mapOf("c" to emptyMap<String, Any>(), "d" to node["style"])))
        operations.addAll(listOf(listOf("create", id, "ts:box"), listOf("props", id, mapOf("style" to style)), listOf("insert", parent, id, null)))
        node["children"]!!.list!!.forEach { add(it, id) }
    }

    val batch get() = json(mapOf("v" to 4, "seq" to 1, "ops" to operations))

    companion object {
        val all by lazy { fixture("Tests/TesseraTests/Fixtures/layouts.json").list!!.map(::LayoutCase) }

        /** Boxes, by layout, where a percentage of a size that depends on it is worked out in another order. */
        val known = mapOf(50 to listOf(4, 5, 6, 7), 230 to listOf(12))
    }
}
