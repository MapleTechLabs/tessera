/**
 * Public consumer type & `.d.ts` emit portability tests (`tsconfig.sheets.json`).
 * Verifies:
 * - Zero TS7056 blowup on multi-stage `defineTokens(...).extend(...)`
 * - Zero TS4023 private symbol leaks on exported tokens/themes/styles
 * - `exactOptionalPropertyTypes` and `noUncheckedIndexedAccess` friendliness
 * - Strict RGBA vs `{ colorMode: "symbolic" }` enforcement at the Rune boundary
 * - Closed token, theme, color, and variant domains
 */
import {
	alpha,
	composeStyles,
	createEngine,
	createStyles,
	createTheme,
	defineTokens,
	dynamic,
	mix,
	neg,
	offset,
	style,
	variants,
	type CreateEngineOptions,
	type StyleEngine,
	type VariantProps,
} from "@mapletechlabs/tessera/style"
import { bindRune } from "@mapletechlabs/tessera/rune"
import { compileCssResult, generateCss } from "@mapletechlabs/tessera/css"
import { compileJsonResult, generateJson, readJson } from "@mapletechlabs/tessera/json"
import { compileSwiftResult, generateSwift } from "@mapletechlabs/tessera/swift"
import { hazelStyles, hazelThemes, hazelTokens } from "@mapletechlabs/tessera-ui/hazel"
import { Effect } from "effect"

export const customTokens = defineTokens({
	palette: { white: "#ffffff", slate900: "#0f172a" },
	hostColor: {
		ink: { light: "#18181b", dark: "#fafafa", cssVar: "--ink" },
	},
	hostScheme: {
		bar: { fallback: "light", cssVar: "--bar-scheme" },
	},
	space: { 0: 0, 2: 8, "0.5": 2 },
	radius: { sm: 4, full: 9999 },
	duration: { fast: 150 },
	easing: { out: [0.23, 1, 0.32, 1] },
	weight: { regular: 400, bold: 700 },
	text: { body: { size: 14, lineHeight: 20 } },
})
	.extend((t, p) => ({
		color: {
			fg: t.hostColor.ink,
			bg: { light: p.white, dark: p.slate900 },
		},
	}))
	.extend((t) => ({
		color: {
			fgSubtle: alpha(t.color.fg, 0.09),
			muted: mix(t.color.fg, t.color.bg, 0.5, { space: "srgb" }),
		},
		material: {
			floating: { kind: "glass", variant: "regular", fallback: t.color.bg },
		},
	}))

// Numeric space keys (`0`, `2`, `"0.5"`) survive `noUncheckedIndexedAccess` cleanly!
export const dense = createTheme(customTokens, {
	name: "dense",
	colorScheme: customTokens.hostScheme.bar,
	space: { 2: 5 },
	duration: { fast: 75 },
})

export const denseCallback = createTheme(customTokens, (t, p) => ({
	name: "dense-cb",
	color: { bg: { light: p.white, dark: p.slate900 }, fgSubtle: alpha(t.color.fg, 0.2) },
}))

export const sheet = createStyles({
	card: {
		layout: "column",
		paddingX: customTokens.space[2],
		paddingY: offset(customTokens.space["0.5"], 1),
		marginStart: neg(customTokens.space["0.5"]),
		background: customTokens.color.bg,
		color: customTokens.color.fg,
		width: "62%",
		hover: { background: customTokens.color.fgSubtle },
		selected: {
			background: customTokens.color.muted,
			hover: { opacity: 0.9 },
		},
		disabled: { opacity: 0.5 },
	},
	button: variants({
		base: style({ radius: customTokens.radius.sm, transition: customTokens.duration.fast }),
		variants: {
			intent: {
				primary: { background: customTokens.color.fg, color: customTokens.color.bg },
				ghost: { background: "transparent", color: customTokens.color.fg },
			},
			elevation: {
				0: { opacity: 1 },
				1: { opacity: 0.95 },
			},
			pill: { true: { radius: customTokens.radius.full } },
		},
		defaultVariants: { intent: "primary", elevation: 0 },
		compoundVariants: [
			{ when: { intent: ["primary", "ghost"], pill: true }, style: { paddingX: customTokens.space[2] } },
		],
	}),
	progress: dynamic((pct: number) => ({ width: `${pct}%` })),
})

