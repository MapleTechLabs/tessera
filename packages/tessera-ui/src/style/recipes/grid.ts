import { density } from "@mapletechlabs/tessera/style/density"
import { defineRecipe } from "../recipe.ts"
import type { GridColumns, GridCompactColumns, StackDensity } from "../../vocabulary/sets.ts"

/**
 * `ts:grid`: children in equal columns, the kit's card grids (`grid gap-4 md:grid-cols-2`,
 * KPI rows `grid-cols-3 gap-3`). Its gap is its `density`, as a stack's. The column tracks (one column
 * on compact, or two or four with `compact`; `columns` from regular, `auto` as many 16rem tracks as fit) are
 * the web renderer's.
 */
export const grid = defineRecipe<
	{ readonly columns: GridColumns; readonly density: StackDensity; readonly compact: GridCompactColumns },
	never,
	never
>({
	primitive: "grid",
	parts: {},
	base: { root: { fill: true } },
	options: {
		columns: {
			default: "auto",
			values: { auto: {}, "2": {}, "3": {}, "4": {}, aside: {} },
		},
		compact: { default: "1", values: { "1": {}, "2": {}, "4": {} } },
		density,
	},
})
