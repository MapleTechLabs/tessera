import { uiStyles } from "../style.ts"
import { control, rows } from "./control.ts"
import { Icon } from "./content.ts"

export const Screen = control("screen", (h, p, on) =>
	h.box
		.style(uiStyles.stack({ density: "cozy", inset: "page" }))
		.children(
			h.box
				.style(uiStyles.stack({ axis: "horizontal", align: "center", density: "compact" }))
				.children(
					p.barLeading,
					p.back &&
						h.pressable
							.style(uiStyles.button({ variant: "ghost", size: "small" }))
							.on("press", () => on.back?.({}))
							.children(h.text("Back")),
					p.leading,
					!!p.titleIcon && Icon({ name: p.titleIcon }),
					h.text
						.style(uiStyles.text({ role: p.largeTitle ? "display" : "headline", strong: true }))
						.children(p.title),
					p.toolbar,
				),
			p.crumbs?.map((crumb, index) =>
				h.pressable
					.style(uiStyles.link({ tone: "muted" }))
					.href(crumb.href)
					.on("press", () => on.crumb?.({ index }))
					.children(h.text(crumb.label)),
			),
			!!p.subtitle && h.text.style(uiStyles.text({ role: "body", tone: "muted" })).children(p.subtitle),
			p.meta,
			p.aside,
			p.children,
			p.floatingAction,
		),
)
export const Navigation = control("navigation", (h, p, on) => {
	const pages = [p.children].flat().filter(Boolean)
	return h.box.style(uiStyles.stack({ density: "compact" })).children(
		pages.length > 1
			? h.pressable
					.style(uiStyles.button({ variant: "ghost", size: "small" }))
					.on("press", () => on.pop?.({ depth: pages.length - 1 }))
					.children(h.text("Back"))
			: p.rootToolbar,
		pages.at(-1),
	)
})
export const TabBar = control("tabBar", (h, p, on) =>
	h.box.style(uiStyles.stack({ density: "compact" })).children(
		p.children,
		h.box
			.style(uiStyles.stack({ axis: "horizontal", align: "center", density: "snug" }))
			.children(
				p.tabs?.map((tab, i) =>
					h.box.key(tab.id).style(uiStyles.stack({ axis: "horizontal", align: "center", density: "tight" })).children(
						h.pressable
							.style(uiStyles.tab)
							.href(tab.href)
							.selected(tab.id === p.selected)
							.on("press", () => on.change?.({ id: tab.id }))
							.children(
								!!tab.icon && Icon({ name: tab.icon }),
								h.text(tab.label + (tab.badge ? " " + tab.badge : "")),
							),
						p.reorderable &&
							i > 0 &&
							h.pressable
								.style(uiStyles.button({ variant: "quiet", size: "xsmall", iconOnly: true }))
								.label("Move " + tab.label + " earlier")
								.on("press", () => on.move?.({ id: tab.id, before: p.tabs![i - 1]!.id }))
								.children(h.text("←")),
					),
				),
				p.accessory,
			),
	),
)
export const SplitView = control("splitView", (h, p, on) =>
	h.box.style(uiStyles.stack({ axis: "horizontal", align: "stretch", density: "none" })).children(
		p.sidebarCollapsed ? p.rail : !p.sidebarSheet && p.sidebar,
		p.sidebarSheet &&
			p.sidebarOpen &&
			h.box
				.modal()
				.style(uiStyles.dialog)
				.on("dismiss", () => on.dismissSidebar?.({}))
				.children(p.sidebar),
		h.box.grow().children(p.children),
		p.resizable &&
			h.input
				.kind("range")
				.label(p.resizeLabel ?? "Resize detail")
				.min(String(p.detailMin ?? 160))
				.max(String(p.detailMax ?? 800))
				.value(String(p.detailWidth ?? 320))
				.on("change", ({ value }) => on.resize?.({ width: Number(value) })),
		p.resizable &&
			on.resetEdge &&
			h.pressable
				.style(uiStyles.button({ variant: "ghost", size: "xsmall" }))
				.on("press", on.resetEdge)
				.children(h.text("Reset")),
		!!p.detail &&
			h.box
				.style(uiStyles.dimensions(p.detailWidth))
				.children(
					on.dismissDetail &&
						h.pressable
							.style(uiStyles.button({ variant: "ghost", size: "xsmall" }))
							.on("press", on.dismissDetail)
							.children(h.text("Close")),
					p.detail,
				),
	),
)
export const Section = control("section", (h, p, on) =>
	h.box
		.style(uiStyles.section)
		.children(
			p.collapsible
				? h.pressable
						.style(uiStyles.button({ variant: "quiet", size: "small" }))
						.expanded(!p.collapsed)
						.on("press", () => on.toggle?.({ collapsed: !p.collapsed }))
						.children(h.text((p.collapsed ? "▸ " : "▾ ") + (p.title ?? "")))
				: !!p.title && h.text.style(uiStyles.text({ role: "overline", tone: "muted" })).children(p.title),
			!p.collapsed && rows(h, p.children, p.reorderable ? on.move : undefined),
		),
)
export const Item = control("item", (h, p, on) => {
	const body = h.box
		.style(uiStyles.stack({ axis: "horizontal", align: "center", density: "compact" }))
		.children(
			p.leading,
			h.box
				.style(uiStyles.stack({ density: "none" }))
				.grow()
				.children(
					h.text.style(uiStyles.text({ role: "body", ...(p.emphasized ? { strong: true } : {}) })).children(p.title),
					!!p.subtitle && h.text.style(uiStyles.text({ role: "caption", tone: "muted" })).children(p.subtitle),
				),
			!!p.detail && h.text.style(uiStyles.text({ role: "caption", tone: "muted" })).children(p.detail),
			!!p.badge && h.box.style(uiStyles.badge({ tone: "neutral", pill: true, size: "small" })).children(h.text(String(p.badge))),
			!!p.shortcut && h.text.style(uiStyles.text({ role: "kbd", tone: "muted" })).children(p.shortcut),
		)
	return h.box.style(uiStyles.stack({ axis: "horizontal", align: "center", density: "compact" })).children(
		on.press || on.longPress || on.hover || p.href
			? h.pressable
					.style(uiStyles.listItem())
					.href(p.href)
					.disabled(!!p.disabled)
					.selected(!!p.selected || !!p.current)
					.on("press", () => on.press?.({}))
					.on("longPress", () => on.longPress?.({}))
					.on("hover", ({ active }) => (active ? on.hover?.({}) : undefined))
					.children(body)
			: body,
		p.trailing,
		p.actions,
		p.rowActions?.map((a) =>
			h.pressable
				.key(a.id)
				.style(uiStyles.button({ variant: "ghost", size: "xsmall" }))
				.disabled(!!a.disabled)
				.on("press", () => on.action?.({ id: a.id }))
				.children(h.text(a.label)),
		),
		p.children,
	)
})
export const Property = control("property", (h, p) =>
	h.box
		.style(uiStyles.stack({ axis: "horizontal", align: "center", justify: "between", density: "compact" }))
		.children(
			h.box
				.style(uiStyles.stack({ density: "none" }))
				.children(
					h.text.style(uiStyles.text({ role: "label" })).children(p.label),
					!!p.description && h.text.style(uiStyles.text({ role: "caption", tone: "muted" })).children(p.description),
				),
			p.children,
		),
)
export const Disclosure = control("disclosure", (h, p, on) =>
	h.box.style(uiStyles.stack({ density: "compact" })).children(
		h.box
			.style(uiStyles.stack({ axis: "horizontal", align: "center", justify: "between", density: "compact" }))
			.children(
				h.pressable
					.style(uiStyles.listItem({ ...(p.tone === "danger" ? { destructive: true } : {}) }))
					.expanded(!!p.open)
					.on("press", () => on.toggle?.({ open: !p.open }))
					.children(
						!!p.icon && Icon({ name: p.icon }),
						h.text.style(uiStyles.text({ role: "label", strong: true })).children((p.open ? "▾ " : "▸ ") + (p.title ?? "")),
						!!p.subtitle && h.text.style(uiStyles.text({ role: "caption", tone: "muted" })).children(p.subtitle),
					),
				p.trailing,
			),
		!!p.open && p.children,
	),
)
export const Stepper = control("stepper", (h, p) =>
	h.box
		.label(p.label)
		.style(uiStyles.stack({ axis: "horizontal", align: "center", density: "snug" }))
		.children(
			Array.from({ length: Math.min(1000, p.steps ?? 0) }, (_, i) =>
				h.box
					.style(
						uiStyles.badge({
							tone: i <= (p.current ?? 0) ? "accent" : "neutral",
							pill: true,
							size: "small",
						}),
					)
					.children(h.text(i < (p.current ?? 0) ? "✓" : String(i + 1))),
			),
		),
)
export const ActionBar = control("actionBar", (h, p, on) =>
	h.box
		.style(uiStyles.toast)
		.hidden(!p.open)
		.children(
			h.text.style(uiStyles.text({ role: "label", strong: true })).children(p.label),
			p.actions,
			h.pressable
				.style(uiStyles.button({ variant: "quiet", size: "xsmall" }))
				.on("press", () => on.dismiss?.({}))
				.children(h.text("Dismiss")),
		),
)
