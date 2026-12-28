/**
 * Tessera Kit overlay, menu, picker, command & toast components:
 * Dialog, AlertDialog, Sheet, Drawer, Popover, Tooltip, PreviewCard / HoverCard,
 * Menu / DropdownMenu, ContextMenu, Select, Combobox, Autocomplete, Command, Toast.
 *
 * Every component expands strictly to Tessera's 5 core primitives (`box`, `text`,
 * `pressable`, `image`, `input`) and runs identically on WebHost and SwiftUI TesseraHost.
 */
import { Schema } from "effect"
import { kitComponent, type KitNode } from "../component.ts"
import { kitLayouts, kitStyles } from "../style/index.ts"
import { Input, type InputSize } from "./forms.ts"
import { Button, Kbd, Separator, Spinner } from "./primitives.ts"

interface ContainerProps {
	readonly children?: KitNode<any> | undefined
}

// ---------------------------------------------------------------------------
// Dialog
// ---------------------------------------------------------------------------

export interface DialogProps {
	readonly open: boolean
	readonly title?: string | undefined
	readonly description?: string | undefined
	readonly persistent?: boolean | undefined
	readonly showCloseButton?: boolean | undefined
	readonly trigger?: KitNode<any> | undefined
	readonly footer?: KitNode<any> | undefined
	readonly children?: KitNode<any> | undefined
}

export const DialogTrigger = kitComponent<
	{ readonly label?: string | undefined; readonly children?: KitNode<any> | undefined },
	{ readonly open: typeof Schema.Void }
>({
	name: "DialogTrigger",
	events: { open: Schema.Void },
	view: (_, p, on) =>
		Button(
			{ variant: "outline", label: p.label, children: p.children },
			{ press: () => on.open?.() },
		),
})

export const DialogHeader = kitComponent<ContainerProps>({
	name: "DialogHeader",
	view: (h, p) => h.box.style(kitStyles.dialogHeader).children(p.children),
})

export const DialogTitle = kitComponent<{ readonly text: string }>({
	name: "DialogTitle",
	view: (h, p) => h.text.heading("2").style(kitStyles.text({ role: "heading" })).children(p.text),
})

export const DialogDescription = kitComponent<{ readonly text: string }>({
	name: "DialogDescription",
	view: (h, p) => h.text.style(kitStyles.text({ role: "sm", tone: "muted" })).children(p.text),
})

export const DialogPanel = kitComponent<ContainerProps>({
	name: "DialogPanel",
	view: (h, p) => h.box.style(kitStyles.dialogPanel).children(p.children),
})

export const DialogFooter = kitComponent<{
	readonly variant?: "default" | "bare" | undefined
	readonly children?: KitNode<any> | undefined
}>({
	name: "DialogFooter",
	view: (h, p) => h.box.style(kitStyles.dialogFooter({ variant: p.variant ?? "default" })).children(p.children),
})

export const DialogClose = kitComponent<
	{ readonly label?: string | undefined; readonly variant?: "ghost" | "outline" | undefined },
	{ readonly close: typeof Schema.Void }
>({
	name: "DialogClose",
	events: { close: Schema.Void },
	view: (_, p, on) =>
		Button(
			{ variant: p.variant ?? "outline", size: "sm", label: p.label ?? "Close" },
			{ press: () => on.close?.() },
		),
})

export const DialogPopup = kitComponent<
	{
		readonly open: boolean
		readonly title?: string | undefined
		readonly persistent?: boolean | undefined
		readonly children?: KitNode<any> | undefined
	},
	{ readonly dismiss: typeof Schema.Void }
>({
	name: "DialogPopup",
	events: { dismiss: Schema.Void },
	view: (h, p, on) => {
		let modal = h.box
			.modal()
			.hidden(!p.open)
			.persistent(Boolean(p.persistent))
			.label(p.title ?? "Dialog")
			.style(kitStyles.dialogPopup)
		if (on.dismiss) modal = modal.on("dismiss", () => (p.persistent ? undefined : on.dismiss?.()))
		return modal.children(p.open && p.children)
	},
})

export const DialogContent = DialogPopup

export const Dialog = kitComponent<DialogProps, { readonly dismiss: typeof Schema.Void }>({
	name: "Dialog",
	events: { dismiss: Schema.Void },
	view: (h, p, on) => {
		const modal = DialogPopup(
			{
				open: p.open,
				title: p.title,
				persistent: p.persistent,
				children: [
					(p.title !== undefined || p.description !== undefined || p.showCloseButton) &&
						DialogHeader({
							children: [
								h.box
									.style(kitStyles.stack({ axis: "horizontal", justify: "between", align: "center", gap: 2 }))
									.children(
										p.title !== undefined && DialogTitle({ text: p.title }),
										p.showCloseButton !== false &&
											!p.persistent &&
											Button(
												{ variant: "ghost", size: "icon-xs", label: "×", ariaLabel: "Close" },
												{ press: () => on.dismiss?.() },
											),
									),
								p.description !== undefined && DialogDescription({ text: p.description }),
							],
						}),
					p.children && DialogPanel({ children: p.children }),
					p.footer && DialogFooter({ children: p.footer }),
				],
			},
			on,
		)
		return p.trigger ? h.box.children(p.trigger, modal) : modal
	},
})

// ---------------------------------------------------------------------------
// AlertDialog (persistent confirmation dialog)
// ---------------------------------------------------------------------------

export const AlertDialogTrigger = DialogTrigger
export const AlertDialogHeader = DialogHeader
export const AlertDialogTitle = DialogTitle
export const AlertDialogDescription = DialogDescription
export const AlertDialogFooter = DialogFooter

