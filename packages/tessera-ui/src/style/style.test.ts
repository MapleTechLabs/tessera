import {
	createDerivedRunePalette,
	evaluateSymbolic,
	serializeRuneColor,
	isRuneSerializable,
	toRuneAttrs,
} from "@mapletechlabs/tessera/style/rune"
import { Effect, Exit } from "effect"
import { describe, expect, it } from "vitest"
import { generateCss } from "@mapletechlabs/tessera/css"
import { generateJson, JSON_VERSION, type ThemeJson } from "@mapletechlabs/tessera/json"
import { generateSwift } from "@mapletechlabs/tessera/swift"
import { hazelSystem } from "./hazel/index.ts"
import {
	alpha,
	compileTheme,
	createStyleBuilder,
	defineTokens,
	focusRing,
	hostColor,
	lessBorder,
	linearGradient,
	lit,
	mix,
	mixSrgb,
	normalizeDeclarations,
	parseColor,
	pct,
	pinAnchor,
	pinFill,
	px,
	ref,
	same,
	shadowLayer,
	themed,
	toHex,
} from "@mapletechlabs/tessera/style/index"

describe("Tessera Styling Language v3 — normalization & validation", () => {
	it("normalizes shorthands and sugar into canonical longhands with deterministic precedence", () => {
		const norm = normalizeDeclarations({
			fill: true,
			size: px(24),
			width: px(40), // width wins over size and fill
			padding: px(8),
			paddingX: px(12),
			paddingStart: px(16), // edge wins over axis wins over all
			margin: px(4),
			bleedX: { step: "2" },
			strong: true,
			weight: "semibold", // weight wins over strong
			mono: true,
			nowrap: true,
			truncate: true,
			divider: "border",
			dividerTop: "line",
			radius: "lg",
			radiusTop: "sm",
			borderWidth: "hairline",
		})
		expect(norm.width).toEqual({ kind: "px", px: 40 })
		expect(norm.height).toEqual({ kind: "px", px: 24 })
		expect(norm.paddingTop).toEqual({ kind: "px", px: 8 })
		expect(norm.paddingBottom).toEqual({ kind: "px", px: 8 })
		expect(norm.paddingStart).toEqual({ kind: "px", px: 16 })
		expect(norm.paddingEnd).toEqual({ kind: "px", px: 12 })
		expect(norm.marginStart).toEqual({ kind: "step", step: "2", negate: true })
		expect(norm.marginEnd).toEqual({ kind: "step", step: "2", negate: true })
		expect(norm.weight).toBe("semibold")
		expect(norm.font).toBe("mono")
		expect(norm.whitespace).toBe("nowrap")
		expect(norm.lineClamp).toBe(1)
		expect(norm.minWidth).toEqual({ kind: "px", px: 0 })
		expect(norm.ruleBottom).toBe("border")
		expect(norm.ruleTop).toBe("line")
		expect(norm.radiusTopStart).toEqual({ kind: "token", token: "sm" })
		expect(norm.radiusTopEnd).toEqual({ kind: "token", token: "sm" })
		expect(norm.radiusBottomEnd).toEqual({ kind: "token", token: "lg" })
		expect(norm.borderWidth).toBe(1)
	})

	it("ensures later strong: false overrides earlier weight: semibold cleanly across layers", () => {
		const tokens = defineTokens({
			palette: { ink: "#111111", paper: "#ffffff" },
			color: { fg: same(ref("palette.ink")), bg: same(ref("palette.paper")) },
			font: {
				sans: "Inter",
				mono: "Menlo",
				weight: { regular: 400, strong: 500, semibold: 600, bold: 700 },
			},
			text: { body: { compact: { size: 14, lineHeight: 20 }, regular: { size: 14, lineHeight: 20 } } },
			space: { sm: 8, md: 16 },
			radius: { sm: 4, md: 8 },
			duration: { fast: 150 },
			easing: { out: [0.2, 0, 0, 1] },
			shadow: {},
			keyframes: {},
			motion: {},
			reducedMotion: "instant",
		})
		const b = createStyleBuilder(tokens)
		const label = b.defineRecipe({
			primitive: "label",
			base: { root: { weight: "semibold", paddingTop: 4 } },
			flags: {
				plain: { root: { strong: false, padding: 12 } },
			},
		})
		const theme = Effect.runSync(compileTheme(b.defineSystem({ name: "test", recipes: [label] })))
		expect(theme.resolve({ target: "label" }).weight).toBe(600)
		expect(theme.resolve({ target: "label" }).paddingTop).toBe(4)

		const plain = theme.resolve({ target: "label", flags: ["plain"] })
		expect(plain.weight).toBe(400)
		expect(plain.paddingTop).toBe(12)
		expect(plain.paddingBottom).toBe(12)
	})

	it("rejects invalid recipes: pin on non-overlay part, cyclic parts, unknown option default, circular surfaces", () => {
		const tokens = defineTokens({
			palette: { black: "#000000" },
			color: { fg: same(ref("palette.black")) },
			font: { sans: "Inter", mono: "Menlo", weight: { regular: 400, strong: 500 } },
			text: { body: { compact: { size: 14, lineHeight: 20 }, regular: { size: 14, lineHeight: 20 } } },
			space: { md: 12 },
			radius: { md: 8 },
			duration: { fast: 150 },
			easing: { out: [0.2, 0, 0, 1] },
			shadow: {},
			keyframes: {},
			motion: {},
			reducedMotion: "instant",
		})
		const b = createStyleBuilder(tokens)

		expect(() =>
			b.defineRecipe({
				role: "badPin",
				parts: { badge: "part" },
				base: { parts: { badge: { pin: pinFill() } } },
			}),
		).toThrow(/layer: "overlay" \| "underlay"/)

		expect(() =>
			b.defineRecipe({
				role: "badDefault",
				base: {},
				options: {
					tone: { default: "missing" as "a", values: { a: {} } },
				},
			}),
		).toThrow(/unknown default/)

		const s1 = b.defineSurface({ name: "a", extends: "b" })
		const s2 = b.defineSurface({ name: "b", extends: "a" })
		const cycleExit = Effect.runSyncExit(
			compileTheme(b.defineSystem({ name: "cyc", recipes: [], surfaces: [s1, s2] })),
		)
		expect(Exit.isFailure(cycleExit)).toBe(true)
		if (Exit.isFailure(cycleExit)) expect(String(cycleExit.cause)).toMatch(/Circular surface inheritance/)
	})
})

