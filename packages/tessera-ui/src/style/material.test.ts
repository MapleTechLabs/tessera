import { bindRune } from "@mapletechlabs/tessera/style/rune"
import { Effect } from "effect"
import { expect, it } from "vitest"
import { generateCss } from "@mapletechlabs/tessera/css"
import { generateJson, readJson } from "@mapletechlabs/tessera/json"
import { generateSwift } from "@mapletechlabs/tessera/swift"
import { controls, hazelBuilder, ui } from "./hazel/index.ts"
import { compileTheme, px } from "@mapletechlabs/tessera/style/index"

const menu = ui.styles(controls.menu, "workspace.menu", {
	parts: { panel: { material: "floating", radius: px(12), padding: px(5) } },
	rules: [
		{ when: { self: ["pressed"] }, parts: { panel: { material: null } } },
		{ when: { self: ["hover"] }, parts: { item: { backgroundOverlay: "wash" } } },
		{ when: { self: ["pressed"] }, parts: { item: { backgroundOverlay: "secondary" } } },
	],
})
const find = ui.styles(controls.frame, "workspace.find", {
	root: { material: "elevated", radius: "full" },
})
const system = ui.pack({
	styles: [menu, find],
	surfaces: [
		ui.surface("frost", {
			material: { floating: { kind: "glass", variant: "clear", fallback: "surface" } },
		}),
		ui.surface("custom", { color: { surface: { literal: "#abcdef" } } }, { extends: "frost" }),
	],
})
const panel = ui.query("menu", { styles: menu, part: "panel" })

it("applies one material paint and reveals the prior fill on clear, including after decoding", () => {
	const decoded = Effect.runSync(generateJson(system).pipe(Effect.flatMap(readJson)))
	for (const source of [system, decoded]) {
		const theme = Effect.runSync(compileTheme(source))
		const style = theme.resolve({ ...panel, colorScheme: "dark" })
		expect(style.material).toEqual({
			token: "floating",
			kind: "glass",
			variant: "regular",
			fallback: theme.resolveColor("overlay", { colorScheme: "dark" }),
		})
		expect(style.background).toBeUndefined()
		expect(style).toMatchObject({ paddingTop: 5, radiusTopStart: 12 })
		const pressed = theme.resolve({ ...panel, states: ["pressed"] })
		expect(pressed.material).toBeUndefined()
		expect(pressed.background).toEqual(theme.resolveColor("overlay"))
		expect(theme.resolveInteractive(panel).pressed?.cleared).toContain("material")
		const customized = theme.resolve({ ...panel, surface: "custom" })
		expect(customized.material).toEqual({
			token: "floating",
			kind: "glass",
			variant: "clear",
			fallback: theme.resolveColor({ literal: "#abcdef" }),
		})
		expect(theme.resolve(ui.query("frame", { styles: find }))).toMatchObject({
			radiusTopStart: 9999,
			material: { token: "elevated" },
		})
	}
})

it("binds a single native surface or one themed fill and keeps child overlays independent", () => {
	const theme = Effect.runSync(compileTheme(system, { colorMode: "symbolic" }))
	const native = bindRune(theme, undefined, { glass: true })
	const fallback = bindRune(theme).attributes(panel)
	const reduced = bindRune(theme, undefined, { glass: true, reduceTransparency: true }).attributes(panel)
	expect(fallback.fill).toBe("#ffffffff|#1e1e1eff")
	expect(reduced).toEqual(fallback)
	expect(fallback.material).toBeUndefined()
	expect(native.attributes(panel)).toMatchObject({
		material: "glass",
		materialToken: "floating",
		materialVariant: "regular",
		materialFallback: fallback.fill,
		radius: "12",
	})
	expect(native.attributes(panel).fill).toBeUndefined()
	expect(native.current({ ...panel, states: ["pressed"] }).fill).toBe(fallback.fill)
	const item = native.attributes({ ...panel, part: "item" })
	expect(item.material).toBeUndefined()
	expect(item.hover).toBeDefined()
	expect(item.press).toBeDefined()
})

it("keeps the web fallback opaque unless backdrop filters and transparency are available", () => {
	const css = Effect.runSync(generateCss(system))
	expect(css).toContain("--ts-material-color-floating: var(--ts-color-overlay)")
	expect(css).toContain("--ts-material-color-floating: var(--ts-color-surface)")
	expect(css).toContain("--ts-material-tint-floating: 28%")
	expect(css).toContain("--ts-material-fill: var(--ts-material-color-floating)")
	expect(css).toContain("backdrop-filter: var(--ts-glass-filter, none)")
	expect(css).toContain("@supports ((backdrop-filter:")
	expect(css).toContain("(prefers-reduced-transparency: no-preference)")
	expect(css).toContain("var(--ts-material-fill, var(--ts-bg-solid, transparent))")
	expect(css).toContain("backdrop-filter: none;")
	expect(
		Effect.runSync(generateJson(system).pipe(Effect.flatMap(readJson), Effect.flatMap((p) => generateCss(p)))),
	).toEqual(css)
})

it("preserves the token and clear operation in generated Swift", () => {
	const swift = Effect.runSync(generateSwift(system))
	expect(swift).toContain('MaterialSpec(token: "floating", variant: .regular')
	expect(swift).toContain('MaterialSpec(token: "floating", variant: .clear')
	expect(swift).toContain(".material(nil)")
})

it("keeps distinct compiled surface writes when decoded recipes share an empty author body", () => {
	const b = hazelBuilder
	const panel = b.role("panel", { background: "bg" })
	const surfaces = (["floating", "elevated"] as const).map((material) =>
		b.defineSurface({
			name: material,
			recipes: [b.replaceRecipe(panel, { base: { root: { material } } })],
		}),
	)
	const pack = b.defineSystem({ name: "overrides", recipes: [panel], surfaces })
	const decoded = Effect.runSync(
		generateJson(pack).pipe(Effect.flatMap(readJson), Effect.flatMap((p) => generateCss(p))),
	)
	expect(decoded).toContain("--ts-material-fill: var(--ts-material-color-floating)")
	expect(decoded).toContain("--ts-material-fill: var(--ts-material-color-elevated)")
	expect(decoded).toEqual(Effect.runSync(generateCss(pack)))
})
