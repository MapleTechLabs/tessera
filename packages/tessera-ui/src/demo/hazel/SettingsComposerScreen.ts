import { UiSchema } from "@effect/ui"
import { Schema } from "effect"
import { createHazelTheme, hazel, hazelStyles, hazelThemes } from "../../style/hazel/index.ts"

const t = hazel.tokens
const sz = hazel.size
const op = hazel.opacity
const sc = hazel.scale
const fr = hazel.focusRing

export const MAX_MESSAGE_LENGTH = 160

export const SectionIdSchema = Schema.Literals(["appearance", "messages", "notifications"])
export type SectionId = typeof SectionIdSchema.Type

export const BrandPresetIdSchema = Schema.Literals(["violet", "rose", "emerald", "amber"])
export type BrandPresetId = typeof BrandPresetIdSchema.Type

export interface BrandPreset {
	readonly id: BrandPresetId
	readonly label: string
	readonly subtitle: string
	readonly theme: ReturnType<typeof createHazelTheme>
}

export const BRAND_PRESETS: readonly BrandPreset[] = [
	{
		id: "violet",
		label: "Violet",
		subtitle: "Signature Hazel purple",
		theme: createHazelTheme({ primary: "#6938EF" }, { name: "brand-violet" }),
	},
	{
		id: "rose",
		label: "Rose",
		subtitle: "Vibrant pink accent",
		theme: createHazelTheme({ primary: "#DD2590" }, { name: "brand-rose" }),
	},
	{
		id: "emerald",
		label: "Emerald",
		subtitle: "Crisp botanical green",
		theme: createHazelTheme({ primary: "#099250" }, { name: "brand-emerald" }),
	},
	{
		id: "amber",
		label: "Amber",
		subtitle: "Warm terracotta glow",
		theme: createHazelTheme({ primary: "#E04F16" }, { name: "brand-amber" }),
	},
] as const

const BRAND_THEME_BY_ID: Readonly<Record<BrandPresetId, ReturnType<typeof createHazelTheme>>> = {
	violet: BRAND_PRESETS[0]!.theme,
	rose: BRAND_PRESETS[1]!.theme,
	emerald: BRAND_PRESETS[2]!.theme,
	amber: BRAND_PRESETS[3]!.theme,
}

const BRAND_LABEL_BY_ID: Readonly<Record<BrandPresetId, string>> = {
	violet: "Violet",
	rose: "Rose",
	emerald: "Emerald",
	amber: "Amber",
}

const NAV_ITEMS: ReadonlyArray<{ readonly id: SectionId; readonly label: string; readonly description: string }> = [
	{
		id: "appearance",
		label: "Appearance",
		description: "Brand color preset, density, and light or dark color scheme.",
	},
	{
		id: "messages",
		label: "Messages",
		description: "Live message preview thread and interactive draft composer.",
	},
	{
		id: "notifications",
		label: "Notifications",
		description: "Control email alerts, preview density, and sound feedback.",
	},
]

const layoutStyles = {
	fullWidth: hazel.layout({ width: "full" }),
	growFill: hazel.layout({ grow: 1, width: "full" }),
	bubbleIncoming: hazel.layout({ alignSelf: "start", maxWidth: "85%" }),
	bubbleSent: hazel.layout({ alignSelf: "end", maxWidth: "85%" }),
} as const

