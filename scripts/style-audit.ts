/** Cross-host regression checks for the original style API review. */
import { Effect } from "effect"
import { createDerivedRunePalette, toRuneAttrs } from "../src/style/rune.ts"
import assert from "node:assert/strict"
import { execFileSync } from "node:child_process"
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { ui, hazelBuilder as b, hazelSystem } from "../packages/tessera-ui/src/style/hazel/index.ts"
import { compileTheme, extendSystem, linkSheets, pct, px, type SymbolicColor } from "../src/style/index.ts"
import { isTagKey, tags, type TagSpec } from "../packages/tessera-ui/src/vocabulary/spec.ts"
import { generateCss, recipeRules } from "./css.ts"
import { generateJson } from "./json.ts"
import { generateSwift } from "./swift.ts"

const program = Effect.runSync(linkSheets(hazelSystem))
const sheets = [...program.graph.rootRecipes.values()].map(program.sheet)
const layers = sheets.flatMap((sheet) => sheet.layers)
const defaults = sheets.flatMap(({ target, defaults }) => {
	const tag: TagSpec | undefined = isTagKey(target.name) ? tags[target.name] : undefined
	return Object.entries(defaults).map(([name, value]) => {
		const prop = tag?.props[name]
		return {
			key: target.name + "." + name,
			value,
			matches: prop?.kind === "option" && prop.default === value,
		}
	})
})
const inventory = {
	recipes: sheets.length,
	parts: sheets.reduce((sum, sheet) => sum + Object.keys(sheet.parts).length, 0),
	layers: layers.length,
	fields: new Set(layers.flatMap((layer) => Object.keys(layer.declarations))).size,
	withMotion: sheets.filter((sheet) => sheet.bindings.length).length,
	optionDefaults: defaults.length,
	mismatches: defaults.filter((item) => !item.matches),
	bytes: {
		css: Buffer.byteLength(Effect.runSync(generateCss(program))),
		swift: Buffer.byteLength(Effect.runSync(generateSwift(program))),
		jsonV3: Buffer.byteLength(Effect.runSync(generateJson(hazelSystem))),
	},
}

const hazel = Effect.runSync(compileTheme(program, { colorMode: "symbolic" }))
const badge = hazel.resolve({ target: "badge", options: { style: "plain" }, flags: ["pill"] })
const stack = hazel.resolveInteractive({ target: "stack", flags: ["regularOnly"], sizeClass: "regular" })
const mark = { target: "choiceGroup", part: "mark" }
const cssRules = (target: string, match: RegExp, property: string) =>
	recipeRules(program.graph.rootRecipes.get("primitive:" + target)!, hazelSystem.tokens)
		.filter((rule) => match.test(rule.selector))
		.flatMap(({ selector, media, lines }) =>
			lines.filter((l) => l.startsWith(property + ":")).map((line) => ({ selector, media, line })),
		)

