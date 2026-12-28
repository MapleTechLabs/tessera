// @vitest-environment happy-dom
import { Renderer, UiSchema } from "@effect/ui"
import { extendPrimitives, type NoTextContent, screen } from "@mapletechlabs/tessera"
import { createTheme, defineTokens, style } from "@mapletechlabs/tessera/style"
import { kit, kitStyles, kitThemes } from "@mapletechlabs/tessera/kit/style"
import { options } from "@mapletechlabs/tessera/options"
import { WebHost } from "@mapletechlabs/tessera/web/host"
import { renderMarkup, shortenClasses } from "@mapletechlabs/tessera/web/markup"
import { options as optionsWeb } from "@mapletechlabs/tessera/web/options"
import { extendWebPrimitives } from "@mapletechlabs/tessera/web/primitives"
import { Effect, Layer, Schema } from "effect"
import { describe, expect, it } from "vitest"

const list = extendPrimitives({ options })
const picture = "https://assets.example/a.png?b=1&c=2"

/** Every prop of every element that a browser shows. */
const Everything = screen({
	name: "Everything",
	model: Schema.Struct({}),
	message: UiSchema.TaggedEnum({ Pressed: {} }),
}).make({
	init: () => ({}),
	update: { Pressed: ($) => $.set({}) },
	view: (h) =>
		h.box.key("all").theme(kitThemes.dark).group("card").children(
			h.box.style(kitStyles.card).label("Card").role("group").hint("A hint").choices(true),
			h.box.axis("horizontal").gap(4).padding(8).width(100).height(50).grow(true).align("center").fill(true),
			h.box.columns(3).scroll("vertical").children(h.text("One")),
			h.box.scroll("horizontal").sort("ascending").role("columnheader"),
			h.box.hidden(true).group(true),
			h.box.modal(true).hidden(true).label("Dialog").children(h.text("Inside")),
			h.box.disclosure("More <b>").axis("horizontal").gap(2).children(h.text("Folded")),
			h.text.heading("2").style(kitStyles.text({ role: "title" })).children(`Farfetch'd & "Friends" <b>`),
			h.text.strong(true).italic(true).strike(true).size(12).mono(true).truncate(true).children("Styled"),
			h.pressable.label("Go").selected(true).expanded(false).children(h.text("Go")),
			h.pressable.mixed(true).selected(false).disabled(true),
			h.pressable.href("/a?b=1&c=2").selected(true).children(h.text("Link")),
			h.pressable.href("/off").disabled(true),
			h.image.src(picture).alt(`A "picture"`).width(20).height(30),
			h.image.src(picture).template(true).alt("Icon").width(16),
			h.image.template(true),
			h.input.label("Mail").kind("email").autocomplete("email").placeholder("you@example.com").value(`a"b`),
			h.input.state({ text: "Draft", rev: 1, edit: 0 }).hint("Short").invalid(true).mono(true).maxLength(9),
			h.input.kind("number").min("1").max("9").step(2).required(true).readOnly(true).submitLabel("send"),
			h.input.kind("dateTime").disabled(true),
			h.input.label("").placeholder("").hint(""),
			h.pressable.label(""),
			h.box.label("").hint(""),
			h.input.kind("file").accept("image/*").multiple(true),
			list.compose<never, NoTextContent<never>>((e) => e.options.label("Results").children(e.pressable.children(e.text("Row")))),
			list.compose<never, NoTextContent<never>>((e) => e.options.label("Results").children(e.text('No "pressable" here'))),
		),
})

const words = (text: string, separator: string) =>
	text
		// happy-dom takes the shorthand apart where a script sets it.
		.replace("flex: 1 1 0%", "flex-grow: 1; flex-shrink: 1; flex-basis: 0%")
		.split(separator)
		.map((part) => part.trim().replace(/\s*([:,()])\s*/g, "$1").replace(/\b0px\b/g, "0").toLowerCase())
		.filter((part) => part !== "")
		.sort()
		.join(separator)

