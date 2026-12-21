import { alpha, defineTokens, mix, type ShadowLayer } from "@mapletechlabs/tessera/style"

const sh = (
	x: number,
	y: number,
	blur: number,
	spread: number,
	color: `oklch(${string})` | `rgba(${string})` | `#${string}`,
	inset = false,
): ShadowLayer<`oklch(${string})` | `rgba(${string})` | `#${string}`> => ({
	x,
	y,
	blur,
	...(spread !== 0 ? { spread } : {}),
	color,
	...(inset ? { inset: true } : {}),
})

/**
 * Tessera UI design tokens for Tessera — faithful to https://tessera.dev/ui across Web and SwiftUI.
 *
 * Signature visual traits:
 * - High-contrast neutral monochrome primary (`neutral-800` light / `neutral-100` dark)
 * - Translucent borders (`black/8%` light, `white/6%` dark) that stay crisp on any surface
 * - Paired semantic status ramps (`destructive`, `info`, `success`, `warning`) with `*-foreground`
 * - Responsive typography (`compact` mobile/touch -> `regular` desktop/macOS)
 * - Subtle inset highlight + bottom depth shadows (`control`, `surface`, `xs`..`lg`)
 */
export const kitTokens = defineTokens({
	palette: {
		white: "#ffffff",
		black: "#000000",
		"neutral-50": "oklch(98.5% 0 0)",
		"neutral-100": "oklch(97% 0 0)",
		"neutral-200": "oklch(92.2% 0 0)",
		"neutral-300": "oklch(87% 0 0)",
		"neutral-400": "oklch(70.8% 0 0)",
		"neutral-500": "oklch(55.6% 0 0)",
		"neutral-600": "oklch(43.9% 0 0)",
		"neutral-700": "oklch(37.1% 0 0)",
		"neutral-800": "oklch(26.9% 0 0)",
		"neutral-900": "oklch(20.5% 0 0)",
		"neutral-950": "oklch(14.5% 0 0)",
		"red-400": "oklch(70.4% 0.191 22.216)",
		"red-500": "oklch(63.7% 0.237 25.331)",
		"red-600": "oklch(57.7% 0.245 27.325)",
		"red-700": "oklch(50.5% 0.213 27.518)",
		"blue-400": "oklch(70.7% 0.165 254.624)",
		"blue-500": "oklch(62.3% 0.214 259.815)",
		"blue-600": "oklch(54.6% 0.245 262.881)",
		"blue-700": "oklch(48.8% 0.243 264.376)",
		"emerald-400": "oklch(76.5% 0.177 163.223)",
		"emerald-500": "oklch(69.6% 0.17 162.48)",
		"emerald-600": "oklch(59.6% 0.145 163.225)",
		"emerald-700": "oklch(50.8% 0.118 165.612)",
		"amber-400": "oklch(82.8% 0.189 84.429)",
		"amber-500": "oklch(76.9% 0.188 70.08)",
		"amber-600": "oklch(66.6% 0.179 58.318)",
		"amber-700": "oklch(55.5% 0.163 48.998)",
	},
	font: {
		sans: '"Inter", ui-sans-serif, system-ui, -apple-system, sans-serif, "Apple Color Emoji", "Segoe UI Emoji"',
		mono: '"Geist Mono", ui-monospace, "SF Mono", SFMono-Regular, Menlo, Consolas, monospace',
		features: '"cv02", "cv03", "cv04", "cv11"',
	},
	weight: { regular: 400, medium: 500, semibold: 600, bold: 700 },
	text: {
		body: {
			compact: { size: 15, lineHeight: 22, tracking: -0.1 },
			regular: { size: 14, lineHeight: 20, tracking: -0.08 },
		},
		sm: {
			compact: { size: 14, lineHeight: 20 },
			regular: { size: 13, lineHeight: 18 },
		},
		xs: {
			compact: { size: 12, lineHeight: 16 },
			regular: { size: 12, lineHeight: 16 },
		},
		micro: { size: 11, lineHeight: 14 },
		label: {
			compact: { size: 15, lineHeight: 20, tracking: -0.08 },
			regular: { size: 14, lineHeight: 20, tracking: -0.08 },
			weight: 500,
		},
		title: {
			compact: { size: 17, lineHeight: 24, tracking: -0.2 },
			regular: { size: 16, lineHeight: 22, tracking: -0.2 },
			weight: 600,
		},
		heading: {
			compact: { size: 20, lineHeight: 28, tracking: -0.32 },
			regular: { size: 18, lineHeight: 26, tracking: -0.28 },
			weight: 600,
		},
		display: {
			compact: { size: 26, lineHeight: 32, tracking: -0.52 },
			regular: { size: 24, lineHeight: 30, tracking: -0.48 },
			weight: 600,
		},
		code: { font: "mono", size: 13, lineHeight: 18 },
		kbd: { size: 11, lineHeight: 16, numeric: true, weight: 500 },
		overline: { size: 11, lineHeight: 16, tracking: 0.45, uppercase: true, weight: 500 },
	},
	space: {
		0: 0,
		px: 1,
		"0.5": 2,
		1: 4,
		"1.5": 6,
		2: 8,
		"2.5": 10,
		3: 12,
		"3.5": 14,
		4: 16,
		5: 20,
		6: 24,
		7: 28,
		8: 32,
		9: 36,
		10: 40,
		11: 44,
		12: 48,
		14: 56,
		16: 64,
		20: 80,
		24: 96,
	},
	radius: {
		none: 0,
		xs: 4,
		sm: 6,
		md: 8,
		lg: 10,
		xl: 12,
		"2xl": 16,
		"3xl": 20,
		full: 9999,
	},
	duration: { micro: 90, fast: 150, normal: 200, slow: 300 },
	easing: {
		out: [0.23, 1, 0.32, 1],
		inOut: [0.77, 0, 0.175, 1],
		in: [0.4, 0, 1, 1],
		standard: [0.4, 0, 0.2, 1],
	},
	keyframes: {
		fade: [{ at: 0, opacity: 0 }, { at: 1, opacity: 1 }],
		fadeOut: [{ at: 0, opacity: 1 }, { at: 1, opacity: 0 }],
		scaleIn: [{ at: 0, opacity: 0, scale: 0.96 }, { at: 1, opacity: 1, scale: 1 }],
		slideUp: [{ at: 0, opacity: 0, y: 8 }, { at: 1, opacity: 1, y: 0 }],
		pulse: [{ at: 0, opacity: 0.45 }, { at: 0.5, opacity: 0.9 }, { at: 1, opacity: 0.45 }],
	},
	shadow: {
		control: {
			light: [
				sh(0, 1, 0, 0, "oklch(1 0 0 / 0.16)", true),
				sh(0, 1, 2, 0, "oklch(0 0 0 / 0.06)"),
			],
			dark: [
				sh(0, -1, 0, 0, "oklch(0 0 0 / 0.12)", true),
				sh(0, 1, 2, 0, "oklch(0 0 0 / 0.24)"),
			],
		},
		surface: {
			light: [
				sh(0, 1, 0, 0, "oklch(0 0 0 / 0.04)"),
				sh(0, 1, 2, 0, "oklch(0 0 0 / 0.05)"),
			],
			dark: [
				sh(0, 1, 0, 0, "oklch(1 0 0 / 0.06)", true),
				sh(0, 1, 2, 0, "oklch(0 0 0 / 0.28)"),
			],
		},
		xs: {
			light: [sh(0, 1, 2, 0, "oklch(0 0 0 / 0.05)")],
			dark: [sh(0, 1, 2, 0, "oklch(0 0 0 / 0.28)")],
		},
		sm: {
			light: [
				sh(0, 1, 2, -1, "oklch(0 0 0 / 0.06)"),
				sh(0, 1, 3, 0, "oklch(0 0 0 / 0.06)"),
			],
			dark: [
				sh(0, 1, 0, 0, "oklch(1 0 0 / 0.05)", true),
				sh(0, 1, 3, 0, "oklch(0 0 0 / 0.35)"),
			],
		},
		md: {
			light: [
				sh(0, 2, 4, -2, "oklch(0 0 0 / 0.05)"),
				sh(0, 8, 20, -4, "oklch(0 0 0 / 0.1)"),
			],
			dark: [
				sh(0, 1, 0, 0, "oklch(1 0 0 / 0.06)", true),
				sh(0, 8, 20, -4, "oklch(0 0 0 / 0.48)"),
			],
		},
		lg: {
			light: [
				sh(0, 4, 8, -4, "oklch(0 0 0 / 0.06)"),
				sh(0, 18, 40, -8, "oklch(0 0 0 / 0.14)"),
			],
			dark: [
				sh(0, 1, 0, 0, "oklch(1 0 0 / 0.06)", true),
				sh(0, 18, 40, -8, "oklch(0 0 0 / 0.6)"),
			],
		},
	},
	breakpoint: { regular: 768 },
	reducedMotion: "instant",
})
	.extend((t, p) => ({
		color: {
			background: {
				light: p.white,
				dark: mix(p["neutral-950"], p.white, 0.05, { space: "srgb" }),
			},
			foreground: { light: p["neutral-800"], dark: p["neutral-100"] },
			primary: { light: p["neutral-800"], dark: p["neutral-100"] },
			"primary-foreground": { light: p["neutral-50"], dark: p["neutral-800"] },
			secondary: { light: alpha(p.black, 0.04), dark: alpha(p.white, 0.04) },
			"secondary-foreground": { light: p["neutral-800"], dark: p["neutral-100"] },
			muted: { light: alpha(p.black, 0.04), dark: alpha(p.white, 0.04) },
			"muted-strong": { light: alpha(p.black, 0.07), dark: alpha(p.white, 0.08) },
			"muted-foreground": {
				light: mix(p["neutral-500"], p.black, 0.1, { space: "srgb" }),
				dark: mix(p["neutral-500"], p.white, 0.1, { space: "srgb" }),
			},
			accent: { light: alpha(p.black, 0.04), dark: alpha(p.white, 0.04) },
			"accent-hover": { light: alpha(p.black, 0.065), dark: alpha(p.white, 0.075) },
			"accent-foreground": { light: p["neutral-800"], dark: p["neutral-100"] },
			destructive: {
				light: p["red-500"],
				dark: mix(p["red-500"], p.white, 0.1, { space: "srgb" }),
			},
			"destructive-on-solid": p.white,
			"destructive-foreground": { light: p["red-700"], dark: p["red-400"] },
			"destructive-subtle": { light: alpha(p["red-500"], 0.08), dark: alpha(p["red-500"], 0.16) },
			"destructive-border": { light: alpha(p["red-500"], 0.32), dark: alpha(p["red-500"], 0.36) },
			info: p["blue-500"],
			"info-foreground": { light: p["blue-700"], dark: p["blue-400"] },
			"info-subtle": { light: alpha(p["blue-500"], 0.08), dark: alpha(p["blue-500"], 0.16) },
			"info-border": { light: alpha(p["blue-500"], 0.32), dark: alpha(p["blue-500"], 0.36) },
			success: p["emerald-500"],
			"success-foreground": { light: p["emerald-700"], dark: p["emerald-400"] },
			"success-subtle": { light: alpha(p["emerald-500"], 0.08), dark: alpha(p["emerald-500"], 0.16) },
			"success-border": { light: alpha(p["emerald-500"], 0.32), dark: alpha(p["emerald-500"], 0.36) },
			warning: p["amber-500"],
			"warning-foreground": { light: p["amber-700"], dark: p["amber-400"] },
			"warning-subtle": { light: alpha(p["amber-500"], 0.08), dark: alpha(p["amber-500"], 0.16) },
			"warning-border": { light: alpha(p["amber-500"], 0.32), dark: alpha(p["amber-500"], 0.36) },
			border: { light: alpha(p.black, 0.08), dark: alpha(p.white, 0.06) },
			"border-strong": { light: alpha(p.black, 0.14), dark: alpha(p.white, 0.12) },
			input: { light: alpha(p.black, 0.1), dark: alpha(p.white, 0.08) },
			"input-surface": { light: p.white, dark: alpha(p.white, 0.04) },
			"input-hover": { light: alpha(p.black, 0.02), dark: alpha(p.white, 0.07) },
			ring: { light: p["neutral-400"], dark: p["neutral-500"] },
			scrim: { light: alpha(p.black, 0.32), dark: alpha(p.black, 0.56) },
			frame: { light: alpha(p.black, 0.03), dark: alpha(p.white, 0.03) },
			thumb: { light: p.white, dark: p["neutral-900"] },
			sidebar: {
				light: p["neutral-50"],
				dark: mix(p["neutral-950"], p.white, 0.03, { space: "srgb" }),
			},
			"sidebar-primary": { light: p["neutral-800"], dark: p["neutral-100"] },
			"sidebar-primary-foreground": { light: p["neutral-50"], dark: p["neutral-800"] },
			"sidebar-accent": { light: alpha(p.black, 0.04), dark: alpha(p.white, 0.04) },
			"sidebar-accent-foreground": { light: p["neutral-800"], dark: p["neutral-100"] },
			"sidebar-border": { light: alpha(p.black, 0.06), dark: alpha(p.white, 0.05) },
			"sidebar-ring": p["neutral-400"],
		},
		motion: {
			fadeIn: { keyframes: t.keyframes.fade, duration: t.duration.fast, easing: t.easing.out },
			fadeOut: { keyframes: t.keyframes.fadeOut, duration: t.duration.fast, easing: t.easing.in },
			scaleIn: { keyframes: t.keyframes.scaleIn, duration: t.duration.normal, easing: t.easing.out },
			slideUp: { keyframes: t.keyframes.slideUp, duration: t.duration.normal, easing: t.easing.out },
			skeleton: { keyframes: t.keyframes.pulse, duration: t.duration.slow, easing: t.easing.inOut },
		},
	}))
	.extend((t, p) => ({
		color: {
			card: {
				light: p.white,
				dark: mix(t.color.background, p.white, 0.025, { space: "srgb" }),
			},
			"card-foreground": t.color.foreground,
			popover: {
				light: p.white,
				dark: mix(t.color.background, p.white, 0.035, { space: "srgb" }),
			},
			"popover-foreground": t.color.foreground,
			"primary-hover": alpha(t.color.primary, 0.9),
			"secondary-hover": { light: alpha(p.black, 0.07), dark: alpha(p.white, 0.08) },
			"destructive-hover": alpha(t.color.destructive, 0.9),
			"sidebar-foreground": {
				light: mix(p["neutral-800"], t.color.sidebar, 0.36, { space: "srgb" }),
				dark: mix(p["neutral-100"], t.color.sidebar, 0.36, { space: "srgb" }),
			},
		},
	}))
	.extend((t) => ({
		material: {
			popover: { kind: "glass", variant: "regular", fallback: t.color.popover },
			sheet: { kind: "glass", variant: "regular", fallback: t.color.popover },
			toast: { kind: "glass", variant: "regular", fallback: t.color.popover },
		},
	}))

export type KitTokenSchema = typeof kitTokens extends import("@mapletechlabs/tessera/style").TokenSystem<
	infer S extends import("@mapletechlabs/tessera/style").TokenSchema
>
	? S
	: never
