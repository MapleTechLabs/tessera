// @vitest-environment happy-dom
import { composeStyles, createTheme, defineTokens, dynamic, style, type Style } from "@mapletechlabs/tessera/style"
import { getThemeData } from "../src/style/theme.ts"
import {
	acquireDocumentStyleSheet,
	compileStyleAtoms,
	createWebStyleSheet,
	WEB_BUCKET_COUNT,
	type WebStyleSheet,
} from "@mapletechlabs/tessera/style/web"
import { afterEach, beforeEach, describe, expect, it } from "vitest"

/** A document of its own: test files share the global one, and others leave style elements in it. */
let doc: Document
beforeEach(() => {
	doc = document.implementation.createHTMLDocument()
})

const styleElements = () => [...doc.head.querySelectorAll("style")]
/** What a tool that copies the page's styles reads. */
const headText = () => styleElements().map((el) => el.textContent).join("\n")
const classesInText = () => [...headText().matchAll(/^\.(ts-2-\w+)/gm)].map((match) => match[1]!)

/** 300 styles of one base rule each, all in one bucket. */
const manyStyles = () => Array.from({ length: 300 }, (_, i) => style({ width: 1000 + i }))
const classOf = (s: Style) => compileStyleAtoms(s)[0]!.className
const shuffled = <A>(items: readonly A[], seed: number): A[] => {
	const out = [...items]
	let state = seed
	for (let i = out.length - 1; i > 0; i--) {
		state = (state * 48271) % 2147483647
		const j = state % (i + 1)
		;[out[i], out[j]] = [out[j]!, out[i]!]
	}
	return out
}

