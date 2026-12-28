/**
 * Tessera Kit navigation, disclosure & app-shell components:
 * Tabs / TabsList / TabsTab / TabsTrigger / TabsPanel / TabsContent,
 * Accordion / AccordionItem / AccordionTrigger / AccordionPanel / AccordionContent,
 * Collapsible / CollapsibleTrigger / CollapsiblePanel / CollapsibleContent,
 * Breadcrumb / BreadcrumbList / BreadcrumbItem / BreadcrumbLink / BreadcrumbPage / BreadcrumbSeparator / BreadcrumbEllipsis,
 * Pagination / PaginationContent / PaginationItem / PaginationLink / PaginationPrevious / PaginationNext / PaginationEllipsis,
 * SidebarLayout / Sidebar / SidebarHeader / SidebarContent / SidebarFooter / SidebarGroup / SidebarGroupLabel /
 * SidebarGroupAction / SidebarGroupContent / SidebarMenu / SidebarMenuItem / SidebarMenuButton / SidebarMenuBadge /
 * SidebarMenuAction / SidebarMenuSub / SidebarMenuSubItem / SidebarMenuSubButton / SidebarSeparator / SidebarTrigger / SidebarInset.
 */
import { Schema } from "effect"
import { kitComponent, type KitNode } from "../component.ts"
import { kitLayouts, kitStyles } from "../style/index.ts"
import { Badge, Button, Separator } from "./primitives.ts"

// ---------------------------------------------------------------------------
// Tabs
// ---------------------------------------------------------------------------

export type TabsVariant = "default" | "underline"
export type TabsSize = "sm" | "default" | "lg"

export interface TabsProps {
	readonly orientation?: "horizontal" | "vertical" | undefined
	readonly children?: KitNode<any> | undefined
}

export const Tabs = kitComponent<TabsProps>({
	name: "Tabs",
	view: (h, p) =>
		h.box.style(kitStyles.tabs({ orientation: p.orientation ?? "horizontal" })).children(p.children),
})

export interface TabsListProps {
	readonly variant?: TabsVariant | undefined
	readonly orientation?: "horizontal" | "vertical" | undefined
	readonly label?: string | undefined
	readonly children?: KitNode<any> | undefined
}

export const TabsList = kitComponent<TabsListProps>({
	name: "TabsList",
	view: (h, p) =>
		h.box
			.label(p.label ?? "Tabs")
			.style(
				kitStyles.tabsList({
					variant: p.variant ?? "default",
					orientation: p.orientation ?? "horizontal",
				}),
			)
			.children(p.children),
})

export interface TabsTabProps {
	readonly label?: string | undefined
	readonly active?: boolean | undefined
	readonly disabled?: boolean | undefined
	readonly variant?: TabsVariant | undefined
	readonly size?: TabsSize | undefined
	readonly leading?: KitNode<any> | undefined
	readonly badge?: string | undefined
	readonly children?: KitNode<any> | undefined
}

export const TabsTab = kitComponent<TabsTabProps, { readonly select: typeof Schema.Void }>({
	name: "TabsTab",
	events: { select: Schema.Void },
	view: (h, p, on) => {
		let el = h.pressable
			.label(p.label)
			.disabled(Boolean(p.disabled))
			.selected(Boolean(p.active))
			.style(kitStyles.tabsTab({ variant: p.variant ?? "default", size: p.size ?? "default" }))
		if (on.select) el = el.on("press", () => on.select?.())
		return el.children(
			p.leading,
			p.label !== undefined && h.text(p.label),
			p.children,
			p.badge !== undefined && Badge({ label: p.badge, variant: "secondary", size: "sm" }),
		)
	},
})

export const TabsTrigger = TabsTab

export interface TabsPanelProps {
	readonly active?: boolean | undefined
	readonly children?: KitNode<any> | undefined
}

export const TabsPanel = kitComponent<TabsPanelProps>({
	name: "TabsPanel",
	view: (h, p) =>
		h.box
			.hidden(p.active === false)
			.style(kitStyles.tabsPanel)
			.children(p.active === false ? false : p.children),
})

export const TabsContent = TabsPanel

// ---------------------------------------------------------------------------
// Accordion
// ---------------------------------------------------------------------------

export const Accordion = kitComponent<{ readonly children?: KitNode<any> | undefined }>({
	name: "Accordion",
	view: (h, p) => h.box.style(kitStyles.accordion).children(p.children),
})

export const AccordionItem = kitComponent<{ readonly children?: KitNode<any> | undefined }>({
	name: "AccordionItem",
	view: (h, p) => h.box.style(kitStyles.accordionItem).children(p.children),
})

