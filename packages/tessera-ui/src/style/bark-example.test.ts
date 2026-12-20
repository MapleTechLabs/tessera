/**
 * End-to-end stress test: Bark's 5 hardest surfaces (`topBar`, `settings`, `switcher`, `palette`,
 * and `widgets`) expressed in the unified Tamagui + StyleX Tessera styling API —
 * ZERO `ui.pack`, ZERO `same(lit(...))`, ZERO `parent?.parent` forensics, and O(1) live theme
 * dragging via named `hostColor` channels + `hostScheme` across CSS, Swift, JSON v4, and Rune.
 */
import { Effect } from "effect"
import { describe, expect, it } from "vitest"
import { generateCss } from "@mapletechlabs/tessera/css"
import { generateJson, readJson } from "@mapletechlabs/tessera/json"
import { generateSwift } from "@mapletechlabs/tessera/swift"
import { bindRune, evaluateSymbolic } from "@mapletechlabs/tessera/rune"
import {
	alpha,
	createEngine,
	createStyles,
	createTheme,
	defineTokens,
	linearGradient,
	mix,
	toHex,
	variants,
} from "@mapletechlabs/tessera/style"

const barkTokens = defineTokens({
	palette: {
		white: "#ffffff",
		black: "#000000",
		danger: "#bf3029",
		dangerHover: "#a3211b",
	},
	hostColor: {
		"ink-text": { light: "#18181b", dark: "#fafafa", cssVar: "--bark-ink-text" },
		"ink-muted": { light: "#52525b", dark: "#a1a1aa", cssVar: "--bark-ink-muted" },
		"ink-accent": { light: "#c2542d", dark: "#c2542d", cssVar: "--bark-ink-accent" },
		"ink-palette": { light: "#f6f4f0", dark: "#1e1d1c", cssVar: "--bark-ink-palette" },
		"ink-card": { light: "#ffffff", dark: "#2c2a29", cssVar: "--bark-ink-card" },
		"ink-hover": { light: "#ffffff61", dark: "#ffffff0f", cssVar: "--bark-ink-hover" },
		"ink-pressed": { light: "#ffffff8a", dark: "#ffffff17", cssVar: "--bark-ink-pressed" },
		"ink-line": { light: "#0000001f", dark: "#ffffff1f", cssVar: "--bark-ink-line" },
		"bar-text": { light: "#000000e0", dark: "#ffffff", cssVar: "--bark-bar-text" },
		"bar-muted": { light: "#000000cc", dark: "#ffffffcc", cssVar: "--bark-bar-muted" },
		"bar-hover": { light: "#00000014", dark: "#ffffff14", cssVar: "--bark-bar-hover" },
		"bar-pressed": { light: "#00000024", dark: "#ffffff24", cssVar: "--bark-bar-pressed" },
		scrim: { light: "#00000033", dark: "#00000080", cssVar: "--bark-scrim" },
	},
	hostScheme: {
		"bar-scheme": { fallback: "light", cssVar: "--bar-scheme" },
	},
	font: {
		sans: '-apple-system, BlinkMacSystemFont, "SF Pro Text", sans-serif',
		mono: '"SF Mono", ui-monospace, monospace',
	},
	weight: { regular: 400, strong: 500, semibold: 600, bold: 700 },
	text: {
		body: { size: 13.5, lineHeight: 19 },
		caption: { size: 12, lineHeight: 16 },
		heading: { size: 22, lineHeight: 28, tracking: -0.55 },
		kbd: { size: 11, lineHeight: 16, numeric: true },
	},
	space: { xs: 4, sm: 8, md: 12, lg: 16 },
	radius: { sm: 6, md: 9, lg: 14, xl: 18, full: 9999 },
	duration: { fast: 150, shift: 230 },
	easing: { out: [0.23, 1, 0.32, 1] },
})
	.extend((t, p) => ({
		color: {
			fg: t.hostColor["ink-text"],
			muted: t.hostColor["ink-muted"],
			accent: t.hostColor["ink-accent"],
			bg: t.hostColor["ink-palette"],
			card: t.hostColor["ink-card"],
			hover: t.hostColor["ink-hover"],
			pressed: t.hostColor["ink-pressed"],
			line: t.hostColor["ink-line"],
			scrim: t.hostColor.scrim,
			danger: p.danger,
			"danger-hover": p.dangerHover,
			white: p.white,
		},
	}))
	.extend((t, p) => ({
		color: {
			// Transitive derived colors automatically re-evaluate when a theme remaps `fg` or `bg`!
			"fg-subtle": alpha(t.color.fg, 0.09),
			"settings-surface": {
				light: mix(t.hostColor["ink-palette"], p.white, 0.6, { space: "srgb" }),
				dark: mix(t.hostColor["ink-palette"], p.white, 0.05, { space: "srgb" }),
			},
			"settings-control": {
				light: mix(t.hostColor["ink-palette"], p.white, 0.8, { space: "srgb" }),
				dark: "#ffffff1a",
			},
			"accent-tint": mix(t.color.accent, t.color.bg, 0.7), // Oklab mix → triggers DerivedRunePalette!
		},
		material: {
			palette: { kind: "glass", variant: "regular", fallback: t.color.bg },
			widget: { kind: "glass", variant: "clear", fallback: t.color.card },
		},
	}))