describe("createWebStyleSheet", () => {
	let sheet: WebStyleSheet
	beforeEach(() => {
		sheet = createWebStyleSheet(doc)
	})
	afterEach(() => sheet.dispose())

	const mount = (s: Style, node = doc.createElement("div")) => {
		sheet.applyStyle(node, s)
		return node
	}

	it("keeps every rule in the text of the head's style elements, in one order for any mount order", () => {
		const styles = manyStyles()
		const expected = styles.map(classOf).sort((a, b) => (a < b ? -1 : 1))
		const texts = [1, 2, 3].map((seed) => {
			for (const s of shuffled(styles, seed)) mount(s)
			expect(classesInText()).toEqual(expected)
			const text = headText().replace(/\n+/g, "\n")
			sheet.dispose()
			sheet = createWebStyleSheet(doc)
			return text
		})
		expect(new Set(texts).size).toBe(1)
	})

	it("has the rules of a style in the text as soon as it is applied", () => {
		for (const s of shuffled(manyStyles(), 4)) {
			mount(s)
			expect(headText()).toContain(compileStyleAtoms(s)[0]!.css)
		}
	})

	it("orders by specificity before class name, and keeps buckets in order", () => {
		const styles = Array.from({ length: 80 }, (_, i) =>
			style({ width: 2000 + i, hover: { width: 3000 + i }, dark: { hover: { width: 4000 + i } } }),
		)
		for (const s of shuffled(styles, 5)) mount(s)
		const text = headText()
		const atoms = styles.flatMap((s) => compileStyleAtoms(s))
		const inTextOrder = [...atoms].sort((a, b) => text.indexOf(`.${a.className}`) - text.indexOf(`.${b.className}`))
		const inRuleOrder = [...atoms].sort(
			(a, b) => a.bucket - b.bucket || a.specificity - b.specificity || (a.className < b.className ? -1 : 1),
		)
		expect(inTextOrder.map((atom) => atom.className)).toEqual(inRuleOrder.map((atom) => atom.className))
	})

	it("spreads a full bucket over more elements next to it, and dispose removes them all", () => {
		const other = doc.createElement("style")
		doc.head.append(other)
		try {
			for (const s of manyStyles()) mount(s)
			expect(doc.head.querySelectorAll("style[data-ts-bucket]")).toHaveLength(WEB_BUCKET_COUNT)
			expect(doc.head.querySelectorAll('style[data-ts-bucket-part="2"]').length).toBeGreaterThan(1)
			const owners = styleElements().map((el) => el.dataset.tsBucket ?? el.dataset.tsBucketPart)
			expect(owners.at(-1)).toBeUndefined()
			expect(owners.slice(0, -1).map(Number)).toEqual(
				owners.slice(0, -1).map(Number).sort((a, b) => a - b),
			)
			sheet.dispose()
			expect(styleElements()).toEqual([other])
		} finally {
			other.remove()
		}
	})

	it("keeps the rules around one that the browser cannot use", () => {
		const broken = style({ color: "no such colour" as never })
		const styles = Array.from({ length: 40 }, (_, i) => style({ width: 5000 + i }))
		for (const s of [...styles.slice(0, 20), broken, ...styles.slice(20)]) mount(s)
		const parsed = styleElements().flatMap((el) => [...el.sheet!.cssRules].map((rule) => rule.cssText)).join("\n")
		for (const s of styles) {
			expect(headText()).toContain(compileStyleAtoms(s)[0]!.css)
			expect(parsed).toContain(classOf(s))
		}
	})

	it("changes only the classes and variables that differ", () => {
		const size = dynamic((width: number, opacity: number) => ({ width, opacity }))
		const node = mount(style({ color: "#111111", paddingTop: 4 }))
		node.classList.add("from-outside")
		const calls: string[] = []
		const { classList, style: inline } = node
		const add = classList.add.bind(classList)
		const remove = classList.remove.bind(classList)
		classList.add = (...names) => (calls.push(...names.map((name) => `+${name}`)), add(...names))
		classList.remove = (...names) => (calls.push(...names.map((name) => `-${name}`)), remove(...names))

		const next = style({ color: "#111111", paddingTop: 8 })
		sheet.applyStyle(node, next)
		expect(calls).toEqual([`-${classOf(style({ paddingTop: 4 }))}`, `+${classOf(style({ paddingTop: 8 }))}`])
		calls.length = 0
		sheet.applyStyle(node, style({ color: "#111111", paddingTop: 8 }))
		expect(calls).toEqual([])

		sheet.applyStyle(node, size(10, 0.5))
		expect(inline.getPropertyValue("--ts-dyn-w")).toBe("10px")
		expect(inline.getPropertyValue("--ts-dyn-op")).toBe("0.5")
		const set: string[] = []
		const setProperty = inline.setProperty.bind(inline)
		inline.setProperty = (name, value) => (set.push(name), setProperty(name, value))
		sheet.applyStyle(node, size(20, 0.5))
		expect(set).toEqual(["--ts-dyn-w"])
		expect(inline.getPropertyValue("--ts-dyn-w")).toBe("20px")
		sheet.applyStyle(node, dynamic(() => ({ opacity: 0.5 }))())
		expect(inline.getPropertyValue("--ts-dyn-w")).toBe("")
		expect(inline.getPropertyValue("--ts-dyn-op")).toBe("0.5")

		sheet.applyStyle(node, undefined)
		expect([...classList]).toEqual(["from-outside"])
		expect(inline.getPropertyValue("--ts-dyn-op")).toBe("")
	})

	it("uses the breakpoint of the last token system for styles that are new", () => {
		const narrow = defineTokens({ space: { 1: 4 }, breakpoint: { regular: 500 } })
		const wide = defineTokens({ space: { 1: 4 }, breakpoint: { regular: 900 } })
		const first = style({ regular: { width: 1 } })
		mount(style({ paddingTop: narrow.space[1] }))
		const node = mount(first)
		mount(style({ paddingTop: wide.space[1] }))
		mount(style({ regular: { width: 2 } }))
		expect(mount(first).className).toBe(node.className)
		const rule = (width: number) => compileStyleAtoms(style({ regular: { width } }))[0]!.className
		const text = headText()
		expect(text).toMatch(new RegExp(`width >= 500px\\) \\{ \\.${rule(1)}`))
		expect(text).toMatch(new RegExp(`width >= 900px\\) \\{ \\.${rule(2)}`))
	})

	it("emits the tokens of a style whose rules are all in the sheet already", () => {
		const tokens = defineTokens({ color: { accent: "#123456" } })
		const plain = style({ paddingTop: 4 })
		mount(plain)
		expect(headText()).not.toContain("#123456")
		mount(composeStyles(plain, dynamic(() => ({ color: tokens.color.accent }))())!)
		expect(headText()).toContain("#123456")
	})

	describe("a theme change", () => {
		const tokens = defineTokens({ color: { accent: "#123456" } })
		const light = createTheme(tokens, { name: "light", color: { accent: "#ffffff" } })
		const dark = createTheme(tokens, { name: "dark", color: { accent: "#000000" } })
		const SWITCHING = "data-ts-theme-switching"

		/** What the browser is made to apply, in order: the theme then, and whether fades are off. */
		const watched = () => {
			const node = doc.body.appendChild(doc.createElement("div"))
			const applied: Array<readonly [theme: string | undefined, instant: boolean]> = []
			Object.defineProperty(node, "offsetHeight", {
				get: () => (applied.push([node.dataset.tsTheme?.replace(/-.*/, ""), node.hasAttribute(SWITCHING)]), 0),
			})
			return { node, applied }
		}
		const idOf = (theme: typeof light) => getThemeData(theme).id

		it("applies what is pending first, then the theme alone without fades, and leaves nothing behind", () => {
			const { node, applied } = watched()
			const steps: Array<[from: typeof light | undefined, to: typeof light | undefined]> = [
				[undefined, light], [light, dark], [dark, undefined],
			]
			for (const [from, to] of steps) {
				applied.length = 0
				sheet.applyTheme(node, to)
				const name = (theme: typeof light | undefined) => theme && idOf(theme).replace(/-.*/, "")
				expect(applied).toEqual([[name(from), false], [name(to), true]])
				expect(node.hasAttribute(SWITCHING)).toBe(false)
				expect(node.dataset.tsTheme).toBe(to && idOf(to))
			}
			expect(headText().split(`[${SWITCHING}] *`)).toHaveLength(2)
		})

		it("does nothing extra for the same theme or an element that is not on the page yet", () => {
			const { node, applied } = watched()
			node.remove()
			sheet.applyTheme(node, light)
			expect(applied).toEqual([])
			expect(headText()).not.toContain(SWITCHING)
			doc.body.append(node)
			sheet.applyTheme(node, light)
			expect(applied).toEqual([])
			expect(node.dataset.tsTheme).toBe(idOf(light))
		})
	})
})

describe("acquireDocumentStyleSheet", () => {
	it("removes every element with the last owner, and starts again after that", () => {
		for (let round = 0; round < 2; round++) {
			const first = acquireDocumentStyleSheet(doc)
			const second = acquireDocumentStyleSheet(doc)
			for (const s of manyStyles()) first.applyStyle(doc.createElement("div"), s)
			first.dispose()
			expect(classesInText()).toHaveLength(300)
			second.dispose()
			expect(styleElements()).toHaveLength(0)
		}
	})
})
