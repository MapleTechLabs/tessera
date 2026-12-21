/**
 * Compiles Hazel tokens, themes, and styles via `@mapletechlabs/tessera/css`, `/swift`, and `/json`
 * so every live preview and compiler output snippet on the docs site is 100% real and never drifts.
 */
import { Effect } from "effect"
import { generateCss } from "../../scripts/css.ts"
import { generateJson } from "../../scripts/json.ts"
import { generateSwift } from "../../scripts/swift.ts"
import { compileDynamicInline, compileStyleAtoms, getTokenData } from "../../src/style/internal.ts"
import {
	createHazelTheme,
	hazelStyles,
	hazelThemes,
	hazelTokens,
} from "../../packages/tessera-ui/src/style/hazel/index.ts"

export const brandPresets = [
	{
		key: "violet",
		label: "Violet",
		swatch: "#6938EF",
		grayPalette: "gray-neutral",
		radiusLabel: "normal",
		theme: null,
	},
	{
		key: "rose",
		label: "Rose",
		swatch: "#E11D48",
		grayPalette: "gray-warm",
		radiusLabel: "round",
		theme: createHazelTheme({ primary: "#E11D48", grayPalette: "gray-warm", radius: "round" }, { name: "rose" }),
	},
	{
		key: "emerald",
		label: "Emerald",
		swatch: "#059669",
		grayPalette: "gray-cool",
		radiusLabel: "normal",
		theme: createHazelTheme({ primary: "#059669", grayPalette: "gray-cool", radius: "normal" }, { name: "emerald" }),
	},
	{
		key: "amber",
		label: "Amber",
		swatch: "#D97706",
		grayPalette: "gray-warm",
		radiusLabel: "tight",
		theme: createHazelTheme({ primary: "#D97706", grayPalette: "gray-warm", radius: "tight" }, { name: "amber" }),
	},
	{
		key: "sky",
		label: "Sky",
		swatch: "#0284C7",
		grayPalette: "gray-blue",
		radiusLabel: "full",
		theme: createHazelTheme({ primary: "#0284C7", grayPalette: "gray-blue", radius: "full" }, { name: "sky" }),
	},
] as const

export const allThemes = [
	hazelThemes.dense,
	hazelThemes.dark,
	hazelThemes.light,
	...brandPresets.flatMap((p) => (p.theme ? [p.theme] : [])),
]

export const compiledHazelCss = Effect.runSync(
	generateCss({
		tokens: hazelTokens,
		themes: allThemes,
		styles: [hazelStyles],
		layers: true,
	}),
)

export const tokenData = getTokenData(hazelTokens)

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
			tokens: hazelTokens,
			themes: [hazelThemes.dense],
			styles: [hazelStyles.button({ variant: "primary" }), hazelStyles.progressFill],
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
		"/* Generated directly from hazelStyles.button({ variant: \"primary\" }) */",
		...cssLines.slice(baseIdx, baseIdx + 8),
		"  /* ... */",
		"}",
		"",
		...(hoverIdx >= 0 ? cssLines.slice(hoverIdx, hoverIdx + 4) : []),
		...(pressIdx >= 0 ? ["", ...cssLines.slice(pressIdx, pressIdx + 4)] : []),
	].join("\n")

	const sampleSwift = Effect.runSync(
		generateSwift({
			tokens: hazelTokens,
			themes: [hazelThemes.dense, hazelThemes.dark],
			namespace: "HazelTokens",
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
			tokens: hazelTokens,
			themes: [hazelThemes.dense],
			styles: {
				primaryButton: hazelStyles.button({ variant: "primary" }),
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
		primaryButtonClasses: cls(hazelStyles.button({ variant: "primary" })),
		totalCssKb: Math.round(compiledHazelCss.length / 1024),
		colorCount: Object.keys(tokenData.color).length,
		spaceCount: Object.keys(tokenData.space).length,
		radiusCount: Object.keys(tokenData.radius).length,
		textRoleCount: Object.keys(tokenData.text).length,
	}
})()

export { hazelStyles, hazelThemes, hazelTokens }
