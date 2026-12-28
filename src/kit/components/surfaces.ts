/**
 * Tessera Kit surfaces & data display components:
 * Card / CardHeader / CardTitle / CardDescription / CardAction / CardPanel / CardContent / CardFooter
 * CardFrame / CardFrameHeader / CardFrameTitle / CardFrameDescription / CardFrameAction / CardFrameFooter
 * Frame / FramePanel / FrameHeader / FrameTitle / FrameDescription / FrameFooter
 * Group / GroupText / GroupSeparator (and ButtonGroup* aliases)
 * Alert / AlertTitle / AlertDescription / AlertAction
 * Empty / EmptyHeader / EmptyMedia / EmptyTitle / EmptyDescription / EmptyContent
 * Avatar / AvatarImage / AvatarFallback / AvatarGroup / AvatarGroupCount
 * Progress / ProgressLabel / ProgressTrack / ProgressIndicator / ProgressValue
 * Meter / MeterLabel / MeterTrack / MeterIndicator / MeterValue
 * ScrollArea
 * Table / TableHeader / TableBody / TableFooter / TableRow / TableHead / TableCell / TableCaption
 */
import { Schema } from "effect"
import { kitComponent, type KitNode } from "../component.ts"
import { kitLayouts, kitStyles } from "../style/index.ts"
import { Separator } from "./primitives.ts"

// ---------------------------------------------------------------------------
// Card & CardFrame
// ---------------------------------------------------------------------------

export interface ContainerProps {
	readonly children?: KitNode<any> | undefined
}

export const Card = kitComponent<ContainerProps>({
	name: "Card",
	view: (h, p) => h.box.style(kitStyles.card).children(p.children),
})

export interface CardHeaderProps {
	readonly action?: KitNode<any> | undefined
	readonly children?: KitNode<any> | undefined
}

export const CardHeader = kitComponent<CardHeaderProps>({
	name: "CardHeader",
	view: (h, p) =>
		h.box
			.style(kitStyles.cardHeader)
			.children(
				h.box.style(kitStyles.cardHeaderText).children(p.children),
				p.action,
			),
})

export const CardTitle = kitComponent<{ readonly text?: string | undefined; readonly children?: KitNode<any> | undefined }>({
	name: "CardTitle",
	view: (h, p) =>
		p.text !== undefined
			? h.text.heading("3").style(kitStyles.text({ role: "title" })).children(p.text)
			: h.box.children(p.children),
})

export const CardDescription = kitComponent<{ readonly text?: string | undefined; readonly children?: KitNode<any> | undefined }>({
	name: "CardDescription",
	view: (h, p) =>
		p.text !== undefined
			? h.text.style(kitStyles.text({ role: "sm", tone: "muted" })).children(p.text)
			: h.box.children(p.children),
})

export const CardAction = kitComponent<ContainerProps>({
	name: "CardAction",
	view: (h, p) => h.box.style(kitStyles.stack({ axis: "horizontal", gap: 2, align: "center" })).children(p.children),
})

export const CardPanel = kitComponent<ContainerProps>({
	name: "CardPanel",
	view: (h, p) => h.box.style(kitStyles.cardPanel).children(p.children),
})

export const CardContent = CardPanel

export interface CardFooterProps {
	readonly bordered?: boolean | undefined
	readonly children?: KitNode<any> | undefined
}

export const CardFooter = kitComponent<CardFooterProps>({
	name: "CardFooter",
	view: (h, p) =>
		h.box
			.style(p.bordered ? kitStyles.cardFooterBordered : kitStyles.cardFooter)
			.children(p.children),
})

// ---------------------------------------------------------------------------
// Frame & CardFrame (Tessera Kit recessed outer container + elevated inner panels)
// ---------------------------------------------------------------------------

export const Frame = kitComponent<ContainerProps>({
	name: "Frame",
	view: (h, p) => h.box.style(kitStyles.frame).children(p.children),
})

