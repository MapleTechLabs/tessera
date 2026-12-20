/**
 * End-to-end stress test: Bark's 5 hardest surfaces (`topBar`, `settings`, `switcher`, `palette`,
 * and `widgets`) expressed cleanly in the reworked Tessera Styling Language — ZERO `parent?.parent`
 * forensics, ZERO `delete a[...]` resets, and O(1) dynamic theme dragging via symbolic host colors.
 *
 * Verified across ALL FOUR targets: CSS, SwiftUI, JSON v3 (symbolic), and Rune (`compileTheme` + `toRuneAttrs`).
 */
import { createDerivedRunePalette, serializeRuneColor, toRuneAttrs } from "@mapletechlabs/tessera/style/rune"
import { Effect } from "effect"
import { describe, expect, it } from "vitest"
import { generateCss } from "@mapletechlabs/tessera/css"
import { generateJson, readJson } from "@mapletechlabs/tessera/json"
import { generateSwift } from "@mapletechlabs/tessera/swift"
import { hazelSystem } from "./hazel/index.ts"
import {
	alpha,
	compileTheme,
	createStyleBuilder,
	defineTokens,
	extendSystem,
	focusRing,
	hostColor,
	linearGradient,
	lit,
	mixSrgb,
	parseColor,
	pct,
	pinAnchor,
	pinFill,
	px,
	ref,
	ring,
	same,
	shadowLayer,
	themed,
	type HostDeclarations,
} from "@mapletechlabs/tessera/style/index"

interface BarkHost extends HostDeclarations {
	readonly rune?: {
		readonly windowDrag?: "drag" | "none" | null
		readonly grain?: number | null
		readonly grainTile?: number | null
		readonly surfaceMotion?: "palette" | "sheet" | "scrim" | null
		readonly panel?: boolean | null
		readonly anchor?: boolean | null
	}
}

