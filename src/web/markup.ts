/**
 * Pages as HTML text, for a server. `WebHost` draws into a live document only, so this writes what it would draw: the
 * same tags, attributes, classes and rules. `test/web-markup.test.ts` holds the two together.
 */
import type { Renderer } from "@effect/ui"
import { getStyleTokenOwners, isStyle, type Style } from "../style/style.ts"
import { getThemeData, isTheme, type ThemeData } from "../style/theme.ts"
import type { TokenSystemData } from "../style/tokens.ts"
import {
	BASE_RESET_CSS,
	compareAtoms,
	type CompiledAtom,
	compileDynamicInline,
	compileStyleAtoms,
	emitRootTokensCss,
	emitThemeCss,
} from "../style/webCompiler.ts"
import { escapeHtml } from "./escape.ts"

export { escapeHtml }

type ServerElement = Extract<Renderer.ServerNode, { readonly _tag: "Element" }>
/** `false`, `null` and `undefined` leave the attribute out; `true` writes it empty. */
export type Attributes = ReadonlyArray<readonly [name: string, value: string | boolean | null | undefined]>

export interface Markup {
	readonly html: string
	/** Every rule the HTML uses, in the order `WebHost`'s own sheets have. */
	readonly css: string
}

export interface MarkupElement {
	readonly props: Readonly<Record<string, unknown>>
	/** What is inside of it, written already. */
	readonly content: string
	/** What every `ts:*` element has: its class, theme, key and `inline` styles of its own. They go on the outer tag. */
	readonly shared: (inline?: string) => Attributes
}

/** Writes one element, as the `WebPrimitive` of the same key draws it. */
export type MarkupWriter = (element: MarkupElement) => string

const attributesOf = (attributes: Attributes): string =>
	attributes
		.map(([name, value]) =>
			value === undefined || value === null || value === false
				? ""
				: value === true
					? ` ${name}=""`
					: ` ${name}="${escapeHtml(value)}"`,
		)
		.join("")

export const writeElement = (tag: string, attributes: Attributes, content = ""): string =>
	`<${tag}${attributesOf(attributes)}>${content}</${tag}>`

/** One that never has an end tag, such as `img` and `input`. */
export const writeVoid = (tag: string, attributes: Attributes): string => `<${tag}${attributesOf(attributes)}>`

/** A text that says something, or nothing at all. */
const said = (value: unknown): string | undefined => (typeof value === "string" && value !== "" ? value : undefined)
const written = (value: unknown): string | undefined => (typeof value === "string" ? value : undefined)
const bool = (value: unknown): string | undefined => (typeof value === "boolean" ? String(value) : undefined)
const number = (value: unknown): string | undefined => (typeof value === "number" ? String(value) : undefined)

/** Declarations as the `style` attribute has them. */
const inlineOf = (declarations: ReadonlyArray<readonly [name: string, value: string | false | undefined]>): string =>
	declarations.map(([name, value]) => (value === false || value === undefined ? "" : `${name}: ${value};`)).join(" ")
const pixels = (value: unknown) => (typeof value === "number" ? `${Math.max(0, value)}px` : undefined)

const box: MarkupWriter = ({ props, content, shared }) => {
	const columns = typeof props.columns === "number" && props.columns > 0 ? props.columns : undefined
	// Only a script can open a dialog over the page. Written open it would stand among the rest of it.
	const hidden = props.hidden === true || props.modal === true
	const layout: Attributes = [
		["data-axis", props.axis === "horizontal" ? "horizontal" : undefined],
		["data-grid", columns !== undefined],
		["data-hidden", hidden],
	]
	const inline = inlineOf([
		["flex-direction", props.axis === "horizontal" && "row"],
		["gap", pixels(props.gap)],
		["padding", pixels(props.padding)],
		["width", pixels(props.width)],
		["height", pixels(props.height)],
		["grid-template-columns", columns !== undefined && `repeat(${columns}, minmax(0, 1fr))`],
		["align-items", said(props.align)],
		["flex", props.grow === true && "1 1 0%"],
		["background-color", props.fill === true && "currentcolor"],
		["overflow-x", props.scroll === "horizontal" && "auto"],
		["overflow-y", props.scroll === "vertical" && "auto"],
	])
	const named: Attributes = [
		["role", said(props.role)],
		["aria-sort", said(props.sort)],
		["data-choices", props.choices === true],
		["aria-label", written(props.label)],
		["title", written(props.hint)],
		["hidden", hidden],
	]
	const summary = said(props.disclosure)
	if (props.modal !== true && summary !== undefined)
		return writeElement(
			"details",
			[...shared(), ...named],
			writeElement("summary", [], escapeHtml(summary)) +
				writeElement("div", [["data-ts-content", true], ...layout, ["style", said(inline.trim())]], content),
		)
	return writeElement(props.modal === true ? "dialog" : "div", [...shared(inline), ...named, ...layout], content)
}

