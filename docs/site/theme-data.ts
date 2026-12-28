/**
 * The kit's tokens, themes and styles as `@mapletechlabs/tessera/css`, `/swift` and `/json` compile them, so
 * every preview and every excerpt on the site is real.
 */
import { Effect } from "effect"
import { generateCss } from "../../scripts/css.ts"
import { generateJson } from "../../scripts/json.ts"
import { generateSwift } from "../../scripts/swift.ts"
import { kit, kitStyles, kitThemes, kitTokens } from "../../src/kit/style/index.ts"
import { compileDynamicInline, compileStyleAtoms, getTokenData } from "../../src/style/internal.ts"

const t = kit.tokens

/** The group states of the styling guide. */
export const docStyles = kit.createStyles({
	choiceOption: {
		layout: "row",
		align: "center",
		gap: t.space[2],
		paddingX: t.space[3],
		paddingY: t.space[2],
		radius: t.radius.md,
		hover: { background: t.color.accent },
		selected: { background: t.color["accent-hover"] },
	},
	choiceMark: {
		shrink: 0,
		size: kit.size.iconSm,
		radius: t.radius.full,
		borderWidth: "hairline",
		borderColor: t.color["border-strong"],
		groups: {
			option: {
				hover: { background: t.color["accent-hover"] },
				selected: { background: t.color.primary, borderColor: t.color.primary },
			},
		},
	},
})

export const accentPresets = [
	{ key: "neutral", label: "Neutral", swatch: "#262626", theme: null },
	{ key: "blue", label: "Blue", swatch: "#2563EB", theme: kitThemes.blue },
	{ key: "emerald", label: "Emerald", swatch: "#059669", theme: kitThemes.emerald },
	{ key: "rose", label: "Rose", swatch: "#E11D48", theme: kitThemes.rose },
	{ key: "violet", label: "Violet", swatch: "#6D28D9", theme: kitThemes.violet },
	{ key: "amber", label: "Amber", swatch: "#B45309", theme: kitThemes.amber },
] as const

export const allThemes = [
	kitThemes.light,
	kitThemes.dark,
	kitThemes.compact,
	kitThemes.pill,
	kitThemes.sharp,
	...accentPresets.flatMap((p) => (p.theme ? [p.theme] : [])),
]

export const siteCss = Effect.runSync(
	generateCss({
		tokens: kitTokens,
		themes: allThemes,
		styles: [kitStyles, docStyles],
		layers: true,
	}),
)

export const tokenData = getTokenData(kitTokens)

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
			tokens: kitTokens,
			themes: [kitThemes.compact],
			styles: [kitStyles.button({ variant: "default" }), kitStyles.progressIndicator],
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
		'/* Generated directly from kitStyles.button({ variant: "default" }) */',
		...cssLines.slice(baseIdx, baseIdx + 8),
		"  /* ... */",
		"}",
		"",
		...(hoverIdx >= 0 ? cssLines.slice(hoverIdx, hoverIdx + 4) : []),
		...(pressIdx >= 0 ? ["", ...cssLines.slice(pressIdx, pressIdx + 4)] : []),
	].join("\n")

	const sampleSwift = Effect.runSync(
		generateSwift({
			tokens: kitTokens,
			themes: [kitThemes.compact, kitThemes.dark],
			namespace: "TesseraKitTokens",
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
			tokens: kitTokens,
			themes: [kitThemes.compact],
			styles: {
				primaryButton: kitStyles.button({ variant: "default" }),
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
		primaryButtonClasses: cls(kitStyles.button({ variant: "default" })),
		totalCssKb: Math.round(siteCss.length / 1024),
		colorCount: Object.keys(tokenData.color).length,
		spaceCount: Object.keys(tokenData.space).length,
		radiusCount: Object.keys(tokenData.radius).length,
		textRoleCount: Object.keys(tokenData.text).length,
	}
})()

export { kitStyles, kitThemes, kitTokens }
