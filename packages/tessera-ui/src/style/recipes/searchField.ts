import { defineRecipe } from "../recipe.ts"
import type { FieldWidth, SearchFieldStyle } from "../../vocabulary/sets.ts"

/**
 * `searchField` (`search-field.styles.ts`): a leading search icon in the field's fill; while empty,
 * a `shortcut` key cap at its end (the kit's `kbd`, `pk0-search-hint`). The focus edge and halo on
 * the field are the renderer's (`controls/styles.ts`), as the text field's.
 *
 * `bare`: a command field, the whole header of the surface it is in: no box, no glyph, title-sized
 * text, a scope `token` before it and the suggestion's `completion` after the caret, in fainter ink.
 */
export const searchField = defineRecipe<
	{ readonly width: FieldWidth; readonly style: SearchFieldStyle },
	never,
	"icon" | "token" | "input" | "completion" | "shortcut"
>(
	{
		primitive: "searchField",
		parts: { icon: "part", token: "part", input: "part", completion: "part", shortcut: "part" },
		base: {
			root: {
				layout: "row",
				align: "center",
				fill: true,
				// Its input's intrinsic width must not hold the field itself wider than the row either.
				minWidth: "0",
				gap: "2",
				radius: "lg",
				// The kit input's transparent hairline: the paddings below are less it.
				borderWidth: "hairline",
				borderColor: "transparent",
				background: "field",
				paddingX: { step: "3", lessBorder: true },
				transition: "fast",
			},
			parts: {
				icon: { size: "5", color: "muted-fg", shrink: false },
				input: {
					grow: true,
					// An input's intrinsic width (about 20 characters) must not hold the field wider than
					// its row: beside a button the field gives way, as today's `w-full` input does.
					minWidth: "0",
					color: "fg",
					text: "body",
					background: "transparent",
					// The kit's input pads from inside its own hairline: its text sits 1px further in.
					paddingStart: "px",
					paddingY: { step: "2.5", lessBorder: true },
				},
				// A scope: a quiet pill in the field's own line.
				token: {
					layout: "inline-row",
					align: "center",
					shrink: false,
					nowrap: true,
					text: "caption",
					strong: true,
					color: "fg-2",
					background: "wash-strong",
					radius: "md",
					paddingX: "1.5",
					paddingY: "0.5",
				},
				// In the input's own text role, so it continues the typed line; the renderer places it.
				completion: { text: "body", color: "muted-fg", nowrap: true },
				// The customers kit's key cap (`kbd` `sm`), hidden on a phone; the renderer pins it 8px from the end.
				shortcut: {
					hidden: true,
					text: "micro",
					align: "center",
					justify: "center",
					nowrap: true,
					strong: true,
					background: "bg",
					borderWidth: "hairline",
					borderColor: "border",
					radius: "sm",
					shadow: "xs",
					paddingX: "1",
					minHeight: "4.5",
					minWidth: "4.5",
					color: "fg-3",
				},
			},
			regular: {
				root: { paddingX: { step: "2.5", lessBorder: true }, gap: "1.5" },
				parts: {
					icon: { size: "4" },
					input: { paddingY: { step: "1.5", lessBorder: true }, leading: "6" },
					shortcut: { layout: "inline-row" },
				},
			},
			states: { hover: { root: { background: "field-hover" } } },
		},
		options: {
			style: {
				default: "field",
				values: {
					field: {},
					bare: {
						root: { background: "transparent", paddingX: "0", gap: "2", radius: "none" },
						parts: {
							icon: { hidden: true },
							input: { text: "title", paddingY: "0" },
							completion: { text: "title" },
						},
						regular: {
							root: { paddingX: "0", gap: "2" },
							parts: { input: { paddingY: "0", leading: "7" } },
						},
						states: { hover: { root: { background: "transparent" } } },
					},
				},
			},
			width: {
				default: "auto",
				values: {
					auto: {},
					narrow: { root: { width: "36", shrink: false } },
					// `w-64 max-md:w-full`: the row's width on the compact size class.
					regular: { regular: { root: { width: "64", shrink: false } } },
				},
			},
		},
	},
)
