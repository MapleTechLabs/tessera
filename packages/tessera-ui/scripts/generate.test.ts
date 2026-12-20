import { Effect } from "effect"
import { describe, expect, it } from "vitest"
import { parseColor, toHex } from "@mapletechlabs/tessera/style/color"
import { compileTheme } from "@mapletechlabs/tessera/style/resolve"
import { hazelSystem } from "../src/style/hazel/index.ts"
import type { AnyRecipe } from "@mapletechlabs/tessera/style/schema"
import { tokens } from "../src/style/tokens.ts"
import { generateJson, readJson, JSON_VERSION, type ThemeJson } from "@mapletechlabs/tessera/json"
import { generateSwift } from "@mapletechlabs/tessera/swift"
import { colorCss, generateCss, motionAnimation, recipeRules } from "@mapletechlabs/tessera/css"
import { recipes } from "../src/style/recipes/index.ts"

describe("ui:generate", () => {
	it("resolves colours to the values the hybrid measured on the live page (Theme.swift seed)", () => {
		// apps/ios/EffectUiSpike/Theme.swift: Row.label is fg-3, Row.selectedFg is sidebar-primary-fg.
		const swift = Effect.runSync(generateSwift(hazelSystem))
		expect(swift).toContain("/// `fg-3`: #424245ff / #b1b1b1ff")
		expect(swift).toContain("/// `sidebar-primary-fg`: #5925dcff / #bdb4feff")
		expect(toHex(parseColor("oklch(98.5% 0 none)"))).toBe("#fafafaff")
	})

	it("keeps the seeds' surfaces (styles.css `--overlay`, `--field`) in both themes", () => {
		const swift = Effect.runSync(generateSwift(hazelSystem))
		expect(swift).toContain("/// `overlay`: #ffffffff / #1e1e1eff")
		expect(swift).toContain("/// `accent-fg`: #5925dcff / #bdb4feff")
	})

	it("scopes role metrics, including zero tracking and the mono family", () => {
		const css = Effect.runSync(generateCss(hazelSystem))
		expect(css).toContain("--ts-text-display-tracking: -0.48px;")
		expect(css).toContain("--ts-text-body-tracking: -0.084px;")
		expect(css).toContain("--ts-text-caption-tracking: 0px;")
		const code = recipeRules(
			{ primitive: "text", parts: {}, base: { root: { text: "code" } }, options: {} },
			tokens,
		)
		expect(css).toContain("--ts-text-code-family: var(--ts-font-mono);")
		expect(code[0]?.lines).toContain("--ts-role-font-family: var(--ts-text-code-family);")
		expect(Effect.runSync(generateSwift(hazelSystem))).toContain(
			"TypeMetrics(size: 24, lineHeight: 32, tracking: -0.48,",
		)
	})

	it("writes an alpha as a short percentage", () => {
		expect(colorCss({ alpha: [{ literal: "#000" }, 0.07] })).toBe(
			"color-mix(in oklab, #000 7%, transparent)",
		)
	})

	it("keeps hover off touch, and hover and pressed off a `selected` styled beside them", () => {
		const row = recipeRules(
			{
				primitive: "tableRow",
				parts: {},
				base: {},
				options: {},
				states: { hover: { root: { background: "wash" } } },
			},
			tokens,
		)
		expect(row).toEqual([
			{
				media: ["(hover: hover)"],
				selector: '[data-ts="tableRow"]:where(:hover)',
				lines: [
					"--ts-bg-solid: var(--ts-color-wash);",
					"background-color: var(--ts-glass-tint, var(--ts-material-fill, var(--ts-bg-solid, transparent)));",
				],
			},
		])
		const chip = recipeRules(
			{
				primitive: "button",
				parts: {},
				base: {
					states: {
						selected: { root: { background: "chip-selected" } },
						hover: { root: { background: "secondary" } },
						pressed: { root: { background: "secondary" } },
						focusVisible: { root: { ring: "ring" } },
					},
				},
				options: {},
				inert: ["disabled"],
			},
			tokens,
		)
		expect(chip.map((rule) => rule.selector)).toEqual([
			'[data-ts="button"]:where([data-selected])',
			'[data-ts="button"]:where(:hover:not([data-disabled], [data-selected]))',
			'[data-ts="button"]:where(:active:not([data-disabled], [data-selected]))',
			'[data-ts="button"]:where(:focus-visible:not([data-disabled]))',
		])
	})

	it("names `selected` once when the recipe already lists it as inert", () => {
		const row = recipeRules(
			{
				primitive: "tableRow",
				parts: {},
				base: {},
				options: {},
				states: {
					selected: { root: { background: "row-selected" } },
					hover: { root: { background: "wash" } },
					pressed: { root: { background: "wash" } },
					focusVisible: { root: { ring: "ring" } },
				},
				inert: ["selected", "disabled"],
			},
			tokens,
		)
		expect(row.map((rule) => rule.selector)).toEqual([
			'[data-ts="tableRow"]:where([data-selected])',
			'[data-ts="tableRow"]:where(:hover:not([data-selected], [data-disabled]))',
			'[data-ts="tableRow"]:where(:active:not([data-selected], [data-disabled]))',
			'[data-ts="tableRow"]:where(:focus-visible:not([data-selected], [data-disabled]))',
		])
	})

	it("stops the Swift layers as the CSS does: hover and pressed off a `selected` styled beside them", () => {
		const layersOf = (recipe: AnyRecipe<any, any>) =>
			Effect.runSync(generateSwift({ ...hazelSystem, recipes: [recipe] }))
				.split("\n")
				.filter((line) => line.trim().startsWith("Layer("))
				.map((line) => {
					const states = /states: \[([^\]]*)\]/.exec(line)?.[1] ?? ""
					const unless = /unless: \[([^\]]*)\]/.exec(line)?.[1] ?? ""
					return unless === "" ? states : `${states} unless ${unless}`
				})
		expect(
			layersOf({
				primitive: "button",
				parts: {},
				base: {},
				options: {
					variant: {
						default: "plain",
						values: {
							plain: { states: { pressed: { root: { background: "secondary" } } } },
							chip: {
								states: {
									selected: { root: { background: "chip-selected" } },
									hover: { root: { background: "secondary" } },
									pressed: { root: { background: "secondary" } },
									focusVisible: { root: { ring: "ring" } },
								},
							},
						},
					},
				},
				inert: ["disabled"],
			}),
			// `plain` styles no `selected`, so its press holds on a selected button.
		).toEqual([
			".pressed",
			".selected",
			".hover unless .selected",
			".pressed unless .selected",
			".focusVisible",
		])
		// Recipe-level states stop the whole layer, what it nests included; an inert `selected` is the
		// resolver's, which drops every interaction for it.
		const states = {
			selected: { root: { background: "row-selected" } },
			hover: {
				root: { background: "wash" },
				states: { pressed: { root: { background: "secondary" } } },
			},
		} as const
		expect(layersOf({ primitive: "tableRow", parts: {}, base: {}, options: {}, states })).toEqual([
			".selected",
			".hover unless .selected",
			".hover, .pressed unless .selected",
		])
		expect(
			layersOf({
				primitive: "tableRow",
				parts: {},
				base: {},
				options: {},
				states,
				inert: ["selected"],
			}),
		).toEqual([".selected", ".hover", ".hover, .pressed"])
		// The chip the rule is for: selected and pressed, its tint stays.
		expect(Effect.runSync(generateSwift(hazelSystem))).toContain(
			'Layer(when: When(options: ["variant": "chip"], flags: [], states: [.pressed], sizeClass: nil), part: nil, writes: [.background(Colors.secondary), .color(Colors.fg)], unless: [.selected]),',
		)
	})

	it("puts only a recipe-level hover's own rules under the hover media, beside a size class", () => {
		const rules = recipeRules(
			{
				primitive: "item",
				parts: { control: "part" },
				base: {},
				options: {},
				states: {
					hover: {
						root: { background: "wash" },
						regular: { root: { background: "wash-strong" } },
						// What the hovered root does while pressed, or to a part in its own state, is not a
						// hover look: touch keeps it.
						states: { pressed: { root: { background: "secondary" } } },
						partStates: { control: { selected: { root: { color: "fg" } } } },
					},
				},
			},
			tokens,
		)
		expect(rules.map((rule) => [rule.media.join(" and "), rule.selector])).toEqual([
			["(hover: hover)", '[data-ts="item"]:where(:hover)'],
			["(hover: hover) and (width >= 48rem)", '[data-ts="item"]:where(:hover)'],
			["", '[data-ts="item"]:where(:hover) > [data-ts-part="control"]:where([data-selected])'],
			["", '[data-ts="item"]:where(:hover:active)'],
		])
	})

	it("writes the motion layer: keyframes, uses per trigger, today's reduced-motion rule", () => {
		const css = Effect.runSync(generateCss(hazelSystem))
		expect(css).toContain("@keyframes ts-countUp {\n\t0% { opacity: 0; translate: 0px 70%; }\n}")
		expect(css).toContain(
			'[data-ts="toast"] [data-ts-part="panel"][data-motion~="exit"] {\n\tanimation: ts-toastOut var(--ts-duration-fast) var(--ts-ease-in) 0s 1 both;',
		)
		expect(css).toContain('[data-ts="dialog"] [data-ts-part="panel"][data-motion~="enter"]::backdrop')
		expect(css).toContain("animation-duration: 0.01ms !important;")
		expect(css).toContain("--ts-palette-brand-600: var(--color-brand-600, rgb(105 56 239));")
		// A loop has no fill: Reduce Motion's one instant iteration leaves it at its own pose.
		expect(motionAnimation(tokens, "progressSweep")).toMatch(/ infinite none$/)
		const swift = Effect.runSync(generateSwift(hazelSystem))
		expect(swift).toContain('public static let reduceMotion = "instant"')
		expect(swift).toContain(
			'.primitive("toast"): [Use(trigger: .enter, motion: toastIn, part: "panel", backdrop: false, regular: nil), Use(trigger: .exit, motion: toastOut, part: "panel", backdrop: false, regular: nil)],',
		)
	})

	it("plays a sheet's own motion for its placement, and an exit before it goes", () => {
		const css = Effect.runSync(generateCss(hazelSystem))
		// The plain use, then the top one, which outranks it by its option.
		expect(css).toContain('[data-ts="sheet"] [data-ts-part="panel"][data-motion~="enter"]')
		const top = '[data-ts="sheet"][data-placement="top"] [data-ts-part="panel"][data-motion~="enter"]'
		expect(css).toContain(`\t${top} {\n\t\tanimation: ts-drop `)
		expect(css).toContain('[data-ts="sheet"] [data-ts-part="panel"][data-motion~="exit"]')
		const swift = Effect.runSync(generateSwift(hazelSystem))
		expect(swift).toContain('when: ["placement": "top"]')
		expect(swift).toContain("public var when: [String: String] = [:]")
	})

	it("writes compiled data with semantic colors that resolve after decoding", () => {
		// SAFETY: the generator writes a `ThemeJson`; the test reads it back.
		const text = Effect.runSync(generateJson({ name: "hazel", tokens, recipes }))
		const theme = JSON.parse(text) as ThemeJson
		expect(theme.version).toBe(JSON_VERSION)
		const pair = Effect.runSync(
			readJson(text).pipe(Effect.flatMap((program) => compileTheme(program))),
		).resolvePair("overlay")
		expect([toHex(pair.light), toHex(pair.dark)]).toEqual(["#ffffffff", "#1e1e1eff"])
		expect(theme.tokens.motion["dropIn"]?.keyframes).toBe("drop")
		expect(
			theme.recipes.find((recipe) => recipe.target.name === "sheet")?.options["placement"]?.default,
		).toBe("center")
	})
})
