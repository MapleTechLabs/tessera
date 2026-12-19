import { control, rows } from "./control.ts"
import { Icon } from "./content.ts"

export const Screen = control("screen", (h, p, on) =>
	h.box
		.styleSurface(p.surface)
		.gap(8)
		.children(
			h.box
				.axis("horizontal")
				.gap(8)
				.children(
					p.barLeading,
					p.back && h.pressable.on("press", () => on.back?.({})).children(h.text("Back")),
					p.leading,
					!!p.titleIcon && Icon({ name: p.titleIcon }),
					h.text
						.strong()
						.size(p.largeTitle ? 30 : 20)
						.children(p.title),
					p.toolbar,
				),
			p.crumbs?.map((crumb, index) =>
				h.pressable
					.href(crumb.href)
					.on("press", () => on.crumb?.({ index }))
					.children(h.text(crumb.label)),
			),
			!!p.subtitle && h.text(p.subtitle),
			p.meta,
			p.aside,
			p.children,
			p.floatingAction,
		),
)
export const Navigation = control("navigation", (h, p, on) => {
	const pages = [p.children].flat().filter(Boolean)
	return h.box.children(
		pages.length > 1
			? h.pressable.on("press", () => on.pop?.({ depth: pages.length - 1 })).children(h.text("Back"))
			: p.rootToolbar,
		pages.at(-1),
	)
})
export const TabBar = control("tabBar", (h, p, on) =>
	h.box.children(
		p.children,
		h.box
			.axis("horizontal")
			.gap(6)
			.children(
				p.tabs?.map((tab, i) =>
					h.box.key(tab.id).children(
						h.pressable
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
	h.box.axis("horizontal").children(
		p.sidebarCollapsed ? p.rail : !p.sidebarSheet && p.sidebar,
		p.sidebarSheet &&
			p.sidebarOpen &&
			h.box
				.modal()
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
		p.resizable && on.resetEdge && h.pressable.on("press", on.resetEdge).children(h.text("Reset")),
		!!p.detail &&
			h.box
				.width(p.detailWidth)
				.children(
					on.dismissDetail && h.pressable.on("press", on.dismissDetail).children(h.text("Close")),
					p.detail,
				),
	),
)
export const Section = control("section", (h, p, on) =>
	h.box
		.gap(6)
		.children(
			p.collapsible
				? h.pressable
						.on("press", () => on.toggle?.({ collapsed: !p.collapsed }))
						.children(h.text((p.collapsed ? "▸ " : "▾ ") + (p.title ?? "")))
				: !!p.title && h.text.strong().children(p.title),
			!p.collapsed && rows(h, p.children, p.reorderable ? on.move : undefined),
		),
)
export const Item = control("item", (h, p, on) => {
	const body = h.box
		.axis("horizontal")
		.gap(8)
		.children(
			p.leading,
			h.box
				.grow()
				.children(
					h.text.strong(!!p.emphasized).children(p.title),
					!!p.subtitle && h.text(p.subtitle),
				),
			!!p.detail && h.text(p.detail),
			!!p.badge && h.text(String(p.badge)),
			!!p.shortcut && h.text(p.shortcut),
		)
	return h.box.axis("horizontal").children(
		on.press || on.longPress || on.hover || p.href
			? h.pressable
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
				.disabled(!!a.disabled)
				.on("press", () => on.action?.({ id: a.id }))
				.children(h.text(a.label)),
		),
		p.children,
	)
})
export const Property = control("property", (h, p) =>
	h.box
		.axis("horizontal")
		.gap(8)
		.children(h.box.children(h.text(p.label), !!p.description && h.text(p.description)), p.children),
)
export const Disclosure = control("disclosure", (h, p, on) =>
	h.box.children(
		h.box
			.axis("horizontal")
			.children(
				h.pressable
					.on("press", () => on.toggle?.({ open: !p.open }))
					.children(
						!!p.icon && Icon({ name: p.icon }),
						h.text((p.open ? "▾ " : "▸ ") + (p.title ?? "")),
						!!p.subtitle && h.text(p.subtitle),
					),
				p.trailing,
			),
		!!p.open && p.children,
	),
)
export const Stepper = control("stepper", (h, p) =>
	h.box
		.label(p.label)
		.axis("horizontal")
		.gap(4)
		.children(
			Array.from({ length: Math.min(1000, p.steps ?? 0) }, (_, i) =>
				h.text.strong(i === p.current).children(i < (p.current ?? 0) ? "✓" : String(i + 1)),
			),
		),
)
export const ActionBar = control("actionBar", (h, p, on) =>
	h.box
		.hidden(!p.open)
		.axis("horizontal")
		.children(
			h.text(p.label),
			p.actions,
			h.pressable.on("press", () => on.dismiss?.({})).children(h.text("Dismiss")),
		),
)