const probe = b.defineRecipe({
	extension: "probe",
	parts: { chip: "part" },
	base: {
		root: {
			maxWidth: pct(62),
			paddingX: "2",
			transition: "fast",
			host: { swift: { material: "regular" } },
		},
		parts: { chip: { opacity: 1 } },
		states: { hover: { root: { maxWidth: null } } },
		partStates: { chip: { focusVisible: { root: { opacity: 0.42 } } } },
	},
})
const fixed = b.role("fixed", { maxWidth: px(100) }, { hover: { maxWidth: null } })
const offset = b.role("offset", { paddingStart: "4" })
const dense = b.defineSurface({
	name: "dense",
	tokens: {
		space: { "2": 5 },
		duration: { fast: 75 },
		material: { floating: { kind: "glass", variant: "clear", fallback: "surface" } },
		text: {
			body: {
				font: "mono",
				weight: 600,
				uppercase: true,
				numeric: true,
				compact: { size: 13, lineHeight: 19 },
				regular: { size: 17, lineHeight: 24 },
			},
		},
	},
	recipes: [b.extendRecipe(offset, { base: { root: { paddingX: "2" } } })],
})
const roomy = ui.styles("button", "roomy", { root: { paddingX: "8" } })
const glass = ui.styles("menu", "floatingMenu", {
	parts: { panel: { material: "floating", padding: px(5), radius: px(12) } },
	rules: [{ when: { self: ["disabled"] }, parts: { panel: { material: null } } }],
})
const busy = ui.styles("button", "busy", {
	root: { opacity: 1 },
	rules: [{ when: { self: ["hover"] }, root: { opacity: 0.25 } }],
})
const typography = ui.styles(
	"text",
	"typography",
	{
		root: {
			text: "body",
			fontSize: 35,
			layout: "row",
			lineClamp: 2,
			whitespace: "pre-wrap",
			overflow: "scrollX",
		},
	},
	{ root: { fontSize: null, weight: null, lineClamp: null } },
)
const twin = b.defineRecipe({
	extension: "sheet",
	base: {},
	motion: { exit: [{ motion: "fadeIn", when: {} }] },
})
const system = extendSystem(hazelSystem, {
	name: "audit",
	configure: () => ({
		recipes: [probe, fixed, offset, busy, roomy, glass, typography, twin],
		surfaces: [dense],
	}),
})
const theme = Effect.runSync(compileTheme(system, { colorMode: "symbolic" }))
const query = { target: { kind: "extension", name: "probe" }, surface: dense.name } as const
const denseStyle = theme.resolveInteractive(query)
const busyButton = { target: "button", role: "busy" }
const edge = theme.resolve({ target: { kind: "role", name: "offset" }, surface: dense.name })
const derived = createDerivedRunePalette()
function mix(token: string): SymbolicColor {
	return {
		kind: "mix",
		space: "oklab",
		ratio: 0.5,
		a: { kind: "host", token },
		b: { kind: "host", token: "ink" },
	}
}
const fills = ["a", "b"].map((token) => {
	const style = { rest: { background: mix(token) }, triggersChildHover: false }
	return {
		token,
		implicit: observe(() => toRuneAttrs(style).fill),
		shared: toRuneAttrs(style, derived).fill,
	}
})

function observe(read: () => unknown) {
	try {
		return read()
	} catch (error) {
		return { error: String(error) }
	}
}
const duplicate = b.defineSystem({ name: "duplicate", recipes: [busy, b.role("busy", { opacity: 0.3 })] })
const single = Effect.runSync(linkSheets(system))

assert.deepEqual(inventory.mismatches, [])
assert.deepEqual([edge.paddingStart, edge.paddingEnd], [5, 5])
assert.equal(badge.paddingStart, 0)
assert.notEqual(stack.rest.hidden, true)
assert.throws(() => Effect.runSync(linkSheets(duplicate)), /Duplicate target/)
assert.notEqual(fills[0]?.shared, fills[1]?.shared)
assert.equal(derived.entries().length, 2)
console.log(
	JSON.stringify(
		{
			inventory,
			api: {
				missingTarget: observe(() => hazel.resolveChecked({ target: "buton" })),
				originalHandle: observe(() => single.sheet(busy).target),
				duplicateOpacity: observe(() => Effect.runSync(compileTheme(duplicate)).resolve(busyButton).opacity),
				bothSchemes: observe(() => Effect.runSync(compileTheme(program)).resolvePair("fg")),
			},
			badge: {
				start: badge.paddingStart,
				end: badge.paddingEnd,
				css: cssRules("badge", /data-pill|data-style="plain"/, "padding-inline"),
			},
			stack: {
				rest: stack.rest,
				rune: toRuneAttrs(stack),
				css: cssRules("stack", /data-regular-only/, "display"),
			},
			mark: {
				optionHovered: theme.resolve({ ...mark, partStates: { option: ["hover"] } }).background,
				interactive: theme.resolveInteractive(mark),
			},
			disabledButton: {
				direct: theme.resolve({ ...busyButton, states: ["disabled", "hover"] }).opacity,
				interactive: theme.resolveInteractive({ ...busyButton, states: ["disabled"] }).hover ?? null,
			},
			dense: {
				...denseStyle,
				focused: theme.resolve({
					...query,
					part: "chip",
					partStates: { chip: ["selected", "focusVisible"] },
				}),
				rune: toRuneAttrs(denseStyle),
				json: JSON.parse(Effect.runSync(generateJson(system))).surfaces.map((s: object) => Object.keys(s)),
			},
			fixedHovered:
				theme.resolve({ target: { kind: "role", name: "fixed" }, states: ["hover"] }).maxWidth ??
				null,
			roomyButton: theme.resolve({ target: "button", role: "roomy" }).paddingStart,
			patchedPadding: [edge.paddingStart, edge.paddingEnd],
			fills,
		},
		null,
		2,
	),
)