export const AlertDialogCancel = kitComponent<
	{ readonly label?: string | undefined; readonly disabled?: boolean | undefined },
	{ readonly press: typeof Schema.Void }
>({
	name: "AlertDialogCancel",
	events: { press: Schema.Void },
	view: (_, p, on) => Button({ variant: "outline", label: p.label ?? "Cancel", disabled: p.disabled }, on),
})

export const AlertDialogAction = kitComponent<
	{
		readonly label?: string | undefined
		readonly destructive?: boolean | undefined
		readonly disabled?: boolean | undefined
	},
	{ readonly press: typeof Schema.Void }
>({
	name: "AlertDialogAction",
	events: { press: Schema.Void },
	view: (_, p, on) =>
		Button(
			{
				variant: p.destructive ? "destructive" : "default",
				label: p.label ?? "Continue",
				disabled: p.disabled,
			},
			on,
		),
})

export const AlertDialogPopup = kitComponent<
	{ readonly open: boolean; readonly title?: string | undefined; readonly children?: KitNode<any> | undefined },
	{ readonly dismiss: typeof Schema.Void }
>({
	name: "AlertDialogPopup",
	events: { dismiss: Schema.Void },
	view: (_, p, on) => DialogPopup({ open: p.open, title: p.title, persistent: true, children: p.children }, on),
})

export const AlertDialogContent = AlertDialogPopup

export interface AlertDialogProps {
	readonly open: boolean
	readonly title: string
	readonly description?: string | undefined
	readonly trigger?: KitNode<any> | undefined
	readonly footer?: KitNode<any> | undefined
	readonly children?: KitNode<any> | undefined
}

export const AlertDialog = kitComponent<AlertDialogProps, { readonly dismiss: typeof Schema.Void }>({
	name: "AlertDialog",
	events: { dismiss: Schema.Void },
	view: (_, p, on) =>
		Dialog(
			{
				open: p.open,
				title: p.title,
				description: p.description,
				persistent: true,
				showCloseButton: false,
				trigger: p.trigger,
				footer: p.footer,
				children: p.children,
			},
			on,
		),
})

// ---------------------------------------------------------------------------
// Sheet
// ---------------------------------------------------------------------------

export type SheetSide = "right" | "left" | "top" | "bottom"

export const SheetTrigger = DialogTrigger
export const SheetHeader = DialogHeader
export const SheetTitle = DialogTitle
export const SheetDescription = DialogDescription
export const SheetPanel = DialogPanel
export const SheetFooter = DialogFooter
export const SheetClose = DialogClose

export const SheetPopup = kitComponent<
	{
		readonly open: boolean
		readonly side?: SheetSide | undefined
		readonly variant?: "default" | "inset" | undefined
		readonly title?: string | undefined
		readonly persistent?: boolean | undefined
		readonly children?: KitNode<any> | undefined
	},
	{ readonly dismiss: typeof Schema.Void }
>({
	name: "SheetPopup",
	events: { dismiss: Schema.Void },
	view: (h, p, on) => {
		let modal = h.box
			.modal()
			.hidden(!p.open)
			.persistent(Boolean(p.persistent))
			.label(p.title ?? "Sheet")
			.style(kitStyles.sheetPopup({ side: p.side ?? "right", variant: p.variant ?? "default" }))
		if (on.dismiss) modal = modal.on("dismiss", () => (p.persistent ? undefined : on.dismiss?.()))
		return modal.children(p.open && p.children)
	},
})

export const SheetContent = SheetPopup

export interface SheetProps {
	readonly open: boolean
	readonly side?: SheetSide | undefined
	readonly variant?: "default" | "inset" | undefined
	readonly title?: string | undefined
	readonly description?: string | undefined
	readonly persistent?: boolean | undefined
	readonly trigger?: KitNode<any> | undefined
	readonly footer?: KitNode<any> | undefined
	readonly children?: KitNode<any> | undefined
}

export const Sheet = kitComponent<SheetProps, { readonly dismiss: typeof Schema.Void }>({
	name: "Sheet",
	events: { dismiss: Schema.Void },
	view: (h, p, on) => {
		const modal = SheetPopup(
			{
				open: p.open,
				side: p.side,
				variant: p.variant,
				title: p.title,
				persistent: p.persistent,
				children: [
					(p.title !== undefined || p.description !== undefined) &&
						SheetHeader({
							children: [
								h.box
									.style(kitStyles.stack({ axis: "horizontal", justify: "between", align: "center", gap: 2 }))
									.children(
										p.title !== undefined && SheetTitle({ text: p.title }),
										!p.persistent &&
											Button(
												{ variant: "ghost", size: "icon-xs", label: "×", ariaLabel: "Close" },
												{ press: () => on.dismiss?.() },
											),
									),
								p.description !== undefined && SheetDescription({ text: p.description }),
							],
						}),
					p.children && SheetPanel({ children: p.children }),
					p.footer && SheetFooter({ children: p.footer }),
				],
			},
			on,
		)
		return p.trigger ? h.box.children(p.trigger, modal) : modal
	},
})

// ---------------------------------------------------------------------------
// Drawer (bottom/edge sheet with grab bar)
// ---------------------------------------------------------------------------

export const DrawerTrigger = DialogTrigger
export const DrawerHeader = DialogHeader
export const DrawerTitle = DialogTitle
export const DrawerDescription = DialogDescription
export const DrawerPanel = DialogPanel
export const DrawerFooter = DialogFooter
export const DrawerClose = DialogClose

export const DrawerBar = kitComponent<{}>({
	name: "DrawerBar",
	view: (h) => h.box.style(kitStyles.drawerBar),
})

