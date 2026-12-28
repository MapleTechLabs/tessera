/**
 * Type-level checks, run by `bun run typecheck`: `h.lazy` rows go where elements go, and each
 * `@ts-expect-error` must stay an error, so a row that may be text never gets there.
 */
import { UiSchema, type View } from "@effect/ui"
import { screen, type Builders } from "@mapletechlabs/tessera"
import { Schema } from "effect"
import { kit, TableBody, TableCell, TableRow } from "@mapletechlabs/tessera/kit"

const Row = Schema.Struct({ id: Schema.String, name: Schema.String })
type Row = typeof Row.Type
const Msg = UiSchema.TaggedEnum({ Select: { id: Schema.String } })
type Msg = typeof Msg.Type
const parts = {
	props: Schema.Struct({}),
	model: Schema.Struct({ rows: Schema.Array(Row), selected: Schema.String }),
	message: Msg,
}

const tableRow = (_h: unknown, row: Row, selected: boolean) =>
	TableRow({
		key: row.id,
		selected,
		children: TableCell({ text: row.name }, { press: () => Msg.Select({ id: row.id }) }),
	})
/** A list of an app's own, whose rows are its children. */
const List = kit.component({ props: {}, children: "elements", view: (h, props) => h.box.children(props.children) })
const item = (h: Builders<Msg>, row: Row, selected: boolean) =>
	h.pressable.key(row.id).selected(selected).on("press", Msg.Select({ id: row.id })).children(h.text(row.name))
const box = (h: Builders<Msg>, row: Row) =>
	h.box.key(row.id).children(h.pressable.on("press", Msg.Select({ id: row.id })).children(h.text(row.name)))
const maybeText = (_h: unknown, row: Row, selected: boolean): View.Node<Msg> =>
	selected ? { _tag: "Text", text: row.name } : { _tag: "Outlet", name: row.id }
const otherMessage = (h: Builders<{ readonly _tag: "Other" }>, row: Row) =>
	h.pressable.on("press", { _tag: "Other" }).children(h.text(row.name))

const init = () => ({ rows: [], selected: "" })

export const kitTable = kit.screen({ name: "KitTable", ...parts }).make({
	init,
	update: { Select: ($, { id }) => $.evolve({ selected: id }) },
	view: (h, m) =>
		h.box.children(
			TableBody({ children: m.rows.map((row) => h.lazy(tableRow, row, row.id === m.selected)) }),
			// @ts-expect-error a row that may be text does not go in a table
			TableBody({ children: m.rows.map((row) => h.lazy(maybeText, row, row.id === m.selected)) }),
			// @ts-expect-error the row's arguments are typed
			TableBody({ children: m.rows.map((row) => h.lazy(tableRow, row, m.selected)) }),
		),
})

export const listAndBox = screen({ name: "ListAndBox", ...parts }).make({
	init,
	update: { Select: ($, { id }) => $.evolve({ selected: id }) },
	view: (h, m) =>
		h.box.children(
			List({ children: m.rows.map((row) => h.lazy(item, row, row.id === m.selected)) }),
			h.box.children(m.rows.map((row) => h.lazy(box, row))),
			// @ts-expect-error a row that may be text does not go in a list
			List({ children: m.rows.map((row) => h.lazy(maybeText, row, row.id === m.selected)) }),
			// @ts-expect-error nor straight in a box
			h.box.children(m.rows.map((row) => h.lazy(maybeText, row, row.id === m.selected))),
			// @ts-expect-error a row sends this screen's messages
			h.box.children(m.rows.map((row) => h.lazy(otherMessage, row))),
			// Text still goes where text goes.
			h.text.children(m.rows.map((row) => h.lazy(maybeText, row, false))),
		),
})
