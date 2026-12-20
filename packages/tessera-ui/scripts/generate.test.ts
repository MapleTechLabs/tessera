import { Effect, Result } from "effect"
import { describe, expect, it } from "vitest"
import { compileCssResult, generateCss } from "@mapletechlabs/tessera/css"
import { compileJsonResult, generateJson, readJson } from "@mapletechlabs/tessera/json"
import { compileSwiftResult, generateSwift } from "@mapletechlabs/tessera/swift"
import { alpha, createEngine, createTheme, parseColor, style, toHex } from "@mapletechlabs/tessera/style"
import { hazelStyles, hazelThemes, hazelTokens } from "../src/style/hazel/index.ts"

describe("ui:generate", () => {
	it("resolves Hazel semantic colors to the exact expected light/dark sRGB pairs", () => {
		const engine = createEngine(hazelTokens)
		const fg3 = engine.resolvePair("fg-3")
		expect([toHex(fg3.light), toHex(fg3.dark)]).toEqual(["#424245ff", "#b1b1b1ff"])
		const sidebarPrimaryFg = engine.resolvePair("sidebar-primary-fg")
		expect([toHex(sidebarPrimaryFg.light), toHex(sidebarPrimaryFg.dark)]).toEqual(["#5925dcff", "#bdb4feff"])
		const overlay = engine.resolvePair("overlay")
		expect([toHex(overlay.light), toHex(overlay.dark)]).toEqual(["#ffffffff", "#1e1e1eff"])
		expect(toHex(parseColor("oklch(98.5% 0 none)"))).toBe("#fafafaff")
	})

	it("generates CSS with root tokens, dark tokens, scoped dense theme, keyframes, and atomic rules", () => {
		const css = Effect.runSync(
			generateCss({
				tokens: hazelTokens,
				themes: [hazelThemes.dense, hazelThemes.dark],
				styles: [hazelStyles],
				layers: true,
			}),
		)
		expect(css).toContain("@layer ts.reset, ts.tokens, ts.base")
		expect(css).toContain("--ts-text-ls-display: -0.48px;")
		expect(css).toContain("--ts-text-ls-body: -0.084px;")
		expect(css).toContain("--ts-text-font-code: var(--ts-font-mono);")
		expect(css).toContain(`data-ts-theme="${hazelThemes.dense.id}"`)
		expect(css).toContain("--ts-space-2: 5px;")
		expect(css).toContain("--ts-duration-fast: 75ms;")
		expect(css).toContain("@keyframes ts-kf-drop")
		expect(css).toContain("@media (hover: hover)")
		expect(css).toContain("@media (prefers-reduced-motion: reduce)")
	})

	it("generates self-contained Swift 6 code with scoped theme lookup and materials", () => {
		const swift = Effect.runSync(
			generateSwift({
				tokens: hazelTokens,
				themes: [hazelThemes.dense],
				namespace: "HazelTheme",
			}),
		)
		expect(swift).toContain("public enum HazelTheme")
		expect(swift).toContain("public struct ThemedColor: Sendable, Hashable, ShapeStyle")
		expect(swift).toContain("public static let dense = ThemeID(")
		expect(swift).toContain("public static func material(_ name: String, theme: ThemeID = .root)")
		expect(swift).toContain('"2": 5,')
		expect(swift).toContain('"fast": 75,')
	})

	it("round-trips JSON v4 with strict schema validation", () => {
		const saveBtn = hazelStyles.button({ variant: "primary", size: "small" })
		const text = Effect.runSync(
			generateJson({
				tokens: hazelTokens,
				themes: [hazelThemes.dense],
				styles: { saveBtn },
			}),
		)
		const artifact = Effect.runSync(readJson(text))
		expect(artifact.kind).toBe("tessera.style")
		expect(artifact.version).toBe(4)
		expect(artifact.root.space?.["2"]).toBe(8)
		expect(artifact.themes[0]?.space?.["2"]).toBe(5)
		expect(artifact.styles.saveBtn?.$style).toBe(true)

		// Rejects excess or malformed properties & invalid declaration values
		const corrupted = JSON.parse(text)
		corrupted.unexpected = true
		expect(() => Effect.runSync(readJson(JSON.stringify(corrupted)))).toThrow()

		const badDecl = JSON.parse(text)
		badDecl.styles.saveBtn.entries[0].declarations.opacity = "not-a-number"
		expect(() => Effect.runSync(readJson(JSON.stringify(badDecl)))).toThrow()

		const outOfRange = JSON.parse(text)
		outOfRange.styles.saveBtn.entries[0].declarations.opacity = 5
		expect(() => Effect.runSync(readJson(JSON.stringify(outOfRange)))).toThrow()

		const unknownProp = JSON.parse(text)
		unknownProp.styles.saveBtn.entries[0].declarations.nonExistentProp = 123
		expect(() => Effect.runSync(readJson(JSON.stringify(unknownProp)))).toThrow()
	})

	it("returns Result.fail (never throws) when a theme introduces a color cycle across CSS, Swift, and JSON compilers", () => {
		const cyclic = createTheme(hazelTokens, (t) => ({
			name: "cyclic",
			color: {
				bg: t.color.fg,
				fg: t.color.bg,
			},
		}))
		expect(Result.isFailure(compileCssResult({ tokens: hazelTokens, themes: [cyclic] }))).toBe(true)
		expect(Result.isFailure(compileSwiftResult({ tokens: hazelTokens, themes: [cyclic] }))).toBe(true)
		expect(Result.isFailure(compileJsonResult({ tokens: hazelTokens, themes: [cyclic] }))).toBe(true)
	})

	it("enforces badge plain+pill padding = 0 identically in JS and CSS (zero specificity bug)", () => {
		const engine = createEngine(hazelTokens)
		const plainPill = hazelStyles.badge({ tone: "accent", appearance: "plain", pill: true })
		const solidPill = hazelStyles.badge({ tone: "accent", appearance: "solid", pill: true })
		expect(engine.resolve(plainPill).paddingStart).toBe(0)
		expect(engine.resolve(plainPill).paddingEnd).toBe(0)
		expect(engine.resolve(solidPill).paddingStart).toBe(8)
		expect(engine.resolve(solidPill).paddingEnd).toBe(8)
	})

	it("keeps hover off disabled elements and lets selected beat flat hover", () => {
		const engine = createEngine(hazelTokens)
		const chip = hazelStyles.button({ variant: "chip" })
		const rest = engine.resolve(chip)
		const hovered = engine.resolve(chip, { states: ["hover"] })
		const selected = engine.resolve(chip, { states: ["selected"] })
		const selectedHover = engine.resolve(chip, { states: ["selected", "hover"] })
		const disabledHover = engine.resolve(chip, { states: ["disabled", "hover"] })

		expect(toHex(hovered.background!)).not.toBe(toHex(rest.background!))
		expect(toHex(selectedHover.background!)).toBe(toHex(selected.background!))
		expect(disabledHover.opacity).toBe(0.5)
		expect(toHex(disabledHover.background!)).toBe(toHex(rest.background!))

		const custom = style({
			background: alpha(hazelTokens.color.primary, 0.5),
		})
		expect(engine.resolve(custom).background?.a).toBeCloseTo(0.5, 2)
	})
})