export const DrawerPopup = kitComponent<
	{
		readonly open: boolean
		readonly position?: SheetSide | undefined
		readonly title?: string | undefined
		readonly persistent?: boolean | undefined
		readonly showBar?: boolean | undefined
		readonly children?: KitNode<any> | undefined
	},
	{ readonly dismiss: typeof Schema.Void }
>({
	name: "DrawerPopup",
	events: { dismiss: Schema.Void },
	view: (h, p, on) => {
		let modal = h.box
			.modal()
			.hidden(!p.open)
			.persistent(Boolean(p.persistent))
			.label(p.title ?? "Drawer")
			.style(kitStyles.drawerPopup({ position: p.position ?? "bottom" }))
		if (on.dismiss) modal = modal.on("dismiss", () => (p.persistent ? undefined : on.dismiss?.()))
		return modal.children(p.open && p.showBar !== false && DrawerBar(), p.open && p.children)
	},
})

export const DrawerContent = DrawerPopup

export interface DrawerProps {
	readonly open: boolean
	readonly position?: SheetSide | undefined
	readonly title?: string | undefined
	readonly description?: string | undefined
	readonly persistent?: boolean | undefined
	readonly trigger?: KitNode<any> | undefined
	readonly footer?: KitNode<any> | undefined
	readonly children?: KitNode<any> | undefined
}

export const Drawer = kitComponent<DrawerProps, { readonly dismiss: typeof Schema.Void }>({
	name: "Drawer",
	events: { dismiss: Schema.Void },
	view: (h, p, on) => {
		const modal = DrawerPopup(
			{
				open: p.open,
				position: p.position,
				title: p.title,
				persistent: p.persistent,
				showBar: (p.position ?? "bottom") === "bottom",
				children: [
					(p.title !== undefined || p.description !== undefined) &&
						DrawerHeader({
							children: [
								h.box
									.style(kitStyles.stack({ axis: "horizontal", justify: "between", align: "center", gap: 2 }))
									.children(
										p.title !== undefined && DrawerTitle({ text: p.title }),
										!p.persistent &&
											Button(
												{ variant: "ghost", size: "icon-xs", label: "×", ariaLabel: "Close" },
												{ press: () => on.dismiss?.() },
											),
									),
								p.description !== undefined && DrawerDescription({ text: p.description }),
							],
						}),
					p.children && DrawerPanel({ children: p.children }),
					p.footer && DrawerFooter({ children: p.footer }),
				],
			},
			on,
		)
		return p.trigger ? h.box.children(p.trigger, modal) : modal
	},
})

// ---------------------------------------------------------------------------
// Popover
// ---------------------------------------------------------------------------

export const PopoverTrigger = kitComponent<
	{
		readonly label?: string | undefined
		readonly expanded?: boolean | undefined
		readonly children?: KitNode<any> | undefined
	},
	{ readonly open: typeof Schema.Void }
>({
	name: "PopoverTrigger",
	events: { open: Schema.Void },
	view: (_, p, on) =>
		Button(
			{ variant: "outline", label: p.label, expanded: p.expanded, children: p.children },
			{ press: () => on.open?.() },
		),
})
export const PopoverClose = DialogClose

export const PopoverTitle = kitComponent<{ readonly text: string }>({
	name: "PopoverTitle",
	view: (h, p) => h.text.style(kitStyles.text({ role: "label", weight: "semibold" })).children(p.text),
})

export const PopoverDescription = kitComponent<{ readonly text: string }>({
	name: "PopoverDescription",
	view: (h, p) => h.text.style(kitStyles.text({ role: "xs", tone: "muted" })).children(p.text),
})

export const PopoverPopup = kitComponent<
	{ readonly open: boolean; readonly title?: string | undefined; readonly children?: KitNode<any> | undefined },
	{ readonly dismiss: typeof Schema.Void }
>({
	name: "PopoverPopup",
	events: { dismiss: Schema.Void },
	view: (h, p, on) => {
		if (!p.open) return h.box.hidden(true)
		let el = h.box.label(p.title ?? "Popover").style(kitStyles.popoverPopup)
		if (on.dismiss) el = el.on("dismiss", () => on.dismiss?.())
		return el.children(p.children)
	},
})

export const PopoverContent = PopoverPopup

export interface PopoverProps {
	readonly open: boolean
	readonly title?: string | undefined
	readonly description?: string | undefined
	readonly trigger?: KitNode<any> | undefined
	readonly children?: KitNode<any> | undefined
}

export const Popover = kitComponent<PopoverProps, { readonly dismiss: typeof Schema.Void }>({
	name: "Popover",
	events: { dismiss: Schema.Void },
	view: (h, p, on) =>
		h.box
			.style(kitStyles.stack({ gap: 2, align: "start" }))
			.on("dismiss", () => (p.open ? on.dismiss?.() : undefined))
			.children(
				p.trigger,
				p.open &&
					PopoverPopup(
						{
							open: p.open,
							title: p.title,
							children: [
								(p.title !== undefined || p.description !== undefined) &&
									h.box
										.style(kitStyles.stack({ gap: 1 }))
										.children(
											h.box
												.style(kitStyles.stack({ axis: "horizontal", justify: "between", align: "center", gap: 2 }))
												.children(
													p.title !== undefined && PopoverTitle({ text: p.title }),
													on.dismiss &&
														Button(
															{ variant: "ghost", size: "icon-xs", label: "×", ariaLabel: "Close popover" },
															{ press: () => on.dismiss?.() },
														),
												),
											p.description !== undefined && PopoverDescription({ text: p.description }),
										),
								p.children !== undefined && h.box.style(kitStyles.stack({ gap: 2 })).children(p.children),
							],
						},
					),
			),
})

