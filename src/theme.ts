import type { Rgba } from "./style/color.ts"
import type { Tokens } from "./style/schema.ts"
import { colorResolver } from "./style/resolve.ts"
export { colorResolver }

/** What a customization replaces in the tokens: palette steps (both modes) and light-mode roles. */
export interface ColorOverrides {
	/** `brand-600`, `ink-1`, ...: CSS colours. */
	readonly palette?: Readonly<Record<string, string>>
	/** Colour roles in light mode only (`muted-fg`, ...): CSS colours. */
	readonly light?: Readonly<Record<string, string>>
}

export type ColorTheme = "light" | "dark"

export interface ThemedRgba {
	readonly light: Rgba
	readonly dark: Rgba
}

/** Every colour role, resolved in both modes. */
export const resolveColors = (tokens: Tokens, overrides: ColorOverrides = {}): Record<string, ThemedRgba> => {
	const resolve = colorResolver(tokens, overrides)
	return Object.fromEntries(
		Object.keys(tokens.color).map((name) => [
			name,
			{ light: resolve({ ref: name }, "light"), dark: resolve({ ref: name }, "dark") },
		]),
	)
}

/** What a customization does to the tokens: the roles whose colour changes, and the radius scale. */
export interface ResolvedTheme {
	/** Only the roles that differ from the tokens' own. */
	readonly colors: Readonly<Record<string, ThemedRgba>>
	/** Every radius token times this (`--radius-lg` over its default). */
	readonly radiusScale: number
}
