import { uiStyles } from "../style.ts"
import { control, type Listeners } from "./control.ts"
import type { Builders } from "@mapletechlabs/tessera"
import type { MenuGroups } from "../vocabulary/content.ts"
import { Icon } from "./content.ts"
import { Slider } from "./controls.ts"

function entries<M>(h: Builders<M>, groups: MenuGroups = [], on: Listeners<"menu", M>) {
	return h.box.style(uiStyles.menuPanel).children(
		groups.map((group) =>
			h.box.style(uiStyles.stack({ density: "tight" })).children(
				!!group.title && h.text.style(uiStyles.text({ role: "overline", tone: "muted" })).children(group.title),
				!!group.subtitle && h.text.style(uiStyles.text({ role: "caption", tone: "muted" })).children(group.subtitle),
				group.entries.map((item) => {
					if (item.range)
						return Slider(
							{ ...item.range, label: item.label, disabled: item.disabled },
							{ change: ({ value }) => on.change?.({ id: item.id, value }) },
						)
					if (item.entries)
						return h.box.choices().disclosure(item.label).children(
							h.box.style(uiStyles.menuPanel).children(
								item.entries.map((sub) =>
									h.pressable
										.style(uiStyles.listItem({ dense: true }))
										.disabled(!!item.disabled || !!sub.disabled)
										.selected(sub.checked)
										.on("press", () => on.select?.({ id: sub.id }))
										.children(h.text(sub.label)),
								),
							),
						)
					return h.pressable
						.style(uiStyles.listItem({ dense: true, ...(item.destructive ? { destructive: true } : {}) }))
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
	h.box.choices().disclosure(p.label ?? "Menu").children(p.trigger, entries(h, p.entries, on)),
)
export const ContextMenu = control("contextMenu", (h, p, on) =>
	h.box.children(p.children, h.box.choices().disclosure("Actions").children(entries(h, p.entries, on))),
)
export const Sheet = control("sheet", (h, p, on) =>
	h.box
		.modal()
		.style(uiStyles.dialog)
		.persistent(!!p.persistent)
		.hidden(!p.open)
		.label(p.title)
		.on("dismiss", () => (p.persistent ? undefined : on.dismiss?.({})))
		.children(
			p.chrome !== "none" && !!p.title && h.text.style(uiStyles.text({ role: "headline" })).children(p.title),
			p.open && p.children,
			!p.persistent &&
				p.chrome !== "none" &&
				h.pressable
					.style(uiStyles.button({ variant: "outline", size: "small" }))
					.on("press", () => on.dismiss?.({}))
					.children(h.text("Close")),
		),
)
export const Dialog = control("dialog", (h, p, on) =>
	h.box
		.modal()
		.style(uiStyles.dialog)
		.hidden(!p.open)
		.label(p.title)
		.on("dismiss", () => on.dismiss?.({}))
		.children(
			!!p.icon && Icon({ name: p.icon }),
			h.text.style(uiStyles.text({ role: "headline" })).children(p.title),
			!!p.description && h.text.style(uiStyles.text({ role: "body", tone: "muted" })).children(p.description),
			p.open && p.children,
			p.secondaryActions,
			p.actions,
			h.pressable
				.style(uiStyles.button({ variant: "outline", size: "small" }))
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
				.style(uiStyles.menuPanel)
				.on("dismiss", () => on.dismiss?.({}))
				.children(
					!!p.title && h.text.style(uiStyles.text({ role: "label", strong: true })).children(p.title),
					p.children,
					h.pressable
						.style(uiStyles.button({ variant: "ghost", size: "xsmall" }))
						.on("press", () => on.dismiss?.({}))
						.children(h.text("Close")),
				),
	),
)
export const Toast = control("toast", (h, p, on) =>
	h.box
		.role("status")
		.style(uiStyles.toast)
		.hidden(!p.open)
		.children(
			h.box
				.style(uiStyles.stack({ density: "none" }))
				.grow()
				.children(
					h.text.style(uiStyles.text({ role: "label", strong: true })).children(p.title),
					!!p.description && h.text.style(uiStyles.text({ role: "caption", tone: "muted" })).children(p.description),
					p.loading && h.text.style(uiStyles.text({ role: "caption", tone: "muted" })).children("Loading…"),
				),
			p.action,
			h.pressable
				.style(uiStyles.button({ variant: "quiet", size: "xsmall" }))
				.on("press", () => on.dismiss?.({}))
				.children(h.text("Dismiss")),
		),
)
export const Tooltip = control("tooltip", (h, p) => h.box.hint(p.label).children(p.children))
export const Lightbox = control("lightbox", (h, p, on) => {
	const items = p.items ?? []
	const index = Math.max(0, Math.min(p.index ?? 0, items.length - 1))
	const item = items[index]
	return h.box
		.modal()
		.style(uiStyles.dialog)
		.hidden(!p.open)
		.on("dismiss", () => on.dismiss?.({}))
		.children(
			p.open && !!item && h.image.src(item.url).alt(item.name),
			h.text.style(uiStyles.text({ role: "title" })).children(item?.caption?.title ?? item?.name),
			h.text.style(uiStyles.text({ role: "caption", tone: "muted" })).children(item?.caption?.description),
			h.box.style(uiStyles.stack({ axis: "horizontal", density: "compact", align: "center" })).children(
				h.pressable
					.style(uiStyles.button({ variant: "outline", size: "small" }))
					.disabled(index === 0)
					.on("press", () => on.change?.({ index: index - 1 }))
					.children(h.text("Previous")),
				h.pressable
					.style(uiStyles.button({ variant: "outline", size: "small" }))
					.disabled(index >= items.length - 1)
					.on("press", () => on.change?.({ index: index + 1 }))
					.children(h.text("Next")),
				!!p.entries && Menu({ entries: p.entries }, { select: on.select }),
				h.pressable
					.style(uiStyles.button({ variant: "outline", size: "small" }))
					.on("press", () => on.dismiss?.({}))
					.children(h.text("Close")),
			),
		)
})