const text: MarkupWriter = ({ props, content, shared }) => {
	const level = said(props.heading)
	const inline = inlineOf([
		["font-weight", props.strong === true && "bold"],
		["font-style", props.italic === true && "italic"],
		["text-decoration", props.strike === true && "line-through"],
		["font-size", pixels(props.size)],
		["font-family", props.mono === true && "monospace"],
		["text-overflow", props.truncate === true && "ellipsis"],
		["white-space", props.truncate === true && "nowrap"],
		["overflow", props.truncate === true && "hidden"],
	])
	return writeElement(
		level === undefined ? "span" : `h${level}`,
		[...shared(inline), ["role", level === undefined ? undefined : "heading"], ["aria-level", level]],
		content,
	)
}

const pressable: MarkupWriter = ({ props, content, shared }) => {
	const href = said(props.href)
	const disabled = props.disabled === true
	const common: Attributes = [
		...shared(),
		["aria-label", written(props.label)],
		["aria-expanded", bool(props.expanded)],
		["data-selected", props.selected === true],
		["data-disabled", disabled],
	]
	return href === undefined
		? writeElement(
				"button",
				[
					["type", "button"],
					...common,
					["disabled", disabled],
					["aria-pressed", props.mixed === true ? "mixed" : bool(props.selected)],
				],
				content,
			)
		: writeElement(
				"a",
				[
					...common,
					["href", disabled ? undefined : href],
					["aria-disabled", disabled ? "true" : undefined],
					["aria-current", props.selected === true ? "true" : undefined],
				],
				content,
			)
}

const image: MarkupWriter = ({ props, shared }) => {
	const size = [
		["width", pixels(props.width)],
		["height", pixels(props.height)],
	] as const
	if (props.template !== true)
		return writeVoid("img", [
			...shared(inlineOf(size)),
			["alt", written(props.alt) ?? ""],
			["src", said(props.src)],
		])
	const src = said(props.src)
	const mask = inlineOf([
		["background-color", "currentcolor"],
		["mask-size", "contain"],
		["mask-repeat", "no-repeat"],
		["mask-image", src !== undefined && `url(${JSON.stringify(src)})`],
		...size,
	])
	return writeElement("span", [...shared(mask), ["aria-label", written(props.alt)]])
}

const input: MarkupWriter = ({ props, shared }) => {
	const { kind, state } = props
	const typed =
		typeof state === "object" && state !== null && "text" in state ? written(state.text) : written(props.value)
	const common: Attributes = [
		...shared(inlineOf([["font-family", props.mono === true && "monospace"]])),
		["data-ts-focus", true],
		["placeholder", written(props.placeholder)],
		["aria-label", written(props.label)],
		["aria-invalid", props.invalid === true ? "true" : undefined],
		["aria-description", written(props.hint)],
		["autocomplete", written(props.autocomplete)],
		["min", written(props.min)],
		["max", written(props.max)],
		["step", number(props.step)],
		["accept", written(props.accept)],
		["maxlength", number(props.maxLength)],
		["enterkeyhint", written(props.submitLabel)],
		["multiple", props.multiple === true],
		["required", props.required === true],
		["readonly", props.readOnly === true],
		["disabled", props.disabled === true],
		["data-disabled", props.disabled === true],
		// Of the host it is the script that focuses the field, which is not there yet.
		["autofocus", props.autofocus === true],
	]
	return kind === "multiline"
		? // A browser drops a line break right after the tag, so the text gets one more.
			writeElement("textarea", common, `${typed?.startsWith("\n") ? "\n" : ""}${escapeHtml(typed ?? "")}`)
		: writeVoid("input", [
				...common,
				["type", kind === "dateTime" ? "datetime-local" : (said(kind) ?? "text")],
				["value", kind === "file" ? undefined : said(typed)],
			])
}

/** Of `src/options.ts`, for an app that has it. A list without rows holds a note. The quotes of a text are escaped. */
const options: MarkupWriter = ({ props, content, shared }) => {
	const role = content.includes('data-ts="pressable"') ? "listbox" : "status"
	return writeElement("div", [...shared(), ["role", role], ["tabindex", "-1"], ["aria-label", written(props.label)]], content)
}

const writers: Readonly<Record<string, MarkupWriter>> = { box, text, pressable, image, input, options }

