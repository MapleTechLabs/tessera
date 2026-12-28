// @vitest-environment happy-dom
import { Renderer, UiSchema } from "@effect/ui"
import { bindDesignSystem, screen } from "@mapletechlabs/tessera"
import {
	alpha,
	createDesignSystem,
	createTheme,
	defineTokens,
	MeasuredLength,
	style,
	StyleContractError,
	variants,
} from "@mapletechlabs/tessera/style"
import { WebHost } from "@mapletechlabs/tessera/web/host"
import { Effect, Schema } from "effect"
import { describe, expect, it } from "vitest"
import { kit, kitLayouts, kitStyles, kitThemes } from "@mapletechlabs/tessera/kit/style"

const otherTokens = defineTokens({
	palette: { white: "#ffffff", black: "#000000" },
	space: { 1: 4, 2: 8 },
	radius: { md: 6 },
	duration: { fast: 150 },
	easing: { out: [0.23, 1, 0.32, 1] },
	weight: { strong: 500 },
	text: { body: { size: 14, lineHeight: 20 } },
}).extend((_, p) => ({
	color: { bg: p.white, fg: p.black },
}))

const otherDs = createDesignSystem(otherTokens, { name: "other" })

describe("createDesignSystem strict token enforcement", () => {
	it("accepts valid kit tokens, scales, variants, layout overrides, and themes", () => {
		const t = kit.tokens
		const card = kit.style({
			layout: "column",
			gap: t.space[2],
			padding: t.space[4],
			background: t.color.card,
			color: t.color.foreground,
			radius: t.radius.xl,
			shadow: t.shadow.xs,
			opacity: kit.opacity.full,
			press: { scale: kit.scale.press },
			focusVisible: { focusRing: kit.focusRing.default },
		})

		expect(kit.isStyle(card)).toBe(true)
		expect(kit.isLayoutStyle(card)).toBe(false)
		expect(kit.validateStyle(card)).toEqual([])

		const placement = kit.layout({
			grow: true,
			width: "full",
			maxWidth: kit.size.contentMax,
			marginTop: t.space[4],
			zIndex: kit.zIndex.sticky,
		})
		expect(kit.isStyle(placement)).toBe(true)
		expect(kit.isLayoutStyle(placement)).toBe(true)

		const composed = kit.composeStyles(card, placement)
		expect(kit.isStyle(composed)).toBe(true)
		expect(kit.validateStyle(composed)).toEqual([])

		const composedLayout = kit.composeLayout(placement, kit.layout({ alignSelf: "center" }))
		expect(kit.isLayoutStyle(composedLayout)).toBe(true)

		expect(kit.isTheme(kitThemes.compact)).toBe(true)
		expect(kit.validateTheme(kitThemes.compact)).toEqual([])
	})

	it("rejects raw literals, escape hatches, and foreign tokens at runtime (even through `as any`)", () => {
		const t = kit.tokens

		// Raw colors
		expect(() => kit.style({ background: "#ff0000" } as any)).toThrow(StyleContractError)
		expect(() => kit.style({ color: alpha(t.color.foreground, 0.4) } as any)).toThrow(StyleContractError)
		expect(() => kit.style({ background: { light: "#fff", dark: "#000" } } as any)).toThrow(StyleContractError)

		// Raw spacing, sizing, radii
		expect(() => kit.style({ padding: 13 } as any)).toThrow(StyleContractError)
		expect(() => kit.style({ gap: 7 } as any)).toThrow(StyleContractError)
		expect(() => kit.style({ radius: 9 } as any)).toThrow(StyleContractError)
		expect(() => kit.style({ width: 213 } as any)).toThrow(StyleContractError)
		expect(() => kit.style({ height: 37 } as any)).toThrow(StyleContractError)

		// Raw typography, shadows, borders, transitions, opacity
		expect(() => kit.style({ fontSize: 15 } as any)).toThrow(StyleContractError)
		expect(() => kit.style({ lineHeight: 22 } as any)).toThrow(StyleContractError)
		expect(() => kit.style({ fontWeight: 550 } as any)).toThrow(StyleContractError)
		expect(() => kit.style({ shadow: [{ y: 4, blur: 12, color: "rgba(0,0,0,0.2)" }] } as any)).toThrow(
			StyleContractError,
		)
		expect(() => kit.style({ borderWidth: 3 } as any)).toThrow(StyleContractError)
		expect(() => kit.style({ opacity: 0.42 } as any)).toThrow(StyleContractError)
		expect(() => kit.style({ transition: { duration: 185 } } as any)).toThrow(StyleContractError)

		// Escape hatches
		expect(() => kit.style({ host: { web: { color: "red" } } } as any)).toThrow(StyleContractError)
		expect(() => kit.style({ dark: { background: t.color.background } } as any)).toThrow(StyleContractError)

		// Foreign tokens / foreign scales / raw styles
		expect(() => kit.style({ background: otherTokens.color.bg } as any)).toThrow(StyleContractError)
		expect(() => kit.style({ padding: otherTokens.space[1] } as any)).toThrow(StyleContractError)
		expect(() => kit.composeStyles(style({ background: "#ff0000" }) as any)).toThrow(StyleContractError)
		expect(() => kit.composeStyles(otherDs.style({ background: otherDs.tokens.color.bg }) as any)).toThrow(
			StyleContractError,
		)
		expect(() =>
			kit.createStyles({
				rogue: variants({ variants: { a: { x: { background: "#f00" } } } }) as any,
			}),
		).toThrow(StyleContractError)
	})

	it("limits measured dimensions to dynamic width and height", () => {
		const length = new MeasuredLength(93.5)
		expect(kit.dynamic(() => ({ width: length }))().dynamic?.width).toBe(93.5)
		for (const n of [-1, NaN, Infinity]) expect(() => new MeasuredLength(n)).toThrow(StyleContractError)
		expect(() => kit.style({ height: length } as any)).toThrow(StyleContractError)
		expect(() => kit.dynamic(() => ({ width: 83 } as any))()).toThrow(StyleContractError)
		expect(() => kit.dynamic(() => ({ height: { value: 83 } } as any))()).toThrow(StyleContractError)
	})

	it("forbids paint/typography in ds.layout() and ds.dynamic()", () => {
		const t = kit.tokens
		expect(() => kit.layout({ background: t.color.card } as any)).toThrow(StyleContractError)
		expect(() => kit.layout({ radius: t.radius.lg } as any)).toThrow(StyleContractError)
		expect(() => kit.layout({ text: t.text.body } as any)).toThrow(StyleContractError)

		const badDyn = kit.dynamic(() => ({ background: t.color.primary }) as any)
		expect(() => badDyn()).toThrow(StyleContractError)

		const badPadDyn = kit.dynamic(() => ({ padding: t.space[2] }) as any)
		expect(() => badPadDyn()).toThrow(StyleContractError)

		// Valid geometry dynamic + static base composes and keeps DesignSystem stamp
		const fill = kit.dynamic(
			{ height: "full", radius: t.radius.full, background: t.color.primary },
			(pct: number) => ({ width: `${pct}%` as `${number}%` }),
		)
		const s = fill(65)
		expect(kit.isStyle(s)).toBe(true)
		expect(kit.validateStyle(s)).toEqual([])
	})

	it("enforces layout-only style overrides on ds.component() and rejects unbranded styles/themes in WebHost", async () => {
		const StrictButton = kit.component({
			props: { label: Schema.String },
			events: { press: Schema.Void },
			view: (h, props, emit) =>
				h.pressable
					.style(kitStyles.button({ variant: "default" }))
					.on("press", emit.press)
					.children(h.text(props.label)),
		})

		// Valid layout override passes
		expect(() =>
			StrictButton(
				{ label: "Save", style: kit.layout({ width: "full", marginTop: kit.tokens.space[2] }) },
				{ press: () => "saved" },
			),
		).not.toThrow()

		// Repainting StrictButton with a non-layout style throws at runtime even with `as any`
		expect(() =>
			StrictButton({ label: "Save", style: kitStyles.card as any }, { press: () => "saved" }),
		).toThrow(StyleContractError)

		// Foreign theme throws
		const foreignTheme = createTheme(otherTokens, { name: "foreign" })
		expect(() =>
			StrictButton({ label: "Save", theme: foreignTheme as any }, { press: () => "saved" }),
		).toThrow(StyleContractError)

		// Direct WebHost createElement / setProp throws synchronously on rogue style, foreign theme, or raw padding
		await Effect.gen(function* () {
			const { host } = yield* WebHost
			expect(() => host.createElement("ts:box", { style: style({ background: "#ff00ff" }) })).toThrow(
				StyleContractError,
			)
			expect(() => host.createElement("ts:box", { padding: 13 })).toThrow(StyleContractError)
			expect(() => host.createElement("ts:text", { size: 15 })).toThrow(StyleContractError)
			expect(() => host.createElement("ts:box", { theme: foreignTheme })).toThrow(StyleContractError)

			const valid = host.createElement("ts:box", { style: kitStyles.card })
			expect(() => host.setProp(valid, "style", style({ background: "#123456" }))).toThrow(StyleContractError)
			expect(() => host.setProp(valid, "padding", 9)).toThrow(StyleContractError)
		}).pipe(Effect.provide(WebHost.layer({ designSystem: kit })), Effect.scoped, Effect.runPromise)

		// WebHost.layer({ designSystem: kit, onStyleViolation }) catches an agent bypassing types in a full screen mount
		const RogueScreen = screen({
			name: "RogueScreen",
			props: Schema.Struct({}),
			model: Schema.Struct({}),
			message: UiSchema.TaggedEnum({}),
		}).make({
			init: () => ({}),
			update: {},
			view: (h) => h.box.style(style({ background: "#ff00ff" })).children(h.text("rogue")),
		})

		const violations1: StyleContractError[] = []
		const root = document.createElement("div")
		document.body.append(root)
		try {
			await Effect.gen(function* () {
				yield* Renderer.mount(RogueScreen, {}, root)
				yield* Effect.sleep("20 millis")
			}).pipe(
				Effect.provide(WebHost.layer({ designSystem: kit, onStyleViolation: (e) => violations1.push(e) })),
				Effect.scoped,
				Effect.runPromise,
			)
			expect(violations1.length).toBeGreaterThan(0)
			expect(violations1[0]!.message).toContain("tessera-kit")
			expect(root.textContent).toBe("")
		} finally {
			root.remove()
		}

		// WebHost.layer({ designSystem: kit }) also catches raw numeric primitive props like h.box.padding(13)
		const RawPaddingScreen = screen({
			name: "RawPaddingScreen",
			props: Schema.Struct({}),
			model: Schema.Struct({}),
			message: UiSchema.TaggedEnum({}),
		}).make({
			init: () => ({}),
			update: {},
			view: (h) => h.box.padding(13).children(h.text("raw")),
		})

		const violations2: StyleContractError[] = []
		const root2 = document.createElement("div")
		document.body.append(root2)
		try {
			await Effect.gen(function* () {
				yield* Renderer.mount(RawPaddingScreen, {}, root2)
				yield* Effect.sleep("20 millis")
			}).pipe(
				Effect.provide(WebHost.layer({ designSystem: kit, onStyleViolation: (e) => violations2.push(e) })),
				Effect.scoped,
				Effect.runPromise,
			)
			expect(violations2.length).toBeGreaterThan(0)
			expect(violations2[0]!.message).toContain("raw numeric primitive prop")
			expect(root2.textContent).toBe("")
		} finally {
			root2.remove()
		}

		// A valid kit.screen mounts cleanly under WebHost.layer({ designSystem: kit })
		const GoodScreen = kit.screen({
			name: "GoodScreen",
			props: Schema.Struct({}),
			model: Schema.Struct({ clicks: Schema.Finite }),
			message: UiSchema.TaggedEnum({ Click: {} }),
		}).make({
			init: () => ({ clicks: 0 }),
			update: { Click: ($) => $.evolve({ clicks: (n) => n + 1 }) },
			view: (h, model) =>
				h.box
					.theme(kitThemes.compact)
					.style(kitStyles.card)
					.children(
						h.text.style(kitStyles.text({ role: "title" })).children(`Count: ${model.clicks}`),
						StrictButton(
							{ label: "Increment", style: kit.layout({ alignSelf: "start" }) },
							{ press: () => ({ _tag: "Click" as const }) },
						),
					),
		})

		const root3 = document.createElement("div")
		document.body.append(root3)
		try {
			await Effect.gen(function* () {
				yield* Renderer.mount(GoodScreen, {}, root3)
				yield* Effect.sleep("20 millis")
				expect(root3.textContent).toContain("Count: 0")
				root3.querySelector("button")!.click()
				yield* Effect.sleep("20 millis")
				expect(root3.textContent).toContain("Count: 1")
			}).pipe(Effect.provide(WebHost.layer({ designSystem: kit })), Effect.scoped, Effect.runPromise)
		} finally {
			root3.remove()
		}

		// Ensure bindDesignSystem works independently on another design system too
		const otherUi = bindDesignSystem(otherDs)
		expect(typeof otherUi.screen).toBe("function")
		expect(typeof otherUi.component).toBe("function")
	})

	it("preserves theme brands on .extend(), forwards component keys, and handles nested themes", async () => {
		const extended = kitThemes.dark.extend({ name: "dark-dense", space: { 2: 5 } })
		expect(kit.isTheme(extended)).toBe(true)
		expect(kit.validateTheme(extended)).toEqual([])

		const customPrimary = kit.createTheme({
			name: "custom-primary",
			color: { primary: kit.tokens.color.success },
		})
		expect(kit.isTheme(customPrimary)).toBe(true)
		expect(customPrimary.id).not.toBe(kit.createTheme({ name: "empty" }).id)

		const KeyedRow = kit.component({
			props: { label: Schema.String },
			view: (h, props) => h.box.style(kitStyles.card).children(h.text(props.label)),
		})

		const ListScreen = kit.screen({
			name: "ListScreen",
			props: Schema.Struct({}),
			model: Schema.Struct({}),
			message: UiSchema.TaggedEnum({}),
		}).make({
			init: () => ({}),
			update: {},
			view: (h) =>
				h.box
					.theme(extended)
					.style(kitLayouts.fullWidth)
					.children(
						KeyedRow({ key: "row-a", label: "Alpha", style: kitLayouts.fullWidth }),
						h.text.style(kitStyles.text({ role: "label", tone: "onPrimary" })).children("On primary"),
					),
		})

		const violations: StyleContractError[] = []
		const root = document.createElement("div")
		document.body.append(root)
		try {
			await Effect.gen(function* () {
				yield* kit.mount(ListScreen, {}, root)
				yield* Effect.sleep("20 millis")
				expect(violations).toEqual([])
				expect(root.querySelector('[data-ts-key="row-a"]')?.textContent).toBe("Alpha")
				expect(root.querySelector(`[data-ts-theme="${extended.id}"]`)).not.toBeNull()
			}).pipe(
				Effect.provide(WebHost.layer({ designSystem: kit, onStyleViolation: (e) => violations.push(e) })),
				Effect.scoped,
				Effect.runPromise,
			)
		} finally {
			root.remove()
		}
	})
})
