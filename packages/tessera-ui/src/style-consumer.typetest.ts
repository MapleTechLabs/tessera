import { ui, hazelSystem, hazelBuilder as b, hazelTokens } from "@mapletechlabs/tessera-ui/hazel"
import {
	linkSheets,
	compileTheme,
	compileLinkedTheme,
	px,
	defineTokens,
	type CompiledTheme,
	type CompileThemeOptions,
	extendSystem,
} from "@mapletechlabs/tessera/style"
import { bindRune } from "@mapletechlabs/tessera/rune"
import { generateJson, readJson } from "@mapletechlabs/tessera/json"
import { generateCss } from "@mapletechlabs/tessera/css"
import { generateSwift } from "@mapletechlabs/tessera/swift"
import { Effect } from "effect"

export const style = ui.styles("menu", "x", { parts: { panel: { material: "floating", padding: px(5) } } })
export const p = Effect.runSync(linkSheets(ui.pack({ styles: [style] })))
export const theme = Effect.runSync(compileTheme(p, { colorMode: "symbolic" }))
export const attrs = bindRune(theme).current(ui.query("menu", { styles: style, part: "panel" }))
export const css = Effect.runSync(
	generateJson(p).pipe(Effect.flatMap(readJson), Effect.flatMap((linked) => generateCss(linked))),
)
export const swift = Effect.runSync(generateSwift(p))

const save = ui.styles("button", "save", { parts: { icon: { opacity: 0.3 } } })
// @ts-expect-error Rune needs an explicitly symbolic theme
bindRune(Effect.runSync(compileTheme(hazelSystem)))
// @ts-expect-error contextual typing must not change the default
const implicit: CompiledTheme<"symbolic"> = Effect.runSync(compileTheme(hazelSystem))
// @ts-expect-error explicit type arguments must supply the matching mode
compileTheme<"symbolic">(hazelSystem)
declare const maybe: { colorMode?: "symbolic" }
// @ts-expect-error the mode must be present
bindRune(Effect.runSync(compileTheme(hazelSystem, maybe)))
// @ts-expect-error motion option typo
ui.recipe("sheet", { motion: { exit: [{ motion: "dropOut", part: "panel", when: { plcement: "top" } }] } })
// @ts-expect-error no option axes on menu
ui.styles("menu", "x", { variants: { typo: { x: {} } } })
// @ts-expect-error menu cannot be conditioned on an option
ui.styles("menu", "x", { rules: [{ when: { options: { typo: "x" } }, root: { opacity: 0.1 } }] })
// @ts-expect-error part states need an owner
ui.styles("button", "x", { rules: [{ when: { all: ["hover"] }, root: { opacity: 0.1 } }] })
// @ts-expect-error misspelled part in patch
b.extendRecipe(save, { base: { parts: { icno: { opacity: 1 } } } })
// @ts-expect-error size must belong to button
b.extendRecipe(save, { options: { size: { values: { gigantic: { root: { opacity: 1 } } } } } })
const q = ui.query("button", { options: { size: "small" } })
// @ts-expect-error returned options are readonly
if (q.options) q.options.size = "large"
// @ts-expect-error the part state map is readonly too
if (q.partStates) q.partStates.icon = ["pressed"]
// @ts-expect-error a style needs a stable identifier
ui.styles("button", "", {})
// @ts-expect-error the root does not have a surface name
ui.surface("", {})
// @ts-expect-error the control contract belongs to the design registry
ui.pack({ recipes: [b.defineRecipe({ primitive: "button", parts: { imaginary: "part" }, base: {} })] })
extendSystem(hazelSystem, {
	// @ts-expect-error an extension fallback must resolve to a color
	tokens: { material: { blur: { kind: "glass", variant: "regular", fallback: "missing" } } },
})
const pack = ui.pack({ styles: [save], surfaces: [ui.surface("dense", {})] })
pack.query("button", { styles: save, surface: "dense" })
// @ts-expect-error the surface is not installed
pack.query("button", { styles: save, surface: "deense" })
// @ts-expect-error the style is not installed
pack.query("menu", { styles: style })
// @ts-expect-error unknown extra size
ui.variants("button", "size", { large: 1, regular: 1, small: 1, xsmall: 1, toolbar: 1, bogus: 2 }, () => ({}))
// @ts-expect-error direct token lookup is closed
Effect.runSync(compileTheme(hazelSystem)).resolveColor("misspelled")
// @ts-expect-error linked packs retain token names
theme.resolvePair("misspelled")
// @ts-expect-error compileLinkedTheme retains token names too
compileLinkedTheme(p).resolvePair("misspelled")
const extra = extendSystem(hazelSystem, {
	tokens: {
		color: { extra: { light: { literal: "#fff" }, dark: { literal: "#000" } } },
		material: { spark: { kind: "glass", variant: "clear", fallback: "extra" } },
	},
})
Effect.runSync(compileTheme(extra)).resolveColor("extra")
// @ts-expect-error an extension still has a closed color domain
Effect.runSync(compileTheme(extra)).resolveColor("absent")
const symbolicOptions: CompileThemeOptions<"symbolic"> = { colorMode: "symbolic" }
bindRune(Effect.runSync(compileTheme(hazelSystem, symbolicOptions)))
// @ts-expect-error a symbolic options object must provide a mode
const missingMode: CompileThemeOptions<"symbolic"> = {}
defineTokens({
	...hazelTokens,
	// @ts-expect-error token declarations check material fallbacks too
	material: { bad: { kind: "glass", variant: "regular", fallback: "missing" } },
})
// @ts-expect-error a sheet motion cannot select a nonexistent placement
ui.recipe("sheet", { motion: { exit: [{ motion: "dropOut", when: { placement: "toop" } }] } })
b.extendRecipe(save, {
	base: { parts: { icon: { opacity: 0.1 } } },
	options: { size: { values: { small: { root: { opacity: 1 } } } } },
})
ui.recipe("sheet", { motion: { exit: [{ motion: "dropOut", when: {} }] } })
