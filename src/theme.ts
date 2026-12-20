/**
 * Runtime theme color resolution helper over `@mapletechlabs/tessera/style`.
 */
import type { Rgba } from "./style/color.ts"
import { resolveColorExpr, type RuntimeColorOverrides } from "./style/theme.ts"
import { getTokenData, type TokenSchema, type TokenSystem } from "./style/tokens.ts"
import type { ColorScheme } from "./style/values.ts"

export type ColorTheme = ColorScheme
export type ColorOverrides = RuntimeColorOverrides

export interface ThemedRgba {
	readonly light: Rgba
	readonly dark: Rgba
}

export interface ResolvedTheme {
	readonly colors: Readonly<Record<string, ThemedRgba>>
	readonly radiusScale: number
}

/** Resolve all semantic colors in a `TokenSystem` to light/dark RGBA pairs with optional live overrides. */
export const resolveColors = <S extends TokenSchema>(
	tokens: TokenSystem<S>,
	overrides?: ColorOverrides,
): Record<string, ThemedRgba> => {
	const data = getTokenData(tokens)
	const out: Record<string, ThemedRgba> = {}
	for (const name of Object.keys(data.color)) {
		const ref = { $token: "color" as const, name }
		out[name] = {
			light: resolveColorExpr(ref, "light", data, overrides),
			dark: resolveColorExpr(ref, "dark", data, overrides),
		}
	}
	return out
}
