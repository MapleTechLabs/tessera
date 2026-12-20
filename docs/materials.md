# Materials

A material selects translucent backdrop paint for an element. Hazel provides `hazelTokens.material.floating` (regular glass over the `overlay` fallback) and `hazelTokens.material.elevated` (regular glass over the `surface` fallback). Both derive from semantic colors, so they follow active light/dark color schemes and scoped themes automatically.

```ts
import { hazelTokens } from "@mapletechlabs/tessera-ui/hazel"
import { bindRune } from "@mapletechlabs/tessera/rune"
import { createEngine, createStyles, createTheme } from "@mapletechlabs/tessera/style"

const t = hazelTokens

const workspace = createStyles({
	menuPanel: { material: t.material.floating, radius: 12, padding: 5 },
	palette: { material: t.material.floating, radius: t.radius.xl },
	sidebar: { material: t.material.elevated },
	find: { material: t.material.floating, radius: t.radius.full },
})

const compact = createTheme(t, {
	name: "compact",
	material: {
		floating: { kind: "glass", variant: "clear", fallback: t.color.surface },
	},
})

const symbolic = createEngine(t, { colorMode: "symbolic" })
const rune = bindRune(symbolic, { glass: true })
const panelAttrs = rune.current(workspace.menuPanel, { theme: compact })
```

Attach the style to any element with `.style(workspace.menuPanel)` and scope overrides with `.theme(compact)`.

Define additional keys under `material` in `defineTokens(...)` / `.extend((t, p) => ...)`. Each value specifies `kind: "glass"`, `variant: "regular" | "clear" | "tinted"`, a `fallback` color, and an optional `tint` color. Use an opaque `fallback` color for Reduce Transparency. A composed style or state block can switch material tokens or set `material: null` to clear the material and reveal the cascaded solid `background`.

## Renderer contract

- **Web (`WebHost` & `@mapletechlabs/tessera/css`)**: Starts with the solid `fallback` background. Under `@supports (backdrop-filter: blur(1px))` when `prefers-reduced-transparency` and `forced-colors` are inactive (coordinated via CSS space-toggle variables `--ts-glass-on`/`--ts-glass-off`), applies a tinted `color-mix(...)` backdrop filter on the same element. Corner radii clip the backdrop automatically.
- **SwiftUI (`Sources/Tessera` & `@mapletechlabs/tessera/swift`)**: `TesseraStyleModifier` renders `.regularMaterial` / `.ultraThinMaterial` / tinted glass (with the themed fallback when Reduce Transparency is enabled or on fallback paths). Generated Swift exposes `HazelTheme.material("floating", theme: .dense)` with typed `variant`, `fallback`, and optional `tint`.
- **Rune (`@mapletechlabs/tessera/rune`)**: `bindRune(symbolicEngine, { glass, reduceTransparency })` always emits `materialToken`, `materialVariant`, and `materialFallback` (plus `materialTint` when configured). With `glass: false` (the default) or `reduceTransparency: true`, `fill` receives the fallback color. With `glass: true` and transparency enabled, `material: "glass"` is emitted and `fill` is omitted. Call `rune.current(style, context)` when interaction states switch materials.