export type ButtonVariantProps = VariantProps<typeof sheet.button>

// `exactOptionalPropertyTypes` friendliness: passing `undefined` or conditional `false` works cleanly
declare const maybeIntent: "primary" | "ghost" | undefined
declare const isActive: boolean
export const composed = composeStyles(
	sheet.card,
	sheet.button({ intent: maybeIntent, pill: true }),
	isActive && sheet.progress(50),
)

// Pure synchronous engine & Rune binding
export const rgbaEngine = createEngine(customTokens)
export const symbolicEngine = createEngine(customTokens, { colorMode: "symbolic" })
export const rune = bindRune(symbolicEngine)
export const runeAttrs = rune.current(composed, { theme: dense })

// Sync Result + Effect compilers
export const cssRes = compileCssResult({
	tokens: hazelTokens,
	themes: [hazelThemes.dense],
	styles: [hazelStyles],
})
export const swiftRes = compileSwiftResult({ tokens: hazelTokens, themes: [hazelThemes.dense] })
export const jsonRes = compileJsonResult({ tokens: hazelTokens, themes: [hazelThemes.dense] })
export const cssEff = Effect.runSync(generateCss({ tokens: hazelTokens }))
export const swiftEff = Effect.runSync(generateSwift({ tokens: hazelTokens }))
export const jsonRoundtrip = Effect.runSync(generateJson({ tokens: hazelTokens }).pipe(Effect.flatMap(readJson)))

// ---------------------------------------------------------------------------
// Negative type tests (@ts-expect-error)
// ---------------------------------------------------------------------------

// @ts-expect-error Rune strictly requires `{ colorMode: "symbolic" }`
bindRune(createEngine(customTokens))

// @ts-expect-error Contextual typing must not silently flip default RGBA to symbolic
const implicitSymbolic: StyleEngine<any, "symbolic"> = createEngine(customTokens)
void implicitSymbolic

declare const maybeSymbolic: { colorMode?: "symbolic" }
// @ts-expect-error Optional colorMode cannot satisfy symbolic requirement
bindRune(createEngine(customTokens, maybeSymbolic))

// @ts-expect-error Symbolic options require explicit colorMode
const missingMode: CreateEngineOptions<"symbolic"> = {}
void missingMode

// @ts-expect-error Cannot pass space token into background
style({ background: customTokens.space[2] })

// Palette tokens are strictly private to `.extend()` / `createTheme()`
customTokens.extend((_t, p) => {
	// @ts-expect-error Cannot pass raw palette TokenRef directly into `style()`
	style({ background: p.white })
	return {}
})

// @ts-expect-error Cannot pass arbitrary misspelled color string into `style()`
style({ background: "not-a-color" })

// @ts-expect-error Cannot pass color token into paddingX
style({ paddingX: customTokens.color.fg })

// @ts-expect-error Unknown variant value rejected
sheet.button({ intent: "danger" })

// @ts-expect-error Cannot pass uncalled VariantStyle directly to composeStyles
composeStyles(sheet.button)

// @ts-expect-error Theme name cannot be empty string
createTheme(customTokens, { name: "" })

// @ts-expect-error Unknown space token in createTheme override
createTheme(customTokens, { space: { nonexistent: 10 } })

// @ts-expect-error Direct resolveColor is closed to schema's color keys
rgbaEngine.resolveColor("misspelled")

// @ts-expect-error Direct resolvePair is closed to schema's color keys
symbolicEngine.resolvePair("misspelled")
