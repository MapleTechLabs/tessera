import { Schema } from "effect"
import { defineElement, flag, text } from "./vocabulary/spec.ts"

/**
 * Rows that a search field picks from while it keeps the focus: a command menu, or suggestions. The rows are
 * pressables, and the highlighted one is `selected`. `src/web/options.ts` draws it.
 */
export const options = defineElement({
	content: "elements",
	props: {
		label: text,
		/** The field stands in the same box. Left out, it is the one of the dialog around. */
		beside: flag,
	},
	events: {
		/** The row under the pointer, which should become the highlighted one. */
		point: Schema.Struct({ index: Schema.Int }),
	},
})
