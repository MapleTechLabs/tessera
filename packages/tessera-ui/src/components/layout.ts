import { uiStyles } from "../style.ts"
import { control, rows } from "./control.ts"

export const Stack = control("stack", (h, p) =>
	h.box
		.style(
			uiStyles.stack({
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
		.style(uiStyles.stack({ density: "none", ...(p.inset ? { inset: p.inset } : {}) }))
		.children(p.children),
)
export const Frame = control("frame", (h, p) =>
	h.box.style(uiStyles.frame({ surface: p.surface ?? "none" })).children(p.children, p.footer),
)
export const Divider = control("divider", (h, p) =>
	p.label
		? h.box
				.style(uiStyles.dividerRow)
				.children(
					h.box.style(uiStyles.dividerLine),
					h.text.style(uiStyles.text({ role: "caption", tone: "muted" })).children(p.label),
					h.box.style(uiStyles.dividerLine),
				)
		: h.box.style(uiStyles.divider),
)
export const Grid = control("grid", (h, p) =>
	h.box
		.columns(Number(p.columns) || 2)
		.style(uiStyles.spacing({ density: p.density ?? "regular" }))
		.children(p.children),
)
export const List = control("list", (h, p, on) =>
	h.box
		.scroll("vertical")
		.style(uiStyles.stack({ density: "tight" }))
		.label(p.label)
		.on("reachStart", () => on.reachStart?.({}))
		.on("reachEnd", () => on.reachEnd?.({}))
		.children(
			p.refreshable &&
				h.pressable
					.style(uiStyles.button({ variant: "ghost", size: "small" }))
					.disabled(!!p.refreshing)
					.on("press", () => on.refresh?.({}))
					.children(h.text(p.refreshing ? "Refreshing…" : "Refresh")),
			p.loadingStart && h.text.style(uiStyles.text({ role: "caption", tone: "muted" })).children("Loading…"),
			rows(h, p.children, p.reorderable ? on.move : undefined),
			(p.loading || p.loadingEnd) &&
				h.text.style(uiStyles.text({ role: "caption", tone: "muted" })).children("Loading…"),
			p.overlay,
		),
)
export const ListDivider = control("listDivider", (h, p) =>
	h.text
		.style(
			uiStyles.text({
				role: "overline",
				tone: p.kind === "unread" ? "accent" : "muted",
				...(p.kind === "unread" ? { strong: true } : {}),
			}),
		)
		.children(p.label ?? (p.kind === "unread" ? "Unread" : "")),
)
export const Table = control("table", (h, p, on) =>
	h.box
		.role("table")
		.label(p.label)
		.scroll("horizontal")
		.style(uiStyles.stack({ density: "tight" }))
		.children(
			h.box
				.role("row")
				.style(uiStyles.stack({ axis: "horizontal", density: "compact", align: "center" }))
				.children(
					p.selectable &&
						h.box.role("columnheader").children(
							h.pressable
								.style(uiStyles.button({ variant: "ghost", size: "xsmall" }))
								.on("press", () => on.selectAll?.({ selected: true }))
								.children(h.text("Select all")),
						),
					p.columns?.map((column) => {
						const direction = p.sort?.column === column.key ? p.sort.direction : undefined
						const arrow = direction === "ascending" ? " ↑" : direction === "descending" ? " ↓" : ""
						const label = h.text
							.style(uiStyles.text({ role: "caption", tone: "muted", strong: true }))
							.children(column.label + arrow)
						return h.box.key(column.key).role("columnheader").sort(direction).grow().children(
							column.sortable
								? h.pressable
										.label(column.label)
										.style(uiStyles.button({ variant: "ghost", size: "xsmall" }))
										.on("press", () => on.sort?.({ column: column.key }))
										.children(label)
								: label,
						)
					}),
				),
			p.loading && h.box.role("row").children(h.box.role("cell").children(h.text("Loading…"))),
			p.children,
		),
)
export const TableRow = control("tableRow", (h, p, on) =>
	h.box
		.role("row")
		.style(uiStyles.listItem())
		.children(
			on.select &&
				h.box.role("cell").children(
					h.pressable
						.style(uiStyles.button({ variant: "ghost", size: "xsmall" }))
						.disabled(!!p.disabled)
						.selected(!!p.selected)
						.on("press", () => on.select?.({ selected: !p.selected }))
						.children(h.text(p.selected ? "Deselect" : "Select")),
				),
			on.press
				? h.box.role("cell").grow().children(
						h.pressable
							.label(p.title)
							.disabled(!!p.disabled)
							.on("press", on.press)
							.children(h.box.style(uiStyles.stack({ axis: "horizontal", density: "compact" })).children(p.children)),
					)
				: p.children,
			p.actions && h.box.role("cell").children(p.actions),
		),
)
export const TableCell = control("tableCell", (h, p) =>
	h.box.role("cell").grow().label(p.column).children(p.children),
)