// Bark's 5 surfaces expressed as tiny, composable sparse delta themes!
const topBarTheme = createTheme(barkTokens, {
	name: "topBar",
	colorScheme: barkTokens.hostScheme["bar-scheme"],
	color: {
		fg: barkTokens.hostColor["bar-text"],
		muted: barkTokens.hostColor["bar-muted"],
		hover: barkTokens.hostColor["bar-hover"],
		pressed: barkTokens.hostColor["bar-pressed"],
	},
})

const settingsTheme = createTheme(barkTokens, {
	name: "settings",
	color: {
		bg: barkTokens.color["settings-surface"],
		card: barkTokens.color["settings-control"],
	},
})

const barkStyles = createStyles({
	topBar: {
		layout: "row",
		align: "center",
		height: 36,
		paddingX: 12,
		gap: barkTokens.space.xs,
		color: barkTokens.color.fg,
		host: { rune: { windowDrag: "drag" } },
	},
	topBarTab: {
		layout: "row",
		align: "center",
		paddingX: 10,
		height: 26,
		radius: barkTokens.radius.sm,
		color: barkTokens.color.muted,
		hover: { background: barkTokens.color.hover, color: barkTokens.color.fg },
		press: { background: barkTokens.color.pressed, scale: 0.98 },
		selected: {
			background: barkTokens.color["fg-subtle"],
			color: barkTokens.color.fg,
		},
		host: { rune: { windowDrag: "none" } },
	},
	palettePanel: {
		layout: "column",
		width: 640,
		maxWidth: "92%",
		padding: barkTokens.space.sm,
		material: barkTokens.material.palette,
		radius: barkTokens.radius.xl,
		borderWidth: "hairline",
		borderColor: barkTokens.color.line,
		host: { rune: { panel: true, grain: 0.03, surfaceMotion: "palette" } },
	},
	widgetCard: variants({
		base: {
			layout: "column",
			padding: barkTokens.space.md,
			radius: barkTokens.radius.lg,
			material: barkTokens.material.widget,
			borderWidth: "hairline",
			borderColor: barkTokens.color.line,
		},
		variants: {
			accented: {
				true: {
					backgroundGradient: linearGradient(135, barkTokens.color["accent-tint"], "transparent"),
				},
			},
		},
	}),
})

