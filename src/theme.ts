import { mixOklab, mixSrgbRgba, parseColor, type Rgba, transparent } from "./style/color.ts"
import type { ColorExpr, Tokens } from "./style/schema.ts"

/** What a customization replaces in the tokens: palette steps (both modes) and light-mode roles. */
export interface ColorOverrides {
	/** `brand-600`, `ink-1`, ...: CSS colours. */
	readonly palette?: Readonly<Record<string, string>>
	/** Colour roles in light mode only (`muted-fg`, ...): CSS colours. */
	readonly light?: Readonly<Record<string, string>>
}

export type ColorTheme = "light" | "dark"

/** Resolves a token expression to extended sRGB, with a customization's overrides in place. */
export const colorResolver = (tokens: Tokens, overrides: ColorOverrides = {}) => {
	const resolve = (expr: ColorExpr<string, string>, theme: ColorTheme): Rgba => {
		if ("literal" in expr) return parseColor(expr.literal)
		if ("host" in expr) {
			const spec = tokens.hostColor?.[expr.host]
			if (spec === undefined) throw new Error(`Unknown host colour ${expr.host}`)
			return resolve(spec.fallback[theme], theme)
		}
		if ("ref" in expr) {
			if (expr.ref.startsWith("palette.")) {
				const name = expr.ref.slice(8)
				const value = overrides.palette?.[name] ?? tokens.palette[name]
				if (value === undefined) throw new Error(`Unknown palette step ${expr.ref}`)
				return parseColor(value)
			}
			const replaced = theme === "light" ? overrides.light?.[expr.ref] : undefined
			if (replaced !== undefined) return parseColor(replaced)
			const role = tokens.color[expr.ref]
			if (role === undefined) throw new Error(`Unknown colour role ${expr.ref}`)
			return resolve(role[theme], theme)
		}
		if ("mix" in expr) {
			const first = resolve(expr.mix[0], theme)
			const second = resolve(expr.mix[2], theme)
			return expr.space === "srgb"
				? mixSrgbRgba(first, expr.mix[1], second)
				: mixOklab(first, expr.mix[1], second)
		}
		return mixOklab(resolve(expr.alpha[0], theme), expr.alpha[1] * 100, transparent)
	}
	return resolve
}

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
