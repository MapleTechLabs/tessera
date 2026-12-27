# Styling in Tessera

Tessera's styling API combines **StyleX** (typed token references, deterministic atomic composition, scoped themes) with **Tamagui** (flat interaction/responsive keys, typed `variants(...)`, and zero-boilerplate authoring).

There is no global style registry, no `pack` step, and no build plugin required. Define tokens once, author local styles right next to your views, and attach them with `.style(...)`, `.theme(...)`, and `.group(...)`.

```ts
import { alpha, createStyles, createTheme, defineTokens, dynamic, variants } from "@mapletechlabs/tessera/style"

// 1. Define tokens once (use `.extend((t, p) => ...)` for derived semantic tokens)
const t = defineTokens({
  palette: { white: "#ffffff", purple600: "#6938ef" },
  space: { 0: 0, 1: 4, 2: 8, 3: 12, 4: 16 },
  radius: { sm: 4, lg: 8, full: 9999 },
  duration: { fast: 150 },
  easing: { out: [0.23, 1, 0.32, 1] },
  weight: { regular: 400, strong: 500, semibold: 600 },
  text: { body: { compact: { size: 16, lineHeight: 24 }, regular: { size: 14, lineHeight: 20 } } },
})
  .extend((_, p) => ({
    color: {
      bg: { light: p.white, dark: "#18181b" },
      fg: { light: "#18181b", dark: "#fafafa" },
      primary: p.purple600,
    },
  }))
  .extend((t) => ({
    color: {
      fgSubtle: alpha(t.color.fg, 0.09),
    },
    material: {
      floating: { kind: "glass", variant: "regular", fallback: t.color.bg },
    },
  }))

// 2. Define sparse delta themes (derived tokens recompute transitively)
const dense = createTheme(t, { name: "dense", space: { 2: 5 }, duration: { fast: 75 } })

// 3. Author co-located styles (`style` = always value, `variants` = always callable, `dynamic` = runtime values)
const s = createStyles({
  card: {
    layout: "column",
    gap: t.space[2],
    padding: t.space[4],
    background: t.color.bg,
    radius: t.radius.lg,
    regular: { padding: 20 },
  },
  icon: {
    opacity: 0.8,
    groupHover: { opacity: 1 },
  },
  button: variants({
    base: {
      layout: "inline-row",
      align: "center",
      gap: t.space[2],
      paddingX: t.space[2],
      radius: t.radius.lg,
      transition: { property: ["colors", "transform"], duration: t.duration.fast, easing: t.easing.out },
      press: { scale: 0.98 },
      disabled: { opacity: 0.5 },
    },
    variants: {
      intent: {
        primary: { background: t.color.primary, color: "#ffffff" },
        ghost: { background: "transparent", color: t.color.fg, hover: { background: t.color.fgSubtle } },
      },
      pill: { true: { radius: t.radius.full } },
    },
    defaultVariants: { intent: "primary" },
  }),
  progressFill: dynamic((pct: number) => ({ width: `${pct}%` })),
})

// 4. Attach directly to any view (compose freely; falsy entries ignored)
h.box
  .theme(dense)
  .style(s.card)
  .children(
    h.pressable
      .group()
      .style(s.button({ intent: "primary", pill: true }), props.style)
      .on("press", emit.save)
      .children(h.text("Save")),
    h.box.style(s.progressFill(progress)),
  )
```

## Five primitives to learn

| Function | Returns | Purpose |
| --- | --- | --- |
| `defineTokens(defs)` + `.extend((t, p) => ...)` | `TokenSystem<S>` | Typed token references (`t.color.primary`, `t.space[2]`, `t.material.floating`). Bare numbers are always logical px; `"62%"` is always a percent. |
| `createTheme(base, overrides \| (t, p) => overrides)` | `Theme<S>` | Sparse delta theme overrides (object or callback with palette access, nestable, extendable via `.extend(...)`, transitively recomputes derived `color`/`material`/`shadow`). |
| `style(def)` | `Style` | Always returns an immutable, normalized style value. It is worked out on first use; in development also as it is defined, so a mistake shows where it was made. The definition must not change afterwards. |
| `variants(def)` | `(props?) => Style` | Always returns a memoized callable supporting `base`, `variants`, `defaultVariants`, `compoundVariants`, and `VariantProps<typeof fn>`. |
| `dynamic(fn)` | `(...args) => Style` | Runtime-computed values (progress widths, virtual scroll offsets) applied via inline CSS variables on Web (zero CSS rule leaks) and directly on SwiftUI. |