if (process.argv.includes("--apple")) {
	// All badge options, with and without pill. Compare a single longhand, not the whole style.
	const options = program.graph.rootRecipes.get("primitive:badge")!.options
	let cases: Record<string, string>[] = [{}]
	for (const [key, spec] of Object.entries(options)) {
		cases = cases.flatMap((c) => Object.keys(spec.values).map((value) => ({ ...c, [key]: value })))
	}
	const badges = cases.flatMap((options) =>
		[false, true].map((pill) => {
			const { paddingStart } = hazel.resolve({ target: "badge", options, flags: pill ? ["pill"] : [] })
			const attrs = Object.entries(options)
				.map(([k, v]) => `data-${k}="${v}"`)
				.join(" ")
			return `<span data-ts="badge" ${attrs} ${pill ? "data-pill" : ""} data-expected="${paddingStart}"></span>`
		}),
	)
	const folder = mkdtempSync(join(tmpdir(), "tessera-style-"))
	try {
		const main = join(folder, "main.swift")
		const binary = join(folder, "probe")
		const html = join(folder, "probe.html")
		const generated = join(folder, "Theme.swift")
		writeFileSync(main, readFileSync(new URL("./style-audit.swift", import.meta.url)))
		writeFileSync(
			generated,
			Effect.runSync(generateSwift(system, { namespace: "AuditTheme", appleTarget: "modern" })),
		)
		execFileSync("swiftc", ["-typecheck", generated], { stdio: "inherit" })
		writeFileSync(generated, Effect.runSync(generateSwift(system, { namespace: "AuditTheme" })))
		execFileSync("swiftc", [generated, main, "-o", binary], { stdio: "inherit" })
		for (const mode of ["default", "layers"]) {
			console.log("CSS", mode)
			const css = Effect.runSync(generateCss(system, { layers: mode === "layers" }))
			writeFileSync(
				html,
				`<!doctype html><meta charset="utf-8"><style>${css}</style>
				<div id="badge" data-ts="badge" data-style="plain" data-pill></div>
				<div id="stack" data-ts="stack" data-regular-only></div>
				<div id="role" data-ts="button" data-ts-role="roomy"></div>
    <div data-ts="menu" data-ts-role="floatingMenu"><div data-ts-part="panel" id="glass"></div></div>
    <div data-ts="menu" data-ts-role="floatingMenu" data-disabled><div data-ts-part="panel" id="cleared"></div></div>
    <div data-ts="menu"><div data-ts-part="panel" id="ordinary"></div></div>
    <div id="typography" data-ts="text" data-ts-role="typography" data-ts-surface="dense"></div>
    <div id="clears" data-ts="text" data-ts-role="typography"></div>
    <div id="dense" data-ts="ext" data-ext="probe" data-ts-surface="dense"></div>
				${badges.join("")}`,
			)
			execFileSync(binary, [html], { stdio: "inherit" })
		}
	} finally {
		rmSync(folder, { recursive: true, force: true })
	}
}