// ---------------------------------------------------------------------------
// Tooltip & PreviewCard / HoverCard
// ---------------------------------------------------------------------------

export const TooltipTrigger = kitComponent<ContainerProps>({
	name: "TooltipTrigger",
	view: (h, p) => h.box.children(p.children),
})

export const TooltipPopup = kitComponent<{ readonly label: string }>({
	name: "TooltipPopup",
	view: (h, p) => h.box.style(kitStyles.tooltipPopup).children(h.text(p.label)),
})

export const TooltipContent = TooltipPopup

export interface TooltipProps {
	readonly label: string
	readonly open?: boolean | undefined
	readonly children?: KitNode<any> | undefined
}

export const Tooltip = kitComponent<TooltipProps>({
	name: "Tooltip",
	view: (h, p) =>
		h.box
			.hint(p.label)
			.style(kitStyles.stack({ gap: 1, align: "start" }))
			.children(p.children, p.open && TooltipPopup({ label: p.label })),
})

export const PreviewCardTrigger = kitComponent<
	{ readonly label?: string | undefined; readonly href?: string | undefined; readonly children?: KitNode<any> | undefined },
	{
		readonly hover: Schema.Struct<{ readonly active: typeof Schema.Boolean }>
		readonly press: typeof Schema.Void
	}
>({
	name: "PreviewCardTrigger",
	events: {
		hover: Schema.Struct({ active: Schema.Boolean }),
		press: Schema.Void,
	},
	view: (h, p, on) => {
		let el = h.pressable.style(kitStyles.button({ variant: "link", size: "sm" })).label(p.label)
		if (p.href) el = el.href(p.href)
		if (on.hover) el = el.on("hover", (e) => on.hover?.(e))
		if (on.press) el = el.on("press", () => on.press?.())
		return el.children(p.label !== undefined && h.text(p.label), p.children)
	},
})

export const PreviewCardPopup = PopoverPopup
export const PreviewCardContent = PopoverPopup

export interface PreviewCardProps {
	readonly open: boolean
	readonly trigger?: KitNode<any> | undefined
	readonly children?: KitNode<any> | undefined
}

export const PreviewCard = kitComponent<PreviewCardProps>({
	name: "PreviewCard",
	view: (h, p) =>
		h.box
			.style(kitStyles.stack({ gap: 2, align: "start" }))
			.children(p.trigger, p.open && PreviewCardPopup({ open: p.open, children: p.children })),
})

export const HoverCard = PreviewCard
export const HoverCardTrigger = PreviewCardTrigger
export const HoverCardContent = PreviewCardPopup

// ---------------------------------------------------------------------------
// Menu / DropdownMenu & ContextMenu
// ---------------------------------------------------------------------------

export const MenuTrigger = kitComponent<
	{
		readonly label?: string | undefined
		readonly expanded?: boolean | undefined
		readonly disabled?: boolean | undefined
		readonly children?: KitNode<any> | undefined
	},
	{ readonly toggle: typeof Schema.Void }
>({
	name: "MenuTrigger",
	events: { toggle: Schema.Void },
	view: (_, p, on) =>
		Button(
			{ variant: "outline", size: "sm", label: p.label, expanded: p.expanded, disabled: p.disabled, children: p.children },
			{ press: () => on.toggle?.() },
		),
})

export const MenuPopup = kitComponent<ContainerProps>({
	name: "MenuPopup",
	view: (h, p) => h.box.style(kitStyles.menuPopup).children(p.children),
})

export const MenuContent = MenuPopup

export const MenuGroup = kitComponent<ContainerProps>({
	name: "MenuGroup",
	view: (h, p) => h.box.style(kitStyles.stack({ gap: 0 })).children(p.children),
})

export const MenuGroupLabel = kitComponent<{ readonly text: string }>({
	name: "MenuGroupLabel",
	view: (h, p) => h.text.style(kitStyles.menuGroupLabel).children(p.text),
})

export const MenuLabel = MenuGroupLabel

export const MenuShortcut = kitComponent<{ readonly keys: string }>({
	name: "MenuShortcut",
	view: (_, p) => Kbd({ keys: p.keys }),
})

export const MenuSeparator = kitComponent<{}>({
	name: "MenuSeparator",
	view: () => Separator({ orientation: "horizontal" }),
})

export interface MenuItemProps {
	readonly label: string
	readonly variant?: "default" | "destructive" | undefined
	readonly disabled?: boolean | undefined
	readonly selected?: boolean | undefined
	readonly shortcut?: string | undefined
	readonly href?: string | undefined
	readonly leading?: KitNode<any> | undefined
}

export const MenuItem = kitComponent<MenuItemProps, { readonly select: typeof Schema.Void }>({
	name: "MenuItem",
	events: { select: Schema.Void },
	view: (h, p, on) => {
		let el = h.pressable
			.label(p.label)
			.disabled(Boolean(p.disabled))
			.style(kitStyles.menuItem({ variant: p.variant ?? "default" }))
		if (p.selected !== undefined) el = el.selected(p.selected)
		if (p.href) el = el.href(p.href)
		if (on.select) el = el.on("press", () => on.select?.())
		return el.children(
			h.box
				.style(kitStyles.stack({ axis: "horizontal", gap: 2, align: "center" }), kitLayouts.growFill)
				.children(p.leading, h.text(p.label)),
			p.shortcut !== undefined && MenuShortcut({ keys: p.shortcut }),
		)
	},
})