const barkTokens = defineTokens({
	palette: {
		white: "#ffffff",
		black: "#000000",
		danger: "#bf3029",
		dangerHover: "#a3211b",
	},
	hostColor: {
		"ink-text": { fallback: themed(lit("#18181b"), lit("#fafafa")), cssVar: "--bark-ink-text" },
		"ink-muted": { fallback: themed(lit("#52525b"), lit("#a1a1aa")), cssVar: "--bark-ink-muted" },
		"ink-accent": { fallback: same(lit("#c2542d")), cssVar: "--bark-ink-accent" },
		"ink-palette": { fallback: themed(lit("#f6f4f0"), lit("#1e1d1c")), cssVar: "--bark-ink-palette" },
		"ink-card": { fallback: themed(lit("#ffffff"), lit("#2c2a29")), cssVar: "--bark-ink-card" },
		"ink-key": { fallback: themed(lit("#00000012"), lit("#ffffff1a")), cssVar: "--bark-ink-key" },
		"ink-hover": { fallback: themed(lit("#ffffff61"), lit("#ffffff0f")), cssVar: "--bark-ink-hover" },
		"ink-pressed": { fallback: themed(lit("#ffffff8a"), lit("#ffffff17")), cssVar: "--bark-ink-pressed" },
		"ink-line": { fallback: themed(lit("#0000001f"), lit("#ffffff1f")), cssVar: "--bark-ink-line" },
		"bar-text": { fallback: themed(lit("#000000e0"), lit("#ffffff")), cssVar: "--bark-bar-text" },
		"bar-muted": { fallback: themed(lit("#000000cc"), lit("#ffffffcc")), cssVar: "--bark-bar-muted" },
		"bar-accent": { fallback: themed(lit("#000000e0"), lit("#ffffff")), cssVar: "--bark-bar-accent" },
		"bar-hover": { fallback: themed(lit("#00000014"), lit("#ffffff14")), cssVar: "--bark-bar-hover" },
		"bar-pressed": { fallback: themed(lit("#00000024"), lit("#ffffff24")), cssVar: "--bark-bar-pressed" },
		scrim: { fallback: themed(lit("#00000033"), lit("#00000080")), cssVar: "--bark-scrim" },
		cedar: { fallback: same(lit("#c2542d")), cssVar: "--bark-cedar" },
		amber: { fallback: same(lit("#f2a541")), cssVar: "--bark-amber" },
	},
	hostScheme: {
		"bar-scheme": { fallback: "light", cssVar: "--bar-scheme" },
	},
	color: {
		fg: same(hostColor("ink-text")),
		muted: same(hostColor("ink-muted")),
		accent: same(hostColor("ink-accent")),
		bg: same(hostColor("ink-palette")),
		card: same(hostColor("ink-card")),
		key: same(hostColor("ink-key")),
		hover: same(hostColor("ink-hover")),
		pressed: same(hostColor("ink-pressed")),
		line: same(hostColor("ink-line")),
		scrim: same(hostColor("scrim")),
		cedar: same(hostColor("cedar")),
		amber: same(hostColor("amber")),
		// Derived tokens that MUST transitively re-evaluate when a surface remaps `fg` / `bg`!
		"fg-subtle": same(alpha(ref("fg"), 0.09)),
		"settings-surface": themed(
			mixSrgb(ref("bg"), 40, ref("palette.white")),
			mixSrgb(ref("bg"), 95, ref("palette.white")),
		),
		"settings-control": themed(mixSrgb(ref("bg"), 20, ref("palette.white")), lit("#ffffff1a")),
		danger: same(ref("palette.danger")),
		"danger-hover": same(ref("palette.dangerHover")),
		white: same(ref("palette.white")),
	},
	font: {
		sans: '-apple-system, BlinkMacSystemFont, "SF Pro Text", sans-serif',
		mono: '"SF Mono", ui-monospace, monospace',
		weight: { regular: 400, strong: 500, semibold: 600, header: 650, bold: 700 },
	},
	text: {
		body: { compact: { size: 13.5, lineHeight: 19 }, regular: { size: 13.5, lineHeight: 19 } },
		caption: { compact: { size: 12, lineHeight: 16 }, regular: { size: 12, lineHeight: 16 } },
		heading: {
			compact: { size: 22, lineHeight: 28, tracking: -0.55 },
			regular: { size: 22, lineHeight: 28, tracking: -0.55 },
		},
		kbd: { compact: { size: 11, lineHeight: 16 }, regular: { size: 11, lineHeight: 16 }, numeric: true },
	},
	// Non-numeric semantic space tokens -> Bark can write bare exact numbers (`16.5`, `180`, `11.5`) directly!
	space: { xs: 4, sm: 8, md: 12, lg: 16 },
	radius: { sm: 6, md: 9, lg: 14, xl: 18, full: 9999 },
	duration: { fast: 150, shift: 230 },
	easing: { out: [0.23, 1, 0.32, 1], glide: [0.32, 0.72, 0, 1] },
	shadow: {
		card: {
			light: [shadowLayer(0, 1, 3, lit("#00000014"))],
			dark: [shadowLayer(0, 1, 3, lit("#00000040"))],
		},
		palette: {
			light: [shadowLayer(0, 12, 32, lit("#00000024"))],
			dark: [shadowLayer(0, 16, 40, lit("#00000066"))],
		},
	},
	keyframes: {},
	motion: {},
	reducedMotion: "instant",
	regularBreakpoint: 700,
})

const bark = createStyleBuilder(barkTokens).withHost<BarkHost>()

// Base primitives
const barkButton = bark.defineRecipe({
	primitive: "button",
	parts: { icon: "part" },
	base: {
		root: {
			layout: "row",
			align: "center",
			justify: "center",
			height: 28,
			paddingX: 10,
			radius: "md",
			color: "fg",
			weight: "strong",
		},
		parts: { icon: { size: 16, color: "muted" } },
		states: {
			hover: { root: { backgroundOverlay: "hover" }, parts: { icon: { color: "fg" } } },
			pressed: { root: { backgroundOverlay: "pressed", scale: 0.96 } },
			focusVisible: { root: { focusRing: focusRing("accent", 2, -2) } },
		},
	},
	options: {
		variant: {
			default: "secondary",
			values: {
				primary: {
					root: { background: "fg", color: "bg" },
					states: { hover: { root: { background: mixSrgb("fg", 86, "bg") } } },
				},
				secondary: { root: { background: "key", color: "fg" } },
				ghost: { root: { background: "transparent", color: "muted" } },
				danger: {
					root: { background: "danger", color: "white" },
					states: { hover: { root: { background: "danger-hover" } } },
				},
			},
		},
	},
	flags: {
		iconOnly: { root: { size: 28, paddingX: 0 } },
	},
	states: {
		disabled: { root: { opacity: 0.46 } },
	},
	inert: ["disabled"],
})