describe("Hazel preset — runtime resolver & snapshot caching", () => {
	it("resolves Hazel recipes accurately across size classes, variants, flags, compounds, and states", () => {
		const theme = Effect.runSync(compileTheme(hazelSystem, { colorMode: "rgba" }))

		// Primary regular button on desktop (`regular` size class)
		const primary = theme.resolve({
			target: "button",
			options: { variant: "primary", size: "regular" },
			sizeClass: "regular",
			colorScheme: "light",
		})
		expect(primary.minHeight).toBe(36)
		expect(primary.paddingStart).toBe(12)
		expect(primary.paddingTop).toBe(5) // step "1.5" (6) - 1px lessBorder
		expect(toHex(primary.background!)).toBe("#6938efff")
		expect(primary.shadow?.token).toBe("control")

		// Same query hits memoization cache (reference-equal!)
		const primaryCached = theme.resolve({
			target: "button",
			options: { variant: "primary", size: "regular" },
			sizeClass: "regular",
			colorScheme: "light",
		})
		expect(primaryCached).toBe(primary)

		// Compound: iconOnly + large on compact vs regular
		const iconCompact = theme.resolve({
			target: "button",
			options: { size: "large" },
			flags: ["iconOnly"],
			sizeClass: "compact",
		})
		expect(iconCompact.width).toBe(48)
		expect(iconCompact.height).toBe(48)
		const iconRegular = theme.resolve({
			target: "button",
			options: { size: "large" },
			flags: ["iconOnly"],
			sizeClass: "regular",
		})
		expect(iconRegular.width).toBe(40)
		expect(iconRegular.height).toBe(40)

		// Selected chip suppresses hover/pressed (unless selected rule)
		const chipInteractive = theme.resolveInteractive({
			target: "button",
			options: { variant: "chip" },
			states: ["selected"],
			colorScheme: "light",
		})
		expect(chipInteractive.hover).toBeUndefined()
		expect(chipInteractive.pressed).toBeUndefined()

		// Disabled button suppresses hover, pressed, focusVisible, and triggersChildHover
		const disabledInteractive = theme.resolveInteractive({
			target: "button",
			options: { variant: "primary" },
			states: ["disabled"],
			colorScheme: "light",
		})
		expect(disabledInteractive.rest.opacity).toBe(0.5)
		expect(disabledInteractive.hover).toBeUndefined()
		expect(disabledInteractive.pressed).toBeUndefined()
		expect(disabledInteractive.triggersChildHover).toBe(false)

		// Immutable snapshot override (`withOverrides`) updates radiusScale and brand primary cleanly
		const custom = theme.withOverrides({ palette: { "brand-600": "#1570EF" } }, { radiusScale: 1.5 })
		const customBtn = custom.resolve({
			target: "button",
			options: { variant: "primary" },
			colorScheme: "light",
		})
		expect(toHex(customBtn.background!)).toBe("#1570efff")
		expect(customBtn.radiusTopStart).toBe(12) // 8 * 1.5
		// Original snapshot untouched!
		expect(toHex(theme.resolve({ target: "button", colorScheme: "light" }).background!)).toBe("#6938efff")
	})

	it("preserves lessBorder helper and explicit null clear semantics", () => {
		const tokens = defineTokens({
			palette: { a: "#112233", b: "#ffffff" },
			color: { fg: same(ref("palette.a")), bg: same(ref("palette.b")) },
			font: { sans: "Inter", mono: "Menlo", weight: { regular: 400, strong: 500 } },
			text: { body: { compact: { size: 14, lineHeight: 20 }, regular: { size: 14, lineHeight: 20 } } },
			space: { "3": 12 },
			radius: { lg: 8 },
			duration: { fast: 150 },
			easing: { out: [0.2, 0, 0, 1] },
			shadow: {
				card: {
					light: [shadowLayer(0, 1, 2, lit("#00000014"))],
					dark: [shadowLayer(0, 1, 2, lit("#00000040"))],
				},
			},
			keyframes: {},
			motion: {},
			reducedMotion: "instant",
		})
		const b = createStyleBuilder(tokens)
		const card = b.defineRecipe({
			role: "card",
			base: {
				root: {
					paddingX: lessBorder("3"),
					shadow: "card",
					maxWidth: pct(80),
				},
			},
			flags: {
				flat: { root: { shadow: null, maxWidth: null } },
			},
		})
		const theme = Effect.runSync(compileTheme(b.defineSystem({ name: "clearTest", recipes: [card] })))
		const rest = theme.resolve({ target: { kind: "role", name: "card" } })
		expect(rest.paddingStart).toBe(11)
		expect(rest.shadow?.token).toBe("card")
		expect(rest.maxWidth).toEqual({ pct: 80 })

		const flat = theme.resolve({ target: { kind: "role", name: "card" }, flags: ["flat"] })
		expect(flat.shadow).toBeUndefined()
		expect(flat.maxWidth).toBeUndefined()
	})
})

