/**
 * Lightweight, zero-dependency syntax highlighter for TypeScript, Swift, CSS, JSON, and Shell.
 * Produces semantic `<span class="tok-*">` elements styled with Tessera Kit Light/Dark tokens.
 */

export type CodeLanguage = "ts" | "swift" | "css" | "json" | "sh"

export const escapeHtml = (input: string): string =>
	input
		.replaceAll("&", "&amp;")
		.replaceAll("<", "&lt;")
		.replaceAll(">", "&gt;")
		.replaceAll('"', "&quot;")

const TS_KEYWORDS = new Set([
	"import",
	"export",
	"from",
	"as",
	"type",
	"const",
	"let",
	"var",
	"function",
	"return",
	"class",
	"extends",
	"new",
	"if",
	"else",
	"for",
	"of",
	"in",
	"switch",
	"case",
	"default",
	"break",
	"true",
	"false",
	"null",
	"undefined",
	"yield",
	"async",
	"await",
	"readonly",
	"interface",
	"satisfies",
	"typeof",
	"keyof",
	"void",
])

const SWIFT_KEYWORDS = new Set([
	"import",
	"struct",
	"class",
	"enum",
	"public",
	"private",
	"internal",
	"static",
	"let",
	"var",
	"func",
	"return",
	"if",
	"else",
	"for",
	"in",
	"switch",
	"case",
	"default",
	"guard",
	"some",
	"true",
	"false",
	"nil",
	"try",
	"await",
	"async",
	"self",
	"Self",
	"init",
	"get",
	"set",
	"extension",
])

const SH_KEYWORDS = new Set(["bun", "swift", "npm", "cd", "git", "npx", "xcodebuild"])

const span = (cls: string, text: string) => `<span class="tok-${cls}">${escapeHtml(text)}</span>`

const highlightCodeLike = (code: string, keywords: Set<string>, isSwift: boolean): string => {
	const out: string[] = []
	let i = 0
	const n = code.length

	while (i < n) {
		const ch = code[i]!

		// Line comment //
		if (ch === "/" && code[i + 1] === "/") {
			const end = code.indexOf("\n", i)
			const slice = end === -1 ? code.slice(i) : code.slice(i, end)
			out.push(span("cm", slice))
			i += slice.length
			continue
		}

		// Block comment /* ... */
		if (ch === "/" && code[i + 1] === "*") {
			const end = code.indexOf("*/", i + 2)
			const slice = end === -1 ? code.slice(i) : code.slice(i, end + 2)
			out.push(span("cm", slice))
			i += slice.length
			continue
		}

		// Swift attribute @MainActor, @Environment, @State, @ViewBuilder
		if (isSwift && ch === "@") {
			let j = i + 1
			while (j < n && /[A-Za-z0-9_]/.test(code[j]!)) j++
			out.push(span("attr", code.slice(i, j)))
			i = j
			continue
		}

		// Strings (', ", `)
		if (ch === '"' || ch === "'" || (!isSwift && ch === "`")) {
			const quote = ch
			let j = i + 1
			while (j < n) {
				if (code[j] === "\\") {
					j += 2
					continue
				}
				if (code[j] === quote) {
					j++
					break
				}
				j++
			}
			out.push(span("str", code.slice(i, j)))
			i = j
			continue
		}

		// Numbers
		if (/[0-9]/.test(ch) && (i === 0 || !/[A-Za-z0-9_$]/.test(code[i - 1]!))) {
			let j = i + 1
			while (j < n && /[0-9._]/.test(code[j]!)) j++
			out.push(span("num", code.slice(i, j)))
			i = j
			continue
		}

		// Identifiers & keywords
		if (/[A-Za-z_$]/.test(ch)) {
			let j = i + 1
			while (j < n && /[A-Za-z0-9_$]/.test(code[j]!)) j++
			const word = code.slice(i, j)
			const prev = code[i - 1]
			const next = code[j]
			if (keywords.has(word) && prev !== ".") {
				out.push(span("kw", word))
			} else if (/^[A-Z][A-Za-z0-9_]*$/.test(word)) {
				out.push(span("ty", word))
			} else if (next === "(") {
				out.push(span("fn", word))
			} else if (prev === ".") {
				out.push(span("prop", word))
			} else {
				out.push(escapeHtml(word))
			}
			i = j
			continue
		}

		// Punctuation / operators
		if (/[{}()[\].,:;?+\-*/=<>|&!]/.test(ch)) {
			out.push(span("op", ch))
			i++
			continue
		}

		out.push(escapeHtml(ch))
		i++
	}

	return out.join("")
}