const barkItem = bark.defineRecipe({
	primitive: "item",
	parts: {
		control: "part",
		title: { kind: "part", in: "control" },
		detail: { kind: "part", in: "control" },
		trailing: { kind: "slot", in: "control" },
		shortcut: { kind: "part", in: "control" },
	},
	base: {
		root: { layout: "column" },
		parts: {
			control: {
				layout: "row",
				align: "center",
				gap: 12,
				height: 40,
				paddingX: 10,
				radius: "md",
				color: "fg",
			},
			title: { maxWidth: pct(62), overflow: "clip" },
			detail: { grow: true, color: "muted" },
			trailing: { layout: "row", align: "center", color: "muted" },
			shortcut: {
				layout: "row",
				align: "center",
				justify: "center",
				height: 22,
				minWidth: 22,
				paddingX: 5,
				radius: "sm",
				background: alpha("fg", 0.04),
				color: "muted",
				ring: ring("line", 1),
				shadow: [shadowLayer(0, 1, 0, "line")], // kbd bottom lip!
			},
		},
	},
	states: {
		current: {
			parts: {
				control: {
					background: mixSrgb("accent", 16, "bg"),
					ring: ring(alpha("accent", 0.15), 1),
				},
				trailing: { color: "fg" },
				shortcut: { background: "card", color: "fg" },
			},
		},
	},
})

const barkTabBar = bark.defineRecipe({
	primitive: "tabBar",
	parts: {
		tab: { kind: "part", hoverGroup: true },
		tile: { kind: "part", in: "tab" },
		label: { kind: "part", in: "tab" },
	},
	base: {
		root: { layout: "column", rowGap: 2 },
		parts: {
			tab: { layout: "row", align: "center", gap: 10, height: 40, paddingX: 8, radius: px(11) },
			tile: {
				size: 28,
				radius: px(8),
				align: "center",
				justify: "center",
				backgroundGradient: linearGradient(145, [
					["amber", 0],
					["cedar", 0.7],
				]),
			},
			label: { shrink: true },
		},
		partStates: {
			tab: {
				hover: {
					root: { background: "hover" },
					parts: { tile: { scale: 1.06, rotate: -4 } },
				},
				selected: {
					parts: { tile: { scale: 1.06, rotate: -4 } },
				},
			},
		},
	},
})

const barkSearchField = bark.defineRecipe({
	primitive: "searchField",
	parts: {
		box: "part",
		input: { kind: "part", in: "box" },
		completion: { kind: "part", in: "box", layer: "overlay" },
	},
	base: {
		root: { layout: "row", align: "center", gap: 12, height: 52, paddingX: 16 },
		parts: {
			box: { grow: true, height: "full", justify: "center", overflow: "clip" },
			input: {
				width: "full",
				height: 52,
				fontSize: 17,
				caretColor: "accent",
				placeholderColor: "muted",
				selectionBackground: "accent",
				selectionColor: "bg",
			},
			completion: {
				pin: pinFill(),
				layout: "row",
				fontSize: 17,
				whitespace: "pre",
				pointerEvents: "none",
			},
		},
	},
})

// Extension recipe (`bark.themeSwatch`) with overlay delete button revealed on card hover!
const themeSwatchExt = bark.defineRecipe({
	extension: "bark.themeSwatch",
	hoverGroup: true,
	parts: {
		deleteBtn: { kind: "part", layer: "overlay" },
	},
	base: {
		root: {
			radius: "md",
			aspectRatio: 1.6,
			ring: ring(themed(lit("#00000024"), lit("#ffffff2e")), 0.5),
		},
		parts: {
			deleteBtn: {
				pin: pinAnchor("topEnd", { offsetX: 4, offsetY: 4 }),
				size: 20,
				radius: "full",
				background: lit("#00000094"),
				color: "white",
				opacity: 0,
			},
		},
		states: {
			hover: { root: { scale: 1.03 } },
			groupHover: { parts: { deleteBtn: { opacity: 1 } } },
		},
	},
})

