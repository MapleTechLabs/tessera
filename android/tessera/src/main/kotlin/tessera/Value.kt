package tessera

/** One JSON value of the script: a prop, a style value or part of one. */
sealed interface Value {
    data class Text(val value: String) : Value
    data class Number(val value: Double) : Value
    data class Flag(val value: Boolean) : Value
    data class Fields(val value: Map<String, Value>) : Value
    data class Items(val value: List<Value>) : Value
    data object Null : Value

    /** A field of an object. Null where there is none, or where it is null. */
    operator fun get(key: String): Value? = (this as? Fields)?.value?.get(key)?.takeIf { it != Null }

    val string: String? get() = (this as? Text)?.value
    val double: Double? get() = (this as? Number)?.value
    val float: Float? get() = double?.toFloat()
    val int: Int? get() = double?.toInt()
    val boolean: Boolean? get() = (this as? Flag)?.value
    val list: List<Value>? get() = (this as? Items)?.value
    val fields: Map<String, Value>? get() = (this as? Fields)?.value

    companion object {
        /** From what Kotlin has: text, numbers, booleans, null, and maps and lists of them. */
        fun of(value: Any?): Value = when (value) {
            null -> Null
            is Value -> value
            is String -> Text(value)
            is Boolean -> Flag(value)
            is kotlin.Number -> Number(value.toDouble())
            is Map<*, *> -> Fields(value.entries.associate { (key, item) -> key.toString() to of(item) })
            is Iterable<*> -> Items(value.map(::of))
            else -> throw IllegalArgumentException("${value::class.simpleName} is no JSON")
        }

        fun parse(json: String): Value = JsonParser(json).read()
    }
}

class JsonError(message: String) : Exception(message)

/** Reads JSON straight into [Value]s. A page is one message of many thousand of them. */
private class JsonParser(private val text: String) {
    private var at = 0

    fun read(): Value {
        val value = value()
        skipSpace()
        if (at < text.length) fail()
        return value
    }

    private fun fail(): Nothing = throw JsonError("Not JSON at $at")

    private fun skipSpace() {
        while (at < text.length && text[at].let { it == ' ' || it == '\n' || it == '\r' || it == '\t' }) at++
    }

    private fun peek(): Char {
        skipSpace()
        return if (at < text.length) text[at] else fail()
    }

    private fun take(expected: Char) {
        if (peek() != expected) fail()
        at++
    }

    private fun word(word: String, value: Value): Value {
        if (!text.startsWith(word, at)) fail()
        at += word.length
        return value
    }

    private fun value(): Value = when (peek()) {
        '{' -> fields()
        '[' -> items()
        '"' -> Value.Text(string())
        't' -> word("true", Value.Flag(true))
        'f' -> word("false", Value.Flag(false))
        'n' -> word("null", Value.Null)
        else -> number()
    }

    private fun fields(): Value {
        take('{')
        val fields = LinkedHashMap<String, Value>()
        if (peek() == '}') return Value.Fields(fields).also { at++ }
        while (true) {
            if (peek() != '"') fail()
            val key = string()
            take(':')
            fields[key] = value()
            if (peek() == ',') at++ else break
        }
        take('}')
        return Value.Fields(fields)
    }

    private fun items(): Value {
        take('[')
        val items = ArrayList<Value>()
        if (peek() == ']') return Value.Items(items).also { at++ }
        while (true) {
            items += value()
            if (peek() == ',') at++ else break
        }
        take(']')
        return Value.Items(items)
    }

    private fun string(): String {
        val start = ++at
        while (at < text.length && text[at] != '"' && text[at] != '\\') at++
        if (at >= text.length) fail()
        if (text[at] == '"') return text.substring(start, at++)
        val out = StringBuilder(text.substring(start, at))
        while (true) {
            if (at >= text.length) fail()
            when (val next = text[at++]) {
                '"' -> return out.toString()
                '\\' -> out.append(escaped())
                else -> out.append(next)
            }
        }
    }

    private fun escaped(): Char {
        if (at >= text.length) fail()
        return when (val kind = text[at++]) {
            'n' -> '\n'
            't' -> '\t'
            'r' -> '\r'
            'b' -> '\b'
            'f' -> '\u000C'
            'u' -> {
                if (at + 4 > text.length) fail()
                at += 4
                (text.substring(at - 4, at).toIntOrNull(16) ?: fail()).toChar()
            }
            '"', '\\', '/' -> kind
            else -> fail()
        }
    }

    private fun number(): Value {
        val start = at
        while (at < text.length && (text[at].isDigit() || text[at] in "+-.eE")) at++
        return Value.Number(text.substring(start, at).toDoubleOrNull() ?: fail())
    }
}

/** Writes what [Value.of] takes as JSON. */
fun json(value: Any?): String = buildString { write(value) }

private fun StringBuilder.write(value: Any?) {
    when (value) {
        null, Value.Null -> append("null")
        is Value.Text -> write(value.value)
        is Value.Number -> write(value.value)
        is Value.Flag -> append(value.value)
        is Value.Fields -> write(value.value)
        is Value.Items -> write(value.value)
        is String -> quote(value)
        is Boolean, is Int, is Long -> append(value)
        is Number -> value.toDouble().let { number ->
            when {
                !number.isFinite() -> append("null")
                number == Math.rint(number) && Math.abs(number) < 1e15 -> append(number.toLong())
                else -> append(number)
            }
        }
        is Map<*, *> -> value.entries.joinTo(this, ",", "{", "}") { (key, item) -> "${json(key.toString())}:${json(item)}" }
        is Iterable<*> -> value.joinTo(this, ",", "[", "]") { json(it) }
        else -> throw IllegalArgumentException("${value::class.simpleName} is no JSON")
    }
}

private fun StringBuilder.quote(text: String) {
    append('"')
    for (char in text) when {
        char == '"' || char == '\\' -> append('\\').append(char)
        char == '\n' -> append("\\n")
        // Two line ends that JavaScript reads as such, also in a string of a script.
        char < ' ' || char == '\u2028' || char == '\u2029' -> append("\\u%04x".format(char.code))
        else -> append(char)
    }
    append('"')
}
