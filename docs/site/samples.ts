/**
 * What each primitive draws in a preview. A sample is data: the props every preview starts from, the
 * children it holds, and how those read in the builder snippet under the preview. Tags missing here are
 * documented without a preview.
 */
import { Effect } from "effect"
import { primitives } from "../../packages/tessera-ui/src/web/defaults.ts"
import { makeRegistry } from "../../src/web/primitives.ts"

const registry = Effect.runSync(makeRegistry(primitives))

export type Props = Readonly<Record<string, unknown>>
type Child = Node | string

/** One `ts:*` element from the real web renderer, its props applied and children appended. */
export const el = (tag: string, props: Props = {}, children: ReadonlyArray<Child> = []): HTMLElement => {
	const primitive = registry.create(document, `ts:${tag}`)!
	for (const [name, value] of Object.entries(props)) {
		// SAFETY: preview props are plain JSON, as the vocabulary's schemas define them.
		if (value !== undefined) primitive.set(name, value as never)
	}
	for (const child of children) {
		primitive.content.append(typeof child === "string" ? document.createTextNode(child) : child)
	}
	return primitive.outer
}

const slot = (name: string, ...children: Child[]) => el("slot", { name }, children)
const text = (body: string, props: Props = {}) => el("text", props, [body])

export interface Sample {
	/** Props every preview of the tag starts from. */
	readonly props: Props
	/** Props that depend on the ones a preview changes (an invalid field's error text). */
	readonly adjust?: (props: Props) => Props
	readonly children?: (props: Props) => ReadonlyArray<Child>
	/** How `children` reads in the snippet, e.g. `"badges"`. */
	readonly childCode?: string
	/** Takes a whole row rather than sitting beside its siblings. */
	readonly wide?: boolean
	/** Props left out of snippets (internal shapes the reader does not need). */
	readonly hide?: ReadonlyArray<string>
	/** Places the element in context: a row inside its table, a screen inside a sized frame. */
	readonly wrap?: (node: HTMLElement) => HTMLElement
	/** Builds the preview itself, in place of one element with `props` and `children`. */
	readonly build?: (props: Props) => HTMLElement
	/**
	 * The shared web host has no renderer for the tag (Hazel's chat views), so `build` draws the
	 * recipe's own parts, nested as the recipe declares them and styled by the generated CSS.
	 */
	readonly mock?: boolean
}

// ---------------------------------------------------------------------------
// Mocks: the recipe's DOM contract (`data-ts`, `data-ts-part`, `data-ts-slot`, `data-<flag>`)
// ---------------------------------------------------------------------------

const mockRoot = (tag: string, props: Props, ...children: Child[]): HTMLElement => {
	const node = document.createElement("div")
	node.dataset.ts = tag
	for (const [name, value] of Object.entries(props)) {
		const attr = `data-${name.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)}`
		if (value === true) node.setAttribute(attr, "")
		else if (typeof value === "string") node.setAttribute(attr, value)
	}
	node.append(...children)
	return node
}
/** A part: a block by default, inline for runs inside a line of text. */
const inlineParts = new Set(["mention", "link", "code", "strong", "marker", "emoji", "count", "author", "time"])
const part = (name: string, ...children: Child[]): HTMLElement => {
	const node = document.createElement(inlineParts.has(name) ? "span" : "div")
	node.dataset.tsPart = name
	node.append(...children)
	return node
}
const mockSlot = (name: string, ...children: Child[]): HTMLElement => {
	const node = document.createElement("div")
	node.dataset.tsSlot = name
	node.append(...children)
	return node
}
const glyph = (name: string) => el("icon", { name })

/** A framed box for primitives that fill their container (screens, split views). */
const frameBox = (height: number) => (node: HTMLElement) => {
	const box = document.createElement("div")
	box.className = "frame-box"
	box.style.height = `${height}px`
	box.append(node)
	return box
}

