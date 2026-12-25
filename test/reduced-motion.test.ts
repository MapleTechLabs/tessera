// @vitest-environment happy-dom
import { compileCssResult } from "@mapletechlabs/tessera/css"
import { createTheme, defineTokens, type AnyTheme } from "@mapletechlabs/tessera/style"
import { getTokenData } from "@mapletechlabs/tessera/style/internal"
import { createWebStyleSheet } from "@mapletechlabs/tessera/style/web"
import { Result } from "effect"
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest"
import { kitThemes, kitTokens } from "../packages/tessera-kit/src/style/index.ts"

const define = (reducedMotion: "instant" | "none") =>
	defineTokens({
		palette: { white: "#ffffff", black: "#000000" },
		duration: { fast: 150, slow: 300 },
		reducedMotion,
	}).extend((_, p) => ({ color: { bg: { light: p.white, dark: p.black } } }))

const themesOf = (tokens: ReturnType<typeof define>) => {
	const plain = createTheme(tokens, { name: "plain", duration: { fast: 75 } })
	return {
		plain,
		child: plain.extend({ name: "child", color: { bg: "#ff0000" } }),
		light: createTheme(tokens, { name: "light", colorScheme: "light", duration: { fast: 75 } }),
		dark: createTheme(tokens, { name: "dark", colorScheme: "dark", duration: { fast: 75 } }),
		// Sets no durations, but its scheme brings the root tokens back.
		bareLight: createTheme(tokens, { name: "bare-light", colorScheme: "light" }),
	}
}

/** Call this before `nest`: happy-dom keeps a computed style it has already worked out. */
const prefer = (motion: "reduce" | "no-preference") => {
	;(window as any).happyDOM.settings.device.prefersReducedMotion = motion
}

const cleanups: Array<() => void> = []
const reset = () => {
	prefer("no-preference")
	document.documentElement.className = ""
	document.body.replaceChildren()
	for (const cleanup of cleanups.splice(0)) cleanup()
}
afterEach(reset)

// Test files in a worker share the document, and controls add their CSS to it once and for good. Set that
// CSS aside, so that only the CSS under test is on the page, and give it back for the files that follow.
let others: ReadonlyArray<Node> = []
beforeAll(() => {
	others = [...document.head.childNodes]
	document.head.replaceChildren()
})
afterAll(() => document.head.replaceChildren(...others))

type Tokens = Parameters<typeof compileCssResult>[0]["tokens"]

/** Puts the CSS for `themes` on the page, the way `source` does, and returns the innermost of the nested elements. */
const nest = (source: "runtime" | "static", tokens: Tokens, themes: ReadonlyArray<AnyTheme>) => {
	const sheet = createWebStyleSheet(document)
	cleanups.push(() => sheet.dispose())
	sheet.ensureTokens(getTokenData(tokens))
	let node: HTMLElement = document.body.appendChild(document.createElement("div"))
	for (const theme of themes) {
		const child = document.createElement("div")
		sheet.applyTheme(child, theme)
		node.append(child)
		node = child
	}
	if (source === "static") {
		sheet.dispose()
		const style = document.createElement("style")
		style.textContent = Result.getOrThrow(compileCssResult({ tokens, themes }))
		document.head.append(style)
		cleanups.push(() => style.remove())
	}
	return node
}

/** How long a transition inside `node` takes with one of the duration tokens. */
const duration = (node: Element, name: string) => {
	const box = document.createElement("div")
	box.style.setProperty("transition-duration", `var(--ts-duration-${name})`)
	node.append(box)
	return getComputedStyle(box).getPropertyValue("transition-duration")
}

describe.each(["runtime", "static"] as const)("reduced motion in %s CSS", (source) => {
	const tokens = define("instant")
	const { plain, child, light, dark, bareLight } = themesOf(tokens)

	it.each([
		["no theme", [], "150ms"],
		["a theme", [plain], "75ms"],
		["a theme that extends it", [child], "75ms"],
		["a light theme", [light], "75ms"],
		["a dark theme", [dark], "75ms"],
		["a light theme without durations", [bareLight], "150ms"],
		["a theme inside a dark theme", [dark, plain], "75ms"],
		["a light theme inside a dark theme", [dark, light], "75ms"],
		["a dark theme inside a light theme", [light, dark], "75ms"],
	] as const)("is instant inside %s", (_, themes, normal) => {
		for (const page of ["", "dark"]) {
			const show = (motion: "reduce" | "no-preference") => {
				reset()
				prefer(motion)
				document.documentElement.className = page
				return nest(source, tokens, themes)
			}
			expect(duration(show("no-preference"), "fast")).toBe(normal)
			const reduced = show("reduce")
			expect(duration(reduced, "fast")).toBe("0ms")
			expect(duration(reduced, "slow")).toBe("0ms")
		}
	})

	it("is instant inside the kit's compact theme", () => {
		expect(duration(nest(source, kitTokens, [kitThemes.compact]), "fast")).toBe("100ms")
		reset()
		prefer("reduce")
		expect(duration(nest(source, kitTokens, [kitThemes.compact]), "fast")).toBe("0ms")
	})

	it("keeps durations when the tokens ask for no reduction", () => {
		const still = define("none")
		const themes = themesOf(still)
		prefer("reduce")
		const node = nest(source, still, [themes.dark, themes.light])
		expect(duration(node, "fast")).toBe("75ms")
		expect(document.head.textContent).not.toContain("prefers-reduced-motion")
	})
})
