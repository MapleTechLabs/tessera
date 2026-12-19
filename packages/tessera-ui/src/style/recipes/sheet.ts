import { defineRecipe } from "../recipe.ts"
import type { SheetChrome, SheetPlacement, SheetStyle, SheetWidth } from "../../vocabulary/sets.ts"

/**
 * `ts:sheet`: a panel with a title row and a close button (the kit's `dialogCloseIconBase`); the
 * renderer places it by size class and style.
 */
export const sheet = defineRecipe<
	{
		readonly style: SheetStyle
		readonly width: SheetWidth
		readonly placement: SheetPlacement
		readonly chrome: SheetChrome
	},
	never,
	"panel" | "header" | "title" | "close" | "content"
>({
	primitive: "sheet",
	parts: {
		panel: "part",
		header: { kind: "part", in: "panel" },
		title: { kind: "part", in: "header" },
		close: { kind: "part", in: "header" },
		content: { kind: "part", in: "panel" },
	},
	base: {
		root: { layout: "contents" },
		parts: {
			panel: {
				layout: "column",
				rowGap: "4",
				paddingX: "4",
				paddingY: "4",
				// The open edge's corners are a dialog's and the palette's (`2xl` on a phone, `xl` from `sm`).
				radius: "2xl",
				borderWidth: "hairline",
				borderColor: "sheet-border",
				background: "overlay",
				color: "overlay-fg",
				shadow: "lg",
			},
			header: { layout: "row", align: "center", gap: "2" },
			title: { grow: true, truncate: true, text: "title", weight: "semibold" },
			close: {
				layout: "row",
				align: "center",
				justify: "center",
				size: "8",
				radius: "lg",
				color: "fg-2",
				shrink: false,
				transition: "fast",
			},
			content: { layout: "column", rowGap: "4" },
		},
		regular: {
			parts: {
				panel: { paddingX: "6", paddingY: "6", radius: "xl" },
				close: { size: "7", radius: "md" },
			},
		},
	},
	options: {
		style: {
			default: "panel",
			values: {
				panel: {},
				// Today's floating sheet: 16px in, `rounded-lg`, a ring over `bg-overlay` (the close
				// button and the hidden title are the renderer's).
				card: {
					parts: {
						panel: {
							rowGap: "0",
							paddingX: "4",
							paddingY: "4",
							radius: "lg",
							borderWidth: "none",
							background: "overlay",
							color: "overlay-fg",
							shadow: "sheet-card",
						},
					},
					regular: { parts: { panel: { paddingX: "4", paddingY: "4" } } },
				},
			},
		},
		// The panel's size and place are the renderer's (the top layer's geometry); these name them.
		width: { default: "regular", values: { regular: {}, narrow: {}, wide: {} } },
		placement: { default: "center", values: { center: {}, top: {} } },
		chrome: {
			default: "standard",
			values: {
				standard: {},
				none: {
					parts: { panel: { rowGap: "0", paddingX: "0", paddingY: "0" } },
					regular: { parts: { panel: { paddingX: "0", paddingY: "0" } } },
				},
			},
		},
	},
	motion: {
		enter: [
			{ motion: "slideUpIn", part: "panel", regular: "scaleIn" },
			{ motion: "slideUpIn", part: "panel", regular: "dropIn", when: { placement: "top" } },
			{ motion: "scrimIn", part: "panel", backdrop: true },
		],
		// It stays drawn until these end (`overlay.ts`), quicker than it came.
		exit: [
			{ motion: "slideDownOut", part: "panel", regular: "scaleOut" },
			{ motion: "slideDownOut", part: "panel", regular: "dropOut", when: { placement: "top" } },
			{ motion: "scrimOut", part: "panel", backdrop: true },
		],
	},
})