export interface AccordionTriggerProps {
	readonly title?: string | undefined
	readonly open?: boolean | undefined
	readonly disabled?: boolean | undefined
	readonly children?: KitNode<any> | undefined
}

export const AccordionTrigger = kitComponent<
	AccordionTriggerProps,
	{ readonly toggle: Schema.Struct<{ readonly open: typeof Schema.Boolean }> }
>({
	name: "AccordionTrigger",
	events: { toggle: Schema.Struct({ open: Schema.Boolean }) },
	view: (h, p, on) => {
		const isOpen = Boolean(p.open)
		let el = h.pressable
			.label(p.title)
			.disabled(Boolean(p.disabled))
			.expanded(isOpen)
			.style(kitStyles.accordionTrigger)
		if (on.toggle) el = el.on("press", () => on.toggle?.({ open: !isOpen }))
		return el.children(
			p.title !== undefined && h.text(p.title),
			p.children,
			h.text.style(kitStyles.text({ role: "xs", tone: "muted" })).children(isOpen ? "▴" : "▾"),
		)
	},
})

export const AccordionPanel = kitComponent<{ readonly open?: boolean | undefined; readonly children?: KitNode<any> | undefined }>({
	name: "AccordionPanel",
	view: (h, p) =>
		h.box
			.hidden(p.open === false)
			.style(kitStyles.accordionPanel)
			.children(p.open === false ? false : p.children),
})

export const AccordionContent = AccordionPanel

// ---------------------------------------------------------------------------
// Collapsible
// ---------------------------------------------------------------------------

export const Collapsible = kitComponent<{ readonly children?: KitNode<any> | undefined }>({
	name: "Collapsible",
	view: (h, p) => h.box.style(kitStyles.stack({ gap: 2 })).children(p.children),
})

export const CollapsibleTrigger = AccordionTrigger
export const CollapsiblePanel = kitComponent<{ readonly open?: boolean | undefined; readonly children?: KitNode<any> | undefined }>({
	name: "CollapsiblePanel",
	view: (h, p) =>
		h.box
			.hidden(p.open === false)
			.style(kitStyles.stack({ gap: 2 }))
			.children(p.open === false ? false : p.children),
})
export const CollapsibleContent = CollapsiblePanel

// ---------------------------------------------------------------------------
// Breadcrumb
// ---------------------------------------------------------------------------

export const Breadcrumb = kitComponent<{ readonly label?: string | undefined; readonly children?: KitNode<any> | undefined }>({
	name: "Breadcrumb",
	view: (h, p) => h.box.label(p.label ?? "Breadcrumb").children(p.children),
})

export const BreadcrumbList = kitComponent<{ readonly children?: KitNode<any> | undefined }>({
	name: "BreadcrumbList",
	view: (h, p) => h.box.style(kitStyles.breadcrumbList).children(p.children),
})

export const BreadcrumbItem = kitComponent<{ readonly children?: KitNode<any> | undefined }>({
	name: "BreadcrumbItem",
	view: (h, p) => h.box.style(kitStyles.stack({ axis: "horizontal", gap: 1.5, align: "center" })).children(p.children),
})

export const BreadcrumbLink = kitComponent<
	{ readonly label?: string | undefined; readonly href?: string | undefined; readonly children?: KitNode<any> | undefined },
	{ readonly press: typeof Schema.Void }
>({
	name: "BreadcrumbLink",
	events: { press: Schema.Void },
	view: (h, p, on) => {
		let el = h.pressable.style(kitStyles.breadcrumbLink).label(p.label)
		if (p.href) el = el.href(p.href)
		if (on.press) el = el.on("press", () => on.press?.())
		return el.children(p.label !== undefined && h.text(p.label), p.children)
	},
})

export const BreadcrumbPage = kitComponent<{ readonly label: string }>({
	name: "BreadcrumbPage",
	view: (h, p) => h.text.style(kitStyles.text({ role: "sm", weight: "medium" })).children(p.label),
})

export const BreadcrumbSeparator = kitComponent<{ readonly symbol?: string | undefined }>({
	name: "BreadcrumbSeparator",
	view: (h, p) => h.text.style(kitStyles.text({ role: "xs", tone: "muted" })).children(p.symbol ?? "/"),
})

export const BreadcrumbEllipsis = kitComponent<{}>({
	name: "BreadcrumbEllipsis",
	view: (h) => h.text.style(kitStyles.text({ role: "sm", tone: "muted" })).children("…"),
})

// ---------------------------------------------------------------------------
// Pagination
// ---------------------------------------------------------------------------

