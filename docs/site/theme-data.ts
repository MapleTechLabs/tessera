/**
 * Compiles Tessera UI tokens, themes, and styles via `@mapletechlabs/tessera/css`, `/swift`, and `/json`
 * so every live preview and compiler output snippet on the docs site is 100% real and never drifts.
 */
import { Effect } from "effect"
import { generateCss } from "../../scripts/css.ts"
import { generateJson } from "../../scripts/json.ts"
import { generateSwift } from "../../scripts/swift.ts"
import { alpha } from "../../src/style/index.ts"
import { compileDynamicInline, compileStyleAtoms, getTokenData } from "../../src/style/internal.ts"
import {
	ui,
	uiStyles,
	uiThemes,
	uiTokens,
} from "../../packages/tessera-ui/src/style/default/index.ts"

export const brandPresets = [
	{
		key: "blue",
		label: "Blue",
		swatch: "#2563EB",
		radiusLabel: "normal",
		theme: null,
	},
	{
		key: "rose",
		label: "Rose",
		swatch: "#E11D48",
		radiusLabel: "round",
		theme: ui.createTheme({
			name: "rose",
			color: {
				primary: "#E11D48",
				"primary-subtle": alpha("#E11D48", 0.15),
				"primary-subtle-fg": { light: "#BE123C", dark: "#FDA4AF" },
				"accent-fg": { light: "#BE123C", dark: "#FDA4AF" },
				ring: { light: "#E11D48", dark: "#FB7185" },
				"focus-ring": { light: "#E11D48", dark: "#FB7185" },
			},
			radius: { sm: 6, md: 9, lg: 12, xl: 18 },
		}),
	},
	{
		key: "emerald",
		label: "Emerald",
		swatch: "#059669",
		radiusLabel: "normal",
		theme: ui.createTheme({
			name: "emerald",
			color: {
				primary: "#059669",
				"primary-subtle": alpha("#059669", 0.15),
				"primary-subtle-fg": { light: "#047857", dark: "#6EE7B7" },
				"accent-fg": { light: "#047857", dark: "#6EE7B7" },
				ring: { light: "#059669", dark: "#34D399" },
				"focus-ring": { light: "#059669", dark: "#34D399" },
			},
		}),
	},
	{
		key: "amber",
		label: "Amber",
		swatch: "#D97706",
		radiusLabel: "tight",
		theme: ui.createTheme({
			name: "amber",
			color: {
				primary: "#D97706",
				"primary-subtle": alpha("#D97706", 0.15),
				"primary-subtle-fg": { light: "#B45309", dark: "#FCD34D" },
				"accent-fg": { light: "#B45309", dark: "#FCD34D" },
				ring: { light: "#D97706", dark: "#FBBF24" },
				"focus-ring": { light: "#D97706", dark: "#FBBF24" },
			},
			radius: { sm: 2, md: 3, lg: 4, xl: 6 },
		}),
	},
	{
		key: "indigo",
		label: "Indigo",
		swatch: "#4F46E5",
		radiusLabel: "full",
		theme: ui.createTheme({
			name: "indigo",
			color: {
				primary: "#4F46E5",
				"primary-subtle": alpha("#4F46E5", 0.15),
				"primary-subtle-fg": { light: "#4338CA", dark: "#A5B4FC" },
				"accent-fg": { light: "#4338CA", dark: "#A5B4FC" },
				ring: { light: "#4F46E5", dark: "#818CF8" },
				"focus-ring": { light: "#4F46E5", dark: "#818CF8" },
			},
			radius: { sm: 8, md: 12, lg: 16, xl: 24 },
		}),
	},
] as const

export const allThemes = [
	uiThemes.dense,
	uiThemes.dark,
	uiThemes.light,
	...brandPresets.flatMap((p) => (p.theme ? [p.theme] : [])),
]

export const compiledUiCss = Effect.runSync(
	generateCss({
		tokens: uiTokens,
		themes: allThemes,
		styles: [uiStyles],
		layers: true,
	}),
)

export const tokenData = getTokenData(uiTokens)

export const cls = (s: Parameters<typeof compileStyleAtoms>[0]): string =>
	compileStyleAtoms(s, tokenData.regularBreakpoint)
		.map((a) => a.className)
		.join(" ")

