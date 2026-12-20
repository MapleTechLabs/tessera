/**
 * Modern two-pane Workspace / Channel List screen built 100% on the strict, token-closed
 * Hazel Design System (`@mapletechlabs/tessera-ui/hazel`).
 *
 * Demonstrates:
 * - Zero raw hex/oklch colors, zero raw px spacing/radii/sizes, zero escape hatches
 * - Reusable `hazel.component(...)` building blocks (`StatusDot`, `SectionHeader`, `ChannelRow`,
 *   `ThemeToggle`) enforcing default layout-only `styleSlot` overrides (`hazel.layout(...)`)
 * - Responsive compact/regular two-pane shell with scoped `hazelThemes` (`dark`/`light` + `dense`)
 * - Real interactive state: channel selection clearing unread counts, filter tabs (`All` / `Unread` /
 *   `Direct`), live message search, new channel creation, and quick message composer
 */
import { Subscription, UiSchema } from "@effect/ui"
import { Duration, Schema, Stream } from "effect"
import { hazel, hazelStyles, hazelThemes } from "../../style/hazel/index.ts"

const t = hazel.tokens
const sz = hazel.size
const op = hazel.opacity
const sc = hazel.scale
const fr = hazel.focusRing

// ---------------------------------------------------------------------------
// Schemas & Sample Data
// ---------------------------------------------------------------------------

export const PresenceStatus = Schema.Literals(["online", "away", "offline"])
export type PresenceStatus = typeof PresenceStatus.Type

export const ChannelKind = Schema.Literals(["public", "private", "direct"])
export type ChannelKind = typeof ChannelKind.Type

export const WorkspaceMessage = Schema.Struct({
	id: Schema.String,
	author: Schema.String,
	initials: Schema.String,
	timestamp: Schema.String,
	body: Schema.String,
	pinned: Schema.optional(Schema.Boolean),
})
export type WorkspaceMessage = typeof WorkspaceMessage.Type

export const WorkspaceChannel = Schema.Struct({
	id: Schema.String,
	title: Schema.String,
	kind: ChannelKind,
	topic: Schema.String,
	members: Schema.Finite,
	unread: Schema.Finite,
	initials: Schema.optional(Schema.String),
	status: Schema.optional(PresenceStatus),
	messages: Schema.Array(WorkspaceMessage),
})
export type WorkspaceChannel = typeof WorkspaceChannel.Type

export const WorkspaceSection = Schema.Struct({
	id: Schema.String,
	title: Schema.String,
	channels: Schema.Array(WorkspaceChannel),
})
export type WorkspaceSection = typeof WorkspaceSection.Type

export const SidebarFilter = Schema.Literals(["all", "unread", "direct"])
export type SidebarFilter = typeof SidebarFilter.Type

