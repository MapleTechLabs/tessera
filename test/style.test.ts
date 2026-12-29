// @vitest-environment happy-dom
import { Renderer, UiSchema } from "effect/ui"
import { screen } from "@mapletechlabs/tessera"
import { NativeHost, NativeTestHarness } from "@mapletechlabs/tessera/native/host"
import { WebHost } from "@mapletechlabs/tessera/web/host"
import {
	alpha,
	composeStyles,
	StyleEngine,
	createStyles,
	Theme,
	Tokens,
	dynamic,
	mix,
	neg,
	offset,
	spring,
	style,
	toHex,
	validateTokensResult,
	variants,
} from "@mapletechlabs/tessera/style"
import { getDocumentStyleSheet, WEB_BUCKET_COUNT } from "@mapletechlabs/tessera/style/web"
import { Effect, Result, Schema } from "effect"
import { describe, expect, it } from "vitest"

const t = Tokens.make({
	palette: { white: "#ffffff", black: "#000000", purple: "#6938ef" },
	space: { 0: 0, 1: 4, 2: 8, 4: 16 },
	radius: { sm: 4, lg: 12, full: 9999 },
	duration: { fast: 150 },
	easing: { out: [0.23, 1, 0.32, 1] },
	weight: { regular: 400, semibold: 600 },
	text: {
		body: {
			compact: { size: 16, lineHeight: 24 },
			regular: { size: 14, lineHeight: 20 },
			weight: 400,
		},
	},
})
	.extend((t, p) => ({
		color: {
			bg: { light: p.white, dark: "#18181b" },
			fg: { light: "#18181b", dark: "#fafafa" },
			primary: p.purple,
		},
	}))
	.extend((t) => ({
		color: {
			fgSubtle: alpha(t.color.fg, 0.1),
			muted: mix(t.color.fg, t.color.bg, 0.5),
		},
		material: {
			glass: { kind: "glass", variant: "regular", fallback: t.color.bg },
		},
	}))

