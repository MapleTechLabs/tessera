import { Effect } from "effect"
import { controls, ui, hazelBuilder, hazelSystem } from "./hazel/index.ts"
import type { H } from "../vocabulary/Tessera.ts"
import { compileTheme, extendSystem } from "@mapletechlabs/tessera/style/index"

export function contract(h: H<"save">) {
	const save = ui.styles(controls.button, "settings.save", {
		root: { paddingX: "2", transition: "fast" },
		parts: { icon: { opacity: 0.8 } },
		rules: [
			{
				when: {
					self: ["hover"],
					without: ["selected"],
					options: { variant: "primary" },
					flags: ["iconOnly"],
				},
				parts: { icon: { opacity: 1 } },
			},
			{ when: { self: ["pressed"] }, root: { scale: 0.98 } },
		],
	})
	h.button.styles(save).variant("primary").label("Save").icon("check").on("press", "save")
	const menu = ui.styles("menu", "workspace.menu", { parts: { panel: { material: "floating" } } })
	h.menu.styles(menu)
	h.text.styleRole(hazelBuilder.role("quiet", { opacity: 0.6 }))
	// @ts-expect-error a handle comes from ui.styles
	h.button.styles({ control: "button", target: { kind: "role", name: "save" } })
	ui.recipe("sheet", {
		motion: { exit: [{ motion: "dropOut", part: "panel", when: { placement: "top" } }] },
	})
	// @ts-expect-error motion part must belong to this control
	ui.recipe("sheet", { motion: { exit: [{ motion: "dropOut", part: "bogus" }] } })
	// @ts-expect-error a button style can only attach to buttons
	h.text.styles(save)
	// @ts-expect-error a bound handle must use the control-specific attachment
	h.text.styleRole(save)
	// @ts-expect-error unknown control
	ui.styles("buton", "x", {})
	// @ts-expect-error misspelled part
	ui.styles("button", "x", { parts: { icno: { opacity: 1 } } })
	// @ts-expect-error stack has no parts
	ui.styles("stack", "x", { parts: { oops: { opacity: 1 } } })
	// @ts-expect-error a variant scale must cover every button size
	ui.variants("button", "size", { large: 1 }, () => ({}))
	// @ts-expect-error unknown token
	ui.styles("button", "x", { root: { padding: "missing" } })
	// @ts-expect-error misspelled variant
	ui.styles("button", "x", { rules: [{ when: { options: { variant: "primray" } } }] })
	// @ts-expect-error wrong owner
	ui.styles("choiceGroup", "x", { rules: [{ when: { part: "bad", all: ["hover"] } }] })
	// @ts-expect-error wrong flag
	ui.query("button", { flags: ["foo"] })
	// @ts-expect-error wrong part
	ui.query("button", { part: "check" })
	// @ts-expect-error wrong options
	ui.query("button", { options: { size: "foo" } })
	// @ts-expect-error wrong style
	ui.query("text", { styles: save })
	const theme = Effect.runSync(compileTheme(ui.pack({ styles: [save] })))
	theme.resolve(ui.query("button", { styles: save, part: "icon", options: { size: "small" } }))
	// @ts-expect-error use resolvePair for an RGBA pair
	theme.resolveColor("fg", { colorScheme: "both" })
	// @ts-expect-error use symbolic mode for both
	theme.resolve({ target: "button", colorScheme: "both" })
	// @ts-expect-error alternate target spelling must also be checked
	hazelBuilder.defineRecipe({ target: { kind: "primitive", name: "buton" }, base: {} })
	const first = extendSystem(hazelSystem, { tokens: { space: { tiny: 1 } } })
	extendSystem(first, {
		configure: (b) => ({
			recipes: [
				b.role("good", { padding: "tiny" }),
				// @ts-expect-error still closed after repeated extension
				b.role("bad", { padding: "unknown" }),
			],
		}),
	})
}