/** The rules one page needs, each once. */
const makeSheet = () => {
	const atoms = new Map<string, CompiledAtom>()
	const tokens = new Map<string, string>()

	/** That of the tokens in use, as in `createWebStyleSheet`. */
	let breakpoint: number | undefined
	const useTokens = (data: TokenSystemData) => {
		if (tokens.has(data.id)) return
		breakpoint = data.regularBreakpoint
		tokens.set(data.id, emitRootTokensCss(data))
	}
	const useTheme = (theme: ThemeData) => {
		useTokens(theme.root)
		if (theme.parent) useTheme(theme.parent)
		if (!tokens.has(theme.id)) tokens.set(theme.id, emitThemeCss(theme))
	}
	/** The classes and custom properties of one style. */
	const useStyle = (style: Style) => {
		for (const owner of getStyleTokenOwners(style)) useTokens(owner)
		const fixed = compileStyleAtoms(style, breakpoint)
		const dynamic = style.dynamic === undefined ? undefined : compileDynamicInline(style.dynamic)
		for (const atom of [...fixed, ...(dynamic?.atoms ?? [])]) atoms.set(atom.className, atom)
		return {
			classes: [...new Set([...fixed.map((atom) => atom.className), ...(dynamic?.classes ?? [])])],
			variables: inlineOf(Object.entries(dynamic?.vars ?? {})),
		}
	}
	const byCascade = (left: CompiledAtom, right: CompiledAtom) =>
		left.bucket === right.bucket ? compareAtoms(left, right) : left.bucket < right.bucket ? -1 : 1
	const css = () =>
		[BASE_RESET_CSS, ...tokens.values(), ...[...atoms.values()].sort(byCascade).map((atom) => atom.css)].join("\n")
	return { useStyle, useTheme, css }
}
type Sheet = ReturnType<typeof makeSheet>

const sharedOf = (sheet: Sheet, { tag, props }: ServerElement, inline: string): Attributes => {
	const theme = isTheme(props.theme) ? getThemeData(props.theme) : undefined
	// In the order they were given, as in a browser: the later tokens say where the page breaks.
	const names = Object.keys(props)
	const isThemeFirst = names.indexOf("theme") < names.indexOf("style")
	if (theme && isThemeFirst) sheet.useTheme(theme)
	const styled = isStyle(props.style) ? sheet.useStyle(props.style) : undefined
	if (theme && !isThemeFirst) sheet.useTheme(theme)
	return [
		["data-ts", tag.slice(3)],
		["class", said(styled?.classes.join(" "))],
		["style", said(`${inline} ${styled?.variables ?? ""}`.trim())],
		["data-ts-theme", theme?.id],
		["data-ts-scheme", said(theme?.colorScheme)],
		["data-ts-group", props.group === true ? true : said(props.group)],
		["data-ts-key", said(props.key)],
	]
}

export interface MarkupOptions {
	/** How to write the app's own elements, by the key each `WebPrimitive` has. One without a writer is a `div`. */
	readonly elements?: Readonly<Record<string, MarkupWriter>> | undefined
}

/** `nodes` are those of `Renderer.prerender(…, { elements: "any" })`. */
export const renderMarkup = (
	nodes: ReadonlyArray<Renderer.ServerNode>,
	{ elements = {} }: MarkupOptions = {},
): Markup => {
	const sheet = makeSheet()
	const own = new Map(Object.entries({ ...writers, ...elements }))
	const write = (at: ReadonlyArray<Renderer.ServerNode>): string =>
		at
			.map((node) => {
				if (node._tag === "Text") return escapeHtml(node.text)
				if (node._tag === "Range") return write(node.children)
				const writer = own.get(node.tag.slice(3)) ?? box
				return writer({
					props: node.props,
					content: write(node.children),
					shared: (inline = "") => sharedOf(sheet, node, inline),
				})
			})
			.join("")
	const html = write(nodes)
	return { html, css: sheet.css() }
}

/** A tag, and an attribute of one. An app's own writer may take either quotes, which a text may hold as well. */
const TAG = /<[a-z](?:"[^"]*"|'[^']*'|[^'">])*>/giu
const ATTRIBUTE = /(\s[^\s=>"']+)=("[^"]*"|'[^']*')/gu
/** A class, or a quoted text or an address, where a dot means something else. */
const CLASS_IN_RULE = /"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|[uU][rR][lL]\([^)"']*\)|\.([A-Za-z_-][\w-]*)/gsu

/**
 * The same page with one short class for each list of them, which is about half the bytes of a long page. `WebHost`
 * draws its own copy, so nothing looks these names up.
 */
export const shortenClasses = ({ html, css }: Markup): Markup => {
	const names = new Map<string, string>()
	const shorten = (found: string, attribute: string, quoted: string) => {
		const list = quoted.slice(1, -1)
		if (attribute.trim() !== "class" || list === "") return found
		const name = names.get(list) ?? `s${names.size.toString(36)}`
		names.set(list, name)
		return ` class="${name}"`
	}
	const shortHtml = html.replace(TAG, (tag) => tag.replace(ATTRIBUTE, shorten))
	const owners = new Map<string, Array<string>>()
	for (const [list, name] of names)
		for (const part of list.split(" ")) owners.set(part, [...(owners.get(part) ?? []), `.${name}`])
	// `:is` weighs as much as the one class it replaces, so the same rules win.
	const shortCss = css.replace(CLASS_IN_RULE, (found, part: string | undefined) => {
		const used = part === undefined ? undefined : owners.get(part)
		return used === undefined ? found : `:is(${used.join(",")})`
	})
	return { html: shortHtml, css: shortCss }
}