export const FramePanel = kitComponent<ContainerProps>({
	name: "FramePanel",
	view: (h, p) => h.box.style(kitStyles.framePanel).children(p.children),
})

export interface FrameHeaderProps {
	readonly action?: KitNode<any> | undefined
	readonly children?: KitNode<any> | undefined
}

export const FrameHeader = kitComponent<FrameHeaderProps>({
	name: "FrameHeader",
	view: (h, p) =>
		h.box
			.style(kitStyles.frameHeader)
			.children(
				h.box.style(kitStyles.stack({ gap: 1 })).children(p.children),
				p.action,
			),
})

export const FrameTitle = kitComponent<{ readonly text?: string | undefined; readonly children?: KitNode<any> | undefined }>({
	name: "FrameTitle",
	view: (h, p) =>
		p.text !== undefined
			? h.text.heading("3").style(kitStyles.text({ role: "label", weight: "semibold" })).children(p.text)
			: h.box.children(p.children),
})

export const FrameDescription = kitComponent<{ readonly text?: string | undefined; readonly children?: KitNode<any> | undefined }>({
	name: "FrameDescription",
	view: (h, p) =>
		p.text !== undefined
			? h.text.style(kitStyles.text({ role: "xs", tone: "muted" })).children(p.text)
			: h.box.children(p.children),
})

export const FrameFooter = kitComponent<ContainerProps>({
	name: "FrameFooter",
	view: (h, p) => h.box.style(kitStyles.frameFooter).children(p.children),
})

export const CardFrame = Frame
export const CardFrameHeader = FrameHeader
export const CardFrameTitle = FrameTitle
export const CardFrameDescription = FrameDescription
export const CardFrameAction = CardAction
export const CardFrameFooter = FrameFooter

// ---------------------------------------------------------------------------
// Group / ButtonGroup
// ---------------------------------------------------------------------------

export interface GroupProps {
	readonly orientation?: "horizontal" | "vertical" | undefined
	readonly attached?: boolean | undefined
	readonly label?: string | undefined
	readonly children?: KitNode<any> | undefined
}

export const Group = kitComponent<GroupProps>({
	name: "Group",
	view: (h, p) =>
		h.box
			.label(p.label)
			.style(kitStyles.group({ orientation: p.orientation ?? "horizontal", attached: Boolean(p.attached) }))
			.children(p.children),
})

export const GroupText = kitComponent<{ readonly text?: string | undefined; readonly children?: KitNode<any> | undefined }>({
	name: "GroupText",
	view: (h, p) =>
		h.box
			.style(kitStyles.groupText)
			.children(p.text !== undefined && h.text(p.text), p.children),
})

export const GroupSeparator = kitComponent<{ readonly orientation?: "horizontal" | "vertical" | undefined }>({
	name: "GroupSeparator",
	view: (_, p) => Separator({ orientation: p.orientation ?? "vertical" }),
})

export const ButtonGroup = Group
export const ButtonGroupText = GroupText
export const ButtonGroupSeparator = GroupSeparator

// ---------------------------------------------------------------------------
// Alert
// ---------------------------------------------------------------------------

export type AlertVariant = "default" | "info" | "success" | "warning" | "error"

export interface AlertProps {
	readonly variant?: AlertVariant | undefined
	readonly title?: string | undefined
	readonly description?: string | undefined
	readonly icon?: KitNode<any> | undefined
	readonly action?: KitNode<any> | undefined
	readonly children?: KitNode<any> | undefined
}

export const Alert = kitComponent<AlertProps>({
	name: "Alert",
	view: (h, p) =>
		h.box
			.style(kitStyles.alert({ variant: p.variant ?? "default" }))
			.children(
				p.icon,
				h.box
					.style(kitStyles.alertBody)
					.children(
						p.title !== undefined && h.text.style(kitStyles.text({ role: "label", tone: "inherit", weight: "semibold" })).children(p.title),
						p.description !== undefined && h.text.style(kitStyles.text({ role: "sm", tone: "inherit" })).children(p.description),
						p.children,
					),
				p.action,
			),
})