const screenStyles = hazel.createStyles({
	themeLayer: {
		width: "full",
		layout: "column",
	},
	shellBackdrop: {
		width: "full",
		minHeight: sz.dialogMax,
		background: t.color.bg,
		color: t.color.fg,
		padding: t.space[4],
		layout: "column",
		align: "center",
	},
	shell: {
		width: "full",
		maxWidth: sz.shellMax,
		background: t.color.surface,
		color: t.color.fg,
		radius: t.radius["2xl"],
		borderWidth: "hairline",
		borderColor: t.color.border,
		shadow: t.shadow.sm,
		overflow: "clip",
		layout: "column",
		regular: {
			layout: "row",
			align: "stretch",
		},
	},
	sidebar: {
		layout: "column",
		justify: "between",
		gap: t.space[4],
		padding: t.space[4],
		background: t.color.sidebar,
		color: t.color["sidebar-fg"],
		borderBottom: { color: t.color["sidebar-border"], width: "hairline" },
		regular: {
			width: sz.sidebarCompact,
			shrink: 0,
			borderBottom: null,
			borderEnd: { color: t.color["sidebar-border"], width: "hairline" },
		},
	},
	sidebarHeader: {
		layout: "row",
		align: "center",
		gap: t.space["2.5"],
		paddingX: t.space[1],
	},
	brandMark: {
		size: sz.controlSm,
		radius: t.radius.lg,
		background: t.color.primary,
		color: t.color["primary-fg"],
		layout: "inline-row",
		align: "center",
		justify: "center",
		shrink: 0,
		shadow: t.shadow.xs,
	},
	brandMarkText: {
		text: t.text.label,
		fontWeight: t.weight.bold,
		color: t.color["primary-fg"],
	},
	navList: {
		layout: "column",
		gap: t.space[1],
		width: "full",
	},
	navItem: {
		layout: "row",
		align: "center",
		justify: "between",
		gap: t.space[2],
		width: "full",
		paddingX: t.space[3],
		paddingY: t.space[2],
		radius: t.radius.lg,
		color: t.color["muted-fg"],
		text: t.text.label,
		fontWeight: t.weight.strong,
		transition: { property: "colors", duration: t.duration.fast, easing: t.easing.out },
		hover: { background: t.color["sidebar-accent"], color: t.color["sidebar-accent-fg"] },
		selected: {
			background: t.color["sidebar-primary"],
			color: t.color["sidebar-primary-fg"],
		},
		focusVisible: { focusRing: fr.default },
	},
	sidebarFooter: {
		layout: "column",
		gap: t.space["1.5"],
		paddingTop: t.space[3],
		borderTop: { color: t.color["sidebar-border"], width: "hairline" },
	},
	mainArea: {
		layout: "column",
		gap: t.space[4],
		padding: t.space[5],
		grow: 1,
		width: "full",
		background: t.color.bg,
	},
	mainHeader: {
		layout: "row",
		align: "start",
		justify: "between",
		gap: t.space[3],
		wrap: true,
	},
	contentColumn: {
		layout: "column",
		gap: t.space[4],
		width: "full",
		maxWidth: sz.contentMax,
	},
	presetGrid: {
		layout: "grid",
		columns: 2,
		gap: t.space[3],
		width: "full",
		regular: {
			columns: 4,
		},
	},
	presetTile: {
		layout: "column",
		align: "start",
		gap: t.space[2],
		padding: t.space[3],
		width: "full",
		background: t.color.surface,
		color: t.color.fg,
		radius: t.radius.xl,
		borderWidth: "hairline",
		borderColor: t.color.border,
		transition: { property: ["colors", "transform", "shadow"], duration: t.duration.fast, easing: t.easing.out },
		hover: { background: t.color.wash, borderColor: t.color["border-hover"] },
		press: { scale: sc.press },
		selected: {
			background: t.color["primary-subtle"],
			borderColor: t.color.primary,
			shadow: t.shadow.xs,
		},
		focusVisible: { focusRing: fr.default },
	},
	presetSwatchRow: {
		layout: "row",
		align: "center",
		justify: "between",
		width: "full",
	},
	presetSwatchDot: {
		size: sz.iconMd,
		radius: t.radius.full,
		background: t.color.primary,
		borderWidth: "hairline",
		borderColor: t.color["overlay-border"],
	},
	presetCheckDot: {
		size: sz.dot,
		radius: t.radius.full,
		background: t.color.primary,
	},
	toggleRowFull: {
		width: "full",
		paddingX: t.space[1],
		radius: t.radius.md,
		hover: { background: t.color.wash },
	},
	toggleCopy: {
		layout: "column",
		gap: t.space["0.5"],
		align: "start",
		grow: 1,
	},
	threadContainer: {
		layout: "column",
		gap: t.space[3],
		padding: t.space[3],
		width: "full",
		background: t.color.wash,
		radius: t.radius.xl,
		borderWidth: "hairline",
		borderColor: t.color.border,
	},
	bubble: hazel.variants({
		base: {
			layout: "column",
			gap: t.space[1],
			paddingX: t.space["3.5"],
			paddingY: t.space["2.5"],
			radius: t.radius.xl,
			borderWidth: "hairline",
		},
		variants: {
			direction: {
				incoming: {
					background: t.color.surface,
					color: t.color.fg,
					borderColor: t.color.border,
					radiusBottomStart: t.radius.xs,
					shadow: t.shadow.xs,
				},
				sent: {
					background: t.color.primary,
					color: t.color["primary-fg"],
					borderColor: t.color.primary,
					radiusBottomEnd: t.radius.xs,
					shadow: t.shadow.control,
				},
			},
			compact: {
				true: {
					paddingX: t.space["2.5"],
					paddingY: t.space["1.5"],
					gap: t.space["0.5"],
				},
			},
		},
		defaultVariants: {
			direction: "incoming",
		},
	}),
	bubbleMeta: {
		layout: "row",
		align: "center",
		justify: "between",
		gap: t.space[3],
		width: "full",
	},
	bubbleMetaText: hazel.variants({
		base: {
			text: t.text.micro,
			fontWeight: t.weight.strong,
		},
		variants: {
			direction: {
				incoming: { color: t.color["muted-fg"] },
				sent: { color: t.color["primary-fg"], opacity: op.muted },
			},
		},
		defaultVariants: { direction: "incoming" },
	}),
	bubbleBody: hazel.variants({
		base: {
			text: t.text.body,
		},
		variants: {
			direction: {
				incoming: { color: t.color.fg },
				sent: { color: t.color["primary-fg"] },
			},
			compact: {
				true: { text: t.text.caption },
			},
		},
		defaultVariants: { direction: "incoming" },
	}),
	composerFormRow: {
		layout: "row",
		align: "center",
		gap: t.space[2],
		width: "full",
	},
	composerInput: {
		grow: 1,
		width: "full",
	},
	progressMetaRow: {
		layout: "row",
		align: "center",
		justify: "between",
		gap: t.space[2],
		width: "full",
	},
	progressFillTone: hazel.variants({
		base: {},
		variants: {
			state: {
				normal: { background: t.color.primary },
				warning: { background: t.color.warning },
				limit: { background: t.color.danger },
			},
		},
		defaultVariants: { state: "normal" },
	}),
	statusRow: {
		layout: "row",
		align: "center",
		gap: t.space["1.5"],
		wrap: true,
	},
})

