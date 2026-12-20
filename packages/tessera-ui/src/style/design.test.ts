import { generateCss } from "@mapletechlabs/tessera/css"
import { generateJson, readJson } from "@mapletechlabs/tessera/json"
import { inspectHost } from "@mapletechlabs/tessera/style/diagnostics"
import { compileTheme, linkSheets, pct, px } from "@mapletechlabs/tessera/style/index"
import { bindRune, runePolicy } from "@mapletechlabs/tessera/style/rune"
import { generateSwift } from "@mapletechlabs/tessera/swift"
import { Effect, Exit } from "effect"
import { expect, it } from "vitest"
import { controls, hazelBuilder, hazelSystem, ui } from "./hazel/index.ts"

const run = <A, E>(effect: Effect.Effect<A, E>): A => Effect.runSync(effect)
const expectFail = <A, E>(effect: Effect.Effect<A, E>, pattern: RegExp) => {
	const exit = Effect.runSyncExit(effect)
	expect(Exit.isFailure(exit)).toBe(true)
	if (Exit.isFailure(exit)) expect(String(exit.cause)).toMatch(pattern)
}

const save = ui.styles(
	controls.button,
	"settings.save",
	{
		root: { paddingStart: "4", maxWidth: pct(62) },
		parts: { icon: { opacity: 0.6 } },
		rules: [
			{
				when: {
					options: { variant: "primary" },
					flags: ["iconOnly"],
					self: ["hover"],
					without: ["selected"],
					sizeClass: "regular",
				},
				parts: { icon: { opacity: 1 } },
			},
		],
	},
	{ root: { paddingX: "2" }, rules: [{ when: { self: ["focusVisible"] }, root: { maxWidth: null } }] },
)
const choice = ui.styles("choiceGroup", "settings.choice", {
	parts: { mark: { opacity: 0.3 } },
	rules: [
		{ when: { part: "option", all: ["hover"], none: ["selected"] }, parts: { mark: { opacity: 0.75 } } },
		{ when: { part: "box", all: ["hover"] }, parts: { mark: { scale: 0.8 } } },
		{
			when: { self: ["focusWithin"], part: "option", all: ["hover", "selected"] },
			parts: { mark: { opacity: 1 } },
		},
	],
})
const pack = ui.pack({
	styles: [save, choice],
	surfaces: [
		ui.surface(
			"dense",
			{ space: { "2": 5 }, duration: { fast: 75 } },
			{
				recipes: [hazelBuilder.extendRecipe(save, { base: { root: { paddingBottom: "2" } } })],
			},
		),
		ui.surface("inset", { space: { "2": 3 } }, { extends: "dense" }),
	],
})
const program = run(linkSheets(pack))
const button = ui.query("button", { styles: save, options: { variant: "primary" }, flags: ["iconOnly"] })
const mark = ui.query("choiceGroup", { part: "mark", styles: choice })

it("applies local fragments in order and explains successful and rejected predicates", () => {
	const theme = run(compileTheme(program))
	expect(theme.resolveChecked(button)).toMatchObject({
		paddingStart: 8,
		paddingEnd: 8,
		maxWidth: { pct: 62 },
	})
	const focused = theme.inspect({ ...button, states: ["focusVisible"] })
	expect(focused.writes.maxWidth).toBeNull()
	expect(focused.style.maxWidth).toBeUndefined()
	expect(focused.matches.at(-1)).toMatchObject({ target: "role:settings.save", matches: true })
	const icon = { ...button, part: "icon" }
	expect(theme.resolve({ ...icon, states: ["hover"] }).opacity).toBe(1)
	for (const state of ["selected", "disabled", "loading"] as const) {
		const q = { ...icon, states: ["hover", state] as const }
		expect(theme.inspect(q).matches.at(-1)?.matches).toBe(false)
		expect(theme.resolve(q).opacity).toBe(0.6)
		expect(theme.resolveInteractive({ ...icon, states: [state] }).hover?.set.opacity).toBeUndefined()
	}
	expect(theme.resolve({ ...icon, flags: [], states: ["hover"] }).opacity).toBe(0.6)
	expect(theme.resolve({ ...icon, sizeClass: "compact", states: ["hover"] }).opacity).toBe(0.6)
})