export const AlertTitle = kitComponent<{ readonly text?: string | undefined; readonly children?: KitNode<any> | undefined }>({
	name: "AlertTitle",
	view: (h, p) =>
		p.text !== undefined
			? h.text.style(kitStyles.text({ role: "label", tone: "inherit", weight: "semibold" })).children(p.text)
			: h.box.children(p.children),
})

export const AlertDescription = kitComponent<{ readonly text?: string | undefined; readonly children?: KitNode<any> | undefined }>({
	name: "AlertDescription",
	view: (h, p) =>
		p.text !== undefined
			? h.text.style(kitStyles.text({ role: "sm", tone: "inherit" })).children(p.text)
			: h.box.children(p.children),
})

export const AlertAction = kitComponent<ContainerProps>({
	name: "AlertAction",
	view: (h, p) => h.box.style(kitStyles.stack({ axis: "horizontal", gap: 2, align: "center" })).children(p.children),
})

// ---------------------------------------------------------------------------
// Empty
// ---------------------------------------------------------------------------

export const Empty = kitComponent<ContainerProps>({
	name: "Empty",
	view: (h, p) => h.box.style(kitStyles.empty).children(p.children),
})

export const EmptyHeader = kitComponent<ContainerProps>({
	name: "EmptyHeader",
	view: (h, p) => h.box.style(kitStyles.emptyHeader).children(p.children),
})

export const EmptyMedia = kitComponent<{
	readonly variant?: "default" | "icon" | undefined
	readonly symbol?: string | undefined
	readonly children?: KitNode<any> | undefined
}>({
	name: "EmptyMedia",
	view: (h, p) =>
		h.box
			.style(kitStyles.emptyMedia({ variant: p.variant ?? "icon" }))
			.children(p.symbol !== undefined && h.text(p.symbol), p.children),
})

export const EmptyTitle = kitComponent<{ readonly text?: string | undefined; readonly children?: KitNode<any> | undefined }>({
	name: "EmptyTitle",
	view: (h, p) =>
		p.text !== undefined
			? h.text.heading("3").style(kitStyles.text({ role: "title", align: "center" })).children(p.text)
			: h.box.children(p.children),
})

export const EmptyDescription = kitComponent<{ readonly text?: string | undefined; readonly children?: KitNode<any> | undefined }>({
	name: "EmptyDescription",
	view: (h, p) =>
		p.text !== undefined
			? h.text.style(kitStyles.text({ role: "sm", tone: "muted", align: "center" })).children(p.text)
			: h.box.children(p.children),
})

export const EmptyContent = kitComponent<ContainerProps>({
	name: "EmptyContent",
	view: (h, p) => h.box.style(kitStyles.emptyContent).children(p.children),
})

// ---------------------------------------------------------------------------
// Avatar & AvatarGroup
// ---------------------------------------------------------------------------

export type AvatarSize = "xs" | "sm" | "default" | "lg" | "xl"

function computeInitials(name?: string): string {
	if (!name) return "?"
	const words = name.trim().split(/\s+/).filter(Boolean)
	if (words.length === 0) return "?"
	return words
		.slice(0, 2)
		.map((w) => w[0] ?? "")
		.join("")
		.toUpperCase()
}

export interface AvatarProps {
	readonly name?: string | undefined
	readonly src?: string | undefined
	readonly fallback?: string | undefined
	readonly size?: AvatarSize | undefined
	readonly shape?: "circle" | "square" | undefined
	readonly children?: KitNode<any> | undefined
}

