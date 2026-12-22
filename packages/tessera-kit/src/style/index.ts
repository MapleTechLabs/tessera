/**
 * `@mapletechlabs/tessera-kit/style` — Strict token-closed Tessera UI Design System for Tessera.
 *
 * Exports:
 * - `kit`        — strict `DesignSystem<"tessera-kit">` + bound `screen`, `component`, `compose`, `mount`
 * - `kitTokens`  — Tessera UI `TokenSystem` (compiles to CSS, Swift 6, and JSON v4)
 * - `kitThemes`  — scoped themes (`light`, `dark`, `compact`, plus accent presets `blue`, `emerald`, `rose`, `violet`, `amber`)
 * - `kitStyles`  — complete strict stylesheet & `kit.variants(...)` for all 55 Tessera UI components
 * - `kitLayouts` — reusable `LayoutStyle<"tessera-kit">` presets safe for component `style` override slots
 */
import { bindDesignSystem } from "@mapletechlabs/tessera"
import { alpha, createDesignSystem } from "@mapletechlabs/tessera/style"
import { kitTokens } from "./tokens.ts"

const kitDesignSystem = createDesignSystem(kitTokens, {
	name: "tessera-kit",
	scales: {
		size: {
			hairline: 1,
			indicator: 2,
			barThin: 4,
			progressTrack: 6,
			meterTrack: 8,
			grabBarWidth: 36,
			grabBarHeight: 4,
			dotSm: 6,
			dot: 8,
			iconXs: 14,
			iconSm: 16,
			iconMd: 18,
			iconLg: 20,
			checkbox: 16,
			checkboxCompact: 18,
			radio: 16,
			radioDot: 6,
			kbdMin: 20,
			badgeSm: 18,
			badgeMd: 22,
			badgeLg: 26,
			switchThumbSm: 14,
			switchThumb: 16,
			switchThumbCompact: 18,
			switchTrackSmW: 30,
			switchTrackSmH: 18,
			switchTrackW: 34,
			switchTrackH: 20,
			switchTrackCompactW: 38,
			switchTrackCompactH: 22,
			controlXsCompact: 28,
			controlXs: 24,
			controlSmCompact: 32,
			controlSm: 28,
			controlMdCompact: 36,
			controlMd: 32,
			controlLgCompact: 40,
			controlLg: 36,
			controlXlCompact: 44,
			controlXl: 40,
			avatarXs: 24,
			avatarSm: 28,
			avatarMd: 32,
			avatarLg: 40,
			avatarXl: 48,
			otpSlot: 38,
			otpSlotH: 42,
			calendarDay: 32,
			textareaMin: 76,
			textareaLg: 112,
			skeletonLine: 14,
			skeletonBlock: 84,
			popoverMin: 220,
			popoverMax: 360,
			menuMin: 180,
			menuMax: 280,
			sidebarRail: 56,
			sidebarWidth: 256,
			sheetWidth: 384,
			sheetMaxWidth: 448,
			dialogMin: 320,
			dialogMax: 480,
			commandMax: 540,
			toastMin: 280,
			toastMax: 380,
			scrollListMax: 280,
			contentMax: 760,
			shellMax: 1120,
		},
		opacity: {
			subtle: 0.45,
			disabled: 0.64,
			muted: 0.72,
			icon: 0.8,
			hover: 0.9,
			full: 1,
		},
		scale: {
			press: 0.985,
			normal: 1,
		},
		zIndex: {
			base: 0,
			sticky: 10,
			dropdown: 20,
			overlay: 30,
			modal: 40,
			toast: 50,
		},
		focusRing: {
			default: { color: kitTokens.color.ring, width: 2, offset: 1 },
			tight: { color: kitTokens.color.ring, width: 2, offset: 0 },
		},
	},
})

/** Strict token-closed Tessera UI design system handle (`DesignSystem<"tessera-kit">` + bound screen/component/compose). */
export const kit = Object.freeze({
	...kitDesignSystem,
	...bindDesignSystem(kitDesignSystem),
})

const t = kit.tokens
const sz = kit.size
const op = kit.opacity
const sc = kit.scale
const fr = kit.focusRing
const z = kit.zIndex

// Opposite pins stretch an edge panel, so its length stays "auto" along the edge it hugs.
const edge = {
	right: { pin: { top: t.space[0], bottom: t.space[0], end: t.space[0] }, width: "full", height: "auto", maxHeight: "full" },
	left: { pin: { top: t.space[0], bottom: t.space[0], start: t.space[0] }, width: "full", height: "auto", maxHeight: "full" },
	top: { pin: { top: t.space[0], start: t.space[0], end: t.space[0] }, width: "full" },
	bottom: { pin: { bottom: t.space[0], start: t.space[0], end: t.space[0] }, width: "full" },
} as const
const inset = t.space[2]

export { kitTokens }
export type { KitTokenSchema } from "./tokens.ts"

export const kitThemes = {
	light: kit.createTheme({
		name: "kit-light",
		colorScheme: "light",
	}),
	dark: kit.createTheme({
		name: "kit-dark",
		colorScheme: "dark",
	}),
	compact: kit.createTheme({
		name: "kit-compact",
		space: { 1: 3, 2: 6, 3: 9, 4: 12, 5: 16, 6: 20 },
		duration: { micro: 60, fast: 100, normal: 140 },
	}),
	blue: kit.createTheme({
		name: "kit-blue",
		color: {
			primary: { light: "#2563EB", dark: "#3B82F6" },
			"primary-foreground": "#ffffff",
			"primary-hover": { light: "#1D4ED8", dark: "#60A5FA" },
			ring: { light: "#2563EB", dark: "#60A5FA" },
			"sidebar-primary": { light: "#2563EB", dark: "#3B82F6" },
			"sidebar-primary-foreground": "#ffffff",
		},
	}),
	emerald: kit.createTheme({
		name: "kit-emerald",
		color: {
			primary: { light: "#059669", dark: "#10B981" },
			"primary-foreground": "#ffffff",
			"primary-hover": { light: "#047857", dark: "#34D399" },
			ring: { light: "#059669", dark: "#34D399" },
			"sidebar-primary": { light: "#059669", dark: "#10B981" },
			"sidebar-primary-foreground": "#ffffff",
		},
	}),
	rose: kit.createTheme({
		name: "kit-rose",
		color: {
			primary: { light: "#E11D48", dark: "#F43F5E" },
			"primary-foreground": "#ffffff",
			"primary-hover": { light: "#BE123C", dark: "#FB7185" },
			ring: { light: "#E11D48", dark: "#FB7185" },
			"sidebar-primary": { light: "#E11D48", dark: "#F43F5E" },
			"sidebar-primary-foreground": "#ffffff",
		},
	}),
	violet: kit.createTheme({
		name: "kit-violet",
		color: {
			primary: { light: "#6D28D9", dark: "#8B5CF6" },
			"primary-foreground": "#ffffff",
			"primary-hover": { light: "#5B21B6", dark: "#A78BFA" },
			ring: { light: "#6D28D9", dark: "#A78BFA" },
			"sidebar-primary": { light: "#6D28D9", dark: "#8B5CF6" },
			"sidebar-primary-foreground": "#ffffff",
		},
	}),
	amber: kit.createTheme({
		name: "kit-amber",
		color: {
			primary: { light: "#B45309", dark: "#F59E0B" },
			"primary-foreground": { light: "#ffffff", dark: "#1C1917" },
			"primary-hover": { light: "#92400E", dark: "#FBBF24" },
			ring: { light: "#D97706", dark: "#FBBF24" },
			"sidebar-primary": { light: "#B45309", dark: "#F59E0B" },
			"sidebar-primary-foreground": { light: "#ffffff", dark: "#1C1917" },
		},
	}),
	pill: kit.createTheme({
		name: "kit-pill",
		radius: { xs: 6, sm: 10, md: 14, lg: 18, xl: 20, "2xl": 24 },
	}),
	sharp: kit.createTheme({
		name: "kit-sharp",
		radius: { xs: 1, sm: 2, md: 3, lg: 4, xl: 6, "2xl": 8 },
	}),
	// Soft accent preset using alpha helper on dark/light primary
	soft: kit.createTheme({
		name: "kit-soft",
		color: {
			accent: { light: alpha("#000000", 0.05), dark: alpha("#ffffff", 0.06) },
		},
	}),
} as const