it("resolves simultaneous states on the actual ancestor path and keeps independent hover patches", () => {
	const theme = run(compileTheme(program, { colorMode: "symbolic" }))
	const runRune = bindRune(theme)
	expect(theme.resolveInteractive(mark).ownerHovers).toMatchObject({
		option: { set: { opacity: 0.75 } },
		box: { set: { scale: 0.8 } },
	})
	expect(theme.resolve({ ...mark, partStates: { option: ["hover", "disabled"] } }).opacity).toBe(0.3)
	expect(runRune.current({ ...mark, partStates: { option: ["hover", "selected"] } }).opacity).toBe("0.3")
	expect(
		runRune.current({
			...mark,
			states: ["focusWithin"],
			partStates: { option: ["hover", "selected"], box: ["hover"] },
		}),
	).toMatchObject({ opacity: "1", scale: "0.8" })
	const bad = ui.styles("choiceGroup", "sibling", {
		rules: [{ when: { part: "option", all: ["hover"] }, parts: { label: { opacity: 1 } } }],
	})
	expectFail(linkSheets(ui.pack({ styles: [bad] })), /outside option/)
})

it("round-trips effective layers, inherited metrics, clears and motion through the compiled format", () => {
	const text = run(generateJson(program))
	const decoded = run(readJson(text))
	expect(JSON.parse(run(generateJson(decoded)))).toEqual(JSON.parse(text))
	expect(run(generateCss(decoded))).toEqual(run(generateCss(program)))
	expect(run(generateSwift(decoded))).toEqual(run(generateSwift(program)))
	for (const p of [decoded, program]) {
		expect(run(compileTheme(p)).resolveChecked({ ...button, surface: "inset" })).toMatchObject({
			paddingBottom: 3,
			paddingStart: 3,
			paddingEnd: 3,
		})
		expect(
			p.motion("sheet", "exit", { surface: "inset", part: "panel", options: { placement: "top" } }),
		).toMatchObject({ name: "dropOut", milliseconds: 75 })
		expect(
			p.motion("sheet", "exit", { sizeClass: "compact", part: "panel", options: { placement: "top" } })
				?.name,
		).toBe("slideDownOut")
		expect(p.motion("sheet", "exit", { part: "panel", backdrop: true })?.name).toBe("scrimOut")
	}
	expectFail(readJson('{"version":2}'), /Invalid Tessera/)
})

it("checks names at each dynamic boundary", () => {
	const theme = run(compileTheme(program))
	expect(() => theme.resolveChecked({ target: "unknown" })).toThrow(/Unknown target/)
	expect(() => theme.resolveChecked({ ...button, options: { size: "bogus" } })).toThrow(/Unknown option/)
	expect(() => theme.resolveChecked({ ...button, part: "bogus" })).toThrow(/Unknown part/)
	expect(() => theme.resolveChecked({ ...button, flags: ["bogus"] })).toThrow(/Unknown flag/)
	expect(() => theme.resolveChecked({ ...button, surface: "bogus" })).toThrow(/Unknown surface/)
	expect(() => theme.resolveChecked({ ...button, target: "text" })).toThrow(/cannot style/)
	expectFail(linkSheets(ui.pack({ styles: [save, save] })), /Duplicate target/)
	expectFail(
		generateSwift(ui.pack({ surfaces: [ui.surface("a-b", {}), ui.surface("aB", {})] })),
		/collision/,
	)
})

it("validates dormant references and cycles on each effective surface and accumulates issues", () => {
	const invalid = ui.surface("cycle", { color: { fg: { ref: "surface" }, surface: { ref: "fg" } } })
	expectFail(linkSheets(ui.pack({ surfaces: [invalid] })), /cycle.*circular color/)
	const data = JSON.parse(run(generateJson(program)))
	const role = data.recipes.find((r: { control?: string }) => r.control === "button")
	const writes = role.layers.at(-1).declarations
	writes.material = "missing"
	expectFail(readJson(JSON.stringify(data)), /settings.save.*unknown material token missing/)
	writes.material = "floating"
	data.tokens.material.floating.fallback = "missing"
	expectFail(readJson(JSON.stringify(data)), /floating.*unknown color token missing/)
	data.tokens.material.floating.fallback = "overlay"
	writes.paddingStart = { kind: "step", step: "missing" }
	expectFail(readJson(JSON.stringify(data)), /settings.save.*unknown space token missing/)
})

it("builds a complete replacement with a shared variant scale", () => {
	const size = ui.variants(
		"button",
		"size",
		{ large: 48, regular: 40, small: 32, xsmall: 24, toolbar: 28 },
		(height) => ({ root: { height: px(height) } }),
	)
	const replacement = ui.recipe("button", { root: { layout: "row" }, variants: { size } })
	const theme = run(compileTheme(ui.pack({ recipes: [replacement] })))
	expect(theme.resolve(ui.query("button", { options: { size: "small" } }))).toEqual({
		layout: "row",
		height: 32,
	})
	expect(program.sheet(save)).toBe(program.lookup(save.target))
	expect(hazelSystem.recipes).not.toContain(save)
})

