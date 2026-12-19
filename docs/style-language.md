# Styling Tessera controls

Define a style with `ui.styles`, include it in the pack used to build your host, and attach it with `.styles()`. The control supplies the valid parts, options and flags. Hazel supplies the token names.

```ts
import { controls, ui } from "@mapletechlabs/tessera-ui/hazel"
import { compileTheme, linkSheets, px } from "@mapletechlabs/tessera/style"

const dense = ui.surface("dense", { space: { "2": 5 }, duration: { fast: 75 } })
const save = ui.styles(controls.button, "settings.save", {
  root: { paddingX: "2", transition: "fast" },
  parts: { icon: { opacity: 0.8 } },
  rules: [
    { when: { self: ["hover"], without: ["selected"] }, parts: { icon: { opacity: 1 } } },
    { when: { self: ["pressed"] }, root: { scale: 0.98 } },
  ],
})
const menu = ui.styles(controls.menu, "settings.menu", {
  parts: { panel: { material: "floating", radius: px(12), padding: px(5) } },
})

const pack = ui.pack({ styles: [save, menu], surfaces: [dense] })
const program = linkSheets(pack)
const theme = compileTheme(program)
const icon = theme.resolve(pack.query("button", { styles: save, part: "icon", surface: "dense" }))
```

In a view with builder `h`, use the same style handle.

```ts
h.stack.styleSurface(dense).children(
  h.button.styles(save).variant("primary").label("Save").icon("check"),
)
```

Only `settings.save` crosses the UI wire as `styleRole`. Keep that name unique within the pack. `h.text.styles(save)` fails type checking. A control's own `.style("bare")` still selects its semantic variant. Use `.styleRole()` for an unbound role, including an app extension.

## Which declaration wins?

The linker expands shorthands to individual properties. In one declaration, a specific edge overrides an axis and the axis overrides all-edge padding. Across declarations, the last matching write to each property wins. For example, the following style sets both logical edges to five points in the dense surface.

```ts
const padded = ui.styles("button", "settings.padded",
  { root: { paddingStart: "4" } },
  { root: { paddingX: "2" } },
)
```

1. The control runs first. Built-in recipes apply base, options in declaration order, flags, compounds, states and explicit rules. Regular-size branches run next to the block they refine.
2. The attached style applies its base, variants and rules. Additional fragments follow in argument order, each with its own root, parts and rules. Declare variants in the first fragment.
3. An omitted property leaves the previous write intact. An explicit `null` on a clearable property removes it. For example, `maxWidth: null` removes a cap. `material: null` exposes the independently cascaded background.

Use a token key such as `"2"` for theme spacing, `px(5)` for a literal length and `pct(62)` for a relative size. Percentage constraints remain relative until the host knows the available space. Shape, shadow, fill and material can change independently. See [materials](materials.md) for glass, Reduce Transparency and exit behavior.

## State and part ownership

`self` requires all listed root states. `without` excludes any listed root state. Options, flags and size class further restrict a rule. A part condition applies only to its own box or descendants. Supply states for the actual ancestor instances of the box being rendered.

```ts
const choice = ui.styles("choiceGroup", "settings.choice", {
  rules: [{
    when: { part: "option", all: ["hover"], none: ["selected"] },
    parts: { mark: { opacity: 1 } },
  }],
})
const choicePack = ui.pack({ styles: [choice] })
const choices = compileTheme(choicePack)
const query = choicePack.query("choiceGroup", {
  styles: choice, part: "mark", partStates: { option: ["hover"] },
})
const { matches, writes, style } = choices.inspect(query)
```

Each trace entry includes the target, layer index, predicate, declarations and match result. `writes` retains clears and token references. `style` holds the evaluated values. The control and attached style share an inert policy. For instance, a disabled button ignores hover on the control and its descendants. A disabled owner also blocks its own interactions.

Prefer `pack.query` when you know the pack. It limits styles and surfaces to the ones supplied to `ui.pack`, checks handle identity at runtime and returns a readonly query. This catches a different pack’s same-named handle. Use `ui.query` to prepare a query before assembly. It checks the control contract but cannot verify installation.

For wire data, `resolveChecked` rejects unknown targets, roles, parts, flags, options, surfaces and states. Plain `resolve` allows absent recipes for partial hosts. `resolveInteractive` provides sparse patches with `set`, `cleared` and separate `ownerHovers` by part name. Use direct evaluation for simultaneous interactions beyond those shortcuts.

## Change a control or its environment

Use `ui.recipe` for a complete replacement of a control's presentation. It keeps the part hierarchy, option domains, defaults, inert states and motion bindings. Supply `motion` to replace the inherited bindings. An omitted variant contributes no presentation. A supplied variant must cover every value.

```ts
const size = ui.variants("button", "size", {
  large: 48, regular: 40, small: 32, xsmall: 24, toolbar: 28,
}, height => ({ root: { height: px(height) } }))
const button = ui.recipe("button", {
  root: { layout: "row", align: "center" },
  variants: { size },
  rules: [{ when: { flags: ["iconOnly"] }, root: { paddingX: "0" } }],
})
const product = ui.pack({ recipes: [button], styles: [save] })
```

