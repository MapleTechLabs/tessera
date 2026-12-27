/**
 * Rows that are made as someone gets near them, for a list or a grid that is longer than a screen.
 *
 * A row that nobody has been near stands as a blank box, so the page is about as long as it will be. A browser
 * makes the rest while it has nothing else to do, which leaves its "Find" whole. On a server, where nothing says
 * what is near, every row is made.
 */
import * as UiSchema from "@effect/ui/UiSchema"
import type * as View from "@effect/ui/View"
import { Schema } from "effect"
import { compose, NearRange, screen } from "./primitives.ts"
import type { StyleInput } from "./style/style.ts"
import type { NoTextContent } from "./vocabulary/Tessera.ts"

const Message = UiSchema.TaggedEnum({ NearedRows: NearRange.fields })

/** Whether the host says what is near, as a browser and a script in a `TesseraScript` do. */
const tellsWhatIsNear = () => "IntersectionObserver" in globalThis || "__tessera" in globalThis

/** Keeps which rows someone was near. The view, and all in it, is that of whoever has the rows. */
const Near = screen({
	name: "NearRows",
	props: Schema.Struct({ count: Schema.Int, start: Schema.Int, size: Schema.Int }),
	/** Groups of `size` rows, counted from the top, besides those it starts with. */
	model: Schema.Array(Schema.Int),
	message: Message,
}).make({
	init: () => [],
	update: {
		NearedRows: ({ model, props: { count, start, size } }, { first, last }) => {
			const added: Array<number> = []
			const end = Math.min(last, count - 1)
			for (let group = Math.floor(Math.max(first, 0) / size); group * size <= end; group++)
				if ((group + 1) * size > start && !model.includes(group)) added.push(group)
			return added.length === 0 ? model : [...model, ...added]
		},
	},
	parts: (p, groups) => {
		const seen = new Set(groups)
		const isWhole = !tellsWhatIsNear()
		return {
			isMade: (row: number) => isWhole || row < p.props.start || seen.has(Math.floor(row / p.props.size)),
			// SAFETY: the vocabulary decodes what the host tells of `near` as a `NearRange`.
			watched: p.part((box) => box.on("near", (rows) => Message.NearedRows(rows as typeof NearRange.Type))),
		}
	},
})

/** A row that is made when it is needed, by `nearRow`. */
export interface NearRow<Msg, R = never> {
	readonly make: () => NoTextContent<Msg, R>
	/** Two rows made by the same function of the same arguments are the same row. */
	readonly by: Function
	readonly item: object
	readonly rest: ReadonlyArray<unknown>
}

/**
 * Says how to make a row, for `nearRows`. As with `h.lazy`, `make` is declared outside the view, depends only on
 * its arguments, and is called again only when one of them changes. The first is the item the row shows. What it
 * returns needs a key.
 */
export const nearRow = <A extends object, Rest extends ReadonlyArray<unknown>, Msg, R = never>(
	make: (item: A, ...rest: Rest) => NoTextContent<Msg, R>,
	item: A,
	...rest: Rest
): NearRow<Msg, R> => ({ make: () => make(item, ...rest), by: make, item, rest })

interface Made {
	readonly rest: ReadonlyArray<unknown>
	readonly content: unknown
}

/** What was made of each item, by the function that did. It goes when the item does. */
const made = new WeakMap<Function, WeakMap<object, Made>>()

const contentOf = <Msg, R>({ make, by, item, rest }: NearRow<Msg, R>): NoTextContent<Msg, R> => {
	let ofItems = made.get(by)
	if (ofItems === undefined) made.set(by, (ofItems = new WeakMap()))
	const last = ofItems.get(item)
	if (last?.rest.length === rest.length && last.rest.every((arg, at) => arg === rest[at]))
		// SAFETY: the same function made it, so it is content of `Msg` and `R` too.
		return last.content as NoTextContent<Msg, R>
	const content = make()
	ofItems.set(item, { rest, content })
	return content
}

export interface NearRowsOptions<Msg, R> {
	/** Tells it apart from its siblings, as the key of any child component. */
	readonly key: string
	/** Each from `nearRow`. */
	readonly rows: ReadonlyArray<NearRow<Msg, R>>
	/** The layout of the box that holds them. */
	readonly style: StyleInput
	/** The style of the box that stands in for a row. The page stays still where it is as large as one. */
	readonly blank: StyleInput
	readonly label?: string | undefined
	/** How many rows to begin with: a screen of them, or 0 further down the page. 12 when left out. */
	readonly start?: number | undefined
	/** How many rows are made together later on. 12 when left out. */
	readonly size?: number | undefined
}

/**
 * A box whose rows are made as someone gets near them.
 *
 * ```ts
 * nearRows(h, { key: "cards", rows: cards.map((card) => nearRow(cardRow, card)), style: styles.grid, blank: styles.blank })
 * ```
 */
export const nearRows = <Msg, R = never>(
	h: View.HelperBase<Msg, unknown>,
	{ key, rows, style, blank, label, start = 12, size = 12 }: NearRowsOptions<Msg, R>,
): View.Child<Msg, R> =>
	Near(h, {
		key,
		// Groups of none would never reach the last row.
		props: { count: rows.length, start, size: Math.max(1, Math.trunc(size)) },
		view: ({ isMade, watched }) =>
			compose<Msg>()((box) => {
				let hasBlanks = false
				const children = rows.map((row, at) => {
					if (isMade(at)) return contentOf(row)
					hasBlanks = true
					return box.box.key(`blank${at}`).style(blank)
				})
				const list = box.box.label(label).style(style).children(children)
				return hasBlanks ? watched(list) : list
			}),
	})