export const DEFAULT_WORKSPACE_SECTIONS: readonly WorkspaceSection[] = [
	{
		id: "channels",
		title: "Channels",
		channels: [
			{
				id: "general",
				title: "general",
				kind: "public",
				topic: "Company-wide announcements and weekly demos",
				members: 42,
				unread: 0,
				messages: [
					{
						id: "m-gen-1",
						author: "Maya Lin",
						initials: "ML",
						timestamp: "09:14",
						body: "Hazel strict design-system enforcement landed across web and SwiftUI targets.",
						pinned: true,
					},
					{
						id: "m-gen-2",
						author: "Devon Park",
						initials: "DP",
						timestamp: "09:32",
						body: "Demo session starts at 2pm — bring any migration questions.",
					},
				],
			},
			{
				id: "design-systems",
				title: "design-systems",
				kind: "public",
				topic: "Token scales, themes, and component architecture",
				members: 18,
				unread: 4,
				messages: [
					{
						id: "m-ds-1",
						author: "Sora Takahashi",
						initials: "ST",
						timestamp: "10:05",
						body: "Layout-only styleSlot overrides caught three accidental background repaints in review.",
						pinned: true,
					},
					{
						id: "m-ds-2",
						author: "Alex Rivera",
						initials: "AR",
						timestamp: "10:18",
						body: "Dense theme spacing feels crisp in the new sidebar layout.",
					},
					{
						id: "m-ds-3",
						author: "Maya Lin",
						initials: "ML",
						timestamp: "10:24",
						body: "Next up: auditing contrast ratios for all dark-scheme subtle badges.",
					},
				],
			},
			{
				id: "releases",
				title: "releases",
				kind: "private",
				topic: "Release train sign-offs and cut checklists",
				members: 9,
				unread: 2,
				messages: [
					{
						id: "m-rel-1",
						author: "Jordan Wu",
						initials: "JW",
						timestamp: "11:02",
						body: "All typecheck and happy-dom verification suites are green for v0.9.",
					},
				],
			},
		],
	},
	{
		id: "direct",
		title: "Direct Messages",
		channels: [
			{
				id: "dm-maya",
				title: "Maya Lin",
				kind: "direct",
				topic: "Design Systems Lead · Online",
				members: 2,
				unread: 3,
				initials: "ML",
				status: "online",
				messages: [
					{
						id: "m-dm-1",
						author: "Maya Lin",
						initials: "ML",
						timestamp: "11:40",
						body: "Can you review the new ChannelRow layout slot before lunch?",
					},
					{
						id: "m-dm-2",
						author: "Maya Lin",
						initials: "ML",
						timestamp: "11:41",
						body: "I also tested dense + dark nested themes and the tokens cascade cleanly.",
					},
				],
			},
			{
				id: "dm-devon",
				title: "Devon Park",
				kind: "direct",
				topic: "Runtime Engineer · Away",
				members: 2,
				unread: 0,
				initials: "DP",
				status: "away",
				messages: [
					{
						id: "m-dm-3",
						author: "Devon Park",
						initials: "DP",
						timestamp: "Yesterday",
						body: "Shared the latest WebHost violation audit log in the PR.",
					},
				],
			},
			{
				id: "dm-jordan",
				title: "Jordan Wu",
				kind: "direct",
				topic: "Release Manager · Offline",
				members: 2,
				unread: 0,
				initials: "JW",
				status: "offline",
				messages: [
					{
						id: "m-dm-4",
						author: "Jordan Wu",
						initials: "JW",
						timestamp: "Mon",
						body: "Ping me when the workspace shell demo is merged.",
					},
				],
			},
		],
	},
]

// ---------------------------------------------------------------------------
// Strict Hazel Styles (100% token-closed, zero raw literals)
// ---------------------------------------------------------------------------

