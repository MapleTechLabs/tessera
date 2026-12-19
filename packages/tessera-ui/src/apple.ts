/** Optional SwiftUI presentation hints. The core vocabulary never loads this module. */
import { Schema } from "effect"
import { annotation } from "./vocabulary/annotations.ts"

export const Symbol = annotation("apple.symbol", ["toggle"], Schema.String)
export const NavigationTitle = annotation(
	"apple.navigationTitle",
	["screen"],
	Schema.Literals(["automatic", "large", "inline"]),
)
export const ToolbarBackground = annotation(
	"apple.toolbarBackground",
	["screen"],
	Schema.Literals(["automatic", "visible", "hidden"]),
)
export const Detents = annotation(
	"apple.detents",
	["sheet", "dialog", "commandPalette"],
	Schema.NonEmptyArray(Schema.Literals(["medium", "large"])),
)
export const DragIndicator = annotation(
	"apple.dragIndicator",
	["sheet", "dialog", "commandPalette"],
	Schema.Literals(["automatic", "visible", "hidden"]),
)