export const Pagination = kitComponent<{ readonly label?: string | undefined; readonly children?: KitNode<any> | undefined }>({
	name: "Pagination",
	view: (h, p) => h.box.label(p.label ?? "Pagination").children(p.children),
})

export const PaginationContent = kitComponent<{ readonly children?: KitNode<any> | undefined }>({
	name: "PaginationContent",
	view: (h, p) => h.box.style(kitStyles.paginationList).children(p.children),
})

export const PaginationItem = kitComponent<{ readonly children?: KitNode<any> | undefined }>({
	name: "PaginationItem",
	view: (h, p) => h.box.children(p.children),
})

export interface PaginationLinkProps {
	readonly label: string
	readonly active?: boolean | undefined
	readonly disabled?: boolean | undefined
	readonly href?: string | undefined
}

export const PaginationLink = kitComponent<PaginationLinkProps, { readonly press: typeof Schema.Void }>({
	name: "PaginationLink",
	events: { press: Schema.Void },
	view: (_, p, on) =>
		Button(
			{
				variant: p.active ? "outline" : "ghost",
				size: "icon-sm",
				label: p.label,
				selected: p.active,
				disabled: p.disabled,
				href: p.href,
			},
			on,
		),
})

export const PaginationPrevious = kitComponent<
	{ readonly label?: string | undefined; readonly disabled?: boolean | undefined },
	{ readonly press: typeof Schema.Void }
>({
	name: "PaginationPrevious",
	events: { press: Schema.Void },
	view: (_, p, on) =>
		Button(
			{
				variant: "ghost",
				size: "sm",
				label: `‹ ${p.label ?? "Previous"}`,
				disabled: p.disabled,
			},
			on,
		),
})

export const PaginationNext = kitComponent<
	{ readonly label?: string | undefined; readonly disabled?: boolean | undefined },
	{ readonly press: typeof Schema.Void }
>({
	name: "PaginationNext",
	events: { press: Schema.Void },
	view: (_, p, on) =>
		Button(
			{
				variant: "ghost",
				size: "sm",
				label: `${p.label ?? "Next"} ›`,
				disabled: p.disabled,
			},
			on,
		),
})

export const PaginationEllipsis = kitComponent<{}>({
	name: "PaginationEllipsis",
	view: (h) => h.box.style(kitStyles.stack({ align: "center", justify: "center" })).children(h.text.style(kitStyles.text({ role: "sm", tone: "muted" })).children("…")),
})

// ---------------------------------------------------------------------------
// Sidebar (responsive cross-platform app navigation shell)
// ---------------------------------------------------------------------------

export const SidebarLayout = kitComponent<{ readonly children?: KitNode<any> | undefined }>({
	name: "SidebarLayout",
	view: (h, p) => h.box.style(kitStyles.sidebarLayout).children(p.children),
})

export interface SidebarProps {
	readonly collapsed?: boolean | undefined
	readonly mobileOpen?: boolean | undefined
	readonly label?: string | undefined
	readonly children?: KitNode<any> | undefined
}

export const Sidebar = kitComponent<SidebarProps, { readonly dismiss: typeof Schema.Void }>({
	name: "Sidebar",
	events: { dismiss: Schema.Void },
	view: (h, p, on) => {
		if (p.mobileOpen) {
			// Keyed, or opening it would reuse the inline sidebar's element, which can't turn into a dialog.
			let modal = h.box
				.key("mobile")
				.modal()
				.label(p.label ?? "Navigation")
				.style(kitStyles.sidebar({ mobile: true }))
			if (on.dismiss) modal = modal.on("dismiss", () => on.dismiss?.())
			return h.box.children(modal.children(p.children))
		}
		return h.box
			.label(p.label ?? "Sidebar")
			.style(kitStyles.sidebar({ collapsed: Boolean(p.collapsed) }))
			.children(p.children)
	},
})

export const SidebarHeader = kitComponent<{ readonly children?: KitNode<any> | undefined }>({
	name: "SidebarHeader",
	view: (h, p) => h.box.style(kitStyles.sidebarHeader).children(p.children),
})

export const SidebarContent = kitComponent<{ readonly children?: KitNode<any> | undefined }>({
	name: "SidebarContent",
	view: (h, p) => h.box.scroll("vertical").style(kitStyles.sidebarContent).children(p.children),
})

export const SidebarFooter = kitComponent<{ readonly children?: KitNode<any> | undefined }>({
	name: "SidebarFooter",
	view: (h, p) => h.box.style(kitStyles.sidebarFooter).children(p.children),
})

