/**
 * Writes `theme.json`: the tokens, surfaces, and recipes for a host that is neither the web nor
 * SwiftUI (a GPU renderer like Rune, or a test harness).
 *
 * - Legacy `(tokens, recipes)` emits `JSON_VERSION = 1` with colours resolved to `#rrggbbaa`.
 * - Generic `StyleSystem` emits `JSON_VERSION_V2 = 2` supporting both `colorMode: "rgba"` (static
 *   `#rrggbbaa`) and `colorMode: "symbolic"` (preserving host-managed `SymbolicColor` ASTs and
 *   surface token remappings for O(1) live theme dragging!).
 */
import { toHex } from "../src/style/color.ts"
import { resolveSurfaceGraph } from "../src/style/normalize.ts"
import { compileTheme, type ColorMode, type SymbolicColor } from "../src/style/resolve.ts"
import type { AnyRecipe, Recipe, StyleSystem, SurfaceColorScheme, Tokens } from "../src/style/schema.ts"
import { colorResolver } from "../src/theme.ts"

export const JSON_VERSION = 1
export const JSON_VERSION_V2 = 2

export interface ThemeJson {
	readonly version: number
	readonly color: Readonly<Record<string, { readonly light: string; readonly dark: string }>>
	readonly tokens: Omit<Tokens, "color" | "palette">
	readonly recipes: ReadonlyArray<Recipe>
}

export interface SurfaceJson<C> {
	readonly name: string
	readonly ancestry: ReadonlyArray<string>
	readonly colorScheme?: SurfaceColorScheme<string>
	readonly color: Readonly<Record<string, C>>
	readonly recipes: ReadonlyArray<AnyRecipe<any, any>>
}

export interface ThemeJsonV2<M extends ColorMode = "rgba"> {
	readonly version: 2
	readonly name: string
	readonly colorMode: M
	readonly color: Readonly<
		Record<string, M extends "symbolic" ? SymbolicColor : { readonly light: string; readonly dark: string }>
	>
	readonly tokens: Omit<Tokens, "color" | "palette">
	readonly surfaces: ReadonlyArray<
		SurfaceJson<M extends "symbolic" ? SymbolicColor : { readonly light: string; readonly dark: string }>
	>
	readonly recipes: ReadonlyArray<AnyRecipe<any, any>>
}

export interface JsonGenerateOptions<M extends ColorMode = "rgba"> {
	readonly colorMode?: M
}

const isStyleSystem = (value: Tokens | StyleSystem<Tokens, any, any>): value is StyleSystem<Tokens, any, any> =>
	"tokens" in value && "recipes" in value

export function generateJson<M extends ColorMode = "rgba">(
	system: StyleSystem<Tokens, any, any>,
	options?: JsonGenerateOptions<M>,
): string
export function generateJson(tokens: Tokens, recipes: ReadonlyArray<AnyRecipe<any, any>>): string
export function generateJson(
	first: StyleSystem<Tokens, any, any> | Tokens,
	second?: ReadonlyArray<AnyRecipe<any, any>> | JsonGenerateOptions<ColorMode>,
): string {
	// Backward-compatible v1 output for `(tokens, recipes)`
	if (!isStyleSystem(first)) {
		const tokens = first
		const recipes = (second as ReadonlyArray<AnyRecipe<any, any>>) ?? []
		const resolve = colorResolver(tokens)
		const color = Object.fromEntries(
			Object.entries(tokens.color).map(([name, value]) => [
				name,
				{ light: toHex(resolve(value.light, "light")), dark: toHex(resolve(value.dark, "dark")) },
			]),
		)
		const { color: _roles, palette: _steps, ...rest } = tokens
		const theme: ThemeJson = { version: JSON_VERSION, color, tokens: rest, recipes }
		return `${JSON.stringify(theme, null, "\t")}\n`
	}

	const system = first
	const opts = (second as JsonGenerateOptions<ColorMode> | undefined) ?? {}
	const colorMode: ColorMode = opts.colorMode ?? "rgba"
	const graph = resolveSurfaceGraph(system)
	const { color: _roles, palette: _steps, ...rest } = system.tokens

	if (colorMode === "symbolic") {
		const compiled = compileTheme(system, { colorMode: "symbolic" })
		const color = Object.fromEntries(
			Object.keys(system.tokens.color).map((name) => [
				name,
				compiled.resolveColor(name, { colorScheme: "both" }),
			]),
		)
		const surfaces = [...graph.surfaces.values()].map((surf) => ({
			name: surf.name,
			ancestry: surf.ancestry,
			...(surf.colorScheme !== undefined ? { colorScheme: surf.colorScheme } : {}),
			color: Object.fromEntries(
				[...surf.affectedColors].map((name) => [
					name,
					compiled.resolveColor(name, { surface: surf.name, colorScheme: "both" }),
				]),
			),
			recipes: [...surf.overriddenRecipeKeys]
				.map((k) => surf.recipes.get(k))
				.filter((r): r is AnyRecipe<any, any> => r !== undefined),
		}))
		const theme: ThemeJsonV2<"symbolic"> = {
			version: JSON_VERSION_V2,
			name: system.name,
			colorMode: "symbolic",
			color,
			tokens: rest,
			surfaces,
			recipes: [...graph.rootRecipes.values()],
		}
		return `${JSON.stringify(theme, null, "\t")}\n`
	}

	const resolveRoot = colorResolver(system.tokens)
	const color = Object.fromEntries(
		Object.entries(system.tokens.color).map(([name, value]) => [
			name,
			{ light: toHex(resolveRoot(value.light, "light")), dark: toHex(resolveRoot(value.dark, "dark")) },
		]),
	)
	const surfaces = [...graph.surfaces.values()].map((surf) => {
		const resolveSurf = colorResolver(surf.tokens)
		return {
			name: surf.name,
			ancestry: surf.ancestry,
			...(surf.colorScheme !== undefined ? { colorScheme: surf.colorScheme } : {}),
			color: Object.fromEntries(
				[...surf.affectedColors].flatMap((name) => {
					const c = surf.tokens.color[name]
					if (c === undefined) return []
					return [
						[name, { light: toHex(resolveSurf(c.light, "light")), dark: toHex(resolveSurf(c.dark, "dark")) }],
					]
				}),
			),
			recipes: [...surf.overriddenRecipeKeys]
				.map((k) => surf.recipes.get(k))
				.filter((r): r is AnyRecipe<any, any> => r !== undefined),
		}
	})
	const theme: ThemeJsonV2<"rgba"> = {
		version: JSON_VERSION_V2,
		name: system.name,
		colorMode: "rgba",
		color,
		tokens: rest,
		surfaces,
		recipes: [...graph.rootRecipes.values()],
	}
	return `${JSON.stringify(theme, null, "\t")}\n`
}