export const Avatar = kitComponent<AvatarProps>({
	name: "Avatar",
	view: (h, p) =>
		h.box
			.label(p.name)
			.style(kitStyles.avatar({ size: p.size ?? "default", shape: p.shape ?? "circle" }))
			.children(
				p.children ??
					(p.src
						? h.image.src(p.src).alt(p.name ?? "")
						: h.text(p.fallback ?? computeInitials(p.name))),
			),
})

export const AvatarImage = kitComponent<{ readonly src: string; readonly alt?: string | undefined }>({
	name: "AvatarImage",
	view: (h, p) => h.image.src(p.src).alt(p.alt ?? ""),
})

export const AvatarFallback = kitComponent<{ readonly text: string }>({
	name: "AvatarFallback",
	view: (h, p) => h.text.style(kitStyles.text({ role: "xs", weight: "medium" })).children(p.text),
})

export const AvatarGroup = kitComponent<ContainerProps>({
	name: "AvatarGroup",
	view: (h, p) => h.box.style(kitStyles.avatarGroup).children(p.children),
})

export const AvatarGroupCount = kitComponent<{ readonly count: number }>({
	name: "AvatarGroupCount",
	view: (h, p) => h.box.style(kitStyles.avatarGroupCount).children(h.text(`+${p.count}`)),
})

// ---------------------------------------------------------------------------
// Progress
// ---------------------------------------------------------------------------

export interface ProgressProps {
	readonly value?: number | undefined
	readonly max?: number | undefined
	readonly indeterminate?: boolean | undefined
	readonly label?: string | undefined
	readonly showValue?: boolean | undefined
	readonly children?: KitNode<any> | undefined
}

export const ProgressLabel = kitComponent<{ readonly text: string }>({
	name: "ProgressLabel",
	view: (h, p) => h.text.style(kitStyles.text({ role: "label" })).children(p.text),
})

export const ProgressValue = kitComponent<{ readonly text: string }>({
	name: "ProgressValue",
	view: (h, p) => h.text.style(kitStyles.text({ role: "xs", tone: "muted", numeric: true })).children(p.text),
})

export const ProgressIndicator = kitComponent<{ readonly percent: number }>({
	name: "ProgressIndicator",
	view: (h, p) => h.box.style(kitStyles.progressIndicator(p.percent)),
})

export const ProgressTrack = kitComponent<ContainerProps>({
	name: "ProgressTrack",
	view: (h, p) => h.box.style(kitStyles.progressTrack).children(p.children),
})

export const Progress = kitComponent<ProgressProps>({
	name: "Progress",
	view: (h, p) => {
		const max = p.max && p.max > 0 ? p.max : 100
		const clamped = Math.max(0, Math.min(max, p.value ?? 0))
		const pct = p.indeterminate ? 35 : Math.round((clamped / max) * 100)
		return h.box
			.label(p.label)
			.style(kitStyles.progressRoot)
			.children(
				p.children ?? [
					(p.label !== undefined || p.showValue) &&
						h.box.style(kitStyles.progressHeader).children(
							p.label !== undefined && ProgressLabel({ text: p.label }),
							p.showValue && !p.indeterminate && ProgressValue({ text: `${pct}%` }),
						),
					ProgressTrack({ children: ProgressIndicator({ percent: pct }) }),
				],
			)
	},
})

// ---------------------------------------------------------------------------
// Meter
// ---------------------------------------------------------------------------

export type MeterTone = "default" | "success" | "warning" | "error" | "info"

export interface MeterProps {
	readonly value: number
	readonly min?: number | undefined
	readonly max?: number | undefined
	readonly low?: number | undefined
	readonly high?: number | undefined
	readonly optimum?: number | undefined
	readonly tone?: MeterTone | undefined
	readonly label?: string | undefined
	readonly valueText?: string | undefined
	readonly children?: KitNode<any> | undefined
}