it("reports write-level host fallbacks and rejects unsupported fields with UnsupportedHostWritesError", () => {
	const role = ui.styles("button", "floating", {
		root: { material: "elevated", maxWidth: pct(50) },
		rules: [
			{ when: { self: ["hover"] }, root: { maxWidth: null } },
			{ when: { self: ["hover", "pressed"] }, root: { opacity: 0.5 } },
			{ when: { self: ["focus"] }, root: { translateX: px(4) } },
		],
	})
	const source = ui.pack({ styles: [role] })
	const opts = { target: role.target }
	const report = run(inspectHost(source, runePolicy(), opts))
	expect(report.find((w) => w.field === "material")?.support).toBe("fallback")
	expect(report.find((w) => w.field === "maxWidth" && w.operation === "set")?.support).toBe("lowered")
	expect(report.find((w) => w.operation === "clear")?.support).toBe("fallback")
	expect(report.find((w) => w.field === "opacity")?.reason).toMatch(/current/)
	expectFail(inspectHost(source, runePolicy(), { ...opts, strict: true }), /floating.*translateX/)
})

it("guards JavaScript Rune callers and keeps symbolic palette evaluation valid", () => {
	expect(() => Reflect.apply(bindRune, undefined, [run(compileTheme(hazelSystem))])).toThrow(/symbolic/)
	const rune = bindRune(run(compileTheme(hazelSystem, { colorMode: "symbolic" })))
	expect(rune.current(ui.query("menu", { part: "panel" })).fill).toBeTruthy()
	expect(rune.palette.evaluateAll({}, "light")).toEqual({})
})

it("encodes simultaneous paints and retains focus feedback in complete snapshots", () => {
	const role = ui.styles("button", "feedback", {
		rules: [
			{
				when: { self: ["hover"] },
				root: { background: "primary", backgroundOverlay: "wash", opacity: 0.25 },
			},
			{ when: { self: ["pressed"] }, root: { background: "primary", backgroundOverlay: "wash" } },
			{ when: { self: ["focusVisible"] }, root: { focusRing: { color: "fg" } } },
		],
	})
	const source = ui.pack({ styles: [role] })
	const rune = bindRune(run(compileTheme(source, { colorMode: "symbolic" })))
	const q = source.query("button", { styles: role, options: { variant: "ghost" } })
	const shortcuts = rune.attributes(q)
	const active = rune.current({ ...q, states: ["hover", "focusVisible"] })
	expect(active.fill).toBeTruthy()
	expect(active.overlay).toBeTruthy()
	expect(active.focusRing).toBeTruthy()
	expect(active.opacity).toBe("0.25")
	expect(shortcuts).toMatchObject({
		hover: active.overlay,
		hoverFill: active.fill,
		press: active.overlay,
		pressFill: active.fill,
		focusRing: active.focusRing,
	})
	const isolated = run(inspectHost(source, runePolicy(), { target: role.target, strict: true }))
	expect(isolated.every((w) => w.scope === "role-only")).toBe(true)
	const combined = run(inspectHost(source, runePolicy(), { target: "button", role: "feedback" }))
	expect(combined.some((w) => w.target.kind === "primitive")).toBe(true)
	expect(
		combined.some(
			(w) =>
				w.target.kind === "role" &&
				w.field === "background" &&
				w.support === "fallback" &&
				w.scope === "combined",
		),
	).toBe(true)
	expectFail(inspectHost(source, runePolicy(), { target: "menu", role: "feedback" }), /cannot style/)
})

it("checks pack membership by identity and preserves the installed control contract", () => {
	const source = ui.pack({ styles: [save] })
	const other = ui.styles("button", "settings.save", {})
	expect(() => source.query("button", { styles: other })).toThrow(/not installed/)
	expect(() => Reflect.apply(source.query, undefined, ["button", { surface: "missing" }])).toThrow(
		/Unknown surface/,
	)
	const replacement = ui.recipe("button", {})
	expect(() => ui.pack({ recipes: [{ ...replacement, parts: {} }] })).toThrow(/Incompatible control/)
	const invalid = ui.surface(
		"broken",
		{},
		{ recipes: [hazelBuilder.replaceRecipe(replacement, { base: {} })] },
	)
	expect(() => ui.pack({ surfaces: [invalid] })).toThrow(/Incompatible control/)
	expect(
		run(compileTheme(source)).resolveChecked(source.query("button", { styles: save, part: "icon" })),
	).toMatchObject({ opacity: 0.6 })
})

