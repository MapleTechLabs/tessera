/**
 * Core Tessera UI interactive & display foundations:
 * Button, Badge, Kbd / KbdGroup, Label, Separator, Skeleton, Spinner,
 * Toggle, ToggleGroup / ToggleGroupItem / ToggleGroupSeparator,
 * Toolbar / ToolbarGroup / ToolbarSeparator / ToolbarButton / ToolbarLink.
 */
import { Schema } from "effect"
import type { Feedback } from "@mapletechlabs/tessera"
import { kitComponent, type KitNode } from "../component.ts"
import { kitStyles } from "../style/index.ts"

export type ButtonVariant =
	| "default"
	| "outline"
	| "secondary"
	| "ghost"
	| "destructive"
	| "destructive-outline"
	| "link"

export type ButtonSize =
	| "xs"
	| "sm"
	| "default"
	| "lg"
	| "xl"
	| "icon-xs"
	| "icon-sm"
	| "icon"
	| "icon-lg"
	| "icon-xl"

export interface ButtonProps {
	readonly label?: string | undefined
	readonly variant?: ButtonVariant | undefined
	readonly size?: ButtonSize | undefined
	readonly disabled?: boolean | undefined
	readonly loading?: boolean | undefined
	readonly selected?: boolean | undefined
	readonly expanded?: boolean | undefined
	/** What a press feels like on a phone, where it is not that of any button. */
	readonly feedback?: Feedback | undefined
	readonly href?: string | undefined
	readonly ariaLabel?: string | undefined
	readonly leading?: KitNode<any> | undefined
	readonly trailing?: KitNode<any> | undefined
	readonly children?: KitNode<any> | undefined
}

export const Button = kitComponent<
	ButtonProps,
	{
		readonly press: typeof Schema.Void
		readonly longPress: typeof Schema.Void
		readonly hover: Schema.Struct<{ readonly active: typeof Schema.Boolean }>
	}
>({
	name: "Button",
	events: {
		press: Schema.Void,
		longPress: Schema.Void,
		hover: Schema.Struct({ active: Schema.Boolean }),
	},
	view: (h, p, on) => {
		const isDisabled = Boolean(p.disabled || p.loading)
		let el = h.pressable
			.style(kitStyles.button({ variant: p.variant ?? "default", size: p.size ?? "default" }))
			.disabled(isDisabled)
			.label(p.ariaLabel ?? p.label)
		const feedback = p.feedback ?? (p.variant === "destructive" ? "warning" : undefined)
		if (feedback !== undefined) el = el.feedback(feedback)
		if (p.selected !== undefined) el = el.selected(p.selected)
		if (p.expanded !== undefined) el = el.expanded(p.expanded)
		if (p.href) el = el.href(p.href)
		if (on.press) el = el.on("press", () => on.press?.())
		if (on.longPress) el = el.on("longPress", () => on.longPress?.())
		if (on.hover) el = el.on("hover", (e) => on.hover?.(e))
		return el.children(
			p.loading ? Spinner({ size: "sm" }) : p.leading,
			p.label !== undefined && h.text(p.label),
			p.children,
			p.trailing,
		)
	},
})

export type BadgeVariant =
	| "default"
	| "secondary"
	| "outline"
	| "destructive"
	| "error"
	| "info"
	| "success"
	| "warning"

export type BadgeSize = "sm" | "default" | "lg"

export interface BadgeProps {
	readonly label?: string | undefined
	readonly variant?: BadgeVariant | undefined
	readonly size?: BadgeSize | undefined
	readonly pill?: boolean | undefined
	readonly leading?: KitNode<any> | undefined
	readonly trailing?: KitNode<any> | undefined
	readonly children?: KitNode<any> | undefined
}

export const Badge = kitComponent<BadgeProps>({
	name: "Badge",
	view: (h, p) =>
		h.box
			.style(
				kitStyles.badge({
					variant: p.variant ?? "default",
					size: p.size ?? "default",
					...(p.pill ? { pill: true } : {}),
				}),
			)
			.children(p.leading, p.label !== undefined && h.text(p.label), p.children, p.trailing),
})

export interface KbdProps {
	readonly keys?: string | undefined
	readonly children?: KitNode<any> | undefined
}

export const Kbd = kitComponent<KbdProps>({
	name: "Kbd",
	view: (h, p) =>
		h.box
			.style(kitStyles.kbd)
			.children(p.keys !== undefined && h.text(p.keys), p.children),
})

export interface KbdGroupProps {
	readonly keys?: readonly string[] | undefined
	readonly children?: KitNode<any> | undefined
}

export const KbdGroup = kitComponent<KbdGroupProps>({
	name: "KbdGroup",
	view: (h, p) =>
		h.box
			.style(kitStyles.kbdGroup)
			.children(
				p.keys?.map((k, idx) => Kbd({ key: `${k}-${idx}`, keys: k })),
				p.children,
			),
})

export interface LabelProps {
	readonly text?: string | undefined
	readonly required?: boolean | undefined
	readonly disabled?: boolean | undefined
	readonly children?: KitNode<any> | undefined
}

export const Label = kitComponent<LabelProps>({
	name: "Label",
	view: (h, p) =>
		h.box
			.style(kitStyles.stack({ axis: "horizontal", gap: 1, align: "center" }))
			.children(
				p.text !== undefined &&
					h.text
						.style(kitStyles.text({ role: "label", ...(p.disabled ? { disabled: true } : {}) }))
						.children(p.text),
				p.children,
				p.required && h.text.style(kitStyles.text({ role: "label", tone: "destructive" })).children("*"),
			),
})