function resolveMeterTone(p: MeterProps): MeterTone {
	if (p.tone) return p.tone
	const { value, low, high, optimum } = p
	if (low === undefined && high === undefined) return "default"
	if (optimum !== undefined) {
		if (high !== undefined && value >= high) return optimum >= high ? "success" : "error"
		if (low !== undefined && value <= low) return optimum <= low ? "success" : "error"
		return "warning"
	}
	if (high !== undefined && value >= high) return "error"
	if (low !== undefined && value <= low) return "warning"
	return "success"
}

export const MeterLabel = ProgressLabel
export const MeterValue = ProgressValue

export const MeterTrack = kitComponent<ContainerProps>({
	name: "MeterTrack",
	view: (h, p) => h.box.style(kitStyles.meterTrack).children(p.children),
})

export const MeterIndicator = kitComponent<{ readonly percent: number; readonly tone?: MeterTone | undefined }>({
	name: "MeterIndicator",
	view: (h, p) =>
		h.box.style(kitStyles.meterIndicator({ tone: p.tone ?? "default" }), kitStyles.meterWidth(p.percent)),
})

export const Meter = kitComponent<MeterProps>({
	name: "Meter",
	view: (h, p) => {
		const min = p.min ?? 0
		const max = p.max ?? 100
		const span = max > min ? max - min : 1
		const pct = Math.round((Math.max(min, Math.min(max, p.value)) - min) / span * 100)
		const tone = resolveMeterTone(p)
		return h.box
			.label(p.label)
			.style(kitStyles.progressRoot)
			.children(
				p.children ?? [
					(p.label !== undefined || p.valueText !== undefined) &&
						h.box.style(kitStyles.progressHeader).children(
							p.label !== undefined && MeterLabel({ text: p.label }),
							MeterValue({ text: p.valueText ?? `${pct}%` }),
						),
					MeterTrack({ children: MeterIndicator({ percent: pct, tone }) }),
				],
			)
	},
})

// ---------------------------------------------------------------------------
// ScrollArea
// ---------------------------------------------------------------------------

export interface ScrollAreaProps {
	readonly orientation?: "vertical" | "horizontal" | undefined
	readonly label?: string | undefined
	readonly children?: KitNode<any> | undefined
}

export const ScrollArea = kitComponent<
	ScrollAreaProps,
	{
		readonly reachStart: typeof Schema.Void
		readonly reachEnd: typeof Schema.Void
	}
>({
	name: "ScrollArea",
	events: { reachStart: Schema.Void, reachEnd: Schema.Void },
	view: (h, p, on) => {
		let box = h.box
			.scroll(p.orientation ?? "vertical")
			.label(p.label)
			.style(kitLayouts.fullWidth)
		if (on.reachStart) box = box.on("reachStart", () => on.reachStart?.())
		if (on.reachEnd) box = box.on("reachEnd", () => on.reachEnd?.())
		return box.children(p.children)
	},
})

// ---------------------------------------------------------------------------
// Table
// ---------------------------------------------------------------------------

export interface TableProps {
	readonly variant?: "default" | "frame" | undefined
	readonly label?: string | undefined
	readonly children?: KitNode<any> | undefined
}

export const Table = kitComponent<TableProps>({
	name: "Table",
	view: (h, p) =>
		h.box
			.role("table")
			.label(p.label)
			.scroll("horizontal")
			.style(kitStyles.tableContainer({ variant: p.variant ?? "default" }))
			.children(p.children),
})

export const TableHeader = kitComponent<ContainerProps>({
	name: "TableHeader",
	view: (h, p) => h.box.style(kitStyles.tableHeader).children(p.children),
})

/** With many rows, build each one with `h.lazy`, so a change to one row leaves the others alone. See "Many rows" in the README. */
export const TableBody = kitComponent<ContainerProps>({
	name: "TableBody",
	view: (h, p) => h.box.style(kitStyles.tableBody).children(p.children),
})

export const TableFooter = kitComponent<ContainerProps>({
	name: "TableFooter",
	view: (h, p) => h.box.style(kitStyles.tableFooter).children(p.children),
})

