import { hazelStyles } from "../style/hazel/index.ts"
import { control, rows } from "./control.ts"
import type { StackDensity } from "../vocabulary/options.ts"

const gaps = {
	tight: 2,
	snug: 6,
	compact: 8,
	cozy: 12,
	regular: 16,
	relaxed: 24,
	none: 0,
	loose: 20,
} satisfies Record<StackDensity, number>

export const Stack = control("stack", (h, p) =>
	h.box
		.style(
			hazelStyles.stack({
				axis: p.axis ?? "vertical",
				density: p.density ?? "regular",
				align: p.align ?? "stretch",
				...(p.inset ? { inset: p.inset } : {}),
			}),
		)
		.children(p.children),
)
export const Spacer = control("spacer", (h) => h.box.grow())
export const Scroll = control("scroll", (h, p) =>
	h.box
		.scroll(p.axis ?? "vertical")
		.style(hazelStyles.stack({ density: "none", ...(p.inset ? { inset: p.inset } : {}) }))
		.children(p.children),
)
export const Frame = control("frame", (h, p) =>
	h.box.style(hazelStyles.frame({ surface: p.surface ?? "none" })).children(p.children, p.footer),
)
export const Divider = control("divider", (h, p) =>
	p.label
		? h.box
				.style(hazelStyles.dividerRow)
				.children(
					h.box.style(hazelStyles.dividerLine),
					h.text.style(hazelStyles.text({ role: "caption", tone: "muted" })).children(p.label),
					h.box.style(hazelStyles.dividerLine),
				)
		: h.box.style(hazelStyles.divider),
)
export const Grid = control("grid", (h, p) =>
	h.box
		.columns(Number(p.columns) || 2)
		.gap(gaps[p.density ?? "regular"])
		.children(p.children),
)
export const CallStage = control("callStage", (h, p) =>
	h.box
		.label(p.label)
		.style(hazelStyles.stack({ density: "compact" }))
		.children(
			p.header,
			h.box.columns(p.layout === "gallery" || !p.layout ? 2 : 1).children(p.tiles),
			p.strip,
			p.controls,
		),
)
export const List = control("list", (h, p, on) =>
	h.box
		.scroll("vertical")
		.style(hazelStyles.stack({ density: "tight" }))
		.label(p.label)
		.on("reachStart", () => on.reachStart?.({}))
		.on("reachEnd", () => on.reachEnd?.({}))
		.children(
			p.refreshable &&
				h.pressable
					.style(hazelStyles.button({ variant: "ghost", size: "small" }))
					.disabled(!!p.refreshing)
					.on("press", () => on.refresh?.({}))
					.children(h.text(p.refreshing ? "Refreshing…" : "Refresh")),
			p.loadingStart && h.text.style(hazelStyles.text({ role: "caption", tone: "muted" })).children("Loading…"),
			rows(h, p.children, p.reorderable ? on.move : undefined),
			(p.loading || p.loadingEnd) &&
				h.text.style(hazelStyles.text({ role: "caption", tone: "muted" })).children("Loading…"),
			p.overlay,
		),
)
export const ListDivider = control("listDivider", (h, p) =>
	h.text
		.style(
			hazelStyles.text({
				role: "overline",
				tone: p.kind === "unread" ? "accent" : "muted",
				...(p.kind === "unread" ? { strong: true } : {}),
			}),
		)
		.children(p.label ?? (p.kind === "unread" ? "Unread" : "")),
)
export const Table = control("table", (h, p, on) =>
	h.box
		.label(p.label)
		.scroll("horizontal")
		.style(hazelStyles.stack({ density: "tight" }))
		.children(
			h.box
				.style(hazelStyles.stack({ axis: "horizontal", density: "compact", align: "center" }))
				.children(
					p.selectable &&
						h.pressable
							.style(hazelStyles.button({ variant: "ghost", size: "xsmall" }))
							.on("press", () => on.selectAll?.({ selected: true }))
							.children(h.text("Select all")),
					p.columns?.map((column) => {
						const sort =
							p.sort?.column === column.key
								? p.sort.direction === "ascending"
									? " ↑"
									: " ↓"
								: ""
						const label = h.text
							.style(hazelStyles.text({ role: "caption", tone: "muted", strong: true }))
							.children(column.label + sort)
						return column.sortable
							? h.pressable
									.key(column.key)
									.style(hazelStyles.button({ variant: "ghost", size: "xsmall" }))
									.on("press", () => on.sort?.({ column: column.key }))
									.children(label)
							: label.key(column.key)
					}),
				),
			p.loading && h.text.style(hazelStyles.text({ role: "caption", tone: "muted" })).children("Loading…"),
			p.children,
		),
)
export const TableRow = control("tableRow", (h, p, on) =>
	h.box
		.style(hazelStyles.listItem())
		.children(
			on.select &&
				h.pressable
					.style(hazelStyles.button({ variant: "ghost", size: "xsmall" }))
					.disabled(!!p.disabled)
					.selected(!!p.selected)
					.on("press", () => on.select?.({ selected: !p.selected }))
					.children(h.text(p.selected ? "Deselect" : "Select")),
			on.press
				? h.pressable
						.label(p.title)
						.disabled(!!p.disabled)
						.on("press", () => on.press?.({}))
						.children(h.box.style(hazelStyles.stack({ axis: "horizontal", density: "compact" })).children(p.children))
				: p.children,
			p.actions,
		),
)
export const TableCell = control("tableCell", (h, p) => h.box.grow().label(p.column).children(p.children))