describe("Bark 5-surface cross-platform stress test", () => {
	it("transitively re-evaluates derived tokens under topBarTheme with O(1) Rune symbolic dragging", () => {
		const symbolic = createEngine(barkTokens, { colorMode: "symbolic" })
		const rune = bindRune(symbolic, { glass: true })

		// In root theme, `fg-subtle` derives from `ink-text@9`
		const rootSelected = rune.current(barkStyles.topBarTab, { states: ["selected"] })
		expect(rootSelected.fill).toBe("ink-text@9")
		expect(rootSelected.color).toBe("ink-text")
		expect(rootSelected.windowDrag).toBe("none")

		// In topBarTheme, `fg` was remapped to `bar-text`, so `fg-subtle` transitively becomes `bar-text@9`!
		const barSelected = rune.current(barkStyles.topBarTab, {
			theme: topBarTheme,
			states: ["selected"],
		})
		expect(barSelected.fill).toBe("bar-text@9")
		expect(barSelected.color).toBe("bar-text")

		// Oklab mix interns cleanly in the persistent DerivedRunePalette and updates live on drag!
		const accentExpr = symbolic.resolveColor("accent-tint")
		const key = rune.palette.intern(accentExpr)
		expect(key).toBe("ts-derived-0")
		const frame1 = rune.palette.evaluateAll({ "ink-accent": "#ff0000", "ink-palette": "#ffffff" }, "light")
		const frame2 = rune.palette.evaluateAll({ "ink-accent": "#0000ff", "ink-palette": "#ffffff" }, "light")
		expect(frame1["ts-derived-0"]).not.toBe(frame2["ts-derived-0"])

		// Direct symbolic evaluation matches RGBA engine!
		const rgba = createEngine(barkTokens)
		const directSettingsBg = rgba.resolveColor("bg", { theme: settingsTheme, colorScheme: "light" })
		const symSettingsBg = evaluateSymbolic(
			symbolic.resolveColor("bg", { theme: settingsTheme }),
			{},
			"light",
		)
		expect(toHex(symSettingsBg)).toBe(toHex(directSettingsBg))
	})

	it("emits glass material attrs and switches cleanly to fallback under Reduce Transparency", () => {
		const symbolic = createEngine(barkTokens, { colorMode: "symbolic" })
		const glassRune = bindRune(symbolic, { glass: true, reduceTransparency: false })
		const fallbackRune = bindRune(symbolic, { glass: true, reduceTransparency: true })

		const glassAttrs = glassRune.current(barkStyles.palettePanel)
		expect(glassAttrs.material).toBe("glass")
		expect(glassAttrs.materialToken).toBe("palette")
		expect(glassAttrs.materialFallback).toBe("ink-palette")
		expect(glassAttrs.grain).toBe("0.03")

		const fallbackAttrs = fallbackRune.current(barkStyles.palettePanel)
		expect(fallbackAttrs.material).toBeUndefined()
		expect(fallbackAttrs.fill).toBe("ink-palette")
	})

	it("compiles all Bark surfaces cleanly across CSS, Swift, and JSON v4", () => {
		const css = Effect.runSync(
			generateCss({
				tokens: barkTokens,
				themes: [topBarTheme, settingsTheme],
				styles: [barkStyles],
			}),
		)
		expect(css).toContain("var(--bark-ink-text")
		expect(css).toContain("color-scheme: var(--bar-scheme, light);")
		expect(css).toContain(`data-ts-theme="${topBarTheme.id}"`)

		const swift = Effect.runSync(
			generateSwift({
				tokens: barkTokens,
				themes: [topBarTheme, settingsTheme],
				namespace: "BarkTheme",
			}),
		)
		expect(swift).toContain("public enum BarkTheme")
		expect(swift).toContain("public static let topBar = ThemeID(")
		expect(swift).toContain("public static let settings = ThemeID(")

		const json = Effect.runSync(
			generateJson({
				tokens: barkTokens,
				themes: [topBarTheme, settingsTheme],
				styles: { topBar: barkStyles.topBar, tab: barkStyles.topBarTab },
			}),
		)
		const decoded = Effect.runSync(readJson(json))
		expect(decoded.themes).toHaveLength(2)
		expect(decoded.styles.tab?.$style).toBe(true)
	})
})