export const workspaceStyles = hazel.createStyles({
	root: {
		layout: "column",
		width: "full",
		maxWidth: sz.shellMax,
		background: t.color.bg,
		color: t.color.fg,
		radius: t.radius.xl,
		borderWidth: "hairline",
		borderColor: t.color.border,
		shadow: t.shadow.sm,
		overflow: "clip",
	},
	shell: {
		layout: "column",
		width: "full",
		regular: {
			layout: "row",
			align: "stretch",
		},
	},
	sidebar: {
		layout: "column",
		gap: t.space[3],
		padding: t.space[3],
		background: t.color.sidebar,
		color: t.color["sidebar-fg"],
		borderBottom: { color: t.color["sidebar-border"], width: "hairline" },
		regular: {
			width: sz.sidebar,
			shrink: 0,
			borderBottom: null,
			borderEnd: { color: t.color["sidebar-border"], width: "hairline" },
		},
	},
	sidebarHeader: {
		layout: "row",
		align: "center",
		justify: "between",
		gap: t.space[2],
		paddingBottom: t.space[2],
		borderBottom: { color: t.color["sidebar-border"], width: "hairline" },
	},
	workspaceBrand: {
		layout: "row",
		align: "center",
		gap: t.space[2],
		minWidth: t.space[0],
		grow: 1,
	},
	workspaceMark: {
		layout: "inline-row",
		align: "center",
		justify: "center",
		shrink: 0,
		size: sz.controlToolbar,
		radius: t.radius.md,
		background: t.color.primary,
		color: t.color["primary-fg"],
		text: t.text.label,
		fontWeight: t.weight.bold,
	},
	filterBar: {
		layout: "row",
		align: "center",
		gap: t.space[1],
		padding: t.space[1],
		radius: t.radius.lg,
		background: t.color.wash,
	},
	filterTab: {
		layout: "inline-row",
		align: "center",
		justify: "center",
		grow: 1,
		gap: t.space[1],
		height: sz.controlToolbar,
		paddingX: t.space[2],
		radius: t.radius.md,
		color: t.color["muted-fg"],
		text: t.text.caption,
		fontWeight: t.weight.strong,
		transition: { property: "colors", duration: t.duration.fast, easing: t.easing.out },
		hover: { background: t.color["wash-strong"], color: t.color.fg },
		selected: {
			background: t.color.surface,
			color: t.color.fg,
			shadow: t.shadow.xs,
		},
		focusVisible: { focusRing: fr.tight },
	},
	sectionList: {
		layout: "column",
		gap: t.space[4],
		grow: 1,
	},
	sectionBlock: {
		layout: "column",
		gap: t.space[1],
	},
	sectionHeader: {
		layout: "row",
		align: "center",
		justify: "between",
		gap: t.space[2],
		paddingX: t.space[2],
		paddingY: t.space[1],
	},
	sectionMeta: {
		layout: "row",
		align: "center",
		gap: t.space["1.5"],
	},
	sectionAction: {
		layout: "inline-row",
		align: "center",
		justify: "center",
		size: sz.controlXs,
		radius: t.radius.md,
		color: t.color["muted-fg"],
		text: t.text.label,
		transition: { property: ["colors", "transform"], duration: t.duration.micro, easing: t.easing.out },
		hover: { background: t.color["sidebar-accent"], color: t.color["sidebar-accent-fg"] },
		press: { scale: sc.press },
		focusVisible: { focusRing: fr.tight },
	},
	channelRow: {
		layout: "row",
		align: "center",
		justify: "between",
		gap: t.space[2],
		width: "full",
		paddingX: t.space["2.5"],
		paddingY: t.space["1.5"],
		radius: t.radius.md,
		color: t.color["sidebar-fg"],
		text: t.text.body,
		transition: { property: "colors", duration: t.duration.micro, easing: t.easing.out },
		hover: {
			background: t.color["sidebar-accent"],
			color: t.color["sidebar-accent-fg"],
		},
		press: { background: t.color["wash-strong"] },
		selected: {
			background: t.color["sidebar-primary"],
			color: t.color["sidebar-primary-fg"],
		},
		focusVisible: { focusRing: fr.tight },
	},
	channelLeading: {
		layout: "row",
		align: "center",
		gap: t.space[2],
		minWidth: t.space[0],
		grow: 1,
	},
	channelSymbol: {
		layout: "inline-row",
		align: "center",
		justify: "center",
		shrink: 0,
		size: sz.iconMd,
		radius: t.radius.sm,
		background: t.color.wash,
		color: t.color["muted-fg"],
		text: t.text.caption,
		fontWeight: t.weight.semibold,
	},
	channelTrailing: {
		layout: "row",
		align: "center",
		gap: t.space["1.5"],
		shrink: 0,
	},
	statusDot: hazel.variants({
		base: {
			shrink: 0,
			size: sz.dot,
			radius: t.radius.full,
		},
		variants: {
			status: {
				online: { background: t.color.success },
				away: { background: t.color.warning },
				offline: { background: t.color["fg-3"] },
			},
		},
		defaultVariants: { status: "offline" },
	}),
	sidebarFooter: {
		layout: "column",
		gap: t.space[2],
		paddingTop: t.space[3],
		borderTop: { color: t.color["sidebar-border"], width: "hairline" },
	},
	themeToggle: {
		layout: "row",
		align: "center",
		justify: "between",
		gap: t.space[2],
		width: "full",
		paddingX: t.space[2],
		paddingY: t.space["1.5"],
		radius: t.radius.md,
		color: t.color["sidebar-fg"],
		text: t.text.caption,
		fontWeight: t.weight.strong,
		transition: { property: "colors", duration: t.duration.fast, easing: t.easing.out },
		hover: { background: t.color["sidebar-accent"] },
		focusVisible: { focusRing: fr.tight },
	},
	mainPane: {
		layout: "column",
		grow: 1,
		minWidth: t.space[0],
		background: t.color.surface,
		color: t.color.fg,
	},
	channelHeader: {
		layout: "column",
		gap: t.space[3],
		paddingX: t.space[5],
		paddingY: t.space[4],
		background: t.color.navbar,
		color: t.color["navbar-fg"],
		borderBottom: { color: t.color.border, width: "hairline" },
		regular: {
			layout: "row",
			align: "center",
			justify: "between",
		},
	},
	channelHeaderInfo: {
		layout: "column",
		gap: t.space[1],
		minWidth: t.space[0],
		grow: 1,
	},
	channelTitleRow: {
		layout: "row",
		align: "center",
		gap: t.space[2],
		wrap: true,
	},
	searchInput: {
		width: "full",
		regular: {
			width: sz.sidebarCompact,
		},
	},
	mainBody: {
		layout: "column",
		gap: t.space[4],
		padding: t.space[5],
		grow: 1,
	},
	statStrip: {
		layout: "grid",
		columns: 1,
		gap: t.space[3],
		regular: {
			columns: 3,
		},
	},
	statCard: {
		layout: "column",
		gap: t.space[1],
		paddingX: t.space["3.5"],
		paddingY: t.space[3],
		background: t.color.muted,
		radius: t.radius.lg,
		borderWidth: "hairline",
		borderColor: t.color.border,
	},
	messageList: {
		layout: "column",
		gap: t.space[3],
		grow: 1,
	},
	messageItem: {
		layout: "row",
		align: "start",
		gap: t.space[3],
		padding: t.space[3],
		radius: t.radius.lg,
		background: t.color.bg,
		borderWidth: "hairline",
		borderColor: t.color.border,
		transition: { property: "colors", duration: t.duration.micro, easing: t.easing.out },
		hover: { borderColor: t.color["border-hover"] },
	},
	messageContent: {
		layout: "column",
		gap: t.space[1],
		minWidth: t.space[0],
		grow: 1,
	},
	messageHeader: {
		layout: "row",
		align: "center",
		gap: t.space[2],
		wrap: true,
	},
	composerBar: {
		layout: "row",
		align: "center",
		gap: t.space[2],
		paddingTop: t.space[3],
		borderTop: { color: t.color.separator, width: "hairline" },
	},
	mutedEmptyNote: {
		paddingX: t.space[2],
		paddingY: t.space[3],
		color: t.color["muted-fg"],
		text: t.text.caption,
		opacity: op.muted,
	},
})