describe("Unified Tamagui + StyleX styling engine", () => {
	it("expands shorthands to canonical longhands with intra-object and cross-style precedence", () => {
		const engine = StyleEngine.make(t)
		const a = style({ paddingStart: t.space[4], padding: t.space[1] })
		// Intra-object: edge > all
		expect(engine.resolve(a)).toMatchObject({
			paddingStart: 16,
			paddingEnd: 4,
			paddingTop: 4,
			paddingBottom: 4,
		})

		// Cross-style: later shorthand paddingX wins over earlier paddingStart longhand!
		const b = style({ paddingX: t.space[2] })
		const merged = composeStyles(a, b)
		expect(engine.resolve(merged)).toMatchObject({
			paddingStart: 8,
			paddingEnd: 8,
			paddingTop: 4,
			paddingBottom: 4,
		})

		// WeakMap trie interning returns exact same reference (`===`)
		expect(composeStyles(a, b)).toBe(merged)
		expect(composeStyles(a, false, null, undefined, b)).toBe(merged)
	})

	it("handles explicit null clears across composed styles and interaction states", () => {
		const engine = StyleEngine.make(t)
		const capped = style({
			maxWidth: 200,
			material: t.material.glass,
			background: t.color.primary,
			text: t.text.body,
			fontSize: 30,
			hover: { maxWidth: null, material: null, fontSize: null },
		})

		const rest = engine.resolve(capped, { sizeClass: "regular" })
		expect(rest.maxWidth).toBe(200)
		expect(rest.material?.token).toBe("glass")
		expect(rest.fontSize).toBe(30)

		// On hover: maxWidth cleared, material cleared (revealing background!), fontSize falls back to text role (14)!
		const hovered = engine.resolve(capped, { sizeClass: "regular", states: ["hover"] })
		expect(hovered.maxWidth).toBeUndefined()
		expect(hovered.material).toBeUndefined()
		expect(toHex(hovered.background!)).toBe("#6938efff")
		expect(hovered.fontSize).toBe(14)

		// Base composition clear removes earlier base property
		const uncapped = composeStyles(capped, style({ maxWidth: null }))
		expect(engine.resolve(uncapped).maxWidth).toBeUndefined()
	})

	it("evaluates sparse delta themes, parent inheritance, and transitive derived colors", () => {
		const dense = Theme.make(t, { name: "dense", space: { 2: 5 }, duration: { fast: 75 } })
		const branded = dense.extend({ name: "branded", color: { fg: "#0000ff" } })
		const engine = StyleEngine.make(t)

		const s = style({
			paddingX: t.space[2],
			marginStart: neg(t.space[1]),
			paddingTop: offset(t.space[2], -1),
			color: t.color.fgSubtle,
			transition: t.duration.fast,
		})

		const rRoot = engine.resolve(s)
		expect(rRoot.paddingStart).toBe(8)
		expect(rRoot.paddingTop).toBe(7)
		expect(rRoot.marginStart).toBe(-4)
		expect(rRoot.transition?.durationMs).toBe(150)

		const rDense = engine.resolve(s, { theme: dense })
		expect(rDense.paddingStart).toBe(5)
		expect(rDense.paddingTop).toBe(4)
		expect(rDense.transition?.durationMs).toBe(75)

		const rBranded = engine.resolve(s, { theme: branded })
		expect(rBranded.paddingStart).toBe(5) // inherited from dense
		expect(toHex(rBranded.color!)).toBe("#0000ff1a") // fgSubtle transitively updated!
	})

	it("supports Tamagui variants + compoundVariants with memoized identity and named group states", () => {
		const engine = StyleEngine.make(t)
		const btn = variants({
			base: { paddingX: t.space[2], radius: t.radius.sm },
			variants: {
				size: { sm: { height: 28 }, lg: { height: 44 } },
				pill: { true: { radius: t.radius.full } },
			},
			defaultVariants: { size: "sm" },
			compoundVariants: [{ when: { size: "lg", pill: true }, style: { paddingX: t.space[4] } }],
		})

		// Memoized reference equality across renders
		const a = btn({ size: "lg", pill: true })
		const b = btn({ size: "lg", pill: true })
		expect(a).toBe(b)
		expect(engine.resolve(a)).toMatchObject({ height: 44, radiusTopStart: 9999, paddingStart: 16 })

		// Named group state (e.g., option -> mark at arbitrary depth)
		const mark = style({
			opacity: 0.4,
			groups: {
				option: {
					hover: { opacity: 0.9 },
					selected: { opacity: 1 },
				},
			},
		})
		expect(engine.resolve(mark).opacity).toBe(0.4)
		expect(engine.resolve(mark, { groups: { option: ["hover"] } }).opacity).toBe(0.9)
		expect(engine.resolve(mark, { groups: { option: ["hover", "selected"] } }).opacity).toBe(1)
		// Disabled target suppresses group hover
		expect(engine.resolve(mark, { states: ["disabled"], groups: { option: ["hover"] } }).opacity).toBe(0.4)
	})

	it("preserves radiusScale pill invariant (radii >= 9999 never scale) and reports inspect() trace", () => {
		const engine = StyleEngine.make(t).withOverrides({ radiusScale: 1.5 })
		const s = style({ radiusTopStart: t.radius.lg, radiusBottomEnd: t.radius.full, hover: { opacity: 0.8 } })
		const inspection = engine.inspect(s, { states: ["hover"] })
		expect(inspection.style.radiusTopStart).toBe(18)
		expect(inspection.style.radiusBottomEnd).toBe(9999)
		expect(inspection.style.opacity).toBe(0.8)
		expect(inspection.trace).toHaveLength(2)
		expect(inspection.trace.every((entry) => entry.matched)).toBe(true)
	})

	it("accumulates token validation errors via Result without throwing", () => {
		const bad = Tokens.make({
			space: { broken: Number.NaN },
			weight: { fractional: 400.5 },
		})
		const res = validateTokensResult(bad)
		expect(Result.isFailure(res)).toBe(true)
		if (Result.isFailure(res)) {
			expect(res.failure.issues).toHaveLength(2)
		}
	})

	it("renders live atomic CSS + dynamic CSS vars on WebHost and cleans up on Scope close", async () => {
		const s = createStyles({
			card: { layout: "row", gap: t.space[2], padding: t.space[4], background: t.color.bg },
			bar: dynamic((pct: number) => ({ width: `${pct}%`, opacity: pct / 100 })),
		})
		const dense = Theme.make(t, { name: "dense", space: { 4: 10 } })
		const Msg = UiSchema.TaggedEnum({ Set: { pct: Schema.Number } })
		const App = screen({
			name: "StyledWeb",
			props: Schema.Struct({}),
			model: Schema.Struct({ pct: Schema.Number }),
			message: Msg,
		}).make({
			init: () => ({ pct: 40 }),
			update: { Set: ($, { pct }) => $.evolve({ pct }) },
			view: (h, m) =>
				h.box
					.theme(dense)
					.group("card")
					.style(s.card)
					.children(h.box.style(s.bar(m.pct))),
		})

		const root = document.createElement("main")
		document.body.append(root)
		try {
			await Effect.gen(function* () {
				yield* Renderer.mount(App, {}, root)
				yield* Effect.sleep("20 millis")
				const outer = root.querySelector<HTMLElement>("[data-ts=box]")!
				expect(outer.dataset.tsTheme).toBe(dense.id)
				expect(outer.dataset.tsGroup).toBe("card")
				expect(outer.classList.length).toBeGreaterThan(0)
				const inner = outer.querySelector<HTMLElement>("[data-ts=box]")!
				expect(inner.style.getPropertyValue("--ts-dyn-w")).toBe("40%")
				expect(inner.style.getPropertyValue("--ts-dyn-op")).toBe("0.4")
				expect(document.head.querySelectorAll("style[data-ts-bucket]").length).toBe(12)
			}).pipe(Effect.provide(WebHost.layer()), Effect.scoped, Effect.runPromise)
			expect(document.head.querySelectorAll("style[data-ts-bucket]").length).toBe(0)
		} finally {
			root.remove()
		}
	})

	it("lazily publishes WireTheme on NativeHost #root and replays it on resync()", async () => {
		const dense = Theme.make(t, { name: "dense", space: { 2: 5 } })
		const boxStyle = style({ paddingX: t.space[2], background: t.color.primary })
		const Msg = UiSchema.TaggedEnum({ Noop: {} })
		const App = screen({
			name: "StyledNative",
			props: Schema.Struct({}),
			model: Schema.Struct({}),
			message: Msg,
		}).make({
			init: () => ({}),
			update: { Noop: (m) => m },
			view: (h) => h.box.theme(dense).style(boxStyle).group("card"),
		})

		await Effect.gen(function* () {
			const native = yield* NativeHost
			const harness = yield* NativeTestHarness
			yield* Renderer.mount(App, {}, native.container)
			yield* Effect.sleep("20 millis")
			const batches = yield* harness.peekBatches
			const rootThemesOp = batches[0]!.ops.find((op) => op[0] === "props" && op[1] === 0 && "$themes" in op[2])
			expect(rootThemesOp).toBeDefined()
			const boxPropsOp = batches[0]!.ops.find((op) => op[0] === "props" && op[1] !== 0 && "style" in op[2])
			expect(boxPropsOp).toBeDefined()
			if (boxPropsOp && boxPropsOp[0] === "props") {
				expect(boxPropsOp[2].theme).toBe(dense.id)
				expect(boxPropsOp[2].group).toBe("card")
			}

			// Trigger resync and verify `$themes` is replayed in the reset batch!
			yield* native.receive(JSON.stringify(["resync", 0]))
			yield* Effect.sleep("20 millis")
			const after = yield* harness.peekBatches
			const resetBatch = after.at(-1)!
			expect(resetBatch.reset).toBe(true)
			expect(resetBatch.ops.some((op) => op[0] === "props" && op[1] === 0 && "$themes" in op[2])).toBe(true)
		}).pipe(Effect.provide(NativeHost.layerTest()), Effect.scoped, Effect.runPromise)
	})

	it("preserves exact left-to-right precedence across static and dynamic styles, with state tiers beating dynamic", () => {
		const engine = StyleEngine.make(t)
		const base = style({ opacity: 0.2, width: 100, disabled: { opacity: 0.5 } })
		const setDyn = dynamic((opacity: number, width: number) => ({ opacity, width }))
		const override = style({ width: 300 })

		const merged = composeStyles(base, setDyn(0.9, 200), override)
		// Base width 100 -> dyn width 200 -> override width 300; opacity stays 0.9 from dyn
		expect(engine.resolve(merged)).toMatchObject({ width: 300, opacity: 0.9 })
		// Disabled tier (tier 8) beats dynamic base opacity (0.9 -> 0.5)!
		expect(engine.resolve(merged, { states: ["disabled"] })).toMatchObject({ width: 300, opacity: 0.5 })
	})

	it("supports Theme.make callbacks, colorScheme: 'dark', and nested compact/regular x light/dark + spring()", () => {
		const engine = StyleEngine.make(t)
		const darkBrand = Theme.make(t, (tok, p) => ({
			name: "dark-brand",
			colorScheme: "dark",
			color: { primary: p.white, fgSubtle: alpha(tok.color.fg, 0.25) },
		}))

		const card = style({
			background: t.color.bg,
			color: t.color.primary,
			transition: { property: "transform", duration: t.duration.fast, easing: spring({ stiffness: 260, damping: 24 }) },
			compact: {
				dark: { paddingX: t.space[1] },
				light: { paddingX: t.space[2] },
			},
			regular: {
				dark: { paddingX: t.space[4] },
			},
			reducedMotion: {
				press: { scale: 1 },
			},
			press: { scale: 0.95 },
		})

		const rCompactDark = engine.resolve(card, { theme: darkBrand, sizeClass: "compact" })
		expect(toHex(rCompactDark.background!)).toBe("#18181bff")
		expect(toHex(rCompactDark.color!)).toBe("#ffffffff")
		expect(rCompactDark.paddingStart).toBe(4)
		expect(rCompactDark.transition?.spring?.stiffness).toBe(260)

		const rRegularDark = engine.resolve(card, { theme: darkBrand, sizeClass: "regular" })
		expect(rRegularDark.paddingStart).toBe(16)

		// reducedMotion + press beats flat press (scale 0.95 -> 1)
		expect(engine.resolve(card, { states: ["press"], reducedMotion: false }).scale).toBe(0.95)
		expect(engine.resolve(card, { states: ["press"], reducedMotion: true }).scale).toBe(1)
	})

	it("supports existing Styles, numeric keys, array matching, and explicit false matching in variants()", () => {
		const engine = StyleEngine.make(t)
		const pillBase = style({ radius: t.radius.sm })
		const chip = variants({
			base: pillBase,
			variants: {
				level: {
					0: { opacity: 0.5 },
					1: { opacity: 0.8 },
					2: { opacity: 1 },
				},
				active: {
					true: { background: t.color.primary },
					false: { background: t.color.bg },
				},
			},
			defaultVariants: { level: 0 },
			compoundVariants: [
				{ when: { level: [1, 2], active: false }, style: { paddingX: t.space[4] } },
			],
		})

		// Omitted boolean `active` matches `active: false` in both variants & compoundVariants!
		expect(engine.resolve(chip({ level: 1 }))).toMatchObject({ opacity: 0.8, paddingStart: 16 })
		expect(toHex(engine.resolve(chip({ level: 1 })).background!)).toBe("#ffffffff")
		expect(engine.resolve(chip({ level: 1, active: true })).paddingStart).toBeUndefined()
		expect(toHex(engine.resolve(chip({ level: 1, active: true })).background!)).toBe("#6938efff")
	})

	it("merges chained withOverrides, respects forced theme.colorScheme in symbolic mode, and supports spring() shorthand + group(undefined)", () => {
		const merged = StyleEngine.make(t)
			.withOverrides({ radiusScale: 1.5 })
			.withOverrides({ palette: { purple: "#123456" } })
		const probe = style({
			radiusTopStart: t.radius.lg,
			background: t.color.primary,
			transition: spring({ stiffness: 280, damping: 22 }),
			groupSelected: { opacity: 1 },
			groupPress: { scale: 0.96 },
		})
		const res = merged.resolve(probe, { groups: { "*": ["selected", "press"] } })
		expect(res.radiusTopStart).toBe(18)
		expect(toHex(res.background!)).toBe("#123456ff")
		expect(res.transition?.spring?.stiffness).toBe(280)
		expect(res.transition?.durationMs).toBeGreaterThan(100)
		expect(res.opacity).toBe(1)
		expect(res.scale).toBe(0.96)

		// Symbolic mode locks to dark when theme forces `colorScheme: "dark"`
		const darkTheme = Theme.make(t, { name: "forced-dark", colorScheme: "dark" })
		const sym = StyleEngine.make(t, { colorMode: "symbolic" })
		expect(sym.resolveColor("bg")).toMatchObject({
			kind: "themed",
			light: { kind: "rgba", hex: "#ffffffff" },
			dark: { kind: "rgba", hex: "#18181bff" },
		})
		expect(sym.resolveColor("bg", { theme: darkTheme })).toMatchObject({
			kind: "rgba",
			hex: "#18181bff",
		})
	})

	it("gives a host color its override, as numbers and as an expression", () => {
		const tokens = Tokens.make({ hostColor: { accent: { light: "#ff0000", dark: "#ff0000" } } })
		const overrides = { hostColor: { accent: "#0000ff" } }
		expect(toHex(StyleEngine.make(tokens, { overrides }).resolveColor(tokens.hostColor.accent))).toBe("#0000ffff")
		expect(StyleEngine.make(tokens, { colorMode: "symbolic", overrides }).resolveColor(tokens.hostColor.accent)).toMatchObject({
			kind: "rgba",
			hex: "#0000ffff",
		})
	})

	it("shares a single 12-bucket WebStyleSheet between WebHost and imperative getDocumentStyleSheet callers", async () => {
		const el = document.createElement("div")
		const probe = style({ padding: t.space[2], background: t.color.primary })
		await Effect.gen(function* () {
			expect(document.head.querySelectorAll("style[data-ts-bucket]").length).toBe(WEB_BUCKET_COUNT)

			// Imperative extension borrowing the sheet mounts ZERO extra <style> buckets
			const shared = getDocumentStyleSheet(document)
			shared.applyStyle(el, probe)
			expect(document.head.querySelectorAll("style[data-ts-bucket]").length).toBe(WEB_BUCKET_COUNT)
			expect(el.className).toMatch(/ts-/)
		}).pipe(Effect.provide(WebHost.layer()), Effect.scoped, Effect.runPromise)

		// Scope close cleans up all 12 buckets cleanly
		expect(document.head.querySelectorAll("style[data-ts-bucket]").length).toBe(0)
	})
})