export const MenuCheckboxItem = kitComponent<
	{
		readonly label: string
		readonly checked?: boolean | undefined
		readonly disabled?: boolean | undefined
		readonly shortcut?: string | undefined
	},
	{ readonly change: Schema.Struct<{ readonly checked: typeof Schema.Boolean }> }
>({
	name: "MenuCheckboxItem",
	events: { change: Schema.Struct({ checked: Schema.Boolean }) },
	view: (h, p, on) => {
		const checked = Boolean(p.checked)
		return MenuItem(
			{
				label: p.label,
				disabled: p.disabled,
				selected: checked,
				shortcut: p.shortcut,
				leading: h.text.style(kitStyles.text({ role: "xs", tone: checked ? "default" : "muted" })).children(checked ? "✓" : " "),
			},
			{ select: () => on.change?.({ checked: !checked }) },
		)
	},
})

export const MenuRadioItem = kitComponent<
	{
		readonly label: string
		readonly checked?: boolean | undefined
		readonly disabled?: boolean | undefined
	},
	{ readonly select: typeof Schema.Void }
>({
	name: "MenuRadioItem",
	events: { select: Schema.Void },
	view: (h, p, on) => {
		const checked = Boolean(p.checked)
		return MenuItem(
			{
				label: p.label,
				disabled: p.disabled,
				selected: checked,
				leading: h.text.style(kitStyles.text({ role: "xs", tone: checked ? "default" : "muted" })).children(checked ? "●" : "○"),
			},
			on,
		)
	},
})

export interface MenuProps {
	readonly open?: boolean | undefined
	readonly label?: string | undefined
	readonly trigger?: KitNode<any> | undefined
	readonly children?: KitNode<any> | undefined
}

export const Menu = kitComponent<MenuProps, { readonly dismiss: typeof Schema.Void }>({
	name: "Menu",
	events: { dismiss: Schema.Void },
	view: (h, p, on) => {
		if (p.open === undefined && !p.trigger) {
			return h.box.disclosure(p.label ?? "Menu").children(MenuPopup({ children: p.children }))
		}
		return h.box
			.style(kitStyles.stack({ gap: 1, align: "start" }))
			.on("dismiss", () => (p.open ? on.dismiss?.() : undefined))
			.children(p.trigger, Boolean(p.open) && MenuPopup({ children: p.children }))
	},
})

export const DropdownMenu = Menu
export const DropdownMenuTrigger = MenuTrigger
export const DropdownMenuContent = MenuPopup
export const DropdownMenuGroup = MenuGroup
export const DropdownMenuLabel = MenuGroupLabel
export const DropdownMenuItem = MenuItem
export const DropdownMenuCheckboxItem = MenuCheckboxItem
export const DropdownMenuRadioItem = MenuRadioItem
export const DropdownMenuSeparator = MenuSeparator
export const DropdownMenuShortcut = MenuShortcut

// ContextMenu (right-click on Web + long-press on SwiftUI via `pressable.on("longPress")`)
export const ContextMenuTrigger = kitComponent<
	{ readonly label?: string | undefined; readonly children?: KitNode<any> | undefined },
	{ readonly open: typeof Schema.Void }
>({
	name: "ContextMenuTrigger",
	events: { open: Schema.Void },
	view: (h, p, on) => {
		let el = h.pressable.label(p.label ?? "Context menu target")
		if (on.open) el = el.on("longPress", () => on.open?.())
		return el.children(p.children)
	},
})

export const ContextMenuPopup = MenuPopup
export const ContextMenuContent = MenuPopup
export const ContextMenuGroup = MenuGroup
export const ContextMenuGroupLabel = MenuGroupLabel
export const ContextMenuItem = MenuItem
export const ContextMenuSeparator = MenuSeparator
export const ContextMenuShortcut = MenuShortcut

export const ContextMenu = kitComponent<
	{
		readonly open: boolean
		readonly trigger?: KitNode<any> | undefined
		readonly children?: KitNode<any> | undefined
	},
	{ readonly openChange: Schema.Struct<{ readonly open: typeof Schema.Boolean }> }
>({
	name: "ContextMenu",
	events: { openChange: Schema.Struct({ open: Schema.Boolean }) },
	view: (h, p, on) =>
		h.box
			.style(kitStyles.stack({ gap: 1, align: "start" }))
			.on("dismiss", () => (p.open ? on.openChange?.({ open: false }) : undefined))
			.children(
				p.trigger
					? h.pressable
							.expanded(p.open)
							.on("longPress", () => on.openChange?.({ open: !p.open }))
							.children(p.trigger)
					: false,
				p.open && ContextMenuPopup({ children: p.children }),
			),
})

// ---------------------------------------------------------------------------
// Select
// ---------------------------------------------------------------------------

export interface SelectOption {
	readonly value: string
	readonly label: string
	readonly description?: string | undefined
	readonly disabled?: boolean | undefined
}

export const SelectValue = kitComponent<{ readonly text?: string | undefined; readonly placeholder?: string | undefined }>({
	name: "SelectValue",
	view: (h, p) =>
		h.text
			.style(kitStyles.text({ role: "sm", tone: p.text ? "default" : "muted", truncate: true }))
			.children(p.text ?? p.placeholder ?? "Select an option"),
})

export const SelectTrigger = kitComponent<
	{
		readonly valueText?: string | undefined
		readonly placeholder?: string | undefined
		readonly open?: boolean | undefined
		readonly size?: InputSize | undefined
		readonly invalid?: boolean | undefined
		readonly disabled?: boolean | undefined
		readonly label?: string | undefined
		readonly children?: KitNode<any> | undefined
	},
	{ readonly toggle: typeof Schema.Void }