const picture = (from: string, to: string, label = "") =>
	`data:image/svg+xml,${encodeURIComponent(
		`<svg xmlns="http://www.w3.org/2000/svg" width="640" height="400" viewBox="0 0 640 400"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${from}"/><stop offset="1" stop-color="${to}"/></linearGradient></defs><rect width="640" height="400" fill="url(#g)"/><circle cx="470" cy="130" r="54" fill="#fff" fill-opacity=".35"/><path d="M0 330 160 210l120 90 110-70 250 170H0Z" fill="#fff" fill-opacity=".25"/><text x="32" y="368" font-family="system-ui" font-size="22" fill="#fff" fill-opacity=".8">${label}</text></svg>`,
	)}`
const pictures = [picture("#38bdf8", "#6366f1", "Lake"), picture("#f472b6", "#f59e0b", "Dusk"), picture("#34d399", "#0ea5e9", "Coast")]

const columns = [
	{ key: "name", label: "Name", width: "fill" },
	{ key: "role", label: "Role" },
	{ key: "status", label: "Status", align: "end" },
]
const tableRows: ReadonlyArray<readonly [string, string, string, string]> = [
	["Ada Lovelace", "Engineer", "Active", "success"],
	["Grace Hopper", "Admiral", "Away", "warning"],
	["Alan Turing", "Researcher", "Offline", "neutral"],
]
const row = (props: Props, [name, role, status, tone]: readonly [string, string, string, string]) =>
	el("tableRow", { title: name, ...props }, [
		el("tableCell", { column: "name" }, [text(name)]),
		el("tableCell", { column: "role" }, [text(role, { tone: "muted" })]),
		el("tableCell", { column: "status" }, [el("badge", { label: status, tone })]),
	])
const inTable = (rows: ReadonlyArray<HTMLElement>) => el("table", { label: "Team", columns, frame: "card" }, rows)

const menuEntries = [
	{
		entries: [
			{ id: "edit", label: "Edit", icon: "edit" },
			{ id: "copy", label: "Copy link", icon: "link" },
			{ id: "pin", label: "Pin to top", icon: "pin", checked: true },
		],
	},
	{ entries: [{ id: "delete", label: "Delete", icon: "trash", destructive: true }] },
]

const people = ["Ada Lovelace", "Grace Hopper", "Alan Turing", "Katherine Johnson"]
const initials = (name: string) =>
	name
		.split(" ")
		.map((word) => word[0])
		.join("")
const choiceOptions = [
	{ value: "starter", label: "Starter", description: "For side projects", icon: "star" },
	{ value: "team", label: "Team", description: "For small teams", icon: "user" },
	{ value: "scale", label: "Scale", description: "For organisations", icon: "cube" },
]
const swatchOptions = [
	{ value: "sky", label: "Sky", swatch: "#0ea5e9" },
	{ value: "rose", label: "Rose", swatch: "#f43f5e" },
	{ value: "lime", label: "Lime", swatch: "#84cc16" },
]
const weekdays = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]
const series = [
	{ key: "visits", label: "Visits", tone: "series1", values: [12, 19, 14, 22, 30, 26, 34] },
	{ key: "signups", label: "Sign-ups", tone: "series2", values: [4, 6, 5, 9, 11, 8, 13] },
]
const heatmapDays = (() => {
	const start = Date.UTC(2026, 6, 1)
	return Array.from({ length: 140 }, (_, at) => ({
		date: new Date(start + at * 86_400_000).toISOString().slice(0, 10),
		level: (at * 7 + (at % 5) * 3) % 5,
		label: `${at % 9} contributions`,
	}))
})()

export const samples: Record<string, Sample> = {
	button: { props: { label: "Button", icon: "plus" } },
	link: { props: { label: "Read the guide", href: "#" } },
	badge: { props: { label: "Badge" } },
	avatar: { props: { name: people[0], initials: "AL" } },
	avatarStack: {
		props: { overflow: 3 },
		children: () => people.map((name) => el("avatar", { name, initials: initials(name) })),
		childCode: "avatars",
	},
	iconTile: { props: { name: "bell", label: "Alerts" } },
	text: { props: {}, children: () => ["The quick brown fox jumps over the lazy dog"], childCode: '"The quick brown fox…"' },
	heading: { props: {}, children: () => ["Ship the style reference"], childCode: '"Ship the style reference"' },
	banner: { props: { title: "Heads up", description: "Your trial ends in three days.", icon: "bell" }, wide: true },
	progress: { props: { value: 0.62, label: "Uploading" } },
	statTile: { props: { label: "Revenue", value: "$12,480", delta: "+8.2%", comparison: "vs last week" } },
	emptyState: { props: { title: "No messages", description: "New messages show up here.", icon: "chat" } },
	chart: {
		props: { kind: "line", label: "Traffic", labels: weekdays, series, legend: true },
		wide: true,
	},
	heatmap: { props: { label: "Activity", days: heatmapDays }, wide: true },
	toggle: { props: { label: "Email notifications", description: "Daily digest", checked: true } },
	choiceGroup: {
		props: { label: "Plan", options: choiceOptions, selected: ["team"] },
		adjust: (p) => (p.style === "swatches" ? { options: swatchOptions, selected: ["sky"] } : {}),
		wide: true,
	},
	textField: {
		props: { label: "Email", placeholder: "you@example.com", value: { text: "", rev: 0, edit: 0 } },
		adjust: (p) =>
			p.invalid ? { value: { text: "not-an-email", rev: 0, edit: 0 }, error: "Enter a valid address" } : {},
		hide: ["value"],
	},
	textArea: { props: { label: "Bio", placeholder: "A few words about you" } },
	searchField: { props: { placeholder: "Search", shortcut: "⌘K" } },
	select: {
		props: {
			label: "Size",
			options: [
				{ value: "s", label: "Small" },
				{ value: "m", label: "Medium" },
				{ value: "l", label: "Large" },
			],
			value: "m",
			placeholder: "Choose a size",
		},
		adjust: (p) => (p.placeholder === true ? { value: undefined } : {}),
	},
	slider: { props: { label: "Volume", value: 40, min: 0, max: 100, step: 1 } },
	datePicker: { props: { label: "Due date", value: "2026-12-24" } },
	dropZone: { props: { label: "Drop files here", description: "PNG or PDF, up to 10 MB", icon: "download" }, wide: true },
	divider: { props: {}, adjust: (p) => (p.labelled ? { label: "or" } : {}), wide: true },
	listDivider: { props: { label: "Today" }, wide: true },
	stepper: { props: { steps: 4, current: 1, label: "Setup" } },
	channelIcon: { props: { emoji: "🚀" } },
	frame: {
		props: { surface: "card" },
		children: () => [text("A framed surface holds related content.")],
		childCode: "content",
	},
	stack: {
		props: { axis: "horizontal", density: "regular" },
		children: () => ["One", "Two", "Three"].map((label) => el("badge", { label, tone: "accent" })),
		childCode: "badges",
	},
	grid: {
		props: { columns: "3" },
		children: () => ["A", "B", "C", "D", "E", "F"].map((label) => el("frame", { surface: "muted" }, [text(label)])),
		childCode: "tiles",
		wide: true,
	},
	item: {
		props: { title: "Design review", subtitle: "Tomorrow at 10:00", detail: "2h" },
		children: () => [slot("leading", el("avatar", { name: people[1], initials: "GH", size: "small" }))],
		wide: true,
	},
	section: {
		props: { title: "Channels" },
		children: () => ["general", "design", "random"].map((name) => el("item", { title: name })),
		childCode: "items",
		wide: true,
	},
	property: {
		props: { label: "Owner", description: "Who triages" },
		children: () => [text(people[2]!)],
		childCode: "value",
		wide: true,
	},
	disclosure: {
		props: { title: "Advanced settings", subtitle: "3 options", open: true },
		children: () => [text("Hidden until the disclosure opens.")],
		childCode: "content",
		wide: true,
	},
	tabBar: {
		props: {
			tabs: [
				{ id: "inbox", label: "Inbox", icon: "messages", badge: 3 },
				{ id: "chat", label: "Chat", icon: "chat" },
				{ id: "settings", label: "Settings", icon: "gear" },
			],
			selected: "inbox",
		},
		wide: true,
	},

	// Layout and structure ----------------------------------------------------
	spacer: {
		props: {},
		build: (p) =>
			el("stack", { axis: "horizontal", density: "regular" }, [
				el("badge", { label: "Start" }),
				el("spacer", p),
				el("badge", { label: "End", tone: "accent" }),
			]),
		wide: true,
	},
	scroll: {
		props: { axis: "horizontal" },
		children: () => [
			el(
				"stack",
				{ axis: "horizontal", density: "compact" },
				Array.from({ length: 14 }, (_, at) => el("badge", { label: `Tag ${at + 1}`, tone: at % 3 ? "neutral" : "accent" })),
			),
		],
		childCode: "tags",
		wrap: (node) => {
			const box = document.createElement("div")
			box.className = "scroll-box"
			box.append(node)
			return box
		},
		wide: true,
	},
	image: { props: { src: pictures[0], alt: "A gradient landscape", width: 320, height: 200 }, hide: ["src"] },
	peopleStrip: {
		props: {
			people: people.map((name, at) => ({
				id: String(at),
				label: name.split(" ")[0],
				name,
				initials: initials(name),
				presence: ["online", "away", "busy", "offline"][at],
			})),
		},
		wide: true,
	},
	ext: {
		props: { ext: "example.weather", args: {} },
		children: () => [slot("fallback", el("frame", { surface: "hint" }, [text("Hosts without example.weather draw this fallback.")]))],
		childCode: "fallback",
		wide: true,
	},
	action: {
		props: { label: "Add channel" },
		build: (p) => el("section", { title: "Channels" }, [el("action", p), el("item", { title: "general" }), el("item", { title: "design" })]),
		wide: true,
	},
	actionBar: {
		props: { open: true, label: "3 selected" },
		children: () => [
			slot(
				"actions",
				el("button", { label: "Archive", icon: "folders", variant: "secondary", size: "small" }),
				el("button", { label: "Delete", icon: "trash", variant: "danger", size: "small" }),
			),
		],
		childCode: "actions",
		wide: true,
	},
	screen: {
		props: {
			title: "Settings",
			subtitle: "Workspace preferences",
			crumbs: [{ label: "Workspace" }, { label: "Settings" }],
		},
		children: () => [
			slot("toolbar", el("button", { label: "Save", size: "small" })),
			el("stack", { density: "regular", inset: "page" }, [
				el("toggle", { label: "Email notifications", checked: true }),
				el("toggle", { label: "Weekly digest" }),
			]),
		],
		childCode: "form",
		wrap: frameBox(340),
		wide: true,
	},
	navigation: {
		props: {},
		children: () => [
			el("screen", { title: "Inbox" }, [
				el("list", {}, ["Design review", "Launch plan", "Retro notes"].map((title) => el("item", { title, subtitle: "Yesterday" }))),
			]),
		],
		childCode: "screens",
		wrap: frameBox(320),
		wide: true,
	},
	splitView: {
		props: {},
		children: () => [
			slot(
				"sidebar",
				el("section", { title: "Channels", style: "sidebar" }, ["general", "design", "random"].map((title, at) => el("item", { title, selected: at === 0 }))),
			),
			el("screen", { title: "general" }, [el("stack", { inset: "page" }, [text("Pick a channel in the sidebar.")])]),
		],
		childCode: "panes",
		wrap: frameBox(340),
		wide: true,
	},

	// Collections -------------------------------------------------------------
	list: {
		props: { label: "Conversations" },
		children: () =>
			people.slice(0, 3).map((name, at) =>
				el("item", { title: name, subtitle: ["See you at ten", "Shipped it!", "Can you review?"][at], detail: `${at + 2}m` }, [
					slot("leading", el("avatar", { name, initials: initials(name), size: "small" })),
				]),
			),
		childCode: "items",
		wide: true,
	},
	table: {
		props: { label: "Team", columns, frame: "card" },
		children: () => tableRows.map((r) => row({}, r)),
		childCode: "rows",
		hide: ["columns"],
		wide: true,
	},
	tableRow: {
		props: {},
		build: (p) => inTable([row(p, tableRows[0]!), row({}, tableRows[1]!)]),
		wide: true,
	},
	tableCell: {
		props: { column: "name" },
		build: () => inTable(tableRows.slice(0, 2).map((r) => row({}, r))),
		wide: true,
	},

	// Overlays: drawn open in place inside a specimen ---------------------------
	dialog: {
		props: { open: true, title: "Delete channel?", description: "Messages in #design will be removed for everyone.", icon: "trash" },
		children: () => [
			slot(
				"actions",
				el("button", { label: "Cancel", variant: "outline" }),
				el("button", { label: "Delete", variant: "danger" }),
			),
		],
		childCode: "actions",
		wide: true,
	},
	sheet: {
		props: { open: true, title: "Edit profile" },
		children: () => [
			el("stack", { density: "regular" }, [
				el("textField", { label: "Name", value: { text: "Ada Lovelace", rev: 0, edit: 0 } }),
				el("button", { label: "Save changes" }),
			]),
		],
		childCode: "form",
		wide: true,
	},
	popover: {
		props: { open: true, title: "Channel details" },
		children: () => [
			slot("anchor", el("button", { label: "Details", variant: "outline", icon: "eye" })),
			el("stack", { density: "compact" }, [text("Created by Ada on 12 March."), text("14 members", { tone: "muted" })]),
		],
		childCode: "anchor, body",
		wide: true,
	},
	tooltip: {
		props: { label: "Copy link" },
		children: () => [el("button", { label: "Copy", icon: "copy", variant: "outline", iconOnly: true })],
		childCode: "button",
	},
	toast: {
		props: { open: true, title: "Changes saved", description: "Your profile is up to date." },
		wide: true,
	},
	menu: { props: { label: "Options", entries: menuEntries }, wide: true },
	contextMenu: {
		props: { entries: menuEntries },
		children: () => [el("frame", { surface: "muted" }, [text("Right-click this area")])],
		childCode: "region",
		wide: true,
	},
	commandPalette: {
		props: {
			open: true,
			placeholder: "Search commands…",
			query: { text: "", rev: 0, edit: 0 },
			groups: [
				{
					title: "Navigate",
					items: [
						{ id: "inbox", label: "Go to inbox", icon: "messages" },
						{ id: "settings", label: "Open settings", icon: "gear", description: "Workspace preferences" },
					],
				},
				{ title: "Create", items: [{ id: "channel", label: "New channel", icon: "hashtag" }] },
			],
		},
		hide: ["query"],
		wide: true,
	},
	emojiPicker: { props: { open: true }, wide: true },
	lightbox: {
		props: {
			open: true,
			index: 0,
			items: pictures.map((url, at) => ({ id: String(at), kind: "image", name: `photo-${at + 1}.png`, url, width: 640, height: 400 })),
		},
		wrap: frameBox(420),
		wide: true,
	},

	// Chat: mocks of the recipe's parts (Hazel draws these with its own renderers) ---
	codeBlock: {
		props: {},
		mock: true,
		build: (p) =>
			mockRoot(
				"codeBlock",
				p,
				part("header", part("title", "counter.ts"), part("copy", part("copyIcon", glyph("copy")))),
				part("code", "const count = yield* Ref.make(0)\nyield* Ref.update(count, (n) => n + 1)"),
			),
		wide: true,
	},
	typingIndicator: {
		props: {},
		mock: true,
		build: (p) => mockRoot("typingIndicator", p, part("dots", part("dot"), part("dot"), part("dot")), part("label", "Ada is typing…")),
	},
	reactionBar: {
		props: {},
		mock: true,
		build: (p) =>
			mockRoot(
				"reactionBar",
				p,
				...[
					["👍", "4"],
					["🎉", "2"],
					["👀", "1"],
				].map(([emoji, count]) => part("reaction", part("emoji", emoji!), part("count", count!))),
				...(p.addable ? [part("addReaction", glyph("emoji-add"))] : []),
			),
	},
	embed: {
		props: {},
		mock: true,
		build: (p) =>
			mockRoot(
				"embed",
				p,
				part(
					"card",
					part(
						"cardText",
						part("site", "effect.website"),
						part("title", "Effect – The best way to build robust apps in TypeScript"),
						part("description", "Effect is a powerful TypeScript library designed to help developers easily create complex, synchronous, and asynchronous programs."),
					),
				),
			),
		wide: true,
	},
	attachmentGrid: {
		props: {},
		mock: true,
		build: (p) => {
			const media = (url: string) => {
				const node = part("media")
				const img = document.createElement("img")
				img.src = url
				img.alt = ""
				img.style.cssText = "width:100%;height:100%;object-fit:cover;display:block"
				node.append(img)
				return node
			}
			return mockRoot(
				"attachmentGrid",
				p,
				part("mosaic", media(pictures[0]!), media(pictures[1]!)),
				part("files", part("file", glyph("folders"), part("fileName", "roadmap.pdf"), part("fileSize", "1.2 MB"))),
			)
		},
		wide: true,
	},
	message: {
		props: {},
		mock: true,
		build: (p) =>
			mockRoot(
				"message",
				p,
				part(
					"main",
					part("avatar", part("avatarImage", "AL")),
					part(
						"body",
						part("header", part("author", "Ada Lovelace"), part("time", "10:42")),
						part("text", "The style reference is live. Every recipe now has a preview."),
						part("reactions", part("reaction", part("emoji", "🎉"), part("count", "3"))),
						...(p.failed ? [part("failure", "Couldn't send. Tap to retry.")] : []),
					),
				),
			),
		wide: true,
	},
	richText: {
		props: {},
		mock: true,
		build: (p) =>
			mockRoot(
				"richText",
				p,
				part("line", "Ship it with ", part("strong", "care"), ", ", part("mention", "@grace"), " — see ", part("link", "the guide"), " and run ", part("code", "bun run docs"), "."),
				part("quote", "Simplicity is prerequisite for reliability."),
				part("codeFrame", part("codeTools", part("codeLanguage", "ts"), part("codeCopy", part("codeCopyIcon", glyph("copy")))), part("codeBlock", "generateCss(hazelSystem)")),
			),
		wide: true,
	},
	callTile: {
		props: { kind: "person" },
		mock: true,
		build: (p) =>
			mockRoot(
				"callTile",
				p,
				mockSlot("media", el("avatar", { name: people[1], initials: "GH", size: "large" })),
				part("label", part("name", "Grace Hopper"), part("detail", "Host")),
				mockSlot("marks", glyph(p.speaking ? "microphone" : "microphone-off")),
			),
	},
	callStage: {
		props: { layout: "gallery" },
		mock: true,
		build: (p) =>
			mockRoot(
				"callStage",
				p,
				mockSlot("header", text("Design sync · 12:04", { role: "label", strong: true })),
				mockSlot(
					"tiles",
					...people.slice(0, 2).map((name) =>
						mockRoot("callTile", { kind: "person" }, mockSlot("media", el("avatar", { name, initials: initials(name), size: "large" })), part("label", part("name", name))),
					),
				),
				mockSlot(
					"controls",
					el("button", { label: "Mute", icon: "microphone", variant: "secondary", iconOnly: true, circle: true }),
					el("button", { label: "Video", icon: "video", variant: "secondary", iconOnly: true, circle: true }),
					el("button", { label: "Leave", icon: "phone-down", variant: "danger", iconOnly: true, circle: true }),
				),
			),
		wrap: frameBox(360),
		wide: true,
	},
	composer: {
		props: {},
		mock: true,
		build: (p) =>
			mockRoot(
				"composer",
				p,
				part(
					"content",
					part("input", "Message #design"),
					mockSlot(
						"actions",
						el("button", { label: "Attach", icon: "paperclip", variant: "quiet" }),
						el("button", { label: "Emoji", icon: "emoji", variant: "quiet" }),
					),
				),
				part("send", part("sendIcon", glyph("arrow-up"))),
			),
		wide: true,
	},
}

/** The live element for `tag` with `changes` over its sample. */
export const render = (tag: string, changes: Props): HTMLElement => {
	const sample = samples[tag]!
	const base = { ...sample.props, ...changes }
	const props = { ...base, ...sample.adjust?.(base), ...changes }
	const node = sample.build ? sample.build(props) : el(tag, props, sample.children?.(props) ?? [])
	return sample.wrap ? sample.wrap(node) : node
}

/** The builder call that draws `render(tag, changes)`: changed props first, then the sample's. */
export const snippet = (tag: string, changes: Props): string => {
	const sample = samples[tag]
	const props: Record<string, unknown> = { ...changes, ...sample?.props, ...changes }
	let out = `h.${tag}`
	for (const [name, value] of Object.entries(props)) {
		if (value === undefined || sample?.hide?.includes(name)) continue
		if (value === true) out += `.${name}()`
		else if (typeof value === "string" || typeof value === "number" || value === false)
			out += `.${name}(${JSON.stringify(value)})`
		else out += `.${name}(${name})`
	}
	if (sample?.childCode !== undefined) out += `.children(${sample.childCode})`
	return out
}