const highlightCss = (code: string): string => {
	const out: string[] = []
	let i = 0
	const n = code.length

	while (i < n) {
		const ch = code[i]!
		if (ch === "/" && code[i + 1] === "*") {
			const end = code.indexOf("*/", i + 2)
			const slice = end === -1 ? code.slice(i) : code.slice(i, end + 2)
			out.push(span("cm", slice))
			i += slice.length
			continue
		}
		if (ch === "@") {
			let j = i + 1
			while (j < n && /[A-Za-z0-9_-]/.test(code[j]!)) j++
			out.push(span("kw", code.slice(i, j)))
			i = j
			continue
		}
		if (ch === '"' || ch === "'") {
			const quote = ch
			let j = i + 1
			while (j < n && code[j] !== quote) {
				if (code[j] === "\\") j += 2
				else j++
			}
			if (j < n) j++
			out.push(span("str", code.slice(i, j)))
			i = j
			continue
		}
		if (ch === "-" && code[i + 1] === "-") {
			let j = i + 2
			while (j < n && /[A-Za-z0-9_-]/.test(code[j]!)) j++
			out.push(span("attr", code.slice(i, j)))
			i = j
			continue
		}
		if (ch === "." && i + 1 < n && /[A-Za-z_]/.test(code[i + 1]!)) {
			let j = i + 1
			while (j < n && /[A-Za-z0-9_-]/.test(code[j]!)) j++
			out.push(span("ty", code.slice(i, j)))
			i = j
			continue
		}
		if (/[0-9]/.test(ch) && (i === 0 || !/[A-Za-z_-]/.test(code[i - 1]!))) {
			let j = i + 1
			while (j < n && /[0-9.%a-zA-Z]/.test(code[j]!)) j++
			out.push(span("num", code.slice(i, j)))
			i = j
			continue
		}
		if (/[A-Za-z_-]/.test(ch)) {
			let j = i + 1
			while (j < n && /[A-Za-z0-9_-]/.test(code[j]!)) j++
			const word = code.slice(i, j)
			if (code[j] === ":") out.push(span("prop", word))
			else if (code[j] === "(") out.push(span("fn", word))
			else out.push(escapeHtml(word))
			i = j
			continue
		}
		out.push(escapeHtml(ch))
		i++
	}
	return out.join("")
}

const highlightJson = (code: string): string => {
	const out: string[] = []
	let i = 0
	const n = code.length
	while (i < n) {
		const ch = code[i]!
		if (ch === '"') {
			let j = i + 1
			while (j < n) {
				if (code[j] === "\\") {
					j += 2
					continue
				}
				if (code[j] === '"') {
					j++
					break
				}
				j++
			}
			const str = code.slice(i, j)
			let k = j
			while (k < n && (code[k] === " " || code[k] === "\t")) k++
			out.push(span(code[k] === ":" ? "prop" : "str", str))
			i = j
			continue
		}
		if (/[0-9-]/.test(ch) && (ch !== "-" || /[0-9]/.test(code[i + 1] ?? ""))) {
			let j = i + 1
			while (j < n && /[0-9.eE+-]/.test(code[j]!)) j++
			out.push(span("num", code.slice(i, j)))
			i = j
			continue
		}
		if (/[a-z]/.test(ch)) {
			let j = i + 1
			while (j < n && /[a-z]/.test(code[j]!)) j++
			const word = code.slice(i, j)
			if (word === "true" || word === "false" || word === "null") out.push(span("kw", word))
			else out.push(escapeHtml(word))
			i = j
			continue
		}
		out.push(escapeHtml(ch))
		i++
	}
	return out.join("")
}

const highlightShell = (code: string): string =>
	code
		.split("\n")
		.map((line) => {
			if (line.trimStart().startsWith("#")) return span("cm", line)
			return line.replace(/^(\s*)(\S+)(.*)$/, (_, lead: string, cmd: string, rest: string) => {
				const coloredCmd = SH_KEYWORDS.has(cmd) ? span("fn", cmd) : escapeHtml(cmd)
				const coloredRest = escapeHtml(rest).replace(/( --?[a-zA-Z0-9-]+)/g, `<span class="tok-attr">$1</span>`)
				return `${escapeHtml(lead)}${coloredCmd}${coloredRest}`
			})
		})
		.join("\n")

export const highlight = (code: string, lang: CodeLanguage): string => {
	const trimmed = code.replace(/^\n+|\n+$/g, "")
	switch (lang) {
		case "ts":
			return highlightCodeLike(trimmed, TS_KEYWORDS, false)
		case "swift":
			return highlightCodeLike(trimmed, SWIFT_KEYWORDS, true)
		case "css":
			return highlightCss(trimmed)
		case "json":
			return highlightJson(trimmed)
		case "sh":
			return highlightShell(trimmed)
	}
}