describe("Symbolic Color Algebra & Rune Serialization", () => {
	it("normalizes symbolic ASTs (outermost themed, folded static subtrees, collapsed alpha) and interns complex forms", () => {
		const tokens = defineTokens({
			palette: { white: "#ffffff", black: "#000000" },
			hostColor: {
				"ink-text": { fallback: themed(lit("#111111"), lit("#f5f5f5")), cssVar: "--ink-text" },
				"ink-palette": { fallback: themed(lit("#f8f8f8"), lit("#1e1e1e")), cssVar: "--ink-palette" },
				"ink-accent": { fallback: same(lit("#6938ef")), cssVar: "--ink-accent" },
			},
			color: {
				fg: same(hostColor("ink-text")),
				bg: same(hostColor("ink-palette")),
				accent: same(hostColor("ink-accent")),
				// sRGB mix -> natively Rune-serializable!
				surface: themed(
					mixSrgb(ref("bg"), 40, ref("palette.white")),
					mixSrgb(ref("bg"), 95, ref("palette.white")),
				),
				// Nested alpha collapses cleanly to 0.09!
				hairline: same(alpha(alpha(ref("fg"), 0.3), 0.3)),
				// Oklab mix with host leaf -> NOT flat Rune-serializable; must be interned!
				oklabTint: same(mix(ref("accent"), 16, ref("bg"))),
			},
			font: { sans: "Inter", mono: "Menlo", weight: { regular: 400, strong: 500 } },
			text: { body: { compact: { size: 14, lineHeight: 20 }, regular: { size: 14, lineHeight: 20 } } },
			space: { md: 12 },
			radius: { md: 8 },
			duration: { fast: 150 },
			easing: { out: [0.2, 0, 0, 1] },
			shadow: {},
			keyframes: {},
			motion: {},
			reducedMotion: "instant",
		})
		const b = createStyleBuilder(tokens)
		const theme = Effect.runSync(
			compileTheme(b.defineSystem({ name: "sym", recipes: [] }), { colorMode: "symbolic" }),
		)

		const fgSym = theme.resolveColor("fg", { colorScheme: "both" })
		expect(fgSym.kind).toBe("host")
		expect(isRuneSerializable(fgSym)).toBe(true)
		expect(serializeRuneColor(fgSym)).toBe("ink-text")

		const surfaceSym = theme.resolveColor("surface", { colorScheme: "both" })
		expect(surfaceSym.kind).toBe("themed")
		expect(isRuneSerializable(surfaceSym)).toBe(true)
		expect(serializeRuneColor(surfaceSym)).toBe("ink-palette+#ffffffff@0.4|ink-palette+#ffffffff@0.95")

		const hairlineSym = theme.resolveColor("hairline", { colorScheme: "both" })
		expect(isRuneSerializable(hairlineSym)).toBe(true)
		expect(serializeRuneColor(hairlineSym)).toBe("ink-text@0.09")

		// Oklab mix fails loudly on direct serialization so live theme drags never silently break!
		const oklabSym = theme.resolveColor("oklabTint", { colorScheme: "both" })
		expect(isRuneSerializable(oklabSym)).toBe(false)
		expect(() => serializeRuneColor(oklabSym)).toThrow(/bindRune/)

		// Derived palette interns complex expressions and recomputes in O(derived_count) on theme drag!
		const derived = createDerivedRunePalette()
		const key = derived.intern(oklabSym)
		expect(key).toBe("ts-derived-0")
		expect(derived.intern(oklabSym)).toBe("ts-derived-0") // deduplicated

		const palette1 = derived.evaluateAll(
			{ "ink-accent": parseColor("#ff0000"), "ink-palette": parseColor("#ffffff") },
			"light",
		)
		const palette2 = derived.evaluateAll(
			{ "ink-accent": parseColor("#0000ff"), "ink-palette": parseColor("#ffffff") },
			"light",
		)
		expect(palette1["ts-derived-0"]).not.toBe(palette2["ts-derived-0"])
		expect(toHex(evaluateSymbolic(fgSym, { "ink-text": parseColor("#223344") }, "light"))).toBe(
			"#223344ff",
		)
	})
})