const outline = (node: Element, depth = 0): string[] => {
	// A browser keeps what is typed in the field, not in its attribute.
	if (node instanceof HTMLInputElement && node.type !== "file" && node.value !== "") node.setAttribute("value", node.value)
	const attributes = [...node.attributes].map(({ name, value }) =>
		name === "style" ? `style=${words(value, ";")}` : name === "class" ? `class=${words(value, " ")}` : `${name}=${value}`,
	)
	const text = [...node.childNodes].filter((child) => child.nodeType === 3).map((child) => child.textContent).join("")
	return [
		`${depth} ${node.tagName.toLowerCase()} ${attributes.sort().join(" ")} ${text}`,
		...[...node.children].flatMap((child) => outline(child, depth + 1)),
	]
}
const outlineOf = (parent: Element) => [...parent.children].flatMap((child) => outline(child))
/** What each rule is for, tokens and themes included. A rule inside `@media` counts too. */
const rulesIn = (css: string) => [
	...new Set([...css.replace(/\/\*[^]*?\*\//g, "").matchAll(/([^{};]+)\{/g)].map((match) => match[1]!.trim().replace(/\s+/g, " "))),
]

describe("renderMarkup", () => {
	it("writes what the web host draws, with the same rules in the same order", async () => {
		// Its own document: the test files share the other, and the rules they put there.
		const page = document.implementation.createHTMLDocument()
		const drawn = page.createElement("div")
		page.body.append(drawn)
		await Effect.gen(function* () {
			yield* Renderer.mount(Everything, {}, drawn)
			const browserCss = [...page.querySelectorAll("style")].map((sheet) => sheet.textContent).join("\n")
			const { nodes } = yield* Renderer.prerender(Everything, {}, { elements: "any" })
			const { html, css } = renderMarkup(nodes)
			const written = document.createElement("div")
			written.innerHTML = html
			expect(outlineOf(written)).toEqual(outlineOf(drawn))
			expect(rulesIn(css)).toEqual(rulesIn(browserCss))
			expect(rulesIn(css).filter((rule) => rule.startsWith(".")).length).toBeGreaterThan(5)
			expect(rulesIn(css).some((rule) => rule.startsWith(":root"))).toBe(true)
			expect(rulesIn(css).some((rule) => rule.startsWith("[data-ts-theme="))).toBe(true)
		}).pipe(
			Effect.provide(WebHost.layer({ document: page }).pipe(Layer.provide(extendWebPrimitives([optionsWeb])))),
			Effect.scoped,
			Effect.runPromise,
		)
	})

	it("writes the tokens of a style without a theme around it", async () => {
		const Card = screen({ name: "Card", model: Schema.Struct({}), message: UiSchema.TaggedEnum({ Pressed: {} }) }).make({
			init: () => ({}),
			update: { Pressed: ($) => $.set({}) },
			view: (h) => h.box.style(kitStyles.card),
		})
		const { nodes } = await Effect.runPromise(Effect.scoped(Renderer.prerender(Card, {}, { elements: "any" })))
		expect(rulesIn(renderMarkup(nodes).css).some((rule) => rule.startsWith(":root"))).toBe(true)
	})

	it("breaks where the tokens in use say, as the browser's sheet does", async () => {
		const own = defineTokens({ space: { one: 4 }, breakpoint: { regular: 500 } })
		const Card = screen({ name: "Card", model: Schema.Struct({}), message: UiSchema.TaggedEnum({ Pressed: {} }) }).make({
			init: () => ({}),
			update: { Pressed: ($) => $.set({}) },
			view: (h) => h.box.style(style({ padding: own.space.one, regular: { width: 100 } })),
		})
		const page = document.implementation.createHTMLDocument()
		await Effect.gen(function* () {
			yield* Renderer.mount(Card, {}, page.body)
			const { nodes } = yield* Renderer.prerender(Card, {}, { elements: "any" })
			const mediaIn = (css: string) => css.match(/@media[^{]*/g)
			const { css } = renderMarkup(nodes)
			expect(mediaIn(css)?.join()).toContain("500px")
			expect(mediaIn(css)).toEqual(mediaIn([...page.querySelectorAll("style")].map((sheet) => sheet.textContent).join("\n")))
		}).pipe(Effect.provide(WebHost.layer({ document: page })), Effect.scoped, Effect.runPromise)
	})

	it.each([
		["the theme first", true],
		["the style first", false],
	])("breaks as the browser's sheet does, with %s", async (_, isThemeFirst) => {
		const own = defineTokens({ space: { one: 4 }, breakpoint: { regular: 500 } })
		const theme = createTheme(own, { name: "own" })
		const wide = style({ regular: { width: 100 } })
		const Card = screen({ name: "Card", model: Schema.Struct({}), message: UiSchema.TaggedEnum({ Pressed: {} }) }).make({
			init: () => ({}),
			update: { Pressed: ($) => $.set({}) },
			view: (h) => (isThemeFirst ? h.box.theme(theme).style(wide) : h.box.style(wide).theme(theme)),
		})
		const page = document.implementation.createHTMLDocument()
		await Effect.gen(function* () {
			yield* Renderer.mount(Card, {}, page.body)
			const { nodes } = yield* Renderer.prerender(Card, {}, { elements: "any" })
			const mediaIn = (css: string) => css.match(/@media[^{]*/g)
			const live = [...page.querySelectorAll("style")].map((sheet) => sheet.textContent).join("\n")
			expect(mediaIn(live)).not.toBeNull()
			expect(mediaIn(renderMarkup(nodes).css)).toEqual(mediaIn(live))
		}).pipe(Effect.provide(WebHost.layer({ document: page })), Effect.scoped, Effect.runPromise)
	})

	it("leaves an open dialog to the app, as only a script can open one over the page", () => {
		const written = (hidden: boolean) =>
			renderMarkup([{ _tag: "Element", tag: "ts:box", props: { modal: true, hidden }, children: [] }] as unknown as Parameters<
				typeof renderMarkup
			>[0]).html
		expect(written(false)).toBe('<dialog data-ts="box" hidden="" data-hidden=""></dialog>')
		expect(written(true)).toBe(written(false))
	})

	it("keeps a line break that a text of several lines starts with", () => {
		const written = (value: string) =>
			renderMarkup([{ _tag: "Element", tag: "ts:input", props: { kind: "multiline", value }, children: [] }] as unknown as Parameters<
				typeof renderMarkup
			>[0]).html.replace(/<[^>]*>/g, "")
		expect(written("\nDraft")).toBe("\n\nDraft")
		expect(written("Draft")).toBe("Draft")
	})

	it("has the browser focus the field that asks for it, before the app is there", () => {
		const written = (autofocus: boolean) =>
			renderMarkup([{ _tag: "Element", tag: "ts:input", props: { autofocus }, children: [] }] as unknown as Parameters<
				typeof renderMarkup
			>[0]).html
		expect(written(true)).toMatch(/ autofocus(=""|[ >])/)
		expect(written(false)).not.toContain("autofocus")
	})

	it("escapes what a page quotes", () => {
		expect(renderMarkup([{ _tag: "Text", text: `<script>"&'</script>` }]).html).toBe(
			"&lt;script&gt;&quot;&amp;'&lt;/script&gt;",
		)
	})

	it("writes an app's own element with the writer it gives, and as a box without one", () => {
		const map = { _tag: "Element", tag: "ts:map", props: { at: "Home", key: "one" }, children: [] } as const
		const nodes = [map] as unknown as Parameters<typeof renderMarkup>[0]
		expect(renderMarkup(nodes).html).toBe('<div data-ts="map" data-ts-key="one"></div>')
		expect(
			renderMarkup(nodes, { elements: { map: ({ props, shared }) => `<i data-key="${shared().at(-1)?.[1]}">${props.at}</i>` } }).html,
		).toBe('<i data-key="one">Home</i>')
	})
})

describe("shortenClasses", () => {
	it("leaves addresses and quoted texts in the rules alone", () => {
		const values = `background: url(/icon.svg), URL(/icon.svg), url("a b.svg"); content: '.svg \\'.svg'`
		const { css } = shortenClasses({ html: '<i class="svg"></i>', css: `.svg[data-a=".svg"] { ${values}; }` })
		expect(css).toBe(`:is(.s0)[data-a=".svg"] { ${values}; }`)
	})

	it("shortens the classes of an app's own writer too, whichever quotes it takes", () => {
		const { html, css } = shortenClasses({
			html: `<a class="ts-1-a"></a><b title=" class='ts-1-a'" class='ts-1-a'> class='ts-1-a'</b>`,
			css: ".ts-1-a { top: 0; }",
		})
		expect(html).toBe(`<a class="s0"></a><b title=" class='ts-1-a'" class="s0"> class='ts-1-a'</b>`)
		expect(css).toBe(":is(.s0) { top: 0; }")
	})

	it("gives each list of classes one name, and every rule to the names that had it", () => {
		const short = shortenClasses({
			html: '<a class="ts-1-a ts-1-b"><i class="ts-1-b" style="top: .5px;">class</i></a><a class="ts-1-a ts-1-b"></a>',
			css: ".ts-1-a {\n  margin: .5px;\n}\n.ts-1-b:hover {\n  color: red;\n}\n:where([data-ts]) {\n  top: 0;\n}",
		})
		expect(short.html).toBe('<a class="s0"><i class="s1" style="top: .5px;">class</i></a><a class="s0"></a>')
		expect(short.css).toBe(
			":is(.s0) {\n  margin: .5px;\n}\n:is(.s0,.s1):hover {\n  color: red;\n}\n:where([data-ts]) {\n  top: 0;\n}",
		)
	})
})
