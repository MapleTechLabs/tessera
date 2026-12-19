# Materials

A material selects the paint for one box. Hazel provides `floating` (regular glass over the
`overlay` fallback) and `elevated` (regular glass with the `surface` fallback). Both use the
same semantic colors as ordinary surfaces, so they follow the active theme.

```ts
import { controls, ui } from "@mapletechlabs/tessera-ui/hazel"
import { bindRune } from "@mapletechlabs/tessera/rune"
import { compileTheme, px } from "@mapletechlabs/tessera/style"

const menu = ui.styles(controls.menu, "workspace.menu", {
	parts: { panel: { material: "floating", radius: px(12), padding: px(5) } },
})
const palette = ui.styles(controls.frame, "workspace.palette", {
	root: { material: "floating", radius: "xl" },
})
const sidebar = ui.styles(controls.frame, "workspace.sidebar", {
	root: { material: "elevated" },
})
const find = ui.styles(controls.frame, "workspace.find", {
	root: { material: "floating", radius: "full" },
})
const compact = ui.surface("compact", {
	material: { floating: { kind: "glass", variant: "clear", fallback: "surface" } },
})
const system = ui.pack({ styles: [menu, palette, sidebar, find], surfaces: [compact] })
const theme = compileTheme(system, { colorMode: "symbolic" })
const panel = system.query("menu", { styles: menu, part: "panel" })
const fallback = bindRune(theme).attributes(panel)
```

Attach the style to its control with `h.menu.styles(menu)` or `h.frame.styles(find)`.
The menu panel inherits the control's ordinary border and shadow. Its items keep their own
hover and pressed overlays. No global input or URL field style changes.

Define additional keys under `tokens.material` in a design pack. Each value specifies
`kind: "glass"`, `variant: "regular" | "clear"` and a fallback color. Use an opaque color
for Reduce Transparency. A rule can switch tokens or set `material: null` to restore the
cascaded solid background. Shape, clipping, color scheme and overlay paints remain independent.

## Renderer contract

- CSS starts with the fallback. Browsers that support backdrop filtering, color mixing and
  the transparency preference get a tinted backdrop on the same element when transparency
  is allowed and forced colors are off. Border radius shapes that backdrop.
- Generated SwiftUI exposes `.tesseraPaint(style, in: shape)`. With a compatible SDK and
  OS it uses native glass on macOS 26 or iOS 26 when enabled. Other hosts and Reduce
  Transparency use the themed fallback. Pass `nativeGlass: false` to disable glass.
- Rune bindings always send `materialToken`, `materialVariant` and `materialFallback`
  for a requested material. The default supplies `fill`. Enable
  `bindRune(theme, undefined, { glass: true, reduceTransparency })` only after the
  renderer supports `material: "glass"`. Native mode omits `fill`. Rebind on preference
  or capability changes. For rules switching materials by interaction state, use
  `binding.current(query)` with active states and replace the old attribute set.

The native Rune renderer still needs to implement the glass operation. Give the panel and
its contents one owner for clipping, stacking, opacity and removal. Animate the complete
surface through exit and dispose of it once the fade finishes. A separate cutout can
expose stale content during the transition.
