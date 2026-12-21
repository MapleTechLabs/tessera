/**
 * `@mapletechlabs/tessera/css` — Static CSS compiler sharing the exact same 12-bucket
 * atomic CSS engine and FNV-1a32 class names as runtime `WebHost.layer()`.
 */
import { Effect, Result } from "effect"
import { StyleValidationError, type StyleIssue } from "../src/style/errors.ts"
import { collectStaticStyles, isDynamicStyle, isStyle, type StyleCollectionItem } from "../src/style/style.ts"
export type { StyleCollectionItem }
import { getThemeData, validateThemeData, type AnyTheme } from "../src/style/theme.ts"
import { getTokenData, validateTokenData, type TokenSystem } from "../src/style/tokens.ts"
import {
	BASE_RESET_CSS,
	compileStyleAtoms,
	emitAllDynamicRulesCss,
	emitRootTokensCss,
	emitThemeCss,
	type CompiledAtom,
} from "../src/style/webCompiler.ts"

export interface GenerateCssOptions {
	readonly tokens: TokenSystem<any>
	readonly themes?: readonly AnyTheme[] | undefined
	readonly styles?: readonly StyleCollectionItem[] | undefined
	readonly layers?: boolean | undefined
}

const LAYER_NAMES = [
	"ts.reset",
	"ts.tokens",
	"ts.base",
	"ts.dynamic",
	"ts.env",
	"ts.group",
	"ts.hover",
	"ts.focus",
	"ts.press",
	"ts.selected",
	"ts.selectedInteraction",
	"ts.disabled",
] as const

const wrapLayer = (css: string, bucket: number, layers: boolean): string => {
	if (!css.trim()) return ""
	if (!layers) return css
	return `@layer ${LAYER_NAMES[bucket]} {\n${css}\n}`
}

const hasAnyDynamic = (items: readonly StyleCollectionItem[] | undefined): boolean => {
	if (!items) return false
	for (const item of items) {
		if (isDynamicStyle(item)) return true
		if (isStyle(item) && item.dynamic !== undefined) return true
		if (item && typeof item === "object" && !("$style" in item)) {
			for (const v of Object.values(item)) {
				if (isDynamicStyle(v)) return true
				if (isStyle(v) && v.dynamic !== undefined) return true
			}
		}
	}
	return false
}

/** Pure synchronous CSS compilation returning `Result<string, StyleValidationError>`. */
export const compileCssResult = (options: GenerateCssOptions): Result.Result<string, StyleValidationError> => {
	const data = getTokenData(options.tokens)
	const issues: StyleIssue[] = [...validateTokenData(data)]
	const themeDatas = (options.themes ?? []).map((t) => getThemeData(t))
	for (const td of themeDatas) {
		issues.push(...validateThemeData(td))
	}
	if (issues.length > 0) return Result.fail(new StyleValidationError({ issues }))

	const layers = options.layers ?? false
	const sections: string[] = []
	if (layers) sections.push(`@layer ${LAYER_NAMES.join(", ")};`)

	sections.push(wrapLayer(BASE_RESET_CSS, 0, layers))

	// Bucket 1: Root tokens + sparse delta scoped themes
	const tokenBlocks: string[] = [emitRootTokensCss(data)]
	const seenThemes = new Set<string>()
	const emitWithParents = (td: ReturnType<typeof getThemeData>) => {
		if (td.parent) emitWithParents(td.parent)
		if (seenThemes.has(td.id)) return
		seenThemes.add(td.id)
		const css = emitThemeCss(td)
		if (css) tokenBlocks.push(css)
	}
	for (const td of themeDatas) emitWithParents(td)
	sections.push(wrapLayer(tokenBlocks.filter(Boolean).join("\n"), 1, layers))

	// Buckets 2 & 4..11: Deterministic atomic rules sorted by specificity within each bucket
	const bucketAtoms = new Map<number, CompiledAtom[]>()
	const seenClasses = new Set<string>()
	const allStyles = collectStaticStyles(options.styles)
	for (const s of allStyles) {
		for (const atom of compileStyleAtoms(s, data.regularBreakpoint)) {
			if (seenClasses.has(atom.className)) continue
			seenClasses.add(atom.className)
			let list = bucketAtoms.get(atom.bucket)
			if (!list) {
				list = []
				bucketAtoms.set(atom.bucket, list)
			}
			list.push(atom)
		}
	}

	const emitBucket = (b: number) => {
		const list = bucketAtoms.get(b)
		if (!list || list.length === 0) return
		list.sort((a, b2) => a.specificity - b2.specificity || a.className.localeCompare(b2.className))
		sections.push(wrapLayer(list.map((a) => a.css).join("\n"), b, layers))
	}

	emitBucket(2)
	if (hasAnyDynamic(options.styles)) {
		sections.push(wrapLayer(emitAllDynamicRulesCss(), 3, layers))
	}
	for (let b = 4; b < LAYER_NAMES.length; b++) emitBucket(b)

	return Result.succeed(sections.filter(Boolean).join("\n\n") + "\n")
}

/** Effect-wrapped static CSS generator. */
export const generateCss = (
	options: GenerateCssOptions,
): Effect.Effect<string, StyleValidationError> => Effect.fromResult(compileCssResult(options))