>({
	name: "SelectTrigger",
	events: { toggle: Schema.Void },
	view: (h, p, on) => {
		let el = h.pressable
			.label([p.label, p.valueText].filter(Boolean).join(", ") || (p.placeholder ?? "Select"))
			.disabled(Boolean(p.disabled))
			.expanded(Boolean(p.open))
			.style(kitStyles.selectTrigger({ size: p.size ?? "default", invalid: Boolean(p.invalid) }))
		if (on.toggle) el = el.on("press", () => on.toggle?.())
		return el.children(
			p.children ?? SelectValue({ text: p.valueText, placeholder: p.placeholder }),
			h.text.style(kitStyles.text({ role: "xs", tone: "muted" })).children(p.open ? "▴" : "▾"),
		)
	},
})

export const SelectPopup = MenuPopup
export const SelectContent = MenuPopup
export const SelectGroup = MenuGroup
export const SelectGroupLabel = MenuGroupLabel
export const SelectSeparator = MenuSeparator

export const SelectItem = kitComponent<
	{
		readonly label: string
		readonly description?: string | undefined
		readonly selected?: boolean | undefined
		readonly disabled?: boolean | undefined
	},
	{ readonly select: typeof Schema.Void }
>({
	name: "SelectItem",
	events: { select: Schema.Void },
	view: (h, p, on) => {
		let el = h.pressable
			.label(p.label)
			.disabled(Boolean(p.disabled))
			.selected(Boolean(p.selected))
			.style(kitStyles.menuItem())
		if (on.select) el = el.on("press", () => on.select?.())
		return el.children(
			h.box
				.style(kitStyles.stack({ gap: 0 }), kitLayouts.growFill)
				.children(
					h.text.style(kitStyles.text({ role: "sm", weight: p.selected ? "medium" : "regular" })).children(p.label),
					p.description !== undefined &&
						h.text.style(kitStyles.text({ role: "xs", tone: "muted" })).children(p.description),
				),
			p.selected && h.text.style(kitStyles.text({ role: "xs" })).children("✓"),
		)
	},
})

export interface SelectProps {
	readonly value?: string | undefined
	readonly options?: readonly SelectOption[] | undefined
	readonly open?: boolean | undefined
	readonly label?: string | undefined
	readonly placeholder?: string | undefined
	readonly size?: InputSize | undefined
	readonly invalid?: boolean | undefined
	readonly disabled?: boolean | undefined
	readonly children?: KitNode<any> | undefined
}

export const Select = kitComponent<
	SelectProps,
	{
		readonly openChange: Schema.Struct<{ readonly open: typeof Schema.Boolean }>
		readonly change: Schema.Struct<{ readonly value: typeof Schema.String }>
	}
>({
	name: "Select",
	events: {
		openChange: Schema.Struct({ open: Schema.Boolean }),
		change: Schema.Struct({ value: Schema.String }),
	},
	// The system opens its own list, so `open` counts for nothing there. It has no placeholder, one
	// size, and options that are neither disabled nor described.
	native: (h, p, on) =>
		p.children === undefined &&
		!p.invalid &&
		(p.size === undefined || p.size === "default") &&
		p.options?.some((opt) => opt.value === p.value) &&
		!p.options.some((opt) => opt.disabled || opt.description !== undefined)
			? h.picker
					.label(p.label)
					.disabled(Boolean(p.disabled))
					.children(
						p.options.map((opt) =>
							h.choice
								.key(opt.value)
								.label(opt.label)
								.selected(opt.value === p.value)
								.on("press", () => on.change?.({ value: opt.value })),
						),
					)
			: undefined,
	view: (h, p, on) => {
		const isOpen = Boolean(p.open)
		const active = p.options?.find((opt) => opt.value === p.value)
		return h.box
			.style(kitStyles.field)
			.on("dismiss", () => (isOpen ? on.openChange?.({ open: false }) : undefined))
			.children(
				SelectTrigger(
					{
						label: p.label,
						valueText: active?.label,
						placeholder: p.placeholder,
						open: isOpen,
						size: p.size,
						invalid: p.invalid,
						disabled: p.disabled,
					},
					{ toggle: () => on.openChange?.({ open: !isOpen }) },
				),
				isOpen &&
					SelectPopup({
						children:
							p.children ??
							p.options?.map((opt) =>
								SelectItem(
									{
										key: opt.value,
										label: opt.label,
										description: opt.description,
										selected: opt.value === p.value,
										disabled: opt.disabled,
									},
									{ select: () => on.change?.({ value: opt.value }) },
								),
							),
					}),
			)
	},
})

// ---------------------------------------------------------------------------
// Combobox & Autocomplete
// ---------------------------------------------------------------------------

export const ComboboxChip = kitComponent<
	{ readonly label: string; readonly removable?: boolean | undefined },
	{ readonly remove: typeof Schema.Void }
>({
	name: "ComboboxChip",
	events: { remove: Schema.Void },
	view: (h, p, on) =>
		h.box
			.style(kitStyles.chip)
			.children(
				h.text(p.label),
				p.removable !== false &&
					on.remove &&
					h.pressable
						.label(`Remove ${p.label}`)
						.on("press", () => on.remove?.())
						.children(h.text("×")),
			),
})

export const ComboboxChips = kitComponent<ContainerProps>({
	name: "ComboboxChips",
	view: (h, p) => h.box.style(kitStyles.stack({ axis: "horizontal", gap: 1.5, wrap: true })).children(p.children),
})