// Named semantic role (`settings.companionBanner`) — replaces 4-level anonymous `ts:stack` forensics!
const companionBannerRole = bark.defineRecipe({
	role: "settings.companionBanner",
	base: {
		root: {
			layout: "row",
			justify: "between",
			align: "center",
			wrap: true,
			gap: 10,
			marginBottom: 14,
			paddingX: 14,
			paddingY: 12,
			radius: px(10),
			background: "key",
			divideColor: "fg-subtle",
		},
	},
})

// Surface 1: TopBar over a webpage — remaps ALL tokens to `bar-*` + sets `bar-scheme`!
const topBarSurface = bark.defineSurface({
	name: "topBar",
	colorScheme: { hostScheme: "bar-scheme", cssVar: "--bar-scheme" },
	tokens: {
		color: {
			fg: hostColor("bar-text"),
			muted: hostColor("bar-muted"),
			accent: hostColor("bar-accent"),
			hover: hostColor("bar-hover"),
			pressed: hostColor("bar-pressed"),
		},
	},
})

// Surface 2: Settings sheet — clean `replaceRecipe` for `button` (ZERO `delete a[...]`!)
const settingsSurface = bark.defineSurface({
	name: "settings",
	recipes: [
		bark.replaceRecipe(barkButton, {
			base: {
				root: {
					layout: "row",
					justify: "center",
					align: "center",
					height: 30,
					paddingX: 12,
					radius: "md",
					background: "settings-control",
					color: "fg",
					shadow: "card",
					host: { rune: { windowDrag: "none" } },
				},
				states: {
					hover: { root: { background: "key" } },
					pressed: { root: { scale: 0.96 } },
					focusVisible: { root: { focusRing: focusRing("muted", 2, 2) } },
				},
			},
			options: {
				variant: {
					default: "secondary",
					values: {
						secondary: {},
						primary: {
							root: { background: "fg", color: "bg", shadow: null },
							states: { hover: { root: { background: mixSrgb("fg", 86, "bg") } } },
						},
						ghost: { root: { background: "transparent", color: "muted", shadow: null } },
						danger: {
							root: { background: "danger", color: "white", shadow: null },
							states: { hover: { root: { background: "danger-hover" } } },
						},
					},
				},
			},
			states: { disabled: { root: { opacity: 0.46 } } },
			inert: ["disabled"],
		}),
	],
})

// Surface 3: Tab Switcher (`Switcher.ts` full port!) — exact fractional measurements & overlay favicon!
const switcherSurface = bark.defineSurface({
	name: "switcher",
	recipes: [
		bark.replaceRecipe(barkItem, {
			parts: {
				control: "part",
				thumb: { kind: "part", in: "control" },
				img: { kind: "part", in: "thumb" },
				title: { kind: "part", in: "control" },
				trailing: { kind: "slot", in: "control", layer: "overlay" },
			},
			base: {
				root: { layout: "column" },
				parts: {
					control: {
						layout: "column",
						width: 180,
						height: 158,
						paddingTop: 12,
						paddingStart: 11.5,
						paddingEnd: 11.5,
						paddingBottom: 0,
						radius: px(8),
					},
					thumb: {
						layout: "row",
						justify: "center",
						width: 158,
						height: 105,
						radius: px(6.5),
						background: "key",
						shadow: "card",
						overflow: "clip",
					},
					img: { width: "full", height: "full", objectFit: "cover", objectPosition: "top" },
					title: {
						layout: "row",
						align: "center",
						width: 158,
						height: 41,
						paddingStart: 26,
						paddingEnd: 2,
						fontSize: 14,
						weight: "strong",
					},
					trailing: {
						pin: pinAnchor("topStart", { offsetX: 13.5, offsetY: 129.5 }),
						size: 16,
					},
				},
			},
			states: {
				current: {
					parts: {
						control: { background: themed(lit("#00000012"), lit("#ffffff1c")) },
					},
				},
			},
		}),
	],
})