// ---------------------------------------------------------------------------
// Reusable Hazel Design System Building Blocks (default styleSlot: "layout")
// ---------------------------------------------------------------------------

export const SettingsCard = hazel.component({
	props: {
		title: Schema.String,
		description: Schema.optional(Schema.String),
		badge: Schema.optional(Schema.String),
		badgeTone: Schema.optional(Schema.Literals(["neutral", "accent", "success", "warning", "danger", "info"])),
	},
	children: "elements",
	view: (h, props) =>
		h.box.style(hazelStyles.card).children(
			h.box
				.style(hazelStyles.stack({ axis: "horizontal", justify: "between", density: "compact" }))
				.children(
					h.box.style(hazelStyles.stack({ density: "tight" })).children(
						h.text.style(hazelStyles.text({ role: "title" })).children(props.title),
						props.description !== undefined &&
							h.text.style(hazelStyles.text({ role: "caption", tone: "muted" })).children(props.description),
					),
					props.badge !== undefined &&
						h.box
							.style(hazelStyles.badge({ tone: props.badgeTone ?? "neutral", pill: true }))
							.children(h.text(props.badge)),
				),
			h.box.style(hazelStyles.divider),
			props.children,
		),
})

export const PreferenceToggle = hazel.component({
	props: {
		label: Schema.String,
		description: Schema.optional(Schema.String),
		checked: Schema.Boolean,
		disabled: Schema.optional(Schema.Boolean),
	},
	events: {
		toggle: Schema.Struct({ checked: Schema.Boolean }),
	},
	view: (h, props, emit) =>
		h.pressable
			.label(props.label)
			.selected(props.checked)
			.disabled(props.disabled ?? false)
			.style(hazelStyles.toggleRow, screenStyles.toggleRowFull)
			.on("press", () => emit.toggle({ checked: !props.checked }))
			.children(
				h.box.style(screenStyles.toggleCopy).children(
					h.text.style(hazelStyles.text({ role: "label", strong: true })).children(props.label),
					props.description !== undefined &&
						h.text.style(hazelStyles.text({ role: "caption", tone: "muted" })).children(props.description),
				),
				h.box
					.style(hazelStyles.toggleTrack({ checked: props.checked }))
					.children(h.box.style(hazelStyles.toggleThumb)),
			),
})