export const ComboboxPopup = MenuPopup
export const ComboboxList = kitComponent<ContainerProps>({
	name: "ComboboxList",
	view: (h, p) => h.box.scroll("vertical").style(kitStyles.commandList).children(p.children),
})
export const ComboboxGroup = MenuGroup
export const ComboboxGroupLabel = MenuGroupLabel
export const ComboboxItem = SelectItem
export const ComboboxSeparator = MenuSeparator
export const ComboboxEmpty = kitComponent<{ readonly text?: string | undefined }>({
	name: "ComboboxEmpty",
	view: (h, p) =>
		h.box
			.style(kitStyles.stack({ align: "center", justify: "center" }))
			.children(h.text.style(kitStyles.text({ role: "sm", tone: "muted" })).children(p.text ?? "No results found.")),
})

export const ComboboxInput = Input

export interface ComboboxProps {
	readonly query: string
	readonly options: readonly SelectOption[]
	readonly value?: string | readonly string[] | undefined
	readonly open?: boolean | undefined
	readonly multiple?: boolean | undefined
	readonly label?: string | undefined
	readonly placeholder?: string | undefined
	readonly emptyText?: string | undefined
	readonly disabled?: boolean | undefined
	readonly invalid?: boolean | undefined
}

export const Combobox = kitComponent<
	ComboboxProps,
	{
		readonly queryChange: Schema.Struct<{ readonly query: typeof Schema.String }>
		readonly select: Schema.Struct<{ readonly value: typeof Schema.String }>
		readonly remove: Schema.Struct<{ readonly value: typeof Schema.String }>
		readonly openChange: Schema.Struct<{ readonly open: typeof Schema.Boolean }>
	}
>({
	name: "Combobox",
	events: {
		queryChange: Schema.Struct({ query: Schema.String }),
		select: Schema.Struct({ value: Schema.String }),
		remove: Schema.Struct({ value: Schema.String }),
		openChange: Schema.Struct({ open: Schema.Boolean }),
	},
	view: (h, p, on) => {
		const selectedList = Array.isArray(p.value) ? p.value : p.value ? [p.value] : []
		const q = p.query.trim().toLowerCase()
		const filtered = q
			? p.options.filter(
					(o) => o.label.toLowerCase().includes(q) || (o.description?.toLowerCase().includes(q) ?? false),
				)
			: p.options
		return h.box
			.style(kitStyles.field)
			.children(
				p.multiple &&
					selectedList.length > 0 &&
					ComboboxChips({
						children: selectedList.map((val) => {
							const found = p.options.find((o) => o.value === val)
							return ComboboxChip(
								{ key: val, label: found?.label ?? val },
								{ remove: () => on.remove?.({ value: val }) },
							)
						}),
					}),
				ComboboxInput(
					{
						label: p.label,
						placeholder: p.placeholder ?? "Search options…",
						value: p.query,
						disabled: p.disabled,
						invalid: p.invalid,
					},
					{
						change: ({ value }) => on.queryChange?.({ query: value }),
						focus: () => on.openChange?.({ open: true }),
					},
				),
				Boolean(p.open) &&
					ComboboxPopup({
						children:
							filtered.length > 0
								? ComboboxList({
										children: filtered.map((opt) =>
											ComboboxItem(
												{
													key: opt.value,
													label: opt.label,
													description: opt.description,
													selected: selectedList.includes(opt.value),
													disabled: opt.disabled,
												},
												{ select: () => on.select?.({ value: opt.value }) },
											),
										),
									})
								: ComboboxEmpty({ text: p.emptyText }),
					}),
			)
	},
})

export const AutocompleteInput = Input
export const AutocompletePopup = MenuPopup
export const AutocompleteList = ComboboxList
export const AutocompleteGroup = MenuGroup
export const AutocompleteGroupLabel = MenuGroupLabel
export const AutocompleteItem = SelectItem
export const AutocompleteEmpty = ComboboxEmpty

export interface AutocompleteProps {
	readonly value: string
	readonly suggestions: readonly SelectOption[]
	readonly open?: boolean | undefined
	readonly label?: string | undefined
	readonly placeholder?: string | undefined
	readonly emptyText?: string | undefined
	readonly disabled?: boolean | undefined
}

export const Autocomplete = kitComponent<
	AutocompleteProps,
	{
		readonly change: Schema.Struct<{ readonly value: typeof Schema.String }>
		readonly select: Schema.Struct<{ readonly value: typeof Schema.String }>
	}
>({
	name: "Autocomplete",
	events: {
		change: Schema.Struct({ value: Schema.String }),
		select: Schema.Struct({ value: Schema.String }),
	},
	view: (h, p, on) => {
		const q = p.value.trim().toLowerCase()
		const matched = q
			? p.suggestions.filter((s) => s.label.toLowerCase().includes(q) || s.value.toLowerCase().includes(q))
			: p.suggestions
		return h.box
			.style(kitStyles.field)
			.children(
				AutocompleteInput(
					{
						label: p.label,
						placeholder: p.placeholder ?? "Type to search…",
						value: p.value,
						disabled: p.disabled,
					},
					{ change: ({ value }) => on.change?.({ value }) },
				),
				Boolean(p.open) &&
					AutocompletePopup({
						children:
							matched.length > 0
								? AutocompleteList({
										children: matched.map((item) =>
											AutocompleteItem(
												{
													key: item.value,
													label: item.label,
													description: item.description,
													selected: item.value === p.value,
													disabled: item.disabled,
												},
												{ select: () => on.select?.({ value: item.value }) },
											),
										),
									})
								: AutocompleteEmpty({ text: p.emptyText }),
					}),
			)
	},
})

// ---------------------------------------------------------------------------
// Command Palette
// ---------------------------------------------------------------------------

export const Command = kitComponent<ContainerProps>({
	name: "Command",
	view: (h, p) => h.box.style(kitStyles.command).children(p.children),
})