A surface inherits from the root pack or a named parent through `ui.surface("child", overrides, { extends: "dense" })`. A stack of surface names selects the last known surface and its declared ancestry. Use `hazelBuilder.extendRecipe` to append writes under an existing predicate or `replaceRecipe` to change the whole recipe within a surface. The pack verifies that replacements preserve the registered parts, option domains, defaults, flags and inert states. Install a new registry to change a control’s contract.

A surface’s `colorScheme` is a renderer hint. The host chooses the active appearance. Keep the resolver’s `colorScheme`, the web host’s `.dark` scope and SwiftUI’s color scheme environment aligned. This also selects the light or dark fallback paint for materials.

Text roles provide defaults for each facet. An explicit size, weight, tracking or leading wins even if a later rule changes the role. Clearing that explicit facet with `null` restores the active role’s value. Clearing a line clamp restores the underlying layout, overflow and whitespace.

For another design system, use `defineTokens` and `createStyleBuilder(tokens)` from `/style`. Define the controls once with `builder.defineRecipe`, assemble them with `builder.defineSystem`, and pass the system plus its keyed recipe registry to `design(system, registry)`. Use `extendSystem` to add semantic tokens, extensions and explicit overrides to an existing pack.

## Build and inspect hosts

```ts
import { generateCss } from "@mapletechlabs/tessera/css"
import { generateSwift } from "@mapletechlabs/tessera/swift"
import { generateJson, readJson } from "@mapletechlabs/tessera/json"
import { inspectHost } from "@mapletechlabs/tessera/style"
import { bindRune, runePolicy } from "@mapletechlabs/tessera/rune"

const css = generateCss(program, { layers: true })
const swift = generateSwift(program, { namespace: "SettingsTheme" })
const restored = readJson(generateJson(program))
const symbolic = compileTheme(restored, { colorMode: "symbolic" })
const rune = bindRune(symbolic)
const panel = pack.query("menu", { styles: menu, part: "panel" })
const attrs = rune.current(panel)
const coverage = inspectHost(program, runePolicy(), { target: "menu", role: menu.target.name })
```

- **CSS** uses low-specificity predicates and separate layout and visibility properties. Surface-specific recipe replacement uses CSS `@scope`. The host supplies the control and structural part attributes. Use `groupHover` as a positive root predicate. The CSS generator rejects negated and part-owned group predicates because it cannot represent them faithfully.
- **Swift** generates typed writes and a self-contained evaluator. Call `SettingsTheme.Recipes.style(.primitive("menu"), role: "settings.menu", part: "panel", sizeClass: .regular)`. Pass the current surface to the lookup and set `.tesseraSurface(...)` on its subtree. Apply `.tesseraPaint(style, in: shape)` once. Read scoped font, weight, uppercase, numeric and metric defaults through `SettingsTheme.text(step, sizeClass, surface: surface)`. The host lays out the view and draws additional effects.
- **JSON** uses `kind: "tessera.styles"` and version 3. It preserves predicates, ordered writes, semantic references, surface deltas and motion bindings. `readJson` reconstructs a linked program after validating the artifact’s structure, finite numbers, references and integer fields. Pass the program directly to evaluators and generators. A compiled theme exposes `theme.program`. Keep the authoring pack separately if you plan to extend it. Decoded programs have dynamic token names. Only load trusted builds because host declarations can contain CSS.
- **Rune** requires an explicit `{ colorMode: "symbolic" }`. Omitting the mode always produces RGBA. Each binding owns one derived palette. Reuse `rune.attributes(query)` for supported interaction shortcuts. For other state combinations, evaluate `rune.current(query)` and replace the old attribute set. Publish `rune.palette.evaluateAll(liveColors, scheme)` after interning new colors and whenever the live palette changes. `inspectHost` with both `target` and `role` checks the combined writes for each part. Inspecting a role target alone returns findings marked `role-only`. The report considers possible writes across variants, so it may recommend snapshots conservatively. Use `strict: true` to reject unsupported operations. Fallbacks require the action described in the report.

For a concrete light/dark pair use `theme.resolvePair("fg")`. Symbolic mode can also return both schemes in one expression. `theme.withOverrides(...)` produces a new cache over the same program.

## Motion and verification

`program.motion("sheet", "exit", { part: "panel", options: { placement: "top" }, sizeClass: "regular", surface: "dense" })` selects the most specific matching binding, breaking ties in declaration order with the last match winning. Durations use effective surface tokens. Swift exposes the binding via `Motion.binding` and the regular-size track via `regular`.

The renderer owns event timing, reduced motion, measurement, cancellation and retention through exit. The experimental retained player uses a separate `tessera.slots` format. Its `presence` takes curves. Use `hostPresence` for a host that also consumes edge poses.

Run `bun run check` for strict type checking, public consumer declaration emission and tests. The project enables `exactOptionalPropertyTypes` and `noUncheckedIndexedAccess`. On macOS run `bun scripts/style-audit.ts --apple` to compile the generated Swift and check computed styles in WebKit. The [original API review](style-api-review.md) records the cases that motivated the rewrite.