export const dynAttrs = (s: Parameters<typeof compileStyleAtoms>[0]): string => {
	const patch = s.dynamic ? compileDynamicInline(s.dynamic) : { classes: [], vars: {} }
	const staticCls = cls(s)
	const classes = [staticCls, ...patch.classes].filter(Boolean).join(" ")
	const vars = Object.entries(patch.vars)
		.map(([k, v]) => `${k}:${v}`)
		.join(";")
	return `class="${classes}" style="${vars}"`
}

/** Real build-time excerpts from `@mapletechlabs/tessera/css`, `/swift`, and `/json` compilers. */
export const compilerExcerpts = (() => {
	const sampleCss = Effect.runSync(
		generateCss({
			tokens: uiTokens,
			themes: [uiThemes.dense],
			styles: [uiStyles.button({ variant: "primary" }), uiStyles.progressFill],
			layers: true,
		}),
	)
	const cssLines = sampleCss.split("\n")
	const layerDecl = cssLines[0] ?? ""
	const baseIdx = cssLines.findIndex((l) => l.startsWith("@layer ts.base"))
	const hoverIdx = cssLines.findIndex((l) => l.startsWith("@layer ts.hover"))
	const pressIdx = cssLines.findIndex((l) => l.startsWith("@layer ts.press"))
	const cssExcerpt = [
		layerDecl,
		"",
		'/* Generated directly from uiStyles.button({ variant: "primary" }) */',
		...cssLines.slice(baseIdx, baseIdx + 8),
		"  /* ... */",
		"}",
		"",
		...(hoverIdx >= 0 ? cssLines.slice(hoverIdx, hoverIdx + 4) : []),
		...(pressIdx >= 0 ? ["", ...cssLines.slice(pressIdx, pressIdx + 4)] : []),
	].join("\n")

	const sampleSwift = Effect.runSync(
		generateSwift({
			tokens: uiTokens,
			themes: [uiThemes.dense, uiThemes.dark],
			namespace: "TesseraUiTokens",
		}),
	)
	const swiftLines = sampleSwift.split("\n")
	const themeIdIdx = swiftLines.findIndex((l) => l.includes("public struct ThemeID"))
	const lookupIdx = swiftLines.findIndex((l) => l.includes("public static func color("))
	const swiftExcerpt = [
		...swiftLines.slice(0, 17),
		"\t// ...",
		...(themeIdIdx >= 0 ? swiftLines.slice(themeIdIdx, themeIdIdx + 9) : []),
		"\t// ...",
		...(lookupIdx >= 0 ? swiftLines.slice(lookupIdx, lookupIdx + 12) : []),
		"}",
	].join("\n")

	const sampleJson = Effect.runSync(
		generateJson({
			tokens: uiTokens,
			themes: [uiThemes.dense],
			styles: {
				primaryButton: uiStyles.button({ variant: "primary" }),
			},
			pretty: true,
		}),
	)
	const jsonObj = JSON.parse(sampleJson) as {
		kind: string
		version: number
		root: { id: string; space: Record<string, number>; radius: Record<string, number> }
		themes: Array<{ id: string; name?: string; parentId?: string; space?: Record<string, number>; duration?: Record<string, number> }>
		styles: Record<string, { $style: true; hash: string; entries: unknown[] }>
	}
	const compactJson = JSON.stringify(
		{
			kind: jsonObj.kind,
			version: jsonObj.version,
			root: {
				id: jsonObj.root.id,
				space: { 1: jsonObj.root.space["1"], 2: jsonObj.root.space["2"], 4: jsonObj.root.space["4"] },
				radius: { sm: jsonObj.root.radius.sm, lg: jsonObj.root.radius.lg, full: jsonObj.root.radius.full },
			},
			themes: jsonObj.themes,
			styles: {
				primaryButton: {
					$style: jsonObj.styles.primaryButton?.$style,
					hash: jsonObj.styles.primaryButton?.hash,
					entries: jsonObj.styles.primaryButton?.entries.slice(0, 2),
				},
			},
		},
		null,
		2,
	)

	return {
		css: cssExcerpt,
		swift: swiftExcerpt,
		json: compactJson,
		primaryButtonClasses: cls(uiStyles.button({ variant: "primary" })),
		totalCssKb: Math.round(compiledUiCss.length / 1024),
		colorCount: Object.keys(tokenData.color).length,
		spaceCount: Object.keys(tokenData.space).length,
		radiusCount: Object.keys(tokenData.radius).length,
		textRoleCount: Object.keys(tokenData.text).length,
	}
})()

export { ui, uiStyles, uiThemes, uiTokens }