// Reusable layout-only overrides (`LayoutStyle<"hazel">`) passed into `hazel.component(...)` slots
const componentLayouts = {
	fullWidth: hazel.layout({ width: "full" }),
	growInput: hazel.layout({ grow: true, minWidth: t.space[0] }),
	sectionSpacing: hazel.layout({ marginTop: t.space[1] }),
	inlineDot: hazel.layout({ shrink: 0 }),
} as const

// ---------------------------------------------------------------------------
// Reusable `hazel.component(...)` Building Blocks (default layout-only styleSlot)
// ---------------------------------------------------------------------------

/** Presence dot indicator (`online` | `away` | `offline`) with layout-only override slot. */
export const StatusDot = hazel.component({
	props: {
		status: PresenceStatus,
		label: Schema.optional(Schema.String),
	},
	view: (h, props) =>
		h.box
			.label(props.label ?? `Status: ${props.status}`)
			.style(workspaceStyles.statusDot({ status: props.status })),
})

/** Sidebar group header with overline title, count badge, and "+" creation button. */
export const SectionHeader = hazel.component({
	props: {
		title: Schema.String,
		count: Schema.Finite,
		actionLabel: Schema.optional(Schema.String),
	},
	events: {
		add: Schema.Void,
	},
	view: (h, props, emit) =>
		h.box.style(workspaceStyles.sectionHeader).children(
			h.box.style(workspaceStyles.sectionMeta).children(
				h.text.style(hazelStyles.text({ role: "overline", tone: "muted" })).children(props.title),
				h.box
					.style(hazelStyles.badge({ tone: "neutral", appearance: "quiet", size: "small", pill: true }))
					.children(h.text(String(props.count))),
			),
			props.actionLabel !== undefined &&
				h.pressable
					.label(props.actionLabel)
					.style(workspaceStyles.sectionAction)
					.on("press", emit.add)
					.children(h.text("+")),
		),
})

/** Selectable sidebar row for public/private channels and direct messages. */
export const ChannelRow = hazel.component({
	props: {
		id: Schema.String,
		title: Schema.String,
		kind: ChannelKind,
		unread: Schema.Finite,
		selected: Schema.Boolean,
		initials: Schema.optional(Schema.String),
		status: Schema.optional(PresenceStatus),
	},
	events: {
		press: Schema.Void,
	},
	view: (h, props, emit) =>
		h.pressable
			.key(props.id)
			.label(props.title)
			.selected(props.selected)
			.style(workspaceStyles.channelRow)
			.on("press", emit.press)
			.children(
				h.box.style(workspaceStyles.channelLeading).children(
					props.kind === "direct"
						? h.box
								.style(hazelStyles.avatar({ size: "xsmall" }))
								.children(h.text(props.initials ?? props.title.slice(0, 2).toUpperCase()))
						: h.box
								.style(workspaceStyles.channelSymbol)
								.children(h.text(props.kind === "private" ? "L" : "#")),
					h.text
						.style(
							hazelStyles.text({
								role: "label",
								strong: props.unread > 0 || props.selected,
								truncate: true,
							}),
						)
						.children(props.title),
				),
				h.box.style(workspaceStyles.channelTrailing).children(
					props.status !== undefined &&
						StatusDot({
							status: props.status,
							label: `${props.title} is ${props.status}`,
							style: componentLayouts.inlineDot,
						}),
					props.unread > 0 &&
						h.box
							.style(hazelStyles.badge({ tone: "accent", size: "small", pill: true }))
							.children(h.text(String(props.unread))),
				),
			),
})

