// @vitest-environment happy-dom
import { compileCssResult } from "@mapletechlabs/tessera/css"
import { createTheme, defineTokens, type AnyTheme } from "@mapletechlabs/tessera/style"
import { Result } from "effect"
import { afterEach, describe, expect, it } from "vitest"

const tokens = defineTokens({
	palette: { white: "#ffffff", black: "#000000" },
	space: { 2: 8 },
	text: { body: { compact: { size: 15, lineHeight: 22 }, regular: { size: 14, lineHeight: 20 } } },
}).extend((_, p) => ({ color: { bg: { light: p.white, dark: p.black } } }))

const own = {
	space: { 2: 5 },
	text: { body: { compact: { size: 22, lineHeight: 30 }, regular: { size: 18, lineHeight: 26 } } },
}
const light = createTheme(tokens, { name: "light", colorScheme: "light" })
const dark = createTheme(tokens, { name: "dark", colorScheme: "dark" })
const ownPlain = createTheme(tokens, { name: "own", ...own })
const ownLight = createTheme(tokens, { name: "own-light", colorScheme: "light", ...own })
const ownDark = createTheme(tokens, { name: "own-dark", colorScheme: "dark", ...own })

const viewport = (width: number) => (window as any).happyDOM.setViewport({ width })
const normalWidth = window.innerWidth
const css = document.createElement("style")
afterEach(() => {
	viewport(normalWidth)
	css.remove()
	document.documentElement.className = ""
	document.body.replaceChildren()
})

/** What the tokens come to inside `themes`, outermost first. */
const inside = (themes: ReadonlyArray<AnyTheme>) => {
	css.textContent = Result.getOrThrow(compileCssResult({ tokens, themes }))
	document.head.append(css)
	const box = document.createElement("div")
	box.style.cssText =
		"font-size: var(--ts-text-size-body); padding-top: var(--ts-space-2); background-color: var(--ts-color-bg)"
	document.body.append(
		themes.reduceRight<HTMLElement>((child, theme) => {
			const node = document.createElement("div")
			node.dataset.tsTheme = theme.id
			if (typeof theme.colorScheme === "string") node.dataset.tsScheme = theme.colorScheme
			node.append(child)
			return node
		}, box),
	)
	const { fontSize, paddingTop, backgroundColor } = getComputedStyle(box)
	return { fontSize, paddingTop, backgroundColor }
}

const root = { narrow: "15px", wide: "14px", paddingTop: "8px" }
const changed = { narrow: "22px", wide: "18px", paddingTop: "5px" }

describe.each(["", "dark"])("sizes on a page with class %j", (page) => {
	it.each([
		["a light theme", [light], root, "#ffffff"],
		["a dark theme", [dark], root, "#000000"],
		["a light theme inside a dark one", [dark, light], root, "#ffffff"],
		["a dark theme inside a light one", [light, dark], root, "#000000"],
		["a light theme with its own sizes", [ownLight], changed, "#ffffff"],
		["a dark theme with its own sizes", [ownDark], changed, "#000000"],
		["a light theme inside one with its own sizes", [ownPlain, light], changed, "#ffffff"],
		["a dark theme inside one with its own sizes", [ownPlain, dark], changed, "#000000"],
	] as const)("are right inside %s", (_, themes, { narrow, wide, paddingTop }, backgroundColor) => {
		for (const [width, fontSize] of [[400, narrow], [1200, wide]] as const) {
			document.body.replaceChildren()
			document.documentElement.className = page
			viewport(width)
			expect(inside(themes)).toEqual({ fontSize, paddingTop, backgroundColor })
		}
	})
})

// happy-dom takes the wrong specificity for a list of selectors, so the test above cannot see this for a dark theme.
it.each([["plain", ownPlain], ["light", ownLight], ["dark", ownDark]] as const)(
	"sets the regular sizes of a %s theme with the selector of its compact ones",
	(_, theme) => {
		const text = Result.getOrThrow(compileCssResult({ tokens, themes: [theme] }))
		const selectorOf = (size: number) =>
			[...text.matchAll(/([^{}]+)\{([^{}]*)\}/g)]
				.find(([, , body]) => body!.includes(`--ts-text-size-body: ${size}px;`))![1]!
				.trim()
		expect(selectorOf(18)).toBe(selectorOf(22))
	},
)