export const CommandInput = kitComponent<
	{
		readonly value: string
		readonly placeholder?: string | undefined
		readonly autofocus?: boolean | undefined
	},
	{
		readonly change: Schema.Struct<{ readonly value: typeof Schema.String }>
		readonly submit: Schema.Struct<{ readonly value: typeof Schema.String }>
		readonly key: Schema.Struct<{ readonly chord: typeof Schema.String }>
	}
>({
	name: "CommandInput",
	events: {
		change: Schema.Struct({ value: Schema.String }),
		submit: Schema.Struct({ value: Schema.String }),
		key: Schema.Struct({ chord: Schema.String }),
	},
	view: (h, p, on) =>
		h.box
			.style(kitStyles.commandInputRow)
			.children(
				h.text.style(kitStyles.text({ role: "sm", tone: "muted" })).children("⌕"),
				Input(
					{
						value: p.value,
						placeholder: p.placeholder ?? "Type a command or search…",
						label: p.placeholder ?? "Command search",
						autofocus: p.autofocus,
						unstyled: true,
						style: kitLayouts.growFill,
					},
					on,
				),
			),
})

export const CommandList = ComboboxList
export const CommandEmpty = ComboboxEmpty
export const CommandGroup = MenuGroup
export const CommandGroupLabel = MenuGroupLabel
export const CommandItem = MenuItem
export const CommandSeparator = MenuSeparator
export const CommandShortcut = MenuShortcut

export const CommandFooter = kitComponent<ContainerProps>({
	name: "CommandFooter",
	view: (h, p) => h.box.style(kitStyles.commandFooter).children(p.children),
})

export const CommandDialog = kitComponent<
	{ readonly open: boolean; readonly label?: string | undefined; readonly children?: KitNode<any> | undefined },
	{ readonly dismiss: typeof Schema.Void }
>({
	name: "CommandDialog",
	events: { dismiss: Schema.Void },
	view: (h, p, on) => {
		let modal = h.box
			.modal()
			.hidden(!p.open)
			.label(p.label ?? "Command palette")
			.style(kitStyles.command)
		if (on.dismiss) modal = modal.on("dismiss", () => on.dismiss?.())
		return modal.children(p.open && p.children)
	},
})

// ---------------------------------------------------------------------------
// Toast
// ---------------------------------------------------------------------------

export type ToastVariant = "default" | "info" | "success" | "warning" | "error" | "loading"

export const ToastViewport = kitComponent<ContainerProps>({
	name: "ToastViewport",
	view: (h, p) => h.box.style(kitStyles.toastViewport).children(p.children),
})

export const ToastTitle = kitComponent<{ readonly text: string }>({
	name: "ToastTitle",
	view: (h, p) => h.text.style(kitStyles.text({ role: "label", weight: "semibold" })).children(p.text),
})

export const ToastDescription = kitComponent<{ readonly text: string }>({
	name: "ToastDescription",
	view: (h, p) => h.text.style(kitStyles.text({ role: "xs", tone: "muted" })).children(p.text),
})

export const ToastAction = kitComponent<
	{ readonly label: string },
	{ readonly press: typeof Schema.Void }
>({
	name: "ToastAction",
	events: { press: Schema.Void },
	view: (_, p, on) => Button({ variant: "outline", size: "xs", label: p.label }, on),
})

export const ToastClose = kitComponent<{ readonly label?: string | undefined }, { readonly dismiss: typeof Schema.Void }>({
	name: "ToastClose",
	events: { dismiss: Schema.Void },
	view: (_, p, on) =>
		Button(
			{ variant: "ghost", size: "icon-xs", label: "×", ariaLabel: p.label ?? "Dismiss notification" },
			{ press: () => on.dismiss?.() },
		),
})

export interface ToastProps {
	readonly open?: boolean | undefined
	readonly variant?: ToastVariant | undefined
	readonly title: string
	readonly description?: string | undefined
	readonly action?: KitNode<any> | undefined
	readonly dismissible?: boolean | undefined
}

const TOAST_TONES = {
	default: "default",
	info: "info",
	success: "success",
	warning: "warning",
	error: "destructive",
	loading: "muted",
} as const

const TOAST_MARKS: Record<ToastVariant, string> = {
	default: "",
	info: "ℹ",
	success: "✓",
	warning: "▲",
	error: "!",
	loading: "",
}

export const Toast = kitComponent<ToastProps, { readonly dismiss: typeof Schema.Void }>({
	name: "Toast",
	events: { dismiss: Schema.Void },
	view: (h, p, on) => {
		const variant = p.variant ?? "default"
		const mark = TOAST_MARKS[variant]
		return h.box
			.role("status")
			.hidden(p.open === false)
			.style(kitStyles.toast({ variant }))
			.children(
				h.box
					.style(kitStyles.stack({ axis: "horizontal", gap: 2, align: "start" }), kitLayouts.growFill)
					.children(
						variant === "loading"
							? Spinner({ size: "sm" })
							: mark
								? h.text.style(kitStyles.text({ role: "sm", tone: TOAST_TONES[variant], weight: "bold" })).children(mark)
								: false,
						h.box
							.style(kitStyles.stack({ gap: 0 }), kitLayouts.growFill)
							.children(
								ToastTitle({ text: p.title }),
								p.description !== undefined && ToastDescription({ text: p.description }),
							),
					),
				h.box
					.style(kitStyles.stack({ axis: "horizontal", gap: 1, align: "center" }))
					.children(p.action, p.dismissible !== false && on.dismiss && ToastClose({}, { dismiss: () => on.dismiss?.() })),
			)
	},
})
