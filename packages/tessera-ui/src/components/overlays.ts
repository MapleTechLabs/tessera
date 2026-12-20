import { hazelStyles } from "../style/hazel/index.ts"
import { control, type Listeners } from "./control.ts"
import type { Builders } from "@mapletechlabs/tessera"
import type { MenuGroups } from "../vocabulary/content.ts"
import { Icon } from "./content.ts"
import { SearchField, Slider } from "./controls.ts"

function entries<M>(h: Builders<M>, groups: MenuGroups = [], on: Listeners<"menu", M>) {
	return h.box.style(hazelStyles.menuPanel).children(
		groups.map((group) =>
			h.box.style(hazelStyles.stack({ density: "tight" })).children(
				!!group.title && h.text.style(hazelStyles.text({ role: "overline", tone: "muted" })).children(group.title),
				!!group.subtitle && h.text.style(hazelStyles.text({ role: "caption", tone: "muted" })).children(group.subtitle),
				group.entries.map((item) => {
					if (item.range)
						return Slider(
							{ ...item.range, label: item.label, disabled: item.disabled },
							{ change: ({ value }) => on.change?.({ id: item.id, value }) },
						)
					if (item.entries)
						return h.box.disclosure(item.label).children(
							h.box.style(hazelStyles.menuPanel).children(
								item.entries.map((sub) =>
									h.pressable
										.style(hazelStyles.listItem({ dense: true }))
										.disabled(!!sub.disabled)
										.selected(sub.checked)
										.on("press", () => on.select?.({ id: sub.id }))
										.children(h.text(sub.label)),
								),
							),
						)
					return h.pressable
						.style(hazelStyles.listItem({ dense: true, ...(item.destructive ? { destructive: true } : {}) }))
						.disabled(!!item.disabled)
						.selected(item.checked)
						.on("press", () => on.select?.({ id: item.id }))
						.children(!!item.icon && Icon({ name: item.icon }), h.text(item.label))
				}),
			),
		),
	)
}