/** Compact sidebar theme toggle switch (e.g. `Dense`, `Dark`) using Hazel toggle primitives. */
export const ThemeToggle = hazel.component({
	props: {
		label: Schema.String,
		checked: Schema.Boolean,
	},
	events: {
		toggle: Schema.Void,
	},
	view: (h, props, emit) =>
		h.pressable
			.label(props.label)
			.selected(props.checked)
			.style(workspaceStyles.themeToggle)
			.on("press", emit.toggle)
			.children(
				h.text.style(hazelStyles.text({ role: "caption", strong: props.checked })).children(props.label),
				h.box
					.style(hazelStyles.toggleTrack({ checked: props.checked }))
					.children(h.box.style(hazelStyles.toggleThumb)),
			),
})

// ---------------------------------------------------------------------------
// WorkspaceScreen State Machine & View (`hazel.screen`)
// ---------------------------------------------------------------------------

export const WorkspaceScreenProps = Schema.Struct({
	workspaceName: Schema.optional(Schema.String),
	sections: Schema.optional(Schema.Array(WorkspaceSection)),
	tickMs: Schema.optional(Schema.Finite),
})
export type WorkspaceScreenProps = typeof WorkspaceScreenProps.Type

export const WorkspaceScreenMessage = UiSchema.TaggedEnum({
	SelectChannel: { id: Schema.String },
	SetFilter: { filter: SidebarFilter },
	SetSearch: { query: Schema.String },
	SetDraft: { text: Schema.String },
	SendMessage: {},
	CreateChannel: { sectionId: Schema.String },
	ToggleDense: {},
	ToggleDark: {},
	ReceivedTraffic: { tick: Schema.Finite },
})

const flattenChannels = (sections: readonly WorkspaceSection[]): readonly WorkspaceChannel[] =>
	sections.flatMap((section) => section.channels)

const initialSections = (props: WorkspaceScreenProps): readonly WorkspaceSection[] =>
	props.sections ?? DEFAULT_WORKSPACE_SECTIONS