export const MessageBubble = hazel.component({
	props: {
		sender: Schema.String,
		body: Schema.String,
		timestamp: Schema.String,
		direction: Schema.Literals(["incoming", "sent"]),
		compact: Schema.optional(Schema.Boolean),
	},
	view: (h, props) =>
		h.box.style(screenStyles.bubble({ direction: props.direction, compact: props.compact })).children(
			!props.compact &&
				h.box.style(screenStyles.bubbleMeta).children(
					h.text.style(screenStyles.bubbleMetaText({ direction: props.direction })).children(props.sender),
					h.text.style(screenStyles.bubbleMetaText({ direction: props.direction })).children(props.timestamp),
				),
			h.text.style(screenStyles.bubbleBody({ direction: props.direction, compact: props.compact })).children(props.body),
		),
})

export const BrandPresetTile = hazel.component({
	props: {
		label: Schema.String,
		subtitle: Schema.String,
		selected: Schema.Boolean,
	},
	events: {
		select: Schema.Struct({}),
	},
	view: (h, props, emit) =>
		h.pressable
			.label(props.label)
			.selected(props.selected)
			.style(screenStyles.presetTile)
			.on("press", () => emit.select({}))
			.children(
				h.box.style(screenStyles.presetSwatchRow).children(
					h.box.style(screenStyles.presetSwatchDot),
					props.selected && h.box.style(screenStyles.presetCheckDot),
				),
				h.box.style(hazelStyles.stack({ density: "none" })).children(
					h.text.style(hazelStyles.text({ role: "label", strong: true })).children(props.label),
					h.text.style(hazelStyles.text({ role: "tiny", tone: "muted" })).children(props.subtitle),
				),
			),
})

// ---------------------------------------------------------------------------
// Settings & Live Message Composer Screen
// ---------------------------------------------------------------------------

const SentMessageSchema = Schema.Struct({
	id: Schema.String,
	body: Schema.String,
	timestamp: Schema.String,
})

export const SettingsComposerMsg = UiSchema.TaggedEnum({
	SelectSection: { section: SectionIdSchema },
	SelectBrand: { brand: BrandPresetIdSchema },
	ToggleDense: { checked: Schema.Boolean },
	ToggleDark: { checked: Schema.Boolean },
	ToggleEmailAlerts: { checked: Schema.Boolean },
	ToggleCompactPreviews: { checked: Schema.Boolean },
	ToggleSoundEffects: { checked: Schema.Boolean },
	EditDraft: { value: Schema.String },
	SendMessage: {},
})

