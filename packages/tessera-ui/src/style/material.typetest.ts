import { controls, ui, hazelSystem } from "./hazel/index.ts"
import { extendSystem } from "@mapletechlabs/tessera/style/index"

export function materialTypes() {
	// @ts-expect-error unknown material key
	ui.styles(controls.menu, "misspelled", { parts: { panel: { material: "flaoting" } } })
	ui.surface("invalid", {
		// @ts-expect-error unknown fallback color
		material: { floating: { kind: "glass", variant: "clear", fallback: "frosted" } },
	})
	extendSystem(hazelSystem, {
		tokens: { material: { toolbar: { kind: "glass", variant: "regular", fallback: "surface" } } },
		configure: (b) => ({
			recipes: [
				b.role("custom", { material: "toolbar" }),
				b.role("preset", { material: "floating" }),
				// @ts-expect-error merged token keys remain closed
				b.role("typo", { material: "unknown" }),
			],
		}),
	})
}