export const kitStyles = kit.createStyles({
	// -------------------------------------------------------------------------
	// Typography
	// -------------------------------------------------------------------------
	text: kit.variants({
		base: {},
		variants: {
			role: {
				body: { text: t.text.body },
				sm: { text: t.text.sm },
				xs: { text: t.text.xs },
				micro: { text: t.text.micro },
				label: { text: t.text.label, fontWeight: t.weight.medium },
				title: { text: t.text.title, fontWeight: t.weight.semibold },
				heading: { text: t.text.heading, fontWeight: t.weight.semibold },
				display: { text: t.text.display, fontWeight: t.weight.semibold },
				code: { text: t.text.code, font: t.font.mono },
				kbd: { text: t.text.kbd, fontWeight: t.weight.medium },
				overline: { text: t.text.overline, fontWeight: t.weight.medium },
			},
			tone: {
				default: { color: t.color.foreground },
				inherit: {},
				muted: { color: t.color["muted-foreground"] },
				primary: { color: t.color.primary },
				onPrimary: { color: t.color["primary-foreground"] },
				destructive: { color: t.color["destructive-foreground"] },
				onDestructive: { color: t.color["destructive-on-solid"] },
				info: { color: t.color["info-foreground"] },
				success: { color: t.color["success-foreground"] },
				warning: { color: t.color["warning-foreground"] },
				sidebar: { color: t.color["sidebar-foreground"] },
			},
			weight: {
				regular: { fontWeight: t.weight.regular },
				medium: { fontWeight: t.weight.medium },
				semibold: { fontWeight: t.weight.semibold },
				bold: { fontWeight: t.weight.bold },
			},
			align: {
				start: { textAlign: "start" },
				center: { textAlign: "center" },
				end: { textAlign: "end" },
			},
			numeric: { true: { numeric: true } },
			truncate: { true: { truncate: true } },
			disabled: { true: { opacity: op.disabled } },
		},
		defaultVariants: {
			role: "body",
			tone: "default",
		},
	}),

	// -------------------------------------------------------------------------
	// Button (Tessera UI: 7 variants × 10 sizes, responsive compact -> regular)
	// -------------------------------------------------------------------------
	button: kit.variants({
		base: {
			layout: "inline-row",
			align: "center",
			justify: "center",
			shrink: 0,
			gap: t.space[2],
			whiteSpace: "nowrap",
			radius: t.radius.md,
			borderWidth: "hairline",
			borderColor: "transparent",
			fontWeight: t.weight.medium,
			cursor: "pointer",
			transition: { property: ["colors", "shadow", "transform", "opacity"], duration: t.duration.fast, easing: t.easing.out },
			press: { scale: sc.press },
			focusVisible: { focusRing: fr.default },
			disabled: { opacity: op.disabled, cursor: "not-allowed" },
		},
		variants: {
			variant: {
				default: {
					background: t.color.primary,
					borderColor: t.color.primary,
					color: t.color["primary-foreground"],
					shadow: t.shadow.control,
					hover: { background: t.color["primary-hover"] },
					press: { background: t.color["primary-hover"] },
				},
				outline: {
					background: t.color["input-surface"],
					borderColor: t.color.input,
					color: t.color.foreground,
					shadow: t.shadow.surface,
					hover: { background: t.color.accent, borderColor: t.color["border-strong"] },
					press: { background: t.color["accent-hover"] },
					selected: { background: t.color.accent, borderColor: t.color["border-strong"] },
				},
				secondary: {
					background: t.color.secondary,
					borderColor: "transparent",
					color: t.color["secondary-foreground"],
					hover: { background: t.color["secondary-hover"] },
					press: { background: t.color["secondary-hover"] },
					selected: { background: t.color["secondary-hover"] },
				},
				ghost: {
					background: "transparent",
					borderColor: "transparent",
					color: t.color.foreground,
					hover: { background: t.color.accent },
					press: { background: t.color["accent-hover"] },
					selected: { background: t.color.accent },
				},
				destructive: {
					background: t.color.destructive,
					borderColor: t.color.destructive,
					color: t.color["destructive-on-solid"],
					shadow: t.shadow.control,
					hover: { background: t.color["destructive-hover"] },
					press: { background: t.color["destructive-hover"] },
				},
				"destructive-outline": {
					background: t.color["input-surface"],
					borderColor: t.color.input,
					color: t.color["destructive-foreground"],
					shadow: t.shadow.surface,
					hover: { background: t.color["destructive-subtle"], borderColor: t.color["destructive-border"] },
					press: { background: t.color["destructive-subtle"] },
				},
				link: {
					background: "transparent",
					borderColor: "transparent",
					color: t.color.foreground,
					paddingX: t.space[1],
					hover: { opacity: op.muted },
					press: { scale: sc.normal },
				},
			},
			size: {
				xs: {
					height: sz.controlXsCompact,
					paddingX: t.space[2],
					gap: t.space[1],
					radius: t.radius.sm,
					text: t.text.xs,
					regular: { height: sz.controlXs },
				},
				sm: {
					height: sz.controlSmCompact,
					paddingX: t.space["2.5"],
					gap: t.space["1.5"],
					text: t.text.sm,
					regular: { height: sz.controlSm },
				},
				default: {
					height: sz.controlMdCompact,
					paddingX: t.space[3],
					text: t.text.body,
					regular: { height: sz.controlMd },
				},
				lg: {
					height: sz.controlLgCompact,
					paddingX: t.space["3.5"],
					text: t.text.body,
					regular: { height: sz.controlLg },
				},
				xl: {
					height: sz.controlXlCompact,
					paddingX: t.space[4],
					text: t.text.title,
					regular: { height: sz.controlXl, text: t.text.body },
				},
				"icon-xs": {
					width: sz.controlXsCompact,
					height: sz.controlXsCompact,
					paddingX: t.space[0],
					radius: t.radius.sm,
					text: t.text.xs,
					regular: { width: sz.controlXs, height: sz.controlXs },
				},
				"icon-sm": {
					width: sz.controlSmCompact,
					height: sz.controlSmCompact,
					paddingX: t.space[0],
					text: t.text.sm,
					regular: { width: sz.controlSm, height: sz.controlSm },
				},
				icon: {
					width: sz.controlMdCompact,
					height: sz.controlMdCompact,
					paddingX: t.space[0],
					text: t.text.body,
					regular: { width: sz.controlMd, height: sz.controlMd },
				},
				"icon-lg": {
					width: sz.controlLgCompact,
					height: sz.controlLgCompact,
					paddingX: t.space[0],
					text: t.text.body,
					regular: { width: sz.controlLg, height: sz.controlLg },
				},
				"icon-xl": {
					width: sz.controlXlCompact,
					height: sz.controlXlCompact,
					paddingX: t.space[0],
					text: t.text.title,
					regular: { width: sz.controlXl, height: sz.controlXl },
				},
			},
		},
		defaultVariants: {
			variant: "default",
			size: "default",
		},
	}),

	// -------------------------------------------------------------------------
	// Badge (Tessera UI: 8 variants × 3 sizes)
	// -------------------------------------------------------------------------
	badge: kit.variants({
		base: {
			layout: "inline-row",
			align: "center",
			justify: "center",
			shrink: 0,
			gap: t.space[1],
			radius: t.radius.sm,
			borderWidth: "hairline",
			borderColor: "transparent",
			fontWeight: t.weight.medium,
			whiteSpace: "nowrap",
		},
		variants: {
			variant: {
				default: {
					background: t.color.primary,
					color: t.color["primary-foreground"],
				},
				secondary: {
					background: t.color.secondary,
					color: t.color["secondary-foreground"],
				},
				outline: {
					background: t.color["input-surface"],
					borderColor: t.color.input,
					color: t.color.foreground,
				},
				destructive: {
					background: t.color.destructive,
					color: t.color["destructive-on-solid"],
				},
				error: {
					background: t.color["destructive-subtle"],
					color: t.color["destructive-foreground"],
				},
				info: {
					background: t.color["info-subtle"],
					color: t.color["info-foreground"],
				},
				success: {
					background: t.color["success-subtle"],
					color: t.color["success-foreground"],
				},
				warning: {
					background: t.color["warning-subtle"],
					color: t.color["warning-foreground"],
				},
			},
			size: {
				sm: {
					height: sz.badgeSm,
					paddingX: t.space["1.5"],
					radius: t.radius.xs,
					text: t.text.micro,
				},
				default: {
					height: sz.badgeMd,
					paddingX: t.space[2],
					text: t.text.xs,
				},
				lg: {
					height: sz.badgeLg,
					paddingX: t.space["2.5"],
					text: t.text.sm,
				},
			},
			pill: {
				true: { radius: t.radius.full },
			},
		},
		defaultVariants: {
			variant: "default",
			size: "default",
		},
	}),

	// -------------------------------------------------------------------------
	// Kbd, Separator, Skeleton, Spinner, Toggle, Toolbar
	// -------------------------------------------------------------------------
	kbd: {
		layout: "inline-row",
		align: "center",
		justify: "center",
		shrink: 0,
		minWidth: sz.kbdMin,
		height: sz.kbdMin,
		paddingX: t.space["1.5"],
		radius: t.radius.xs,
		background: t.color.muted,
		borderWidth: "hairline",
		borderColor: t.color.border,
		color: t.color["muted-foreground"],
		text: t.text.kbd,
	},
	kbdGroup: {
		layout: "inline-row",
		align: "center",
		gap: t.space[1],
	},
	separator: kit.variants({
		base: {
			shrink: 0,
			background: t.color.border,
		},
		variants: {
			orientation: {
				horizontal: { width: "full", height: sz.hairline },
				vertical: { width: sz.hairline, height: "full", minHeight: sz.iconSm },
			},
		},
		defaultVariants: { orientation: "horizontal" },
	}),
	separatorRow: {
		layout: "row",
		align: "center",
		gap: t.space[3],
		width: "full",
	},
	separatorLine: {
		grow: 1,
		height: sz.hairline,
		background: t.color.border,
	},
	skeleton: kit.variants({
		base: {
			background: t.color["muted-strong"],
			radius: t.radius.md,
			motion: { loop: t.motion.skeleton },
		},
		variants: {
			shape: {
				line: { width: "full", height: sz.skeletonLine, radius: t.radius.xs },
				block: { width: "full", height: sz.skeletonBlock, radius: t.radius.lg },
				circle: { width: sz.avatarLg, height: sz.avatarLg, radius: t.radius.full },
				pill: { width: sz.switchTrackCompactW, height: sz.badgeMd, radius: t.radius.full },
			},
		},
		defaultVariants: { shape: "line" },
	}),
	spinner: kit.variants({
		base: {
			layout: "inline-row",
			align: "center",
			justify: "center",
			shrink: 0,
			color: t.color["muted-foreground"],
			motion: { loop: t.motion.skeleton },
		},
		variants: {
			size: {
				xs: { width: sz.iconXs, height: sz.iconXs, text: t.text.micro },
				sm: { width: sz.iconSm, height: sz.iconSm, text: t.text.xs },
				default: { width: sz.iconMd, height: sz.iconMd, text: t.text.sm },
				lg: { width: sz.iconLg, height: sz.iconLg, text: t.text.body },
			},
		},
		defaultVariants: { size: "default" },
	}),
	toggle: kit.variants({
		base: {
			layout: "inline-row",
			align: "center",
			justify: "center",
			shrink: 0,
			gap: t.space[2],
			radius: t.radius.md,
			borderWidth: "hairline",
			borderColor: "transparent",
			fontWeight: t.weight.medium,
			color: t.color["muted-foreground"],
			cursor: "pointer",
			transition: { property: ["colors", "shadow"], duration: t.duration.fast, easing: t.easing.out },
			hover: { background: t.color.accent, color: t.color.foreground },
			selected: { background: t.color.accent, color: t.color.foreground },
			focusVisible: { focusRing: fr.default },
			disabled: { opacity: op.disabled, cursor: "not-allowed" },
		},
		variants: {
			variant: {
				default: { background: "transparent" },
				outline: {
					background: t.color["input-surface"],
					borderColor: t.color.input,
					shadow: t.shadow.surface,
					selected: {
						background: t.color.accent,
						borderColor: t.color["border-strong"],
						color: t.color.foreground,
					},
				},
			},
			size: {
				sm: { height: sz.controlSmCompact, paddingX: t.space[2], text: t.text.sm, regular: { height: sz.controlSm } },
				default: { height: sz.controlMdCompact, paddingX: t.space["2.5"], text: t.text.body, regular: { height: sz.controlMd } },
				lg: { height: sz.controlLgCompact, paddingX: t.space[3], text: t.text.body, regular: { height: sz.controlLg } },
			},
		},
		defaultVariants: { variant: "default", size: "default" },
	}),
	toggleGroup: kit.variants({
		base: {
			layout: "inline-row",
			align: "center",
			gap: t.space[1],
			padding: t.space["0.5"],
			radius: t.radius.lg,
			background: t.color.muted,
			borderWidth: "hairline",
			borderColor: t.color.border,
		},
		variants: {
			orientation: {
				horizontal: { layout: "inline-row" },
				vertical: { layout: "column", align: "stretch" },
			},
			variant: {
				default: {},
				outline: { background: "transparent", padding: t.space[0], borderColor: "transparent" },
			},
		},
		defaultVariants: { orientation: "horizontal", variant: "default" },
	}),
	toolbar: kit.variants({
		base: {
			layout: "row",
			align: "center",
			gap: t.space[1],
			padding: t.space[1],
			radius: t.radius.xl,
			background: t.color.card,
			borderWidth: "hairline",
			borderColor: t.color.border,
			shadow: t.shadow.xs,
		},
		variants: {
			orientation: {
				horizontal: { layout: "row", align: "center" },
				vertical: { layout: "column", align: "stretch" },
			},
		},
		defaultVariants: { orientation: "horizontal" },
	}),
	toolbarGroup: {
		layout: "row",
		align: "center",
		gap: t.space[1],
	},

	// -------------------------------------------------------------------------
	// Surfaces: Card, CardFrame, Frame, Group, Alert, Empty, Avatar, Progress, Meter, Table
	// -------------------------------------------------------------------------
	card: {
		layout: "column",
		background: t.color.card,
		color: t.color["card-foreground"],
		radius: t.radius["2xl"],
		borderWidth: "hairline",
		borderColor: t.color.border,
		shadow: t.shadow.surface,
		overflow: "clip",
	},
	cardHeader: {
		layout: "row",
		align: "start",
		justify: "between",
		gap: t.space[3],
		paddingX: t.space[6],
		paddingTop: t.space[6],
		paddingBottom: t.space[2],
	},
	cardHeaderText: {
		layout: "column",
		gap: t.space[1],
		grow: 1,
	},
	cardPanel: {
		layout: "column",
		gap: t.space[4],
		paddingX: t.space[6],
		paddingY: t.space[4],
	},
	cardFooter: {
		layout: "row",
		align: "center",
		justify: "between",
		gap: t.space[3],
		paddingX: t.space[6],
		paddingTop: t.space[2],
		paddingBottom: t.space[6],
	},
	cardFooterBordered: {
		layout: "row",
		align: "center",
		justify: "between",
		gap: t.space[3],
		paddingX: t.space[6],
		paddingY: t.space[4],
		background: t.color.frame,
		borderTop: { color: t.color.border, width: "hairline" },
	},
	frame: {
		layout: "column",
		gap: t.space[1],
		padding: t.space[1],
		radius: t.radius["2xl"],
		background: t.color.muted,
		borderWidth: "hairline",
		borderColor: t.color.border,
	},
	framePanel: {
		layout: "column",
		gap: t.space[4],
		padding: t.space[5],
		radius: t.radius.xl,
		background: t.color.card,
		color: t.color["card-foreground"],
		borderWidth: "hairline",
		borderColor: t.color.border,
		shadow: t.shadow.surface,
	},
	frameHeader: {
		layout: "row",
		align: "center",
		justify: "between",
		gap: t.space[3],
		paddingX: t.space[4],
		paddingY: t.space[3],
	},
	frameFooter: {
		layout: "row",
		align: "center",
		justify: "between",
		gap: t.space[3],
		paddingX: t.space[4],
		paddingY: t.space["2.5"],
	},
	group: kit.variants({
		base: {
			layout: "inline-row",
			align: "center",
			gap: t.space[1],
		},
		variants: {
			orientation: {
				horizontal: { layout: "inline-row", align: "center" },
				vertical: { layout: "column", align: "stretch" },
			},
			attached: {
				true: {
					gap: t.space[0],
					radius: t.radius.md,
					borderWidth: "hairline",
					borderColor: t.color.input,
					background: t.color["input-surface"],
					shadow: t.shadow.surface,
					overflow: "clip",
				},
			},
		},
		defaultVariants: { orientation: "horizontal", attached: false },
	}),
	groupText: {
		layout: "inline-row",
		align: "center",
		gap: t.space["1.5"],
		paddingX: t.space[3],
		height: sz.controlMdCompact,
		background: t.color.muted,
		color: t.color["muted-foreground"],
		text: t.text.sm,
		fontWeight: t.weight.medium,
		regular: { height: sz.controlMd },
	},
	alert: kit.variants({
		base: {
			layout: "row",
			align: "start",
			gap: t.space[3],
			paddingX: t.space[4],
			paddingY: t.space[3],
			radius: t.radius.xl,
			borderWidth: "hairline",
			width: "full",
		},
		variants: {
			variant: {
				default: {
					background: t.color.card,
					borderColor: t.color.border,
					color: t.color.foreground,
					shadow: t.shadow.xs,
				},
				info: {
					background: t.color["info-subtle"],
					borderColor: t.color["info-border"],
					color: t.color["info-foreground"],
				},
				success: {
					background: t.color["success-subtle"],
					borderColor: t.color["success-border"],
					color: t.color["success-foreground"],
				},
				warning: {
					background: t.color["warning-subtle"],
					borderColor: t.color["warning-border"],
					color: t.color["warning-foreground"],
				},
				error: {
					background: t.color["destructive-subtle"],
					borderColor: t.color["destructive-border"],
					color: t.color["destructive-foreground"],
				},
			},
		},
		defaultVariants: { variant: "default" },
	}),
	alertBody: {
		layout: "column",
		gap: t.space[1],
		grow: 1,
	},
	empty: {
		layout: "column",
		align: "center",
		justify: "center",
		gap: t.space[4],
		paddingX: t.space[6],
		paddingY: t.space[12],
		radius: t.radius["2xl"],
		borderWidth: "hairline",
		borderStyle: "dashed",
		borderColor: t.color.border,
		background: t.color.frame,
		width: "full",
	},
	emptyHeader: {
		layout: "column",
		align: "center",
		gap: t.space[2],
		maxWidth: sz.dialogMax,
	},
	emptyMedia: kit.variants({
		base: {
			layout: "inline-row",
			align: "center",
			justify: "center",
			shrink: 0,
		},
		variants: {
			variant: {
				default: { background: "transparent" },
				icon: {
					width: sz.controlLg,
					height: sz.controlLg,
					radius: t.radius.md,
					background: t.color.card,
					color: t.color.foreground,
					borderWidth: "hairline",
					borderColor: t.color.border,
					shadow: t.shadow.surface,
				},
			},
		},
		defaultVariants: { variant: "icon" },
	}),
	emptyContent: {
		layout: "row",
		align: "center",
		justify: "center",
		gap: t.space[2],
		wrap: true,
	},
	avatar: kit.variants({
		base: {
			layout: "inline-row",
			align: "center",
			justify: "center",
			shrink: 0,
			background: t.color.muted,
			color: t.color.foreground,
			borderWidth: "hairline",
			borderColor: t.color.border,
			fontWeight: t.weight.medium,
			overflow: "clip",
		},
		variants: {
			size: {
				xs: { width: sz.avatarXs, height: sz.avatarXs, text: t.text.micro },
				sm: { width: sz.avatarSm, height: sz.avatarSm, text: t.text.xs },
				default: { width: sz.avatarMd, height: sz.avatarMd, text: t.text.xs },
				lg: { width: sz.avatarLg, height: sz.avatarLg, text: t.text.sm },
				xl: { width: sz.avatarXl, height: sz.avatarXl, text: t.text.body },
			},
			shape: {
				circle: { radius: t.radius.full },
				square: { radius: t.radius.md },
			},
		},
		defaultVariants: { size: "default", shape: "circle" },
	}),
	avatarGroup: {
		layout: "inline-row",
		align: "center",
		gap: t.space[1],
	},
	avatarGroupCount: {
		layout: "inline-row",
		align: "center",
		justify: "center",
		width: sz.avatarMd,
		height: sz.avatarMd,
		radius: t.radius.full,
		background: t.color.muted,
		borderWidth: "hairline",
		borderColor: t.color.border,
		color: t.color["muted-foreground"],
		text: t.text.xs,
		fontWeight: t.weight.medium,
	},
	progressRoot: {
		layout: "column",
		gap: t.space[2],
		width: "full",
	},
	progressHeader: {
		layout: "row",
		align: "center",
		justify: "between",
		gap: t.space[2],
		width: "full",
	},
	progressTrack: {
		width: "full",
		height: sz.progressTrack,
		radius: t.radius.full,
		background: t.color.muted,
		overflow: "clip",
	},
	progressIndicator: kit.dynamic(
		{
			height: "full",
			radius: t.radius.full,
			background: t.color.primary,
		},
		(percent: number) => ({
			width: `${Math.max(0, Math.min(100, percent))}%`,
		}),
	),
	meterTrack: {
		width: "full",
		height: sz.meterTrack,
		radius: t.radius.full,
		background: t.color.muted,
		overflow: "clip",
	},
	meterIndicator: kit.variants({
		base: {
			height: "full",
			radius: t.radius.full,
		},
		variants: {
			tone: {
				default: { background: t.color.primary },
				success: { background: t.color.success },
				warning: { background: t.color.warning },
				error: { background: t.color.destructive },
				info: { background: t.color.info },
			},
		},
		defaultVariants: { tone: "default" },
	}),
	meterWidth: kit.dynamic((percent: number) => ({
		width: `${Math.max(0, Math.min(100, percent))}%`,
	})),
	tableContainer: kit.variants({
		base: {
			layout: "column",
			width: "full",
			overflow: "scrollX",
		},
		variants: {
			variant: {
				default: {
					background: t.color.card,
					radius: t.radius.xl,
					borderWidth: "hairline",
					borderColor: t.color.border,
				},
				frame: {
					background: t.color.card,
					radius: t.radius.xl,
					borderWidth: "hairline",
					borderColor: t.color.border,
					shadow: t.shadow.surface,
				},
			},
		},
		defaultVariants: { variant: "default" },
	}),
	tableHeader: {
		layout: "column",
		width: "full",
		background: t.color.frame,
		borderBottom: { color: t.color.border, width: "hairline" },
	},
	tableBody: {
		layout: "column",
		width: "full",
	},
	tableFooter: {
		layout: "column",
		width: "full",
		background: t.color.frame,
		borderTop: { color: t.color.border, width: "hairline" },
	},
	tableRow: kit.variants({
		base: {
			layout: "row",
			align: "center",
			width: "full",
			gap: t.space[2],
			paddingX: t.space[4],
			paddingY: t.space["2.5"],
			borderBottom: { color: t.color.border, width: "hairline" },
			transition: { property: "colors", duration: t.duration.micro, easing: t.easing.out },
			// A transform makes the row the containing block that tableRowHitArea fills.
			translateY: t.space[0],
		},
		variants: {
			selected: {
				true: { background: t.color.muted },
			},
			interactive: {
				true: {
					hover: { background: t.color.accent },
				},
			},
			head: {
				true: {
					paddingY: t.space[2],
					borderBottom: null,
				},
			},
		},
		defaultVariants: { selected: false, interactive: false, head: false },
	}),
	tableRowHitArea: { pin: "fill" },
	tableCellPress: {
		layout: "row",
		align: "center",
		width: "full",
		minWidth: t.space[0],
		gap: t.space[0],
		// Other controls in a row sit at 1, above the hit area. Joining them would raise it too.
		zIndex: null,
	},
	tableCell: {
		layout: "row",
		align: "center",
		grow: 1,
		width: "full",
		minWidth: t.space[0],
		gap: t.space[2],
	},
	tableCaption: {
		paddingX: t.space[4],
		paddingY: t.space["2.5"],
		color: t.color["muted-foreground"],
		text: t.text.xs,
	},

	// -------------------------------------------------------------------------
	// Forms: Input, Textarea, InputGroup, Field, Fieldset, Checkbox, Radio, Switch, Slider, NumberField, OTP, Calendar
	// -------------------------------------------------------------------------
	input: kit.variants({
		base: {
			layout: "row",
			align: "center",
			width: "full",
			minWidth: t.space[0],
			background: t.color["input-surface"],
			color: t.color.foreground,
			placeholderColor: t.color["muted-foreground"],
			caretColor: t.color.primary,
			radius: t.radius.md,
			borderWidth: "hairline",
			borderColor: t.color.input,
			shadow: t.shadow.surface,
			text: t.text.body,
			transition: { property: ["colors", "shadow"], duration: t.duration.fast, easing: t.easing.out },
			hover: { borderColor: t.color["border-strong"] },
			focusVisible: { focusRing: fr.default },
			focusWithin: { borderColor: t.color.ring },
			disabled: { opacity: op.disabled, cursor: "not-allowed" },
		},
		variants: {
			size: {
				sm: {
					height: sz.controlSmCompact,
					paddingX: t.space["2.5"],
					text: t.text.sm,
					regular: { height: sz.controlSm },
				},
				default: {
					height: sz.controlMdCompact,
					paddingX: t.space[3],
					regular: { height: sz.controlMd },
				},
				lg: {
					height: sz.controlLgCompact,
					paddingX: t.space["3.5"],
					regular: { height: sz.controlLg },
				},
			},
			invalid: {
				true: {
					borderColor: t.color.destructive,
					focusWithin: { borderColor: t.color.destructive },
				},
			},
			unstyled: {
				true: {
					background: "transparent",
					borderWidth: "none",
					borderColor: "transparent",
					shadow: null,
					paddingX: t.space[2],
				},
			},
		},
		defaultVariants: { size: "default", invalid: false, unstyled: false },
	}),
	textarea: kit.variants({
		base: {
			width: "full",
			minWidth: t.space[0],
			minHeight: sz.textareaMin,
			paddingX: t.space[3],
			paddingY: t.space[2],
			background: t.color["input-surface"],
			color: t.color.foreground,
			placeholderColor: t.color["muted-foreground"],
			caretColor: t.color.primary,
			radius: t.radius.md,
			borderWidth: "hairline",
			borderColor: t.color.input,
			shadow: t.shadow.surface,
			text: t.text.body,
			transition: { property: ["colors", "shadow"], duration: t.duration.fast, easing: t.easing.out },
			hover: { borderColor: t.color["border-strong"] },
			focusVisible: { focusRing: fr.default },
			focusWithin: { borderColor: t.color.ring },
			disabled: { opacity: op.disabled, cursor: "not-allowed" },
		},
		variants: {
			size: {
				sm: { minHeight: sz.textareaMin, paddingX: t.space["2.5"], text: t.text.sm },
				default: { minHeight: sz.textareaMin },
				lg: { minHeight: sz.textareaLg, paddingX: t.space["3.5"] },
			},
			invalid: {
				true: { borderColor: t.color.destructive },
			},
		},
		defaultVariants: { size: "default", invalid: false },
	}),
	inputGroup: kit.variants({
		base: {
			layout: "row",
			align: "center",
			width: "full",
			background: t.color["input-surface"],
			radius: t.radius.md,
			borderWidth: "hairline",
			borderColor: t.color.input,
			shadow: t.shadow.surface,
			overflow: "clip",
			transition: { property: ["colors", "shadow"], duration: t.duration.fast, easing: t.easing.out },
			hover: { borderColor: t.color["border-strong"] },
			focusWithin: { borderColor: t.color.ring, focusRing: fr.tight },
		},
		variants: {
			invalid: {
				true: { borderColor: t.color.destructive },
			},
		},
		defaultVariants: { invalid: false },
	}),
	inputGroupAddon: {
		layout: "inline-row",
		align: "center",
		gap: t.space["1.5"],
		paddingX: t.space["2.5"],
		shrink: 0,
		color: t.color["muted-foreground"],
		text: t.text.sm,
	},
	field: {
		layout: "column",
		gap: t.space["1.5"],
		width: "full",
	},
	fieldItem: {
		layout: "row",
		align: "center",
		gap: t.space["2.5"],
	},
	fieldset: {
		layout: "column",
		gap: t.space[4],
		padding: t.space[4],
		radius: t.radius.xl,
		borderWidth: "hairline",
		borderColor: t.color.border,
		background: t.color.card,
		width: "full",
	},
	form: {
		layout: "column",
		gap: t.space[4],
		width: "full",
	},
	checkboxRow: {
		layout: "inline-row",
		align: "start",
		gap: t.space["2.5"],
		cursor: "pointer",
		focusVisible: { focusRing: fr.default },
		disabled: { opacity: op.disabled, cursor: "not-allowed" },
	},
	checkboxBox: kit.variants({
		base: {
			layout: "inline-row",
			align: "center",
			justify: "center",
			shrink: 0,
			width: sz.checkboxCompact,
			height: sz.checkboxCompact,
			radius: t.radius.xs,
			borderWidth: "hairline",
			borderColor: t.color.input,
			background: t.color["input-surface"],
			shadow: t.shadow.xs,
			transition: { property: ["colors", "shadow"], duration: t.duration.fast, easing: t.easing.out },
			regular: { width: sz.checkbox, height: sz.checkbox },
		},
		variants: {
			checked: {
				true: {
					background: t.color.primary,
					borderColor: t.color.primary,
					color: t.color["primary-foreground"],
				},
				false: {},
			},
			invalid: {
				true: { borderColor: t.color.destructive },
			},
		},
		defaultVariants: { checked: false, invalid: false },
	}),
	radioOuter: kit.variants({
		base: {
			layout: "inline-row",
			align: "center",
			justify: "center",
			shrink: 0,
			width: sz.radio,
			height: sz.radio,
			radius: t.radius.full,
			borderWidth: "hairline",
			borderColor: t.color.input,
			background: t.color["input-surface"],
			shadow: t.shadow.xs,
			transition: { property: "colors", duration: t.duration.fast, easing: t.easing.out },
		},
		variants: {
			checked: {
				true: {
					background: t.color.primary,
					borderColor: t.color.primary,
				},
				false: {},
			},
			invalid: {
				true: { borderColor: t.color.destructive },
			},
		},
		defaultVariants: { checked: false, invalid: false },
	}),
	radioDot: {
		width: sz.radioDot,
		height: sz.radioDot,
		radius: t.radius.full,
		background: t.color["primary-foreground"],
	},
	switchRow: {
		layout: "row",
		align: "center",
		justify: "between",
		gap: t.space[3],
		cursor: "pointer",
		focusVisible: { focusRing: fr.default },
		disabled: { opacity: op.disabled, cursor: "not-allowed" },
	},
	switchTrack: kit.variants({
		base: {
			layout: "row",
			align: "center",
			shrink: 0,
			padding: t.space["0.5"],
			radius: t.radius.full,
			background: t.color.input,
			transition: { property: ["colors", "shadow"], duration: t.duration.normal, easing: t.easing.out },
		},
		variants: {
			size: {
				sm: { width: sz.switchTrackSmW, height: sz.switchTrackSmH },
				default: {
					width: sz.switchTrackCompactW,
					height: sz.switchTrackCompactH,
					regular: { width: sz.switchTrackW, height: sz.switchTrackH },
				},
			},
			checked: {
				true: { justify: "end", background: t.color.primary },
				false: { justify: "start" },
			},
		},
		defaultVariants: { size: "default", checked: false },
	}),
	switchThumb: kit.variants({
		base: {
			shrink: 0,
			radius: t.radius.full,
			background: t.color.thumb,
			shadow: t.shadow.xs,
		},
		variants: {
			size: {
				sm: { width: sz.switchThumbSm, height: sz.switchThumbSm },
				default: {
					width: sz.switchThumbCompact,
					height: sz.switchThumbCompact,
					regular: { width: sz.switchThumb, height: sz.switchThumb },
				},
			},
		},
		defaultVariants: { size: "default" },
	}),
	otpSlot: kit.variants({
		base: {
			layout: "inline-row",
			align: "center",
			justify: "center",
			width: sz.otpSlot,
			height: sz.otpSlotH,
			radius: t.radius.md,
			borderWidth: "hairline",
			borderColor: t.color.input,
			background: t.color["input-surface"],
			shadow: t.shadow.surface,
			color: t.color.foreground,
			text: t.text.title,
			font: t.font.mono,
		},
		variants: {
			active: {
				true: { borderColor: t.color.primary, ring: { color: t.color.ring, width: 1 } },
				false: {},
			},
			invalid: {
				true: { borderColor: t.color.destructive },
			},
		},
		defaultVariants: { active: false, invalid: false },
	}),
	calendar: {
		layout: "column",
		gap: t.space[3],
		padding: t.space[3],
		radius: t.radius.xl,
		background: t.color.card,
		borderWidth: "hairline",
		borderColor: t.color.border,
		shadow: t.shadow.surface,
	},
	calendarGrid: {
		layout: "grid",
		columns: 7,
		gap: t.space[1],
		width: "full",
	},
	calendarDay: kit.variants({
		base: {
			layout: "inline-row",
			align: "center",
			justify: "center",
			width: sz.calendarDay,
			height: sz.calendarDay,
			radius: t.radius.md,
			text: t.text.sm,
			color: t.color.foreground,
			cursor: "pointer",
			transition: { property: "colors", duration: t.duration.micro, easing: t.easing.out },
			hover: { background: t.color.accent },
			focusVisible: { focusRing: fr.default },
			disabled: { opacity: op.subtle, cursor: "not-allowed" },
		},
		variants: {
			state: {
				default: {},
				today: { background: t.color.muted, fontWeight: t.weight.semibold },
				selected: {
					background: t.color.primary,
					color: t.color["primary-foreground"],
					fontWeight: t.weight.medium,
					hover: { background: t.color["primary-hover"] },
				},
				inRange: {
					background: t.color.accent,
					color: t.color.foreground,
				},
				outside: {
					color: t.color["muted-foreground"],
					opacity: op.subtle,
				},
			},
		},
		defaultVariants: { state: "default" },
	}),

	// -------------------------------------------------------------------------
	// Navigation: Tabs, Accordion, Collapsible, Breadcrumb, Pagination, Sidebar
	// -------------------------------------------------------------------------
	tabs: kit.variants({
		base: {
			layout: "column",
			gap: t.space[3],
			width: "full",
		},
		variants: {
			orientation: {
				horizontal: { layout: "column" },
				vertical: { layout: "row", align: "start" },
			},
		},
		defaultVariants: { orientation: "horizontal" },
	}),
	tabsList: kit.variants({
		base: {
			layout: "inline-row",
			align: "center",
			gap: t.space["0.5"],
		},
		variants: {
			variant: {
				default: {
					padding: t.space["0.5"],
					radius: t.radius.md,
					background: t.color.muted,
					color: t.color["muted-foreground"],
				},
				underline: {
					padding: t.space[0],
					gap: t.space[1],
					borderBottom: { color: t.color.border, width: "hairline" },
					width: "full",
				},
			},
			orientation: {
				horizontal: { layout: "inline-row" },
				vertical: { layout: "column", align: "stretch" },
			},
		},
		defaultVariants: { variant: "default", orientation: "horizontal" },
	}),
	tabsTab: kit.variants({
		base: {
			layout: "inline-row",
			align: "center",
			justify: "center",
			gap: t.space["1.5"],
			fontWeight: t.weight.medium,
			color: t.color["muted-foreground"],
			cursor: "pointer",
			whiteSpace: "nowrap",
			transition: { property: ["colors", "shadow"], duration: t.duration.fast, easing: t.easing.out },
			hover: { color: t.color.foreground },
			focusVisible: { focusRing: fr.default },
			disabled: { opacity: op.disabled, cursor: "not-allowed" },
		},
		variants: {
			variant: {
				default: {
					radius: t.radius.sm,
					selected: {
						background: t.color.card,
						color: t.color.foreground,
						shadow: t.shadow.xs,
					},
				},
				underline: {
					radius: t.radius.xs,
					paddingBottom: t.space[2],
					selected: {
						color: t.color.foreground,
						borderBottom: { color: t.color.primary, width: "thick" },
					},
				},
			},
			size: {
				sm: { height: sz.controlXsCompact, paddingX: t.space[2], text: t.text.xs, regular: { height: sz.controlXs } },
				default: { height: sz.controlSmCompact, paddingX: t.space[3], text: t.text.sm, regular: { height: sz.controlSm } },
				lg: { height: sz.controlMdCompact, paddingX: t.space["3.5"], text: t.text.body, regular: { height: sz.controlMd } },
			},
		},
		defaultVariants: { variant: "default", size: "default" },
	}),
	tabsPanel: {
		layout: "column",
		gap: t.space[3],
		width: "full",
	},
	accordion: {
		layout: "column",
		width: "full",
	},
	accordionItem: {
		layout: "column",
		width: "full",
		borderBottom: { color: t.color.border, width: "hairline" },
	},
	accordionTrigger: {
		layout: "row",
		align: "center",
		justify: "between",
		gap: t.space[4],
		width: "full",
		paddingY: t.space[3],
		color: t.color.foreground,
		text: t.text.label,
		fontWeight: t.weight.medium,
		cursor: "pointer",
		hover: { opacity: op.hover },
		focusVisible: { focusRing: fr.default },
		disabled: { opacity: op.disabled, cursor: "not-allowed" },
	},
	accordionPanel: {
		layout: "column",
		gap: t.space[2],
		paddingBottom: t.space[4],
		color: t.color["muted-foreground"],
		text: t.text.body,
	},
	breadcrumbList: {
		layout: "row",
		align: "center",
		wrap: true,
		gap: t.space["1.5"],
		text: t.text.sm,
		color: t.color["muted-foreground"],
	},
	breadcrumbLink: {
		layout: "inline-row",
		align: "center",
		color: t.color["muted-foreground"],
		text: t.text.sm,
		cursor: "pointer",
		transition: { property: "colors", duration: t.duration.micro, easing: t.easing.out },
		hover: { color: t.color.foreground },
		focusVisible: { focusRing: fr.default },
	},
	paginationList: {
		layout: "row",
		align: "center",
		gap: t.space[1],
	},
	sidebarLayout: {
		layout: "row",
		align: "stretch",
		width: "full",
		background: t.color.background,
		color: t.color.foreground,
	},
	sidebar: kit.variants({
		base: {
			layout: "column",
			shrink: 0,
			background: t.color.sidebar,
			color: t.color["sidebar-foreground"],
			borderEnd: { color: t.color["sidebar-border"], width: "hairline" },
		},
		variants: {
			collapsed: {
				false: { width: sz.sidebarWidth },
				true: { width: sz.sidebarRail },
			},
			mobile: {
				false: {},
				true: {
					...edge.left,
					width: sz.sidebarWidth,
					padding: t.space[0],
					borderWidth: "none",
					shadow: t.shadow.lg,
					zIndex: z.modal,
				},
			},
		},
		defaultVariants: { collapsed: false, mobile: false },
	}),
	sidebarHeader: {
		layout: "column",
		gap: t.space[2],
		padding: t.space[3],
		borderBottom: { color: t.color["sidebar-border"], width: "hairline" },
	},
	sidebarContent: {
		layout: "column",
		gap: t.space[3],
		padding: t.space[2],
		grow: 1,
		overflow: "scrollY",
	},
	sidebarFooter: {
		layout: "column",
		gap: t.space[2],
		padding: t.space[3],
		borderTop: { color: t.color["sidebar-border"], width: "hairline" },
	},
	sidebarGroup: {
		layout: "column",
		gap: t.space[1],
		paddingY: t.space[1],
	},
	sidebarGroupLabel: {
		layout: "row",
		align: "center",
		justify: "between",
		paddingX: t.space[2],
		paddingY: t.space[1],
		color: t.color["muted-foreground"],
		text: t.text.overline,
	},
	sidebarMenuButton: {
		layout: "row",
		align: "center",
		justify: "between",
		gap: t.space[2],
		width: "full",
		paddingX: t.space["2.5"],
		paddingY: t.space["1.5"],
		radius: t.radius.md,
		color: t.color["sidebar-foreground"],
		text: t.text.sm,
		fontWeight: t.weight.medium,
		cursor: "pointer",
		transition: { property: "colors", duration: t.duration.micro, easing: t.easing.out },
		hover: { background: t.color["sidebar-accent"], color: t.color["sidebar-accent-foreground"] },
		selected: { background: t.color["sidebar-accent"], color: t.color["sidebar-accent-foreground"] },
		focusVisible: { focusRing: fr.default },
		disabled: { opacity: op.disabled, cursor: "not-allowed" },
	},
	sidebarSubMenu: {
		layout: "column",
		gap: t.space["0.5"],
		marginStart: t.space[3],
		paddingStart: t.space[2],
		borderStart: { color: t.color["sidebar-border"], width: "hairline" },
	},
	sidebarInset: {
		layout: "column",
		grow: 1,
		minWidth: t.space[0],
		background: t.color.background,
	},

	// -------------------------------------------------------------------------
	// Overlays: Dialog, AlertDialog, Sheet, Drawer, Popover, Menu, Select, Combobox, Command, Toast
	// -------------------------------------------------------------------------
	dialogPopup: {
		layout: "column",
		padding: t.space[0],
		background: t.color.popover,
		color: t.color["popover-foreground"],
		radius: t.radius["2xl"],
		borderWidth: "hairline",
		borderColor: t.color.border,
		shadow: t.shadow.lg,
		minWidth: sz.dialogMin,
		maxWidth: sz.dialogMax,
		width: "full",
		overflow: "clip",
		zIndex: z.modal,
	},
	dialogHeader: {
		layout: "column",
		gap: t.space["1.5"],
		paddingX: t.space[6],
		paddingTop: t.space[6],
		paddingBottom: t.space[3],
	},
	dialogPanel: {
		layout: "column",
		grow: 1,
		gap: t.space[4],
		paddingX: t.space[6],
		paddingY: t.space[2],
		overflow: "scrollY",
	},
	dialogFooter: kit.variants({
		base: {
			layout: "row",
			align: "center",
			justify: "end",
			gap: t.space[2],
			paddingX: t.space[6],
			paddingY: t.space[4],
		},
		variants: {
			variant: {
				default: {
					background: t.color.frame,
					borderTop: { color: t.color.border, width: "hairline" },
				},
				bare: {
					background: "transparent",
					paddingTop: t.space[2],
					paddingBottom: t.space[6],
				},
			},
		},
		defaultVariants: { variant: "default" },
	}),
	sheetPopup: kit.variants({
		base: {
			layout: "column",
			padding: t.space[0],
			background: t.color.popover,
			color: t.color["popover-foreground"],
			borderWidth: "hairline",
			borderColor: t.color.border,
			shadow: t.shadow.lg,
			overflow: "clip",
			zIndex: z.modal,
		},
		variants: {
			side: {
				right: { ...edge.right, minWidth: sz.dialogMin, maxWidth: sz.sheetMaxWidth, radiusStart: t.radius.xl },
				left: { ...edge.left, minWidth: sz.dialogMin, maxWidth: sz.sheetMaxWidth, radiusEnd: t.radius.xl },
				top: { ...edge.top, maxWidth: sz.contentMax, radiusBottom: t.radius.xl },
				bottom: { ...edge.bottom, maxWidth: sz.contentMax, radiusTop: t.radius.xl },
			},
			variant: {
				default: {},
				inset: { radius: t.radius["2xl"] },
			},
		},
		compoundVariants: [
			{ when: { side: "right", variant: "inset" }, style: {
				pin: { top: inset, bottom: inset, start: inset, end: inset }, width: "auto", maxWidth: "none",
				regular: { pin: { top: inset, bottom: inset, end: inset }, width: "full", maxWidth: sz.sheetMaxWidth },
			} },
			{ when: { side: "left", variant: "inset" }, style: {
				pin: { top: inset, bottom: inset, start: inset, end: inset }, width: "auto", maxWidth: "none",
				regular: { pin: { top: inset, bottom: inset, start: inset }, width: "full", maxWidth: sz.sheetMaxWidth },
			} },
			{ when: { side: "top", variant: "inset" }, style: { pin: { top: inset, start: inset, end: inset }, width: "auto" } },
			{ when: { side: "bottom", variant: "inset" }, style: { pin: { bottom: inset, start: inset, end: inset }, width: "auto" } },
		],
		defaultVariants: { side: "right", variant: "default" },
	}),
	drawerPopup: kit.variants({
		base: {
			layout: "column",
			padding: t.space[0],
			background: t.color.popover,
			color: t.color["popover-foreground"],
			borderWidth: "hairline",
			borderColor: t.color.border,
			shadow: t.shadow.lg,
			minWidth: sz.dialogMin,
			overflow: "clip",
			zIndex: z.modal,
		},
		variants: {
			position: {
				right: { ...edge.right, maxWidth: sz.sheetMaxWidth, radiusStart: t.radius["2xl"] },
				left: { ...edge.left, maxWidth: sz.sheetMaxWidth, radiusEnd: t.radius["2xl"] },
				top: { ...edge.top, maxWidth: sz.dialogMax, radiusBottom: t.radius["2xl"] },
				bottom: { ...edge.bottom, maxWidth: sz.dialogMax, radiusTop: t.radius["2xl"] },
			},
		},
		defaultVariants: { position: "bottom" },
	}),
	drawerBar: {
		alignSelf: "center",
		width: sz.grabBarWidth,
		height: sz.grabBarHeight,
		marginTop: t.space[3],
		radius: t.radius.full,
		background: t.color["border-strong"],
	},
	popoverPopup: {
		layout: "column",
		gap: t.space[3],
		padding: t.space[4],
		material: t.material.popover,
		color: t.color["popover-foreground"],
		radius: t.radius.xl,
		borderWidth: "hairline",
		borderColor: t.color.border,
		shadow: t.shadow.md,
		minWidth: sz.popoverMin,
		maxWidth: sz.popoverMax,
		zIndex: z.overlay,
	},
	tooltipPopup: {
		layout: "inline-row",
		align: "center",
		paddingX: t.space[2],
		paddingY: t.space[1],
		radius: t.radius.sm,
		background: t.color.primary,
		color: t.color["primary-foreground"],
		text: t.text.xs,
		shadow: t.shadow.sm,
		zIndex: z.overlay,
	},
	menuPopup: {
		layout: "column",
		gap: t.space["0.5"],
		padding: t.space[1],
		material: t.material.popover,
		color: t.color["popover-foreground"],
		radius: t.radius.xl,
		borderWidth: "hairline",
		borderColor: t.color.border,
		shadow: t.shadow.md,
		minWidth: sz.menuMin,
		maxWidth: sz.menuMax,
		zIndex: z.dropdown,
	},
	menuGroupLabel: {
		paddingX: t.space[2],
		paddingY: t.space["1.5"],
		color: t.color["muted-foreground"],
		text: t.text.xs,
		fontWeight: t.weight.medium,
	},
	menuItem: kit.variants({
		base: {
			layout: "row",
			align: "center",
			justify: "between",
			gap: t.space[2],
			width: "full",
			paddingX: t.space[2],
			paddingY: t.space["1.5"],
			radius: t.radius.sm,
			color: t.color.foreground,
			text: t.text.sm,
			cursor: "pointer",
			transition: { property: "colors", duration: t.duration.micro, easing: t.easing.out },
			hover: { background: t.color.accent },
			selected: { background: t.color.accent, fontWeight: t.weight.medium },
			focusVisible: { focusRing: fr.tight },
			disabled: { opacity: op.disabled, cursor: "not-allowed" },
		},
		variants: {
			variant: {
				default: {},
				destructive: {
					color: t.color["destructive-foreground"],
					hover: { background: t.color["destructive-subtle"] },
				},
			},
		},
		defaultVariants: { variant: "default" },
	}),
	selectTrigger: kit.variants({
		base: {
			layout: "row",
			align: "center",
			justify: "between",
			gap: t.space[2],
			width: "full",
			background: t.color["input-surface"],
			color: t.color.foreground,
			radius: t.radius.md,
			borderWidth: "hairline",
			borderColor: t.color.input,
			shadow: t.shadow.surface,
			cursor: "pointer",
			transition: { property: ["colors", "shadow"], duration: t.duration.fast, easing: t.easing.out },
			hover: { background: t.color.accent, borderColor: t.color["border-strong"] },
			focusVisible: { focusRing: fr.default },
			disabled: { opacity: op.disabled, cursor: "not-allowed" },
		},
		variants: {
			size: {
				sm: { height: sz.controlSmCompact, paddingX: t.space["2.5"], text: t.text.sm, regular: { height: sz.controlSm } },
				default: { height: sz.controlMdCompact, paddingX: t.space[3], text: t.text.body, regular: { height: sz.controlMd } },
				lg: { height: sz.controlLgCompact, paddingX: t.space["3.5"], text: t.text.body, regular: { height: sz.controlLg } },
			},
			invalid: {
				true: { borderColor: t.color.destructive },
			},
		},
		defaultVariants: { size: "default", invalid: false },
	}),
	command: {
		layout: "column",
		padding: t.space[0],
		background: t.color.popover,
		color: t.color["popover-foreground"],
		radius: t.radius["2xl"],
		borderWidth: "hairline",
		borderColor: t.color.border,
		shadow: t.shadow.lg,
		maxWidth: sz.commandMax,
		width: "full",
		overflow: "clip",
	},
	commandInputRow: {
		layout: "row",
		align: "center",
		gap: t.space[2],
		paddingX: t.space[3],
		paddingY: t.space[2],
		borderBottom: { color: t.color.border, width: "hairline" },
	},
	commandList: {
		layout: "column",
		gap: t.space[1],
		padding: t.space["1.5"],
		maxHeight: sz.scrollListMax,
		overflow: "scrollY",
	},
	commandFooter: {
		layout: "row",
		align: "center",
		justify: "between",
		gap: t.space[3],
		paddingX: t.space[3],
		paddingY: t.space[2],
		background: t.color.frame,
		borderTop: { color: t.color.border, width: "hairline" },
		color: t.color["muted-foreground"],
		text: t.text.xs,
	},
	toast: kit.variants({
		base: {
			layout: "row",
			align: "start",
			justify: "between",
			gap: t.space[3],
			paddingX: t.space[4],
			paddingY: t.space[3],
			material: t.material.toast,
			color: t.color["popover-foreground"],
			radius: t.radius.xl,
			borderWidth: "hairline",
			borderColor: t.color.border,
			shadow: t.shadow.md,
			minWidth: sz.toastMin,
			maxWidth: sz.toastMax,
			zIndex: z.toast,
		},
		variants: {
			variant: {
				default: {},
				info: { borderColor: t.color["info-border"] },
				success: { borderColor: t.color["success-border"] },
				warning: { borderColor: t.color["warning-border"] },
				error: { borderColor: t.color["destructive-border"] },
				loading: {},
			},
		},
		defaultVariants: { variant: "default" },
	}),
	toastViewport: {
		layout: "column",
		gap: t.space[2],
		zIndex: z.toast,
	},
	chip: {
		layout: "inline-row",
		align: "center",
		gap: t.space[1],
		paddingX: t.space[2],
		paddingY: t.space["0.5"],
		radius: t.radius.sm,
		background: t.color.secondary,
		color: t.color["secondary-foreground"],
		text: t.text.xs,
		fontWeight: t.weight.medium,
	},

	// -------------------------------------------------------------------------
	// Generic Layout Stacks (internal helpers)
	// -------------------------------------------------------------------------
	stack: kit.variants({
		base: { layout: "column" },
		variants: {
			axis: {
				vertical: { layout: "column" },
				horizontal: { layout: "row", align: "center" },
			},
			gap: {
				0: { gap: t.space[0] },
				1: { gap: t.space[1] },
				1.5: { gap: t.space["1.5"] },
				2: { gap: t.space[2] },
				3: { gap: t.space[3] },
				4: { gap: t.space[4] },
				6: { gap: t.space[6] },
			},
			align: {
				start: { align: "start" },
				center: { align: "center" },
				end: { align: "end" },
				stretch: { align: "stretch" },
			},
			justify: {
				start: { justify: "start" },
				center: { justify: "center" },
				end: { justify: "end" },
				between: { justify: "between" },
			},
			wrap: {
				true: { wrap: true },
			},
		},
		defaultVariants: { axis: "vertical", gap: 2 },
	}),
})

/** Reusable `LayoutStyle<"tessera-kit">` presets safe to pass into any Tessera Kit component's `style` prop. */
export const kitLayouts = Object.freeze({
	fullWidth: kit.layout({ width: "full" }),
	grow: kit.layout({ grow: 1 }),
	growFill: kit.layout({ grow: 1, width: "full", minWidth: t.space[0] }),
	shrink0: kit.layout({ shrink: 0 }),
	minW0: kit.layout({ minWidth: t.space[0] }),
	alignStart: kit.layout({ alignSelf: "start" }),
	alignCenter: kit.layout({ alignSelf: "center" }),
	alignEnd: kit.layout({ alignSelf: "end" }),
	justifyStart: kit.layout({ justify: "start" }),
	justifyCenter: kit.layout({ justify: "center" }),
	justifyEnd: kit.layout({ justify: "end" }),
	contentWidth: kit.layout({ width: "full", maxWidth: sz.contentMax }),
	shellWidth: kit.layout({ width: "full", maxWidth: sz.shellMax }),
})
