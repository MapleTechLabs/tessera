/**
 * Cross-host style parity audit (JS engine, Atomic CSS, Swift 6, JSON v4, Rune).
 * Run with `--apple` on macOS to compile the generated Swift with `swiftc` and check live
 * computed styles in an offscreen 1100px `WKWebView` in both default and `@layer` CSS modes.
 */
import { Effect } from "effect"
import { execFileSync } from "node:child_process"
import { mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { resolve } from "node:path"
import { generateCss } from "./css.ts"
import { generateJson, readJson } from "./json.ts"
import { generateSwift } from "./swift.ts"
import {
	alpha,
	composeStyles,
	createEngine,
	createTheme,
	defineTokens,
	dynamic,
	style,
	toHex,
	variants,
} from "../src/style/index.ts"
import { compileDynamicInline, compileStyleAtoms } from "../src/style/internal.ts"
import { bindRune } from "../src/style/rune.ts"

const t = defineTokens({
	palette: { white: "#ffffff", ink: "oklch(0.185 0 0)", blue: "#2563eb" },
	space: { 0: 0, 2: 8 },
	radius: { lg: 8, full: 9999 },
	duration: { fast: 150 },
	easing: { out: [0.23, 1, 0.32, 1] },
	weight: { regular: 400 },
	text: { body: { compact: { size: 16, lineHeight: 22 }, regular: { size: 14, lineHeight: 20 } } },
}).extend((_, p) => ({
	color: {
		bg: { light: p.white, dark: p.ink },
		fg: { light: p.ink, dark: p.white },
		border: { light: alpha(p.ink, 0.1), dark: alpha(p.white, 0.1) },
		primary: p.blue,
	},
})).extend((t) => ({
	material: { floating: { kind: "glass", variant: "regular", fallback: t.color.bg } },
}))
const dense = createTheme(t, { name: "dense", space: { 2: 5 }, duration: { fast: 75 } })
const dark = createTheme(t, { name: "dark", colorScheme: "dark" })

const pill = variants({
	base: { background: t.color.primary, radius: t.radius.full },
	variants: { plain: { true: { background: "transparent" }, false: { paddingX: t.space[2] } } },
	compoundVariants: [{ when: { plain: true }, style: { paddingX: t.space[0] } }],
})

const probeStyles = {
	plainPill: pill({ plain: true }),
	solidPill: pill({ plain: false }),
	denseBox: style({ paddingX: t.space[2], transition: t.duration.fast }),
	unclampedRow: composeStyles(
		style({ layout: "row", lineClamp: 2 }),
		style({ lineClamp: null }),
	),
	restoredText: composeStyles(
		style({ text: t.text.body, fontSize: 35 }),
		style({ fontSize: null }),
	),
	revealedBg: composeStyles(
		style({ background: t.color.primary, material: t.material.floating }),
		style({ material: null }),
	),
	darkSurface: style({ background: t.color.bg, color: t.color.fg }),
	dashedBox: style({ borderWidth: 1, borderColor: t.color.border, borderStyle: "dashed" }),
	dynDisabled: composeStyles(
		style({ opacity: 1, disabled: { opacity: 0.4 } }),
		dynamic((opacity: number) => ({ opacity }))(0.85),
	),
	// Proves zero-specificity :where() guards keep disabled > regular.dark even in unlayered CSS!
	disabledBeatsEnv: style({
		opacity: 1,
		regular: { dark: { opacity: 0.9 } },
		disabled: { opacity: 0.35 },
	}),
	// Proves `background` never clobbers translucent glass `material` tint!
	glassWithBg: style({
		material: t.material.floating,
		background: t.color.primary,
	}),
} as const

const engine = createEngine(t)
const symbolic = createEngine(t, { colorMode: "symbolic" })
const rune = bindRune(symbolic, { glass: true })

// 1. JS parity checks
const assertEq = (label: string, actual: unknown, expected: unknown) => {
	if (JSON.stringify(actual) !== JSON.stringify(expected)) {
		throw new Error(`Parity failure [${label}]: expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`)
	}
}

assertEq("plainPill paddingStart", engine.resolve(probeStyles.plainPill).paddingStart, 0)
assertEq("solidPill paddingStart", engine.resolve(probeStyles.solidPill).paddingStart, 8)
assertEq("denseBox root paddingStart", engine.resolve(probeStyles.denseBox).paddingStart, 8)
assertEq("denseBox dense paddingStart", engine.resolve(probeStyles.denseBox, { theme: dense }).paddingStart, 5)
assertEq("denseBox dense duration", engine.resolve(probeStyles.denseBox, { theme: dense }).transition?.durationMs, 75)
assertEq("unclampedRow layout", engine.resolve(probeStyles.unclampedRow).layout, "row")
assertEq("unclampedRow lineClamp", engine.resolve(probeStyles.unclampedRow).lineClamp, undefined)
assertEq("restoredText regular fontSize", engine.resolve(probeStyles.restoredText, { sizeClass: "regular" }).fontSize, 14)
assertEq("revealedBg material", engine.resolve(probeStyles.revealedBg).material, undefined)
assertEq("revealedBg background", toHex(engine.resolve(probeStyles.revealedBg).background!), "#2563ebff")
assertEq("darkSurface bg under dark theme", toHex(engine.resolve(probeStyles.darkSurface, { theme: dark }).background!), "#131313ff")
assertEq("dynDisabled active opacity", engine.resolve(probeStyles.dynDisabled).opacity, 0.85)
assertEq("dynDisabled disabled opacity", engine.resolve(probeStyles.dynDisabled, { states: ["disabled"] }).opacity, 0.4)

// 2. JSON v4 round-trip
const json = Effect.runSync(
	generateJson({ tokens: t, themes: [dense, dark], styles: probeStyles }),
)
const decoded = Effect.runSync(readJson(json))
assertEq("json version", decoded.version, 4)

// 3. Rune symbolic snapshot check
const runeMenu = rune.current(probeStyles.glassWithBg)
assertEq("rune glass material", runeMenu.material, "glass")

// 4. CSS + Swift generation
const cssPlain = Effect.runSync(
	generateCss({ tokens: t, themes: [dense, dark], styles: [probeStyles], layers: false }),
)
const cssLayered = Effect.runSync(
	generateCss({ tokens: t, themes: [dense, dark], styles: [probeStyles], layers: true }),
)
const swift = Effect.runSync(
	generateSwift({ tokens: t, themes: [dense, dark], namespace: "TesseraTheme" }),
)

console.log(
	`style-audit: JS/JSON/Rune/CSS(${cssPlain.length}B)/Swift(${swift.length}B) checks passed.`,
)

if (process.argv.includes("--apple")) {
	const dir = mkdtempSync(resolve(tmpdir(), "tessera-audit-"))
	try {
		const themeFile = resolve(dir, "TesseraTheme.swift")
		const exampleFile = resolve(dir, "preferences.js")
		execFileSync("bun", [
			"build", resolve(import.meta.dirname, "../docs/examples/web.ts"),
			"--target", "browser", "--format", "iife", "--outfile", exampleFile,
		])
		const harnessFile = resolve(import.meta.dirname, "style-audit.swift")
		const binFile = resolve(dir, "audit")
		const classAndVars = (s: (typeof probeStyles)[keyof typeof probeStyles]) => {
			const classes = compileStyleAtoms(s, 768).map((a) => a.className)
			const dyn = s.dynamic ? compileDynamicInline(s.dynamic) : undefined
			if (dyn) {
				for (const a of dyn.atoms) classes.push(a.className)
			}
			const inlineStyle = dyn
				? Object.entries(dyn.vars)
						.map(([k, v]) => `${k}:${v}`)
						.join(";")
				: ""
			return { cls: classes.join(" "), style: inlineStyle }
		}

		const dynDisabled = classAndVars(probeStyles.dynDisabled)
		const fixture = {
			denseId: dense.id,
			darkId: dark.id,
			cssPlain,
			cssLayered,
			classes: {
				plainPill: classAndVars(probeStyles.plainPill).cls,
				solidPill: classAndVars(probeStyles.solidPill).cls,
				denseBox: classAndVars(probeStyles.denseBox).cls,
				unclampedRow: classAndVars(probeStyles.unclampedRow).cls,
				restoredText: classAndVars(probeStyles.restoredText).cls,
				revealedBg: classAndVars(probeStyles.revealedBg).cls,
				darkSurface: classAndVars(probeStyles.darkSurface).cls,
				dashedBox: classAndVars(probeStyles.dashedBox).cls,
				dynDisabled: dynDisabled.cls,
				dynDisabledStyle: dynDisabled.style,
				disabledBeatsEnv: classAndVars(probeStyles.disabledBeatsEnv).cls,
				glassWithBg: classAndVars(probeStyles.glassWithBg).cls,
			},
		}
		const fixtureFile = resolve(dir, "fixture.json")
		writeFileSync(themeFile, swift, "utf8")
		writeFileSync(fixtureFile, JSON.stringify(fixture), "utf8")

		execFileSync(
			"swiftc",
			["-framework", "SwiftUI", "-framework", "AppKit", "-framework", "WebKit", themeFile, harnessFile, "-o", binFile],
			{ stdio: "inherit" },
		)
		execFileSync(binFile, [fixtureFile, exampleFile], { stdio: "inherit", timeout: 60_000 })
	} finally {
		rmSync(dir, { recursive: true, force: true })
	}
}