export const SettingsComposerScreen = hazel.screen({
	name: "SettingsComposerScreen",
	props: Schema.Struct({}),
	model: Schema.Struct({
		section: SectionIdSchema,
		brand: BrandPresetIdSchema,
		dense: Schema.Boolean,
		dark: Schema.Boolean,
		emailAlerts: Schema.Boolean,
		compactPreviews: Schema.Boolean,
		soundEffects: Schema.Boolean,
		draft: Schema.String,
		sentMessages: Schema.Array(SentMessageSchema),
	}),
	message: SettingsComposerMsg,
}).make({
	init: () => ({
		section: "appearance",
		brand: "violet",
		dense: false,
		dark: false,
		emailAlerts: true,
		compactPreviews: false,
		soundEffects: true,
		draft: "",
		sentMessages: [
			{
				id: "sent-1",
				body: "The strict Hazel tokens keep every surface aligned.",
				timestamp: "14:18",
			},
		],
	}),
	update: {
		SelectSection: ($, { section }) => $.evolve({ section }),
		SelectBrand: ($, { brand }) => $.evolve({ brand }),
		ToggleDense: ($, { checked }) => $.evolve({ dense: checked }),
		ToggleDark: ($, { checked }) => $.evolve({ dark: checked }),
		ToggleEmailAlerts: ($, { checked }) => $.evolve({ emailAlerts: checked }),
		ToggleCompactPreviews: ($, { checked }) => $.evolve({ compactPreviews: checked }),
		ToggleSoundEffects: ($, { checked }) => $.evolve({ soundEffects: checked }),
		EditDraft: ($, { value }) => $.evolve({ draft: value.slice(0, MAX_MESSAGE_LENGTH) }),
		SendMessage: ($) => {
			const trimmed = $.model.draft.trim()
			if (trimmed.length === 0) return $.evolve({})
			const nextIndex = $.model.sentMessages.length + 1
			const minute = String(18 + nextIndex).padStart(2, "0")
			return $.evolve({
				draft: "",
				sentMessages: (prev) => [
					...prev,
					{
						id: `sent-${nextIndex}`,
						body: trimmed,
						timestamp: `14:${minute}`,
					},
				],
			})
		},
	},
	view: (h, m) => {
		const activeNav = NAV_ITEMS.find((item) => item.id === m.section) ?? NAV_ITEMS[0]!
		const enabledNotificationCount =
			Number(m.emailAlerts) + Number(m.compactPreviews) + Number(m.soundEffects)
		const draftTrimmed = m.draft.trim()
		const charPercent = Math.round((m.draft.length / MAX_MESSAGE_LENGTH) * 100)
		const limitState: "normal" | "warning" | "limit" =
			m.draft.length >= MAX_MESSAGE_LENGTH
				? "limit"
				: m.draft.length >= Math.floor(MAX_MESSAGE_LENGTH * 0.8)
					? "warning"
					: "normal"
		const latestSent = m.sentMessages.at(-1)

		const navBadge = (id: SectionId): string => {
			if (id === "appearance") return BRAND_LABEL_BY_ID[m.brand]
			if (id === "messages") return String(m.sentMessages.length)
			return `${enabledNotificationCount}/3`
		}

		return h.box
			.key("theme-scheme")
			.theme(m.dark ? hazelThemes.dark : hazelThemes.light)
			.style(screenStyles.themeLayer)
			.children(
				h.box
					.key("theme-brand")
					.theme(BRAND_THEME_BY_ID[m.brand])
					.style(screenStyles.themeLayer)
					.children(
						h.box
							.key("theme-density")
							.theme(m.dense ? hazelThemes.dense : undefined)
							.style(screenStyles.shellBackdrop)
							.children(
								h.box.key("settings-shell").style(screenStyles.shell).children(
									// Navigation Rail / Sidebar
									h.box.key("nav-rail").style(screenStyles.sidebar).children(
										h.box.style(hazelStyles.stack({ density: "regular" })).children(
											h.box.style(screenStyles.sidebarHeader).children(
												h.box.style(screenStyles.brandMark).children(
													h.text.style(screenStyles.brandMarkText).children("H"),
												),
												h.box.style(hazelStyles.stack({ density: "none" })).children(
													h.text.style(hazelStyles.text({ role: "title" })).children("Hazel"),
													h.text
														.style(hazelStyles.text({ role: "caption", tone: "muted" }))
														.children("Workspace settings"),
												),
											),
											h.box.style(screenStyles.navList).children(
												NAV_ITEMS.map((item) =>
													h.pressable
														.key(`nav-${item.id}`)
														.label(item.label)
														.selected(m.section === item.id)
														.style(screenStyles.navItem)
														.on("press", SettingsComposerMsg.SelectSection({ section: item.id }))
														.children(
															h.text(item.label),
															h.box
																.style(
																	hazelStyles.badge({
																		tone: m.section === item.id ? "accent" : "neutral",
																		size: "small",
																		pill: true,
																	}),
																)
																.children(h.text(navBadge(item.id))),
														),
												),
											),
										),
										h.box.style(screenStyles.sidebarFooter).children(
											h.text.style(hazelStyles.text({ role: "overline", tone: "muted" })).children("Active theme"),
											h.box.style(screenStyles.statusRow).children(
												h.box
													.style(hazelStyles.badge({ tone: "accent", size: "small", pill: true }))
													.children(h.text(BRAND_LABEL_BY_ID[m.brand])),
												h.box
													.style(hazelStyles.badge({ tone: "neutral", size: "small", pill: true }))
													.children(h.text(m.dark ? "Dark" : "Light")),
												h.box
													.style(hazelStyles.badge({ tone: "neutral", size: "small", pill: true }))
													.children(h.text(m.dense ? "Dense" : "Regular")),
											),
										),
									),

									// Main Content Area
									h.box.key("main-content").style(screenStyles.mainArea).children(
										h.box.style(screenStyles.mainHeader).children(
											h.box.style(hazelStyles.stack({ density: "tight" })).children(
												h.text.style(hazelStyles.text({ role: "headline" })).children(activeNav.label),
												h.text
													.style(hazelStyles.text({ role: "body", tone: "muted" }))
													.children(activeNav.description),
											),
											h.box
												.style(hazelStyles.badge({ tone: "accent", pill: true }))
												.children(h.text(`${BRAND_LABEL_BY_ID[m.brand]} · ${m.dark ? "Dark" : "Light"}`)),
										),

										h.box.style(screenStyles.contentColumn).children(
											// Appearance Section
											m.section === "appearance" &&
												h.box.key("section-appearance").style(hazelStyles.stack({ density: "regular" })).children(
													SettingsCard({
														title: "Brand preset",
														description: "Choose the primary accent scale applied across buttons, badges, and sent bubbles.",
														badge: BRAND_LABEL_BY_ID[m.brand],
														badgeTone: "accent",
														style: layoutStyles.fullWidth,
														children: h.box.style(screenStyles.presetGrid).children(
															BRAND_PRESETS.map((preset) =>
																BrandPresetTile(
																	{
																		label: preset.label,
																		subtitle: preset.subtitle,
																		selected: m.brand === preset.id,
																		theme: preset.theme,
																		style: layoutStyles.fullWidth,
																	},
																	{
																		select: () => SettingsComposerMsg.SelectBrand({ brand: preset.id }),
																	},
																),
															),
														),
													}),

													SettingsCard({
														title: "Display & density",
														description: "Switch live between light and dark schemes or tighten spacing with the dense preset.",
														badge: m.dense ? "Dense" : "Regular",
														style: layoutStyles.fullWidth,
														children: h.box.style(hazelStyles.stack({ density: "compact" })).children(
															PreferenceToggle(
																{
																	label: "Dark mode",
																	description: "Use the deep ink surface palette for low-light environments.",
																	checked: m.dark,
																	style: layoutStyles.fullWidth,
																},
																{
																	toggle: ({ checked }) => SettingsComposerMsg.ToggleDark({ checked }),
																},
															),
															h.box.style(hazelStyles.divider),
															PreferenceToggle(
																{
																	label: "Dense layout",
																	description: "Tighten component spacing tokens and speed up micro-transitions.",
																	checked: m.dense,
																	style: layoutStyles.fullWidth,
																},
																{
																	toggle: ({ checked }) => SettingsComposerMsg.ToggleDense({ checked }),
																},
															),
														),
													}),

													SettingsCard({
														title: "Live palette preview",
														description: "Instant snapshot of how your selected brand and scheme render in chat.",
														badge: m.dark ? "Dark" : "Light",
														style: layoutStyles.fullWidth,
														children: h.box.style(hazelStyles.stack({ density: "cozy" })).children(
															h.box.style(screenStyles.threadContainer).children(
																MessageBubble({
																	sender: "Design Bot",
																	body: "How does the new Hazel theme look?",
																	timestamp: "14:17",
																	direction: "incoming",
																	compact: m.compactPreviews,
																	style: layoutStyles.bubbleIncoming,
																}),
																latestSent !== undefined &&
																	MessageBubble({
																		sender: "You",
																		body: latestSent.body,
																		timestamp: latestSent.timestamp,
																		direction: "sent",
																		compact: m.compactPreviews,
																		style: layoutStyles.bubbleSent,
																	}),
															),
															h.box
																.style(hazelStyles.stack({ axis: "horizontal", justify: "end", density: "compact" }))
																.children(
																	h.pressable
																		.label("Open composer")
																		.style(hazelStyles.button({ variant: "outline", size: "small" }))
																		.on("press", SettingsComposerMsg.SelectSection({ section: "messages" }))
																		.children(h.text("Open composer")),
																),
														),
													}),
												),

											// Messages & Live Composer Section
											m.section === "messages" &&
												h.box.key("section-messages").style(hazelStyles.stack({ density: "regular" })).children(
													SettingsCard({
														title: "Live Message Preview & Composer",
														description: "Preview incoming and sent bubbles using your active Hazel theme.",
														badge: `${m.sentMessages.length} sent`,
														badgeTone: "accent",
														style: layoutStyles.fullWidth,
														children: h.box.style(hazelStyles.stack({ density: "cozy" })).children(
															h.box.key("message-thread").style(screenStyles.threadContainer).children(
																MessageBubble({
																	sender: "Design Bot",
																	body: "How does the new theme look?",
																	timestamp: "14:17",
																	direction: "incoming",
																	compact: m.compactPreviews,
																	style: layoutStyles.bubbleIncoming,
																}),
																m.sentMessages.map((msg) =>
																	h.box.key(msg.id).style(layoutStyles.bubbleSent).children(
																		MessageBubble({
																			sender: "You",
																			body: msg.body,
																			timestamp: msg.timestamp,
																			direction: "sent",
																			compact: m.compactPreviews,
																		}),
																	),
																),
															),
															h.box.style(hazelStyles.divider),
															h.box.style(screenStyles.composerFormRow).children(
																h.input
																	.key("draft-input")
																	.label("Draft message")
																	.placeholder("Write a message to preview...")
																	.value(m.draft)
																	.maxLength(MAX_MESSAGE_LENGTH)
																	.style(hazelStyles.input, screenStyles.composerInput)
																	.on("change", ({ value }) => SettingsComposerMsg.EditDraft({ value }))
																	.on("submit", () => SettingsComposerMsg.SendMessage()),
																h.pressable
																	.key("send-button")
																	.label("Send")
																	.disabled(draftTrimmed.length === 0)
																	.style(hazelStyles.button({ variant: "primary", size: "regular" }))
																	.on("press", SettingsComposerMsg.SendMessage())
																	.children(h.text("Send")),
															),
															h.box.style(hazelStyles.stack({ density: "snug" })).children(
																h.box.key("char-progress").style(hazelStyles.progressTrack).children(
																	h.box.style(
																		hazelStyles.progressFill(charPercent),
																		screenStyles.progressFillTone({ state: limitState }),
																	),
																),
																h.box.style(screenStyles.progressMetaRow).children(
																	h.text
																		.style(
																			hazelStyles.text({
																				role: "caption",
																				tone: limitState === "limit" ? "danger" : limitState === "warning" ? "warning" : "muted",
																			}),
																		)
																		.children(
																			draftTrimmed.length === 0
																				? "Only visible to you"
																				: limitState === "limit"
																					? "Character limit reached"
																					: "Ready to send locally",
																		),
																	h.text
																		.style(hazelStyles.text({ role: "caption", tone: "muted", numeric: true }))
																		.children(`${m.draft.length} / ${MAX_MESSAGE_LENGTH}`),
																),
															),
														),
													}),
												),

											// Notifications & Preferences Section
											m.section === "notifications" &&
												h.box
													.key("section-notifications")
													.style(hazelStyles.stack({ density: "regular" }))
													.children(
														SettingsCard({
															title: "Notification preferences",
															description: "Choose which alerts and preview styles stay enabled in this workspace.",
															badge: `${enabledNotificationCount} of 3 active`,
															badgeTone: enabledNotificationCount > 0 ? "success" : "neutral",
															style: layoutStyles.fullWidth,
															children: h.box.style(hazelStyles.stack({ density: "compact" })).children(
																PreferenceToggle(
																	{
																		label: "Email alerts",
																		description: "Send a digest when you receive mentions while away.",
																		checked: m.emailAlerts,
																		style: layoutStyles.fullWidth,
																	},
																	{
																		toggle: ({ checked }) => SettingsComposerMsg.ToggleEmailAlerts({ checked }),
																	},
																),
																h.box.style(hazelStyles.divider),
																PreferenceToggle(
																	{
																		label: "Compact previews",
																		description: "Hide sender headers inside message bubbles for denser threads.",
																		checked: m.compactPreviews,
																		style: layoutStyles.fullWidth,
																	},
																	{
																		toggle: ({ checked }) => SettingsComposerMsg.ToggleCompactPreviews({ checked }),
																	},
																),
																h.box.style(hazelStyles.divider),
																PreferenceToggle(
																	{
																		label: "Sound effects",
																		description: "Play a subtle chime when local preview messages are sent.",
																		checked: m.soundEffects,
																		style: layoutStyles.fullWidth,
																	},
																	{
																		toggle: ({ checked }) => SettingsComposerMsg.ToggleSoundEffects({ checked }),
																	},
																),
															),
														}),
														h.box
															.style(
																hazelStyles.banner({
																	tone: enabledNotificationCount === 0 ? "warning" : "info",
																}),
															)
															.children(
																h.text(
																	enabledNotificationCount === 0
																		? "All notification preferences are muted."
																		: `${enabledNotificationCount} notification preference${enabledNotificationCount === 1 ? "" : "s"} active.`,
																),
															),
													),
										),
									),
								),
							),
					),
			)
	},
})
