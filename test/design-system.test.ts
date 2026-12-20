// @vitest-environment happy-dom
import { Renderer, UiSchema } from "@effect/ui"
import { bindDesignSystem, screen } from "@mapletechlabs/tessera"
import {
	alpha,
	createDesignSystem,
	createTheme,
	defineTokens,
	style,
	StyleContractError,
	variants,
} from "@mapletechlabs/tessera/style"
import { WebHost } from "@mapletechlabs/tessera/web/host"
import { Effect, Schema } from "effect"
import { describe, expect, it } from "vitest"
import {
	createHazelTheme,
	hazel,
	hazelLayouts,
	hazelStyles,
	hazelThemes,
} from "../packages/tessera-ui/src/style/hazel/index.ts"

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
	it("accepts valid Hazel tokens, scales, variants, layout overrides, and themes", () => {
		const t = hazel.tokens
		const card = hazel.style({
			layout: "column",
			gap: t.space[2],
			padding: t.space[4],
			background: t.color.surface,
			color: t.color.fg,
			radius: t.radius.xl,
			shadow: t.shadow.xs,
			opacity: hazel.opacity.full,
			press: { scale: hazel.scale.press },
			focusVisible: { focusRing: hazel.focusRing.default },
		})

		expect(hazel.isStyle(card)).toBe(true)
		expect(hazel.isLayoutStyle(card)).toBe(false)
		expect(hazel.validateStyle(card)).toEqual([])

		const placement = hazel.layout({
			grow: true,
			width: "full",
			maxWidth: hazel.size.contentMax,
			marginTop: t.space[4],
			zIndex: hazel.zIndex.sticky,
		})
		expect(hazel.isStyle(placement)).toBe(true)
		expect(hazel.isLayoutStyle(placement)).toBe(true)

		const composed = hazel.composeStyles(card, placement)
		expect(hazel.isStyle(composed)).toBe(true)
		expect(hazel.validateStyle(composed)).toEqual([])

		const composedLayout = hazel.composeLayout(placement, hazel.layout({ alignSelf: "center" }))
		expect(hazel.isLayoutStyle(composedLayout)).toBe(true)

		expect(hazel.isTheme(hazelThemes.dense)).toBe(true)
		expect(hazel.validateTheme(hazelThemes.dense)).toEqual([])
	})

	it("rejects raw literals, escape hatches, and foreign tokens at runtime (even through `as any`)", () => {
		const t = hazel.tokens

		// Raw colors
		expect(() => hazel.style({ background: "#ff0000" } as any)).toThrow(StyleContractError)
		expect(() => hazel.style({ color: alpha(t.color.fg, 0.4) } as any)).toThrow(StyleContractError)
		expect(() => hazel.style({ background: { light: "#fff", dark: "#000" } } as any)).toThrow(StyleContractError)

		// Raw spacing, sizing, radii
		expect(() => hazel.style({ padding: 13 } as any)).toThrow(StyleContractError)
		expect(() => hazel.style({ gap: 7 } as any)).toThrow(StyleContractError)
		expect(() => hazel.style({ radius: 9 } as any)).toThrow(StyleContractError)
		expect(() => hazel.style({ width: 213 } as any)).toThrow(StyleContractError)
		expect(() => hazel.style({ height: 37 } as any)).toThrow(StyleContractError)

		// Raw typography, shadows, borders, transitions, opacity
		expect(() => hazel.style({ fontSize: 15 } as any)).toThrow(StyleContractError)
		expect(() => hazel.style({ lineHeight: 22 } as any)).toThrow(StyleContractError)
		expect(() => hazel.style({ fontWeight: 550 } as any)).toThrow(StyleContractError)
		expect(() => hazel.style({ shadow: [{ y: 4, blur: 12, color: "rgba(0,0,0,0.2)" }] } as any)).toThrow(
			StyleContractError,
		)
		expect(() => hazel.style({ borderWidth: 3 } as any)).toThrow(StyleContractError)
		expect(() => hazel.style({ opacity: 0.42 } as any)).toThrow(StyleContractError)
		expect(() => hazel.style({ transition: { duration: 185 } } as any)).toThrow(StyleContractError)

		// Escape hatches
		expect(() => hazel.style({ host: { web: { color: "red" } } } as any)).toThrow(StyleContractError)
		expect(() => hazel.style({ dark: { background: t.color.bg } } as any)).toThrow(StyleContractError)

		// Foreign tokens / foreign scales / raw styles
		expect(() => hazel.style({ background: otherTokens.color.bg } as any)).toThrow(StyleContractError)
		expect(() => hazel.style({ padding: otherTokens.space[1] } as any)).toThrow(StyleContractError)
		expect(() => hazel.composeStyles(style({ background: "#ff0000" }) as any)).toThrow(StyleContractError)
		expect(() => hazel.composeStyles(otherDs.style({ background: otherDs.tokens.color.bg }) as any)).toThrow(
			StyleContractError,
		)
		expect(() =>
			hazel.createStyles({
				rogue: variants({ variants: { a: { x: { background: "#f00" } } } }) as any,
			}),
		).toThrow(StyleContractError)
	})

	it("forbids paint/typography in ds.layout() and ds.dynamic()", () => {
		const t = hazel.tokens
		expect(() => hazel.layout({ background: t.color.surface } as any)).toThrow(StyleContractError)
		expect(() => hazel.layout({ radius: t.radius.lg } as any)).toThrow(StyleContractError)
		expect(() => hazel.layout({ text: t.text.body } as any)).toThrow(StyleContractError)

		const badDyn = hazel.dynamic(() => ({ background: t.color.primary }) as any)
		expect(() => badDyn()).toThrow(StyleContractError)

		const badPadDyn = hazel.dynamic(() => ({ padding: t.space[2] }) as any)
		expect(() => badPadDyn()).toThrow(StyleContractError)

		// Valid geometry dynamic + static base composes and keeps Hazel stamp
		const fill = hazel.dynamic(
			{ height: "full", radius: t.radius.full, background: t.color.primary },
			(pct: number) => ({ width: `${pct}%` as `${number}%` }),
		)
		const s = fill(65)
		expect(hazel.isStyle(s)).toBe(true)
		expect(hazel.validateStyle(s)).toEqual([])
	})

	it("enforces layout-only style overrides on ds.component() and rejects unbranded styles/themes in WebHost", async () => {
		const StrictButton = hazel.component({
			props: { label: Schema.String },
			events: { press: Schema.Void },
			view: (h, props, emit) =>
				h.pressable
					.style(hazelStyles.button({ variant: "primary" }))
					.on("press", emit.press)
					.children(h.text(props.label)),
		})

		// Valid layout override passes
		expect(() =>
			StrictButton(
				{ label: "Save", style: hazel.layout({ width: "full", marginTop: hazel.tokens.space[2] }) },
				{ press: () => "saved" },
			),
		).not.toThrow()

		// Repainting StrictButton with a non-layout Hazel style throws at runtime even with `as any`
		expect(() =>
			StrictButton({ label: "Save", style: hazelStyles.card as any }, { press: () => "saved" }),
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

			const valid = host.createElement("ts:box", { style: hazelStyles.card })
			expect(() => host.setProp(valid, "style", style({ background: "#123456" }))).toThrow(StyleContractError)
			expect(() => host.setProp(valid, "padding", 9)).toThrow(StyleContractError)
		}).pipe(Effect.provide(WebHost.layer({ designSystem: hazel })), Effect.scoped, Effect.runPromise)

		// WebHost.layer({ designSystem: hazel, onStyleViolation }) catches an agent bypassing types in a full screen mount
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
				Effect.provide(WebHost.layer({ designSystem: hazel, onStyleViolation: (e) => violations1.push(e) })),
				Effect.scoped,
				Effect.runPromise,
			)
			expect(violations1.length).toBeGreaterThan(0)
			expect(violations1[0]!.message).toContain("hazel")
			expect(root.textContent).toBe("")
		} finally {
			root.remove()
		}

		// WebHost.layer({ designSystem: hazel }) also catches raw numeric primitive props like h.box.padding(13)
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
				Effect.provide(WebHost.layer({ designSystem: hazel, onStyleViolation: (e) => violations2.push(e) })),
				Effect.scoped,
				Effect.runPromise,
			)
			expect(violations2.length).toBeGreaterThan(0)
			expect(violations2[0]!.message).toContain("raw numeric primitive prop")
			expect(root2.textContent).toBe("")
		} finally {
			root2.remove()
		}

		// A valid hazel.screen mounts cleanly under WebHost.layer({ designSystem: hazel })
		const GoodScreen = hazel.screen({
			name: "GoodScreen",
			props: Schema.Struct({}),
			model: Schema.Struct({ clicks: Schema.Finite }),
			message: UiSchema.TaggedEnum({ Click: {} }),
		}).make({
			init: () => ({ clicks: 0 }),
			update: { Click: ($) => $.evolve({ clicks: (n) => n + 1 }) },
			view: (h, model) =>
				h.box
					.theme(hazelThemes.dense)
					.style(hazelStyles.card)
					.children(
						h.text.style(hazelStyles.text({ role: "title" })).children(`Count: ${model.clicks}`),
						StrictButton(
							{ label: "Increment", style: hazel.layout({ alignSelf: "start" }) },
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
			}).pipe(Effect.provide(WebHost.layer({ designSystem: hazel })), Effect.scoped, Effect.runPromise)
		} finally {
			root3.remove()
		}

		// Ensure bindDesignSystem works independently on another design system too
		const otherUi = bindDesignSystem(otherDs)
		expect(typeof otherUi.screen).toBe("function")
		expect(typeof otherUi.component).toBe("function")
	})

	it("preserves theme brands on .extend(), forwards component keys, and resets nested brand themes", async () => {
		const extended = hazelThemes.dark.extend({ name: "dark-dense", space: { 2: 5 } })
		expect(hazel.isTheme(extended)).toBe(true)
		expect(hazel.validateTheme(extended)).toEqual([])

		const violetExplicit = createHazelTheme({ primary: "#6938EF" }, { name: "violet-reset" })
		expect(hazel.isTheme(violetExplicit)).toBe(true)
		expect(violetExplicit.id).not.toBe(createHazelTheme({}, { name: "empty" }).id)

		const KeyedRow = hazel.component({
			props: { label: Schema.String },
			view: (h, props) => h.box.style(hazelStyles.card).children(h.text(props.label)),
		})

		const ListScreen = hazel.screen({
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
					.style(hazelLayouts.fullWidth)
					.children(
						KeyedRow({ key: "row-a", label: "Alpha", style: hazelLayouts.fullWidth }),
						h.text.style(hazelStyles.text({ role: "label", tone: "onPrimary" })).children("On primary"),
					),
		})

		const violations: StyleContractError[] = []
		const root = document.createElement("div")
		document.body.append(root)
		try {
			await Effect.gen(function* () {
				yield* hazel.mount(ListScreen, {}, root)
				yield* Effect.sleep("20 millis")
				expect(violations).toEqual([])
				expect(root.querySelector('[data-ts-key="row-a"]')?.textContent).toBe("Alpha")
				expect(root.querySelector(`[data-ts-theme="${extended.id}"]`)).not.toBeNull()
			}).pipe(
				Effect.provide(WebHost.layer({ designSystem: hazel, onStyleViolation: (e) => violations.push(e) })),
				Effect.scoped,
				Effect.runPromise,
			)
		} finally {
			root.remove()
		}
	})
})
