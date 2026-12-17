/**
 * Writes `theme.json`: the tokens and recipes for a host that is neither the web nor SwiftUI (a GPU
 * renderer, a test harness). Colours are resolved to `#rrggbbaa` in both schemes, as Swift's are, so a
 * host never parses `oklch()` or follows a role's references. Recipes are already data; they ship as
 * they are, naming the tokens above. `version` changes when this shape does.
 */
import { toHex } from "../src/style/color.ts"
import type { Recipe, Tokens } from "../src/style/schema.ts"
import { colorResolver } from "../src/theme.ts"

export const JSON_VERSION = 1

export interface ThemeJson {
	readonly version: number
	readonly color: Readonly<Record<string, { readonly light: string; readonly dark: string }>>
	readonly tokens: Omit<Tokens, "color" | "palette">
	readonly recipes: ReadonlyArray<Recipe>
}

export const generateJson = (tokens: Tokens, recipes: ReadonlyArray<Recipe>): string => {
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
