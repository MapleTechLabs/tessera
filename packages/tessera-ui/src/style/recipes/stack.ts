import { density } from "@mapletechlabs/tessera/style/density"
import { defineRecipe } from "../recipe.ts"
import type { StackAlign, StackAxis, StackDensity, StackInset } from "../../vocabulary/sets.ts"

/**
 * `ts:stack`: a column or row whose gap is its `density` (the kit's `gap-2`, `gap-4`, `gap-6`).
 * `align` places children across the axis; `inset` pads it as a page's gutter (`p-4`) or header
 * (`px-4 py-3`); `wrap` lets a row's children wrap; `regularOnly` draws it only at the regular size class;
 * `pinned` sticks it to its scroll area's bottom edge; `entering` plays its enter motion once.
 */
export const stack = defineRecipe<
	{
		readonly axis: StackAxis
		readonly density: StackDensity
		readonly align: StackAlign
		readonly inset: StackInset
	},
	"wrap" | "regularOnly" | "compactOnly" | "pinned",
	never
>({
	primitive: "stack",
	parts: {},
	base: { root: { layout: "column" } },
	options: {
		axis: {
			default: "vertical",
			values: {
				vertical: { root: { layout: "column" } },
				horizontal: { root: { layout: "row" } },
				// `p5-adaptive`: a stretched column on a phone, a centred row from the regular size class.
				reflow: { root: { layout: "column" }, regular: { root: { layout: "row", align: "center" } } },
			},
		},
		density,
		align: {
			default: "stretch",
			values: {
				stretch: {},
				start: { root: { align: "start" } },
				center: { root: { align: "center" } },
				// Its lines' text too (`pk0-evidence-lines`: today's `items-end text-right`).
				end: { root: { align: "end", textAlign: "end" } },
			},
		},
		inset: {
			default: "none",
			values: {
				none: {},
				page: { root: { paddingX: "4", paddingY: "4" } },
				bar: { root: { paddingX: "4", paddingY: "3" } },
			},
		},
	},
	flags: {
		wrap: { root: { wrap: true } },
		regularOnly: {},
		// Hidden again from the regular size class (`p5-adaptive`).
		compactOnly: {},
		// Its sticking is the renderer's; the recipe gives it the page's ground and room above.
		pinned: { root: { background: "bg", paddingTop: "4", paddingBottom: "2" } },
	},
	rules: [
		{ when: { flags: ["regularOnly"], sizeClass: "compact" }, root: { hidden: true } },
		{ when: { flags: ["compactOnly"], sizeClass: "regular" }, root: { hidden: true } },
	],
	// The renderer marks a flow step as entering once.
	motion: { enter: [{ motion: "stepIn" }] },
})