export const Menu = control("menu", (h, p, on) =>
	h.box.disclosure(p.label ?? "Menu").children(p.trigger, entries(h, p.entries, on)),
)
export const ContextMenu = control("contextMenu", (h, p, on) =>
	h.box.children(p.children, h.box.disclosure("Actions").children(entries(h, p.entries, on))),
)
export const Sheet = control("sheet", (h, p, on) =>
	h.box
		.modal()
		.style(hazelStyles.dialog)
		.persistent(!!p.persistent)
		.hidden(!p.open)
		.label(p.title)
		.on("dismiss", () => (p.persistent ? undefined : on.dismiss?.({})))
		.children(
			p.chrome !== "none" && !!p.title && h.text.style(hazelStyles.text({ role: "headline" })).children(p.title),
			p.open && p.children,
			!p.persistent &&
				p.chrome !== "none" &&
				h.pressable
					.style(hazelStyles.button({ variant: "outline", size: "small" }))
					.on("press", () => on.dismiss?.({}))
					.children(h.text("Close")),
		),
)
export const Dialog = control("dialog", (h, p, on) =>
	h.box
		.modal()
		.style(hazelStyles.dialog)
		.hidden(!p.open)
		.label(p.title)
		.on("dismiss", () => on.dismiss?.({}))
		.children(
			!!p.icon && Icon({ name: p.icon }),
			h.text.style(hazelStyles.text({ role: "headline" })).children(p.title),
			!!p.description && h.text.style(hazelStyles.text({ role: "body", tone: "muted" })).children(p.description),
			p.open && p.children,
			p.secondaryActions,
			p.actions,
			h.pressable
				.style(hazelStyles.button({ variant: "outline", size: "small" }))
				.on("press", () => on.dismiss?.({}))
				.children(h.text("Close")),
		),
)
export const Popover = control("popover", (h, p, on) =>
	h.box.children(
		p.anchor,
		p.open &&
			h.box
				.modal()
				.style(hazelStyles.menuPanel)
				.on("dismiss", () => on.dismiss?.({}))
				.children(
					!!p.title && h.text.style(hazelStyles.text({ role: "label", strong: true })).children(p.title),
					p.children,
					h.pressable
						.style(hazelStyles.button({ variant: "ghost", size: "xsmall" }))
						.on("press", () => on.dismiss?.({}))
						.children(h.text("Close")),
				),
	),
)
export const Toast = control("toast", (h, p, on) =>
	h.box
		.style(hazelStyles.toast)
		.hidden(!p.open)
		.children(
			h.box
				.style(hazelStyles.stack({ density: "none" }))
				.grow()
				.children(
					h.text.style(hazelStyles.text({ role: "label", strong: true })).children(p.title),
					!!p.description && h.text.style(hazelStyles.text({ role: "caption", tone: "muted" })).children(p.description),
					p.loading && h.text.style(hazelStyles.text({ role: "caption", tone: "muted" })).children("Loading…"),
				),
			p.action,
			h.pressable
				.style(hazelStyles.button({ variant: "quiet", size: "xsmall" }))
				.on("press", () => on.dismiss?.({}))
				.children(h.text("Dismiss")),
		),
)
export const Tooltip = control("tooltip", (h, p) => h.box.hint(p.label).children(p.children))
export const EmojiPicker = control("emojiPicker", (h, p, on) => {
	const categories = p.categories?.length
		? p.categories
		: [
				{
					label: "Emoji",
					emojis: ["👍", "❤️", "😂", "🎉", "👀", "🙏"].map((emoji) => ({
						emoji,
						name: emoji,
						image: undefined,
					})),
				},
			]
	return h.box
		.modal()
		.style(hazelStyles.dialog)
		.hidden(!p.open)
		.scroll("vertical")
		.on("dismiss", () => on.dismiss?.({}))
		.children(
			p.loading && h.text.style(hazelStyles.text({ role: "caption", tone: "muted" })).children("Loading…"),
			!!p.error &&
				h.pressable
					.style(hazelStyles.button({ variant: "outline", size: "small" }))
					.on("press", () => on.retry?.({}))
					.children(h.text(p.error + " · Retry")),
			p.open &&
				categories.map((group) =>
					h.box.style(hazelStyles.stack({ density: "compact" })).children(
						h.text.style(hazelStyles.text({ role: "overline", tone: "muted" })).children(group.label),
						h.box.columns(6).children(
							group.emojis.map((item) =>
								h.pressable
									.style(hazelStyles.button({ variant: "ghost", size: "small", iconOnly: true }))
									.label(item.name)
									.on("press", () => on.select?.({ emoji: item.emoji }))
									.children(
										item.image
											? h.image.src(item.image).alt(item.name).width(28).height(28)
											: h.text(item.emoji),
									),
							),
						),
					),
				),
			h.pressable
				.style(hazelStyles.button({ variant: "outline", size: "small" }))
				.on("press", () => on.dismiss?.({}))
				.children(h.text("Close")),
		)
})
export const CommandPalette = control("commandPalette", (h, p, on) => {
	const query = p.query?.text.trim().toLowerCase() ?? ""
	const groups = p.groups
		?.map((group) => ({
			...group,
			items: group.items.filter((item) =>
				[item.label, item.description].join(" ").toLowerCase().includes(query),
			),
		}))
		.filter((group) => group.items.length)
	return h.box
		.modal()
		.style(hazelStyles.dialog)
		.hidden(!p.open)
		.on("dismiss", () => on.dismiss?.({}))
		.children(
			on.back &&
				h.pressable
					.style(hazelStyles.button({ variant: "ghost", size: "xsmall" }))
					.on("press", on.back)
					.children(h.text("Back")),
			!!p.title && h.text.style(hazelStyles.text({ role: "headline" })).children(p.title),
			SearchField(
				{ value: p.query, placeholder: p.placeholder },
				{
					change: on.change,
					submit: () => (groups?.length ? on.select?.({ id: groups[0]!.items[0]!.id }) : undefined),
				},
			),
			p.children,
			p.loading
				? h.text.style(hazelStyles.text({ role: "caption", tone: "muted" })).children("Loading…")
				: !groups?.length
					? h.text.style(hazelStyles.text({ role: "caption", tone: "muted" })).children(p.empty ?? "No results")
					: h.box.scroll("vertical").style(hazelStyles.stack({ density: "compact" })).children(
							groups.map((group) =>
								h.box.style(hazelStyles.stack({ density: "tight" })).children(
									!!group.title && h.text.style(hazelStyles.text({ role: "overline", tone: "muted" })).children(group.title),
									group.items.map((item) =>
										h.pressable
											.key(item.id)
											.style(hazelStyles.listItem({ dense: true }))
											.on("press", () => on.select?.({ id: item.id }))
											.children(
												!!item.icon && Icon({ name: item.icon }),
												h.text.style(hazelStyles.text({ role: "body" })).children(item.label),
												!!item.description &&
													h.text.style(hazelStyles.text({ role: "caption", tone: "muted" })).children(item.description),
												!!item.shortcut &&
													h.text.style(hazelStyles.text({ role: "kbd", tone: "muted" })).children(item.shortcut),
											),
									),
								),
							),
						),
			h.pressable
				.style(hazelStyles.button({ variant: "outline", size: "small" }))
				.on("press", () => on.dismiss?.({}))
				.children(h.text("Close")),
		)
})
export const Lightbox = control("lightbox", (h, p, on) => {
	const items = p.items ?? []
	const index = Math.max(0, Math.min(p.index ?? 0, items.length - 1))
	const item = items[index]
	return h.box
		.modal()
		.style(hazelStyles.dialog)
		.hidden(!p.open)
		.on("dismiss", () => on.dismiss?.({}))
		.children(
			p.open && !!item && h.image.src(item.url).alt(item.name),
			h.text.style(hazelStyles.text({ role: "title" })).children(item?.caption?.title ?? item?.name),
			h.text.style(hazelStyles.text({ role: "caption", tone: "muted" })).children(item?.caption?.description),
			h.box.style(hazelStyles.stack({ axis: "horizontal", density: "compact", align: "center" })).children(
				h.pressable
					.style(hazelStyles.button({ variant: "outline", size: "small" }))
					.disabled(index === 0)
					.on("press", () => on.change?.({ index: index - 1 }))
					.children(h.text("Previous")),
				h.pressable
					.style(hazelStyles.button({ variant: "outline", size: "small" }))
					.disabled(index >= items.length - 1)
					.on("press", () => on.change?.({ index: index + 1 }))
					.children(h.text("Next")),
				!!p.entries && Menu({ entries: p.entries }, { select: on.select }),
				h.pressable
					.style(hazelStyles.button({ variant: "outline", size: "small" }))
					.on("press", () => on.dismiss?.({}))
					.children(h.text("Close")),
			),
		)
})