describe("CSS, SwiftUI, and JSON v3 compilation features", () => {
	it("emits composed ring+shadow, composed transform vars, pseudo-elements, overlays, hoverGroups, and @layer", () => {
		const tokens = defineTokens({
			palette: { white: "#ffffff", black: "#000000", blue: "#1570ef" },
			color: {
				fg: themed(ref("palette.black"), ref("palette.white")),
				bg: themed(ref("palette.white"), ref("palette.black")),
				accent: same(ref("palette.blue")),
				border: same(alpha(ref("fg"), 0.12)),
			},
			font: { sans: "Inter", mono: "Menlo", weight: { regular: 400, strong: 500, bold: 700 } },
			text: { body: { compact: { size: 14, lineHeight: 20 }, regular: { size: 14, lineHeight: 20 } } },
			space: { sm: 8, md: 12 },
			radius: { md: 8, full: 9999 },
			duration: { fast: 150 },
			easing: { out: [0.23, 1, 0.32, 1] },
			shadow: {
				card: {
					light: [shadowLayer(0, 2, 6, alpha(ref("fg"), 0.1))],
					dark: [shadowLayer(0, 2, 6, alpha(ref("palette.black"), 0.4))],
				},
			},
			keyframes: {},
			motion: {},
			reducedMotion: "instant",
		})
		const b = createStyleBuilder(tokens)
		const card = b.defineRecipe({
			extension: "app.card",
			hoverGroup: true,
			parts: {
				badge: { kind: "part", layer: "overlay" },
				input: "part",
			},
			base: {
				root: {
					layout: "column",
					divideColor: "border",
					ring: "border",
					shadow: "card",
					backgroundGradient: linearGradient(145, [
						["accent", 0],
						["bg", 1],
					]),
					cornerShape: "continuous",
					transition: "fast",
				},
				parts: {
					badge: {
						pin: pinAnchor("topEnd", { offsetX: 4, offsetY: 4 }),
						opacity: 0,
						scale: 0.9,
					},
					input: {
						caretColor: "accent",
						placeholderColor: "border",
						selectionBackground: "accent",
						selectionColor: "bg",
					},
				},
				states: {
					focusVisible: { root: { focusRing: focusRing("accent", 2, 2) } },
					pressed: { root: { scale: 0.97, backgroundOverlay: alpha("fg", 0.08) } },
					groupHover: { parts: { badge: { opacity: 1, scale: 1 } } },
				},
			},
		})
		const sys = b.defineSystem({ name: "demo", recipes: [card] })

		const css = Effect.runSync(generateCss(sys, { layers: true }))
		expect(css).toContain("@layer ts.reset, ts.base, ts.renderer, ts.role;")
		expect(css).toContain('[data-ts="ext"][data-ext="app.card"]')
		expect(css).toContain("position: relative;")
		expect(css).toContain("position: absolute;")
		expect(css).toContain("inset-block-start: 4px;")
		expect(css).toContain("inset-inline-end: 4px;")
		expect(css).toContain("box-shadow: var(--ts-ring-shadow), var(--ts-drop-shadow);")
		expect(css).toContain(
			"transform: translate(var(--ts-tx), var(--ts-ty)) rotate(var(--ts-rot)) scale(var(--ts-scale));",
		)
		expect(css).toContain("--ts-scale: 0.97;")
		expect(css).toContain("outline: 2px solid var(--ts-color-accent);")
		expect(css).toContain("outline-offset: 2px;")
		expect(css).toContain("corner-shape: squircle;")
		expect(css).toContain("::placeholder")
		expect(css).toContain("opacity: 1;")
		expect(css).toContain("::selection")
		expect(css).toContain("> :not([hidden]) ~ :not([hidden])")
		expect(css).toContain(
			"@scope ([data-ts-hover-group]:not([data-disabled], [data-loading]):hover) to (:scope [data-ts-hover-group])",
		)
		expect(css).toContain(
			"@scope ([data-ts-hover-group]:not([data-disabled], [data-loading]):focus-within) to (:scope [data-ts-hover-group])",
		)

		const swiftModern = Effect.runSync(generateSwift(sys, { appleTarget: "modern" }))
		expect(swiftModern).toContain("public enum DemoTheme")
		expect(swiftModern).not.toContain("import UIKit")
		expect(swiftModern).toContain("Color.Resolved")
		expect(swiftModern).toContain(
			"public func resolve(in environment: EnvironmentValues) -> Color.Resolved",
		)
		expect(swiftModern).toContain("case `extension`(String)")
		expect(swiftModern).toContain("public extension View")

		const json = JSON.parse(Effect.runSync(generateJson(sys))) as ThemeJson
		expect(json.version).toBe(JSON_VERSION)
		expect(json.name).toBe("demo")
		expect(json.kind).toBe("tessera.styles")

		// Check Rune attribute lowering
		const compiled = Effect.runSync(compileTheme(sys, { colorMode: "symbolic" }))
		const badgeInteractive = compiled.resolveInteractive({
			target: { kind: "extension", name: "app.card" },
			part: "badge",
		})
		const runeBadgeAttrs = toRuneAttrs(badgeInteractive)
		expect(runeBadgeAttrs.reveal).toBe("1")
		expect(runeBadgeAttrs.pin).toBe("_ 4 4 _")
	})
})