const barkSystem = bark.defineSystem({
	name: "bark",
	recipes: [barkButton, barkItem, barkTabBar, barkSearchField, themeSwatchExt, companionBannerRole],
	surfaces: [topBarSurface, settingsSurface, switcherSurface],
})

describe("Bark real-world multi-surface design pack (CSS + SwiftUI + JSON + Rune)", () => {
	it("resolves TopBar adaptive contrast symbolically with transitive re-evaluation and bar-scheme", () => {
		const theme = Effect.runSync(compileTheme(barkSystem, { colorMode: "symbolic" }))
		const derived = createDerivedRunePalette()

		// Base button uses ink-*
		const baseBtn = theme.resolveInteractive({ target: "button", options: { variant: "ghost" } })
		expect(serializeRuneColor(baseBtn.rest.color!)).toBe("ink-muted")
		expect(serializeRuneColor(baseBtn.hover!.set.backgroundOverlay!)).toBe("ink-hover")

		// Same button inside `topBar` surface automatically switches to `bar-*` + `bar-scheme`!
		const barBtn = theme.resolveInteractive({
			target: "button",
			surface: "topBar",
			options: { variant: "ghost" },
		})
		expect(serializeRuneColor(barBtn.rest.color!)).toBe("bar-muted")
		expect(serializeRuneColor(barBtn.hover!.set.backgroundOverlay!)).toBe("bar-hover")
		expect(barBtn.rest.colorScheme).toEqual({ hostScheme: "bar-scheme", cssVar: "--bar-scheme" })

		// Derived token `fg-subtle` (`alpha(ref("fg"), 0.09)`) transitively tracks `bar-text` inside `topBar`!
		expect(serializeRuneColor(theme.resolveColor("fg-subtle", { surface: "topBar" }))).toBe(
			"bar-text@0.09",
		)
		expect(serializeRuneColor(theme.resolveColor("fg-subtle"))).toBe("ink-text@0.09")

		// Rune attributes preserve `bar-*` symbols and `shadowScheme: "bar-scheme"` for O(1) theme drag!
		const barAttrs = toRuneAttrs(barBtn, derived)
		expect(barAttrs.color).toBe("bar-muted")
		expect(barAttrs.hover).toBe("bar-hover")
		expect(barAttrs.press).toBe("bar-pressed")
		expect(barAttrs.pressScale).toBe("0.96")
		expect(barAttrs.focusRing).toBe("2 -2 bar-accent")
	})

	it("replaces button cleanly in Settings and drives tabBar tile hover tilt (`hotPose`) without DOM forensics", () => {
		const theme = Effect.runSync(compileTheme(barkSystem, { colorMode: "symbolic" }))

		// Settings primary button: shadow cleared (`null`), height 30, hoverFill sRGB mix!
		const primary = theme.resolveInteractive({
			target: "button",
			surface: "settings",
			options: { variant: "primary" },
		})
		expect(primary.rest.height).toBe(30)
		expect(primary.rest.shadow).toBeUndefined()
		const primaryAttrs = toRuneAttrs(primary)
		expect(primaryAttrs.fill).toBe("ink-text")
		expect(primaryAttrs.color).toBe("ink-palette")
		expect(primaryAttrs.hoverFill).toBe("ink-text+ink-palette@0.86")
		expect(primaryAttrs.drag).toBeUndefined()
		expect(primaryAttrs.windowDrag).toBe("none")

		// Settings secondary button keeps card shadow and dual-scheme symbolic settings-control fill!
		const secondary = theme.resolveInteractive({
			target: "button",
			surface: "settings",
			options: { variant: "secondary" },
		})
		const secondaryAttrs = toRuneAttrs(secondary)
		expect(secondaryAttrs.fill).toBe("ink-palette+#ffffffff@0.2|#ffffff1a")
		expect(secondaryAttrs.shadow).toBe("card")
		expect(secondaryAttrs.hoverFill).toBe("ink-key")

		// TabBar tile exposes `ownerHover` (`hotPose: "1.06 -4"`) when its owner `tab` is hovered!
		const tile = theme.resolveInteractive({ target: "tabBar", part: "tile" })
		expect(tile.ownerHover?.set.scale).toBe(1.06)
		expect(tile.ownerHover?.set.rotate).toBe(-4)
		expect(toRuneAttrs(tile).hotPose).toBe("1.06 -4")
	})

	it("expresses Tab Switcher (`Switcher.ts`) and Palette `item` + `kbd` lip 1:1 with zero resets", () => {
		const theme = Effect.runSync(compileTheme(barkSystem, { colorMode: "symbolic" }))

		// Switcher card in `switcher` surface
		const card = theme.resolveInteractive({
			target: "item",
			surface: "switcher",
			part: "control",
			states: ["current"],
		})
		const cardAttrs = toRuneAttrs(card)
		expect(cardAttrs.width).toBe("180")
		expect(cardAttrs.height).toBe("158")
		expect(cardAttrs["padding-left"]).toBe("11.5")
		expect(cardAttrs.fill).toBe("#00000012|#ffffff1c")

		// Switcher thumbnail image fit + pinned overlay favicon
		const imgAttrs = toRuneAttrs(
			theme.resolveInteractive({ target: "item", surface: "switcher", part: "img" }),
		)
		expect(imgAttrs.fit).toBe("cover")
		expect(imgAttrs.fitAt).toBe("top")
		const favAttrs = toRuneAttrs(
			theme.resolveInteractive({ target: "item", surface: "switcher", part: "trailing" }),
		)
		expect(favAttrs.absolute).toBe("1")
		expect(favAttrs.left).toBe("13.5")
		expect(favAttrs.top).toBe("129.5")

		// Palette `kbd` shortcut cap composes `ring` + bottom bevel `shadow`!
		const kbdAttrs = toRuneAttrs(theme.resolveInteractive({ target: "item", part: "shortcut" }))
		expect(kbdAttrs.ring).toBe("ink-line")
		expect(kbdAttrs.ringWidth).toBe("1")
		expect(kbdAttrs.shadows).toBe("0 1 0 0 ink-line")
	})

	it("compiles Bark cleanly to CSS (@scope donuts + transitive surface tokens), SwiftUI, and JSON v3 symbolic", () => {
		const css = Effect.runSync(generateCss(barkSystem, { layers: true }))
		// Mutated token zero-specificity reset + transitive re-emission of `fg-subtle` on `topBar`!
		expect(css).toContain(":where([data-ts-surface])")
		expect(css).toContain('[data-ts-surface="topBar"]')
		expect(css).toContain("color-scheme: var(--bar-scheme, light);")
		expect(css).toContain("--ts-color-fg: var(--ts-host-color-bar-text);")
		expect(css).toContain(
			"--ts-color-fg-subtle: color-mix(in oklab, var(--ts-color-fg) 9%, transparent);",
		)
		// Mutually-exclusive `@scope` donut partitioning with self + descendant selectors!
		expect(css).toContain('@scope ([data-ts-surface="settings"]) to (:scope [data-ts-surface])')
		expect(css).toContain(':where(:scope)[data-ts="button"], [data-ts="button"]')
		expect(css).toContain('@scope ([data-ts-surface="switcher"]) to (:scope [data-ts-surface])')
		// Extension + role recipes compiled cleanly
		expect(css).toContain('[data-ts="ext"][data-ext="bark.themeSwatch"]')
		expect(css).toContain('[data-ts-role="settings.companionBanner"]')

		// SwiftUI codegen with SurfaceID, Surfaces.colors, Environment, and Recipes.resolve
		const swift = Effect.runSync(generateSwift(barkSystem, { appleTarget: "modern" }))
		expect(swift).toContain("public enum BarkTheme")
		expect(swift).toContain('case topBar = "topBar"')
		expect(swift).toContain('case settings = "settings"')
		expect(swift).toContain('case switcher = "switcher"')
		expect(swift).toContain("public enum Surfaces")
		expect(swift).toContain("var tesseraSurface: BarkTheme.SurfaceID")
		expect(swift).toContain("func tesseraSurface(_ surface: BarkTheme.SurfaceID)")

		// Read without retaining the source system or its expression graph.
		const decoded = Effect.runSync(
			generateJson(barkSystem).pipe(
				Effect.flatMap(readJson),
				Effect.flatMap((program) => compileTheme(program, { colorMode: "symbolic" })),
			),
		)
		expect(decoded.resolveColor("fg")).toMatchObject({ kind: "host", token: "ink-text" })
		expect(decoded.resolveColor("fg", { surface: "topBar" })).toMatchObject({
			kind: "host",
			token: "bar-text",
		})
		expect(decoded.resolveColor("fg-subtle", { surface: "topBar" })).toMatchObject({
			kind: "alpha",
			of: { kind: "host", token: "bar-text" },
			alpha: 0.09,
		})
	})

	it("extends Hazel via `extendSystem` so Bark Widgets reuse Hazel recipes in symbolic mode (zero hand-porting!)", () => {
		const barkWidgets = extendSystem(hazelSystem, {
			name: "bark-widgets",
			tokens: {
				hostColor: {
					"ink-text": { fallback: themed(lit("#18181b"), lit("#fafafa")) },
					"ink-muted": { fallback: themed(lit("#52525b"), lit("#a1a1aa")) },
					"ink-accent": { fallback: same(lit("#6938ef")) },
					"ink-palette": { fallback: themed(lit("#ffffff"), lit("#1e1e1e")) },
					"bar-text": { fallback: themed(lit("#000000"), lit("#ffffff")) },
					"bar-accent": { fallback: themed(lit("#000000"), lit("#ffffff")) },
				},
			},
			configure: (b) => ({
				surfaces: [
					b.defineSurface({
						name: "widget",
						tokens: {
							color: {
								fg: hostColor("ink-text"),
								"muted-fg": hostColor("ink-muted"),
								primary: hostColor("ink-accent"),
								"primary-fg": hostColor("ink-palette"),
								bg: hostColor("ink-palette"),
							},
						},
					}),
					b.defineSurface({
						name: "widgetBar",
						extends: "widget",
						tokens: {
							color: {
								fg: hostColor("bar-text"),
								primary: hostColor("bar-accent"),
							},
						},
					}),
				],
			}),
		})

		const compiled = Effect.runSync(compileTheme(barkWidgets, { colorMode: "symbolic" }))
		const derived = createDerivedRunePalette()

		// Hazel's `ts:button` recipe resolves directly in Bark's `widget` and `widgetBar` surfaces!
		const widgetBtn = compiled.resolveInteractive({
			target: "button",
			surface: "widget",
			options: { variant: "primary", size: "regular" },
			sizeClass: "compact",
		})
		expect(serializeRuneColor(widgetBtn.rest.background!)).toBe("ink-accent")
		expect(serializeRuneColor(widgetBtn.rest.color!)).toBe("ink-palette")
		expect(widgetBtn.rest.minHeight).toBe(40)

		const barBtn = compiled.resolveInteractive({
			target: "button",
			surface: "widgetBar",
			options: { variant: "primary", size: "regular" },
			sizeClass: "compact",
		})
		expect(serializeRuneColor(barBtn.rest.background!)).toBe("bar-accent")
		expect(serializeRuneColor(barBtn.rest.color!)).toBe("ink-palette")

		// Hover (`mix(black, 10, primary)` in Oklab) interns cleanly into derived palette for O(1) theme drag!
		const attrs = toRuneAttrs(widgetBtn, derived)
		expect(attrs.fill).toBe("ink-accent")
		expect(attrs.hoverFill).toMatch(/^ts-derived-/)
		const eval1 = derived.evaluateAll({ "ink-accent": parseColor("#6938ef") }, "light")
		const eval2 = derived.evaluateAll({ "ink-accent": parseColor("#099250") }, "light")
		expect(eval1[attrs.hoverFill!]).not.toBe(eval2[attrs.hoverFill!])
	})
})