`createStyles(map)` groups any mix of plain style definitions, `variants(...)`, and `dynamic(...)` into one co-located object. `composeStyles(...inputs)` merges styles left-to-right (supporting nested arrays and falsy entries) and interns results via a `WeakMap` trie so repeated compositions return identical references (`===`).

Attach styles and themes to any builder (`.style(a, cond && b)`, `.theme(cond && dense)`, `.group("option")`) or pass `style` / `theme` / `group` props directly to any `component(...)` or `@mapletechlabs/tessera-ui` control (`Button({ label: "Save", style: s.accent, theme: dense }, { press })`) — `component(...)` automatically composes caller-supplied `style`, `theme`, and `group` onto its returned root element.

On the web, changing the theme of an element that is on the page shows the new values at once: transitions do not run for what the theme changes, and still run for everything else.

## Precedence, shorthands, and clearing

- **Intra-object shorthands**: Specific edge (`paddingStart`) beats axis (`paddingX`), which beats all-edge (`padding`). Specific corner (`radiusTopStart`) beats side (`radiusTop`), which beats all-corner (`radius`).
- **Cross-style composition**: Shorthands expand to canonical longhands before merging, so a later `paddingX: t.space[2]` cleanly overrides an earlier `paddingStart: t.space[4]`.
- **Explicit `null` clearing**: `undefined` leaves earlier values intact; `null` clears them (`maxWidth: null`, `material: null` reveals cascaded `background`, `fontSize: null` restores the active `text` role size, `lineClamp: null` restores `layout`/`overflow`/`whiteSpace`).

## States, groups, and inertness

Only real host, environment, and primitive states exist:

- **Environment**: `compact`, `regular`, `light`, `dark`, `reducedMotion` (with `compact`/`regular` × `light`/`dark` cross-nesting and `reducedMotion` interaction overrides)
- **Groups**: `groupHover`, `groupPress`, `groupFocusWithin`, `groupSelected`, `groups: { [name]: { hover?, press?, focusWithin?, selected? } }` paired with `.group()` or `.group("option")` on an ancestor
- **Interactions**: `hover` (wrapped in `@media (hover: hover)` on Web), `focus`, `focusWithin`, `focusVisible`, `press`
- **Primitive states**: `selected` (can nest `hover`/`focus`/`focusWithin`/`focusVisible`/`press`), `disabled`

Every host uses the same canonical tier order:
`base` < `environment` < `group` < `hover` < `focus*` < `press` < `selected` < `selected + interaction` < `disabled`.

`disabled` is automatically inert across Web, SwiftUI, and Rune — all interaction and group-interaction styles are suppressed when disabled.

## Cross-platform hosts & static compilers

- **Web runtime (`WebHost.layer()`)**: Zero build step. Acquires a `Scope`-managed set of fixed ordered `<style data-ts-bucket="...">` tags, injects deterministic FNV-1a32 atomic classes (a full bucket continues in `<style data-ts-bucket-part="...">` tags right after it), and cleans up automatically when the `Scope` closes.
- **Static CSS (`@mapletechlabs/tessera/css`)**: `generateCss({ tokens, themes, styles, layers })` (and sync `compileCssResult`) emits byte-identical atomic classes and CSS custom properties.
- **SwiftUI runtime (`NativeHost` + `Sources/Tessera`)**: `NativeHost` lazily registers pre-resolved `WireTheme` tables on `#root` (replayed on `resync()`) and sends `props.style` (the number of a style that is sent once) + `props.theme` + `props.group`. Swift resolves each style once for each theme, scheme and state it is shown in.
- **Static Swift 6 (`@mapletechlabs/tessera/swift`)**: `generateSwift({ tokens, themes, namespace })` emits self-contained SwiftUI `ShapeStyle` / `Color.Resolved` tokens and scoped theme lookups for macOS 14+ and iOS 17+.
- **JSON v4 (`@mapletechlabs/tessera/json`)**: `generateJson(...)` and strict `readJson(...)` (`kind: "tessera.style"`, `version: 4`).
- **Rune GPU (`@mapletechlabs/tessera/rune`)**: Pass `{ colorMode: "symbolic" }` to `createEngine(tokens, { colorMode: "symbolic" })` and bind with `bindRune(engine)` for persistent `DerivedRunePalette` O(1) live theme dragging via named `hostColor` channels and `hostScheme`.