export const WorkspaceScreen = hazel.screen({
	name: "WorkspaceScreen",
	props: WorkspaceScreenProps,
	model: Schema.Struct({
		sections: Schema.Array(WorkspaceSection),
		selectedId: Schema.NullOr(Schema.String),
		filter: SidebarFilter,
		searchQuery: Schema.String,
		draft: Schema.String,
		dense: Schema.Boolean,
		dark: Schema.Boolean,
		createdCount: Schema.Finite,
		notice: Schema.NullOr(Schema.String),
	}),
	message: WorkspaceScreenMessage,
}).make({
	init: ({ props }) => {
		const sections = initialSections(props)
		const first = flattenChannels(sections)[0]
		return {
			sections,
			selectedId: first?.id ?? null,
			filter: "all" as SidebarFilter,
			searchQuery: "",
			draft: "",
			dense: false,
			dark: false,
			createdCount: 0,
			notice: null,
		}
	},
	update: {
		SelectChannel: ($, { id }) =>
			$.evolve({
				selectedId: id,
				searchQuery: "",
				notice: null,
				sections: (sections) =>
					sections.map((section) => ({
						...section,
						channels: section.channels.map((channel) =>
							channel.id === id ? { ...channel, unread: 0 } : channel,
						),
					})),
			}),
		SetFilter: ($, { filter }) => $.evolve({ filter }),
		SetSearch: ($, { query }) => $.evolve({ searchQuery: query }),
		SetDraft: ($, { text }) => $.evolve({ draft: text }),
		SendMessage: ($) => {
			const trimmed = $.model.draft.trim()
			const activeId = $.model.selectedId
			if (!trimmed || activeId === null) return $.model
			const nextMsg: WorkspaceMessage = {
				id: `m-local-${Date.now()}-${trimmed.length}`,
				author: "You",
				initials: "YO",
				timestamp: "Just now",
				body: trimmed,
			}
			return $.evolve({
				draft: "",
				sections: (sections) =>
					sections.map((section) => ({
						...section,
						channels: section.channels.map((channel) =>
							channel.id === activeId
								? { ...channel, messages: [...channel.messages, nextMsg] }
								: channel,
						),
					})),
			})
		},
		CreateChannel: ($, { sectionId }) => {
			const nextNum = $.model.createdCount + 1
			const isDirect = sectionId === "direct"
			const newChannel: WorkspaceChannel = {
				id: isDirect ? `dm-guest-${nextNum}` : `topic-${nextNum}`,
				title: isDirect ? `Teammate ${nextNum}` : `topic-${nextNum}`,
				kind: isDirect ? "direct" : "public",
				topic: isDirect ? "New direct conversation · Online" : "Newly created workspace channel",
				members: isDirect ? 2 : 1,
				unread: 0,
				...(isDirect ? { initials: `T${nextNum}`, status: "online" as const } : {}),
				messages: [
					{
						id: `m-created-${nextNum}`,
						author: "Workspace Bot",
						initials: "WB",
						timestamp: "Just now",
						body: isDirect
							? `Started a direct conversation with Teammate ${nextNum}.`
							: `Created #topic-${nextNum}. Invite teammates to begin collaborating.`,
					},
				],
			}
			return $.evolve({
				createdCount: nextNum,
				selectedId: newChannel.id,
				filter: "all" as SidebarFilter,
				searchQuery: "",
				draft: "",
				notice: isDirect ? `Started chat with ${newChannel.title}` : `Created #${newChannel.title}`,
				sections: (sections) =>
					sections.map((section) =>
						section.id === sectionId
							? { ...section, channels: [...section.channels, newChannel] }
							: section,
					),
			})
		},
		ToggleDense: ($) => $.evolve({ dense: (d) => !d }),
		ToggleDark: ($) => $.evolve({ dark: (d) => !d }),
		ReceivedTraffic: ($, { tick }) => {
			const others = flattenChannels($.model.sections).filter(
				(channel) => channel.id !== $.model.selectedId,
			)
			const target = others[tick % others.length]
			if (!target) return $.model
			return $.evolve({
				sections: (sections) =>
					sections.map((section) => ({
						...section,
						channels: section.channels.map((channel) =>
							channel.id === target.id ? { ...channel, unread: channel.unread + 1 } : channel,
						),
					})),
			})
		},
	},
	subscriptions: ({ props }) => {
		const tickMs = props.tickMs ?? 0
		return [
			tickMs > 0 &&
				Subscription.make(
					"workspace-traffic",
					Stream.tick(Duration.millis(tickMs)).pipe(
						Stream.scan(
							() => 0,
							(n) => n + 1,
						),
						Stream.drop(1),
						Stream.map((tick) => WorkspaceScreenMessage.ReceivedTraffic({ tick })),
					),
				),
		]
	},
	view: (h, model) => {
		const workspaceName = h.props.workspaceName ?? "Hazel Studio"
		const allChannels = flattenChannels(model.sections)
		const totalUnread = allChannels.reduce((sum, channel) => sum + channel.unread, 0)
		const onlineCount = allChannels.filter((channel) => channel.status === "online").length
		const activeChannel = allChannels.find((channel) => channel.id === model.selectedId) ?? null

		const filterMatches = (channel: WorkspaceChannel): boolean => {
			if (model.filter === "unread") return channel.unread > 0
			if (model.filter === "direct") return channel.kind === "direct"
			return true
		}

		const normalizedQuery = model.searchQuery.trim().toLowerCase()
		const visibleMessages = activeChannel
			? activeChannel.messages.filter(
					(msg) =>
						normalizedQuery.length === 0 ||
						msg.body.toLowerCase().includes(normalizedQuery) ||
						msg.author.toLowerCase().includes(normalizedQuery),
				)
			: []

		const filters: readonly { readonly id: SidebarFilter; readonly label: string }[] = [
			{ id: "all", label: "All" },
			{ id: "unread", label: "Unread" },
			{ id: "direct", label: "Direct" },
		]

		return h.box
			.label("Workspace shell")
			.theme(model.dark ? hazelThemes.dark : hazelThemes.light)
			.style(workspaceStyles.root)
			.children(
				h.box
					.theme(model.dense ? hazelThemes.dense : undefined)
					.style(workspaceStyles.shell)
					.children(
						// -----------------------------------------------------------------
						// Sidebar Pane
						// -----------------------------------------------------------------
						h.box
							.label("Workspace sidebar")
							.style(workspaceStyles.sidebar)
							.children(
								// Header: workspace title + "New" action button
								h.box.style(workspaceStyles.sidebarHeader).children(
									h.box.style(workspaceStyles.workspaceBrand).children(
										h.box
											.style(workspaceStyles.workspaceMark)
											.children(h.text(workspaceName.slice(0, 1).toUpperCase())),
										h.text
											.style(hazelStyles.text({ role: "title", truncate: true }))
											.children(workspaceName),
									),
									h.pressable
										.label("New channel")
										.style(hazelStyles.button({ variant: "primary", size: "xsmall" }))
										.on("press", WorkspaceScreenMessage.CreateChannel({ sectionId: "channels" }))
										.children(h.text("New")),
								),
								// Filter bar: All / Unread / Direct
								h.box
									.label("Channel filters")
									.style(workspaceStyles.filterBar)
									.children(
										...filters.map((item) =>
											h.pressable
												.key(`filter-${item.id}`)
												.label(item.label)
												.selected(model.filter === item.id)
												.style(workspaceStyles.filterTab)
												.on("press", WorkspaceScreenMessage.SetFilter({ filter: item.id }))
												.children(h.text(item.label)),
										),
									),
								// Grouped channel sections
								h.box.style(workspaceStyles.sectionList).children(
									...model.sections.map((section) => {
										const matching = section.channels.filter(filterMatches)
										if (matching.length === 0 && model.filter === "direct" && section.id !== "direct") {
											return false
										}
										return h.box
											.key(section.id)
											.style(workspaceStyles.sectionBlock)
											.children(
												SectionHeader(
													{
														title: section.title,
														count: matching.length,
														actionLabel: `New in ${section.title}`,
														style: componentLayouts.sectionSpacing,
													},
													{
														add: () => WorkspaceScreenMessage.CreateChannel({ sectionId: section.id }),
													},
												),
												matching.length > 0
													? matching.map((channel) =>
															ChannelRow(
																{
																	id: channel.id,
																	title: channel.title,
																	kind: channel.kind,
																	unread: channel.unread,
																	selected: model.selectedId === channel.id,
																	initials: channel.initials,
																	status: channel.status,
																	style: componentLayouts.fullWidth,
																},
																{
																	press: () => WorkspaceScreenMessage.SelectChannel({ id: channel.id }),
																},
															),
														)
													: h.text
															.style(workspaceStyles.mutedEmptyNote)
															.children(`No matching ${section.title.toLowerCase()}`),
											)
									}),
								),
								// Footer: Dense & Dark theme toggles
								h.box
									.label("Appearance toggles")
									.style(workspaceStyles.sidebarFooter)
									.children(
										ThemeToggle(
											{
												label: "Dense",
												checked: model.dense,
												style: componentLayouts.fullWidth,
											},
											{ toggle: () => WorkspaceScreenMessage.ToggleDense() },
										),
										ThemeToggle(
											{
												label: "Dark",
												checked: model.dark,
												style: componentLayouts.fullWidth,
											},
											{ toggle: () => WorkspaceScreenMessage.ToggleDark() },
										),
									),
							),
						// -----------------------------------------------------------------
						// Active Channel Main Pane
						// -----------------------------------------------------------------
						h.box
							.label("Active channel")
							.style(workspaceStyles.mainPane)
							.children(
								// Channel header: title, member count badge, search input
								h.box.style(workspaceStyles.channelHeader).children(
									h.box.style(workspaceStyles.channelHeaderInfo).children(
										h.box.style(workspaceStyles.channelTitleRow).children(
											activeChannel?.status !== undefined &&
												StatusDot({
													status: activeChannel.status,
													label: `${activeChannel.title} status: ${activeChannel.status}`,
													style: componentLayouts.inlineDot,
												}),
											h.text
												.style(hazelStyles.text({ role: "headline" }))
												.children(
													activeChannel
														? activeChannel.kind === "direct"
															? activeChannel.title
															: `# ${activeChannel.title}`
														: "Select a channel",
												),
											activeChannel !== null &&
												h.box
													.style(
														hazelStyles.badge({
															tone: "neutral",
															appearance: "outline",
															pill: true,
														}),
													)
													.children(
														h.text(
															`${activeChannel.members} ${activeChannel.members === 1 ? "member" : "members"}`,
														),
													),
										),
										activeChannel !== null &&
											h.text
												.style(hazelStyles.text({ role: "caption", tone: "muted" }))
												.children(activeChannel.topic),
									),
									h.input
										.label("Search messages")
										.placeholder("Search messages…")
										.value(model.searchQuery)
										.style(hazelStyles.input, workspaceStyles.searchInput)
										.on("change", ({ value }) => WorkspaceScreenMessage.SetSearch({ query: value })),
								),
								// Body: banner + stat strip + message list + composer
								h.box.style(workspaceStyles.mainBody).children(
									model.notice !== null &&
										h.box
											.style(hazelStyles.banner({ tone: "success" }))
											.children(h.text(model.notice)),
									// Summary stat strip
									h.box.style(workspaceStyles.statStrip).children(
										h.box.style(workspaceStyles.statCard).children(
											h.text
												.style(hazelStyles.text({ role: "overline", tone: "muted" }))
												.children("Unread"),
											h.text
												.style(hazelStyles.text({ role: "stat", numeric: true }))
												.children(String(totalUnread)),
										),
										h.box.style(workspaceStyles.statCard).children(
											h.text
												.style(hazelStyles.text({ role: "overline", tone: "muted" }))
												.children("Online"),
											h.text
												.style(hazelStyles.text({ role: "stat", numeric: true }))
												.children(String(onlineCount)),
										),
										h.box.style(workspaceStyles.statCard).children(
											h.text
												.style(hazelStyles.text({ role: "overline", tone: "muted" }))
												.children("Messages"),
											h.text
												.style(hazelStyles.text({ role: "stat", numeric: true }))
												.children(String(visibleMessages.length)),
										),
									),
									// Message list
									h.box.style(workspaceStyles.messageList).children(
										visibleMessages.length > 0
											? visibleMessages.map((msg) =>
													h.box
														.key(msg.id)
														.style(workspaceStyles.messageItem)
														.children(
															h.box
																.style(hazelStyles.avatar({ size: "regular" }))
																.children(h.text(msg.initials)),
															h.box.style(workspaceStyles.messageContent).children(
																h.box.style(workspaceStyles.messageHeader).children(
																	h.text
																		.style(hazelStyles.text({ role: "label", strong: true }))
																		.children(msg.author),
																	h.text
																		.style(hazelStyles.text({ role: "caption", tone: "muted" }))
																		.children(msg.timestamp),
																	msg.pinned === true &&
																		h.box
																			.style(
																				hazelStyles.badge({
																					tone: "info",
																					size: "small",
																					pill: true,
																				}),
																			)
																			.children(h.text("Pinned")),
																),
																h.text
																	.style(hazelStyles.text({ role: "body" }))
																	.children(msg.body),
															),
														),
												)
											: h.box.style(hazelStyles.emptyState).children(
													h.text
														.style(hazelStyles.text({ role: "title" }))
														.children(
															normalizedQuery.length > 0
																? "No matching messages"
																: "No messages yet",
														),
													h.text
														.style(hazelStyles.text({ role: "caption", tone: "muted" }))
														.children(
															normalizedQuery.length > 0
																? `Nothing in this channel matched "${model.searchQuery}".`
																: "Send the first message below to start the thread.",
														),
												),
									),
									// Quick reply composer
									activeChannel !== null &&
										h.box.style(workspaceStyles.composerBar).children(
											h.input
												.label("Message input")
												.placeholder(`Message ${activeChannel.kind === "direct" ? activeChannel.title : `#${activeChannel.title}`}…`)
												.value(model.draft)
												.style(hazelStyles.input, componentLayouts.growInput)
												.on("change", ({ value }) => WorkspaceScreenMessage.SetDraft({ text: value }))
												.on("submit", () => WorkspaceScreenMessage.SendMessage()),
											h.pressable
												.label("Send message")
												.disabled(model.draft.trim().length === 0)
												.style(hazelStyles.button({ variant: "primary", size: "regular" }))
												.on("press", WorkspaceScreenMessage.SendMessage())
												.children(h.text("Send")),
										),
								),
							),
					),
			)
	},
})
