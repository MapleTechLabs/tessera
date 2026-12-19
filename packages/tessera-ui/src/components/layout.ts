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
const inset = (kind?: string) => (kind === "page" ? 16 : kind === "bar" ? 12 : 0)

export const Stack = control("stack", (h, p) =>
	h.box
		.axis(p.axis === "horizontal" ? "horizontal" : "vertical")
		.gap(gaps[p.density ?? "regular"])
		.align(p.align ?? "stretch")
		.padding(inset(p.inset))
		.children(p.children),
)
export const Spacer = control("spacer", (h) => h.box.grow())
export const Scroll = control("scroll", (h, p) =>
	h.box
		.scroll(p.axis ?? "vertical")
		.padding(inset(p.inset))
		.children(p.children),
)
export const Frame = control("frame", (h, p) => h.box.styleSurface(p.surface).children(p.children, p.footer))
export const Divider = control("divider", (h, p) =>
	h.box.styleRole("divider").children(h.text(p.label ?? "────────")),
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
		.gap(8)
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
		.label(p.label)
		.on("reachStart", () => on.reachStart?.({}))
		.on("reachEnd", () => on.reachEnd?.({}))
		.children(
			p.refreshable &&
				h.pressable
					.disabled(!!p.refreshing)
					.on("press", () => on.refresh?.({}))
					.children(h.text(p.refreshing ? "Refreshing…" : "Refresh")),
			p.loadingStart && h.text("Loading…"),
			rows(h, p.children, p.reorderable ? on.move : undefined),
			(p.loading || p.loadingEnd) && h.text("Loading…"),
			p.overlay,
		),
)
export const ListDivider = control("listDivider", (h, p) =>
	h.text.strong(p.kind === "unread").children(p.label ?? (p.kind === "unread" ? "Unread" : "")),
)
export const Table = control("table", (h, p, on) =>
	h.box
		.label(p.label)
		.scroll("horizontal")
		.children(
			h.box
				.axis("horizontal")
				.gap(8)
				.children(
					p.selectable &&
						h.pressable
							.on("press", () => on.selectAll?.({ selected: true }))
							.children(h.text("Select all")),
					p.columns?.map((column) => {
						const sort =
							p.sort?.column === column.key
								? p.sort.direction === "ascending"
									? " ↑"
									: " ↓"
								: ""
						const label = h.text.strong().children(column.label + sort)
						return column.sortable
							? h.pressable
									.key(column.key)
									.on("press", () => on.sort?.({ column: column.key }))
									.children(label)
							: label.key(column.key)
					}),
				),
			p.loading && h.text("Loading…"),
			p.children,
		),
)
export const TableRow = control("tableRow", (h, p, on) =>
	h.box
		.axis("horizontal")
		.gap(8)
		.children(
			on.select &&
				h.pressable
					.disabled(!!p.disabled)
					.selected(!!p.selected)
					.on("press", () => on.select?.({ selected: !p.selected }))
					.children(h.text(p.selected ? "Deselect" : "Select")),
			on.press
				? h.pressable
						.label(p.title)
						.disabled(!!p.disabled)
						.on("press", () => on.press?.({}))
						.children(h.box.axis("horizontal").children(p.children))
				: p.children,
			p.actions,
		),
)
export const TableCell = control("tableCell", (h, p) => h.box.grow().label(p.column).children(p.children))