export const SidebarGroup = kitComponent<{ readonly children?: KitNode<any> | undefined }>({
	name: "SidebarGroup",
	view: (h, p) => h.box.style(kitStyles.sidebarGroup).children(p.children),
})

export const SidebarGroupLabel = kitComponent<{
	readonly text?: string | undefined
	readonly action?: KitNode<any> | undefined
	readonly children?: KitNode<any> | undefined
}>({
	name: "SidebarGroupLabel",
	view: (h, p) =>
		h.box
			.style(kitStyles.sidebarGroupLabel)
			.children(p.text !== undefined && h.text(p.text), p.children, p.action),
})

export const SidebarGroupAction = kitComponent<
	{ readonly label: string; readonly symbol?: string | undefined },
	{ readonly press: typeof Schema.Void }
>({
	name: "SidebarGroupAction",
	events: { press: Schema.Void },
	view: (_, p, on) => Button({ variant: "ghost", size: "icon-xs", label: p.symbol ?? "+", ariaLabel: p.label }, on),
})

export const SidebarGroupContent = kitComponent<{ readonly children?: KitNode<any> | undefined }>({
	name: "SidebarGroupContent",
	view: (h, p) => h.box.style(kitStyles.stack({ gap: 1 })).children(p.children),
})

export const SidebarMenu = kitComponent<{ readonly children?: KitNode<any> | undefined }>({
	name: "SidebarMenu",
	view: (h, p) => h.box.style(kitStyles.stack({ gap: 1 })).children(p.children),
})

export const SidebarMenuItem = kitComponent<{ readonly children?: KitNode<any> | undefined }>({
	name: "SidebarMenuItem",
	view: (h, p) => h.box.style(kitStyles.stack({ gap: 0 })).children(p.children),
})

export interface SidebarMenuButtonProps {
	readonly label: string
	readonly active?: boolean | undefined
	readonly disabled?: boolean | undefined
	readonly href?: string | undefined
	readonly badge?: string | undefined
	readonly leading?: KitNode<any> | undefined
	readonly trailing?: KitNode<any> | undefined
}

export const SidebarMenuButton = kitComponent<SidebarMenuButtonProps, { readonly press: typeof Schema.Void }>({
	name: "SidebarMenuButton",
	events: { press: Schema.Void },
	view: (h, p, on) => {
		let el = h.pressable
			.label(p.label)
			.disabled(Boolean(p.disabled))
			.selected(Boolean(p.active))
			.style(kitStyles.sidebarMenuButton)
		if (p.href) el = el.href(p.href)
		if (on.press) el = el.on("press", () => on.press?.())
		return el.children(
			h.box
				.style(kitStyles.stack({ axis: "horizontal", gap: 2, align: "center" }), kitLayouts.growFill)
				.children(
					p.leading,
					h.text.style(kitStyles.text({ role: "sm", tone: "inherit", weight: "medium", truncate: true })).children(p.label),
				),
			p.badge !== undefined && SidebarMenuBadge({ label: p.badge }),
			p.trailing,
		)
	},
})

export const SidebarMenuBadge = kitComponent<{ readonly label: string }>({
	name: "SidebarMenuBadge",
	view: (_, p) => Badge({ label: p.label, variant: "secondary", size: "sm" }),
})

export const SidebarMenuAction = SidebarGroupAction

export const SidebarMenuSub = kitComponent<{ readonly children?: KitNode<any> | undefined }>({
	name: "SidebarMenuSub",
	view: (h, p) => h.box.style(kitStyles.sidebarSubMenu).children(p.children),
})

export const SidebarMenuSubItem = SidebarMenuItem
export const SidebarMenuSubButton = SidebarMenuButton

export const SidebarSeparator = kitComponent<{}>({
	name: "SidebarSeparator",
	view: () => Separator({ orientation: "horizontal" }),
})

export const SidebarTrigger = kitComponent<
	{ readonly collapsed?: boolean | undefined; readonly label?: string | undefined },
	{ readonly toggle: typeof Schema.Void }
>({
	name: "SidebarTrigger",
	events: { toggle: Schema.Void },
	view: (_, p, on) =>
		Button(
			{
				variant: "ghost",
				size: "icon-sm",
				label: p.collapsed ? "☰" : "◧",
				ariaLabel: p.label ?? "Toggle sidebar",
				expanded: p.collapsed === undefined ? undefined : !p.collapsed,
			},
			{ press: () => on.toggle?.() },
		),
})

export const SidebarInset = kitComponent<{ readonly children?: KitNode<any> | undefined }>({
	name: "SidebarInset",
	view: (h, p) => h.box.style(kitStyles.sidebarInset).children(p.children),
})