export interface SeparatorProps {
	readonly orientation?: "horizontal" | "vertical" | undefined
	readonly label?: string | undefined
}

export const Separator = kitComponent<SeparatorProps>({
	name: "Separator",
	view: (h, p) =>
		p.label && (p.orientation ?? "horizontal") === "horizontal"
			? h.box
					.style(kitStyles.separatorRow)
					.children(
						h.box.style(kitStyles.separatorLine),
						h.text.style(kitStyles.text({ role: "xs", tone: "muted" })).children(p.label),
						h.box.style(kitStyles.separatorLine),
					)
			: h.box.style(kitStyles.separator({ orientation: p.orientation ?? "horizontal" })),
})

export interface SkeletonProps {
	readonly shape?: "line" | "block" | "circle" | "pill" | undefined
	readonly label?: string | undefined
}

export const Skeleton = kitComponent<SkeletonProps>({
	name: "Skeleton",
	view: (h, p) =>
		h.box
			.label(p.label ?? "Loading")
			.style(kitStyles.skeleton({ shape: p.shape ?? "line" })),
})

export interface SpinnerProps {
	readonly size?: "xs" | "sm" | "default" | "lg" | undefined
	readonly label?: string | undefined
}

export const Spinner = kitComponent<SpinnerProps>({
	name: "Spinner",
	view: (h, p) =>
		h.box
			.label(p.label ?? "Loading")
			.style(kitStyles.spinner({ size: p.size ?? "default" }))
			.children(h.text("◌")),
})

export interface ToggleProps {
	readonly label?: string | undefined
	readonly pressed?: boolean | undefined
	readonly disabled?: boolean | undefined
	readonly variant?: "default" | "outline" | undefined
	readonly size?: "sm" | "default" | "lg" | undefined
	readonly ariaLabel?: string | undefined
	readonly children?: KitNode<any> | undefined
}

export const Toggle = kitComponent<
	ToggleProps,
	{ readonly change: Schema.Struct<{ readonly pressed: typeof Schema.Boolean }> }
>({
	name: "Toggle",
	events: { change: Schema.Struct({ pressed: Schema.Boolean }) },
	view: (h, p, on) => {
		const pressed = Boolean(p.pressed)
		let el = h.pressable
			.style(kitStyles.toggle({ variant: p.variant ?? "default", size: p.size ?? "default" }))
			.disabled(Boolean(p.disabled))
			.selected(pressed)
			.label(p.ariaLabel ?? p.label)
		if (on.change) el = el.on("press", () => on.change?.({ pressed: !pressed }))
		return el.children(p.label !== undefined && h.text(p.label), p.children)
	},
})

export interface ToggleGroupProps {
	readonly orientation?: "horizontal" | "vertical" | undefined
	readonly variant?: "default" | "outline" | undefined
	readonly label?: string | undefined
	readonly children?: KitNode<any> | undefined
}

export const ToggleGroup = kitComponent<ToggleGroupProps>({
	name: "ToggleGroup",
	view: (h, p) =>
		h.box
			.label(p.label)
			.style(
				kitStyles.toggleGroup({
					orientation: p.orientation ?? "horizontal",
					variant: p.variant ?? "default",
				}),
			)
			.children(p.children),
})

export const ToggleGroupItem = Toggle
export const ToggleGroupSeparator = kitComponent<{ readonly orientation?: "horizontal" | "vertical" | undefined }>({
	name: "ToggleGroupSeparator",
	view: (_, p) => Separator({ orientation: p.orientation ?? "vertical" }),
})

export interface ToolbarProps {
	readonly orientation?: "horizontal" | "vertical" | undefined
	readonly label?: string | undefined
	readonly children?: KitNode<any> | undefined
}

export const Toolbar = kitComponent<ToolbarProps>({
	name: "Toolbar",
	view: (h, p) =>
		h.box
			.label(p.label ?? "Toolbar")
			.style(kitStyles.toolbar({ orientation: p.orientation ?? "horizontal" }))
			.children(p.children),
})

export interface ToolbarGroupProps {
	readonly children?: KitNode<any> | undefined
}

export const ToolbarGroup = kitComponent<ToolbarGroupProps>({
	name: "ToolbarGroup",
	view: (h, p) => h.box.style(kitStyles.toolbarGroup).children(p.children),
})

export const ToolbarSeparator = kitComponent<{ readonly orientation?: "horizontal" | "vertical" | undefined }>({
	name: "ToolbarSeparator",
	view: (_, p) => Separator({ orientation: p.orientation ?? "vertical" }),
})

export const ToolbarButton = kitComponent<
	ButtonProps,
	{
		readonly press: typeof Schema.Void
		readonly longPress: typeof Schema.Void
		readonly hover: Schema.Struct<{ readonly active: typeof Schema.Boolean }>
	}
>({
	name: "ToolbarButton",
	events: {
		press: Schema.Void,
		longPress: Schema.Void,
		hover: Schema.Struct({ active: Schema.Boolean }),
	},
	view: (_, p, on) => Button({ variant: p.variant ?? "ghost", size: p.size ?? "sm", ...p }, on),
})

export interface ToolbarLinkProps {
	readonly label?: string | undefined
	readonly href: string
	readonly disabled?: boolean | undefined
	readonly children?: KitNode<any> | undefined
}

export const ToolbarLink = kitComponent<ToolbarLinkProps, { readonly press: typeof Schema.Void }>({
	name: "ToolbarLink",
	events: { press: Schema.Void },
	view: (_, p, on) =>
		Button(
			{
				variant: "link",
				size: "sm",
				href: p.href,
				label: p.label,
				disabled: p.disabled,
				children: p.children,
			},
			on,
		),
})