it("rejects structural group predicates CSS cannot faithfully emit", () => {
	const unsupported = [
		ui.styles("button", "owned", {
			rules: [{ when: { part: "icon", all: ["groupHover"] }, parts: { icon: { opacity: 0.17 } } }],
		}),
		ui.styles("button", "negative", {
			rules: [{ when: { without: ["groupHover"] }, root: { opacity: 0.17 } }],
		}),
		ui.styles("button", "negatedOwner", {
			rules: [{ when: { part: "icon", none: ["groupHover"] }, parts: { icon: { opacity: 0.17 } } }],
		}),
	]
	for (const role of unsupported) {
		const source = ui.pack({ styles: [role] })
		for (const layers of [true, false]) expectFail(generateCss(source, { layers }), /groupHover/)
	}
	const role = ui.styles("button", "outside", {
		rules: [{ when: { part: "icon", none: ["hover"] }, parts: { icon: { opacity: 0.17 } } }],
	})
	const source = ui.pack({ styles: [role] })
	const q = source.query("button", { styles: role, part: "icon" })
	expect(run(compileTheme(source)).resolveInteractive(q).triggersChildHover).toBe(true)
})

it("rejects blank surface names and separates root and scoped cache entries in both orders", () => {
	for (const name of ["", "  "])
		expectFail(compileTheme(ui.pack({ surfaces: [ui.surface(name, {})] })), /surface name/i)
	const style = ui.styles("button", "cache", { root: { paddingX: "2" } })
	const source = ui.pack({ styles: [style], surfaces: [ui.surface("spacious", { space: { "2": 51 } })] })
	for (const first of [true, false]) {
		const theme = run(compileTheme(source))
		for (const scoped of [first, !first]) {
			const query = source.query("button", { styles: style, ...(scoped && { surface: "spacious" }) })
			expect(theme.resolveChecked(query).paddingStart).toBe(scoped ? 51 : 8)
			expect(theme.resolveInteractive(query).rest.paddingStart).toBe(scoped ? 51 : 8)
		}
	}
})

it("validates dynamic scheme choices and compiler settings", () => {
	const theme = run(compileTheme(hazelSystem, { maxCacheEntries: 0 }))
	const q = ui.query("button")
	expect(theme.resolve(q)).not.toBe(theme.resolve(q))
	expect(() => Reflect.apply(theme.resolveChecked, undefined, [{ ...q, colorScheme: "both" }])).toThrow(
		/color scheme/,
	)
	expectFail(compileTheme(hazelSystem, { radiusScale: NaN }), /radius scale/)
	expectFail(compileTheme(hazelSystem, { maxCacheEntries: 0.5 }), /capacity/)
	expectFail(generateSwift(program, { defaultPalette: { radiusScale: Infinity, colors: {} } }), /radius scale/)
})

it("rejects invalid numbers before lowering or serialization", () => {
	for (const root of [
		{ opacity: NaN },
		{ fontSize: Infinity },
		{ weight: 400.5 },
		{ lineClamp: 1.5 },
		{ lineClamp: 0 },
		{ columns: 2.5 },
	]) {
		expectFail(
			generateJson(ui.pack({ styles: [ui.styles("button", "invalid", { root })] })),
			/finite|integer|column/,
		)
	}
	expectFail(linkSheets(ui.pack({ surfaces: [ui.surface("bad", { space: { "2": NaN } })] })), /finite/)
})

it("validates the complete compiled format before reconstructing indexes", () => {
	const text = run(generateJson(program))
	const data = JSON.parse(text)
	const role = data.recipes.find((r: { control?: string }) => r.control === "button")
	const layer = role.layers[0]
	for (const patch of [
		{ opacity: "wrong" },
		{ opacity: null },
		{ bogus: true },
		{ background: { alpha: [{ ref: "fg" }, "0.2"] } },
		{ weight: 400.5 },
		{ host: { rune: { bad: [] } } },
		{ paddingTop: { kind: "px", px: "0" } },
	]) {
		const original = layer.declarations
		layer.declarations = patch
		expectFail(readJson(JSON.stringify(data)), /Invalid Tessera/)
		layer.declarations = original
	}
	data.tokens.material.floating.variant = "invalid"
	expectFail(readJson(JSON.stringify(data)), /Invalid Tessera/)
	const decoded = run(readJson(text))
	expect(decoded).not.toHaveProperty("system")
	expect(run(compileTheme(decoded)).program).toBe(decoded)
	expect(run(generateSwift(decoded))).toEqual(run(generateSwift(program)))
	expect(run(generateCss(decoded))).toEqual(run(generateCss(program)))
})