export interface TableRowProps {
	readonly selected?: boolean | undefined
	readonly head?: boolean | undefined
	/** Highlights the row on hover. Pair it with a `TableCell` that handles `press`. */
	readonly interactive?: boolean | undefined
	readonly label?: string | undefined
	readonly children?: KitNode<any> | undefined
}

export const TableRow = kitComponent<TableRowProps>({
	name: "TableRow",
	view: (h, p) =>
		h.box
			.role("row")
			.label(p.label)
			.style(
				kitStyles.tableRow({
					interactive: Boolean(p.interactive),
					selected: Boolean(p.selected),
					head: Boolean(p.head),
				}),
			)
			.children(p.children),
})

const cellAlign = {
	start: kitLayouts.justifyStart,
	center: kitLayouts.justifyCenter,
	end: kitLayouts.justifyEnd,
} as const

export interface TableHeadProps {
	readonly text?: string | undefined
	readonly sort?: "asc" | "desc" | "none" | undefined
	readonly align?: "start" | "center" | "end" | undefined
	readonly children?: KitNode<any> | undefined
}

export const TableHead = kitComponent<TableHeadProps, { readonly sort: typeof Schema.Void }>({
	name: "TableHead",
	events: { sort: Schema.Void },
	view: (h, p, on) => {
		const indicator = p.sort === "asc" ? " ↑" : p.sort === "desc" ? " ↓" : ""
		const content =
			p.text !== undefined
				? h.text
						.style(kitStyles.text({ role: "xs", tone: "muted", weight: "medium", align: p.align ?? "start" }))
						.children(`${p.text}${indicator}`)
				: p.children
		const head = h.box
			.role("columnheader")
			.sort(p.sort === "asc" ? "ascending" : p.sort === "desc" ? "descending" : undefined)
			.style(kitStyles.tableCell, cellAlign[p.align ?? "start"])
		if (on.sort) {
			return head.children(
				h.pressable
					.label(p.text)
					.style(kitStyles.tableCell, cellAlign[p.align ?? "start"])
					.on("press", () => on.sort?.())
					.children(content),
			)
		}
		return head.children(content)
	},
})

export interface TableCellProps {
	readonly text?: string | undefined
	readonly muted?: boolean | undefined
	readonly numeric?: boolean | undefined
	readonly align?: "start" | "center" | "end" | undefined
	/** Names the button when the cell handles `press`. */
	readonly label?: string | undefined
	readonly selected?: boolean | undefined
	readonly disabled?: boolean | undefined
	readonly children?: KitNode<any> | undefined
}

/** On the web a `press` handler covers the whole row, so give it to one cell per row. */
export const TableCell = kitComponent<TableCellProps, { readonly press: typeof Schema.Void }>({
	name: "TableCell",
	events: { press: Schema.Void },
	view: (h, p, on) => {
		const cell = h.box.style(kitStyles.tableCell, cellAlign[p.align ?? "start"]).children(
			p.text !== undefined &&
				h.text
					.style(
						kitStyles.text({
							role: "sm",
							tone: p.muted ? "muted" : "default",
							align: p.align ?? "start",
							...(p.numeric ? { numeric: true } : {}),
						}),
					)
					.children(p.text),
			p.children,
		)
		if (!on.press) return cell.role("cell")
		return h.box
			.role("cell")
			.style(kitStyles.tableCell)
			.children(
				h.pressable
					.label(p.label)
					.disabled(Boolean(p.disabled))
					.selected(p.selected)
					.style(kitStyles.tableCellPress)
					.on("press", () => on.press?.())
					.children(cell, h.box.style(kitStyles.tableRowHitArea)),
			)
	},
})

export const TableCaption = kitComponent<{ readonly text: string }>({
	name: "TableCaption",
	view: (h, p) => h.text.style(kitStyles.tableCaption).children(p.text),
})
