# Tessera Styling Language

Tessera's styling layer is a **typed, data-only, CSS-independent styling language** that compiles cleanly and idiomatically to **CSS (Web)**, **SwiftUI (iOS / macOS)**, and **Rune (Bark's Rust/Metal GPU renderer)** — plus any future native or GPU host.

## Design Principles

1. **Engine vs. Design Pack separation**: The styling engine (`@mapletechlabs/tessera/style`) has zero product-specific tokens, zero Hazel vocabulary enums, and zero closed `TagKey` lock-in. Hazel is a first-class preset (`@mapletechlabs/tessera-ui/hazel`). Any app (such as Bark) can define its own design pack from scratch or extend an existing preset via `extendSystem`.
2. **One normalized IR, zero cross-backend divergence**: Authoring sugar (`padding`, `paddingX`, `size`, `fill`, `strong`, `mono`, `divider`, `bleedX`, etc.) is expanded by a single normalization pass (`normalizeDeclarations`) into canonical longhands before any backend or runtime resolver sees it. CSS, SwiftUI, and Rune all evaluate the exact same layer order and canonical properties.
3. **Disciplined, self-contained declarations**: Rich enough to lay out and paint real desktop and mobile UIs without hidden CSS backstops, while deliberately excluding CSS hazards (no arbitrary descendant/sibling combinators, no margin collapse, no `calc()` soup, no arbitrary `position: absolute` outside structural overlays).
4. **First-class Surfaces (cascading scoped themes)**: Named environments (`Surface`) that remap tokens (with transitive re-evaluation of derived tokens) and extend or cleanly replace recipes for a subtree — compiling to CSS `@scope` donuts + scoped custom properties, SwiftUI `@Environment(\.tesseraSurface)`, and O(1) inherited context in Rune.
5. **Runtime Resolver + Symbolic Color Mode**: A pure-TS, memoized resolver (`compileTheme`) supporting both static RGBA/hex evaluation and symbolic host-color ASTs so dynamic-theme GPU renderers (Rune) update root palette tables in O(1) without re-resolving the UI tree.
6. **Uniform targeting for Primitives, Extensions, and Roles**: Built-in `ts:*` primitives, app-defined `UI.extension`s, and named semantic roles share the exact same `Recipe` / `parts` / `states` / `Declarations` mechanism.

---

## Module Architecture

```text
src/
  vocabulary/          # Generic element definitions and builders
  style/
    index.ts           # Core engine barrel (zero Hazel dependencies)
    schema.ts          # Generic IR types
    color.ts           # Oklab + sRGB color parsing, mixing, alpha, extended sRGB Rgba
    helpers.ts         # Color, length, shadow, and pin constructors
    normalize.ts       # Canonical longhand expansion + layer flattening + validation
    define.ts          # defineTokens, createStyleBuilder, defineSystem, extendSystem
    resolve.ts         # compileTheme, resolveStyle, resolveInteractive, symbolic color algebra
    rune.ts            # Rune tint serializer & derived-palette interning helpers
packages/tessera-ui/src/
  vocabulary/
    sets.ts            # Leaf: Hazel/Tessera closed vocabulary option lists
    options.ts         # Effect Schema literals derived from sets.ts
    spec.ts            # Tag specifications
    Tessera.ts         # Ready-made UI vocabulary
  style/
    hazel/
      index.ts         # Hazel Design Pack preset (hazelTokens, hazelRecipes, hazelSystem)
    tokens.ts          # Hazel tokens (re-exported by hazel/index.ts)
    recipe.ts          # Hazel defineRecipe wrapper (backward compatible)
    recipes/*.ts       # All 70 Hazel primitive recipes
  theme.ts             # Hazel runtime theme customization (Untitled UI scales, gray palettes, radius)
scripts/
  css.ts               # Generic CSS compiler (tokens, surfaces, @scope, motion, pseudo-elements)
  swift.ts             # Generic SwiftUI compiler (surfaces, Environment, structured shadows, compat/modern)
  json.ts              # Generic JSON/Rune IR exporter (rgba + symbolic modes)
```

---

## 1. Tokens & Color Algebra

### Color Expressions
Tessera separates **token-definition color expressions** (which may reference raw `palette.<step>` entries) from **recipe color expressions** (which only reference semantic color roles and declared host colors):

- `{ literal: string }` — `#rgb`, `#rrggbb`, `#rrggbbaa`, `rgb(...)`, `oklch(...)`, `oklab(...)`
- `{ ref: ColorName }` — semantic color token (or `palette.<step>` inside `tokens.color`)
- `{ host: HostColorName }` — runtime-bound host color channel (e.g. Rune's `"ink-text"`, `"bar-text"`, `"surface"`)
- `{ mix: [a, percent, b], space?: "oklab" | "srgb" }` — `percent` in `0..100` (weight of `a`), default `"oklab"`
- `{ alpha: [of, value] }` — `value` in `0..1`
- Inline `ThemedColor`: `{ light: ColorExpr, dark: ColorExpr }` (allowed in `ColorValue` for one-off light/dark values)

`HostColorSpec` declares a runtime-bound host color channel:
```ts
export interface HostColorSpec {
  readonly fallback: ThemedColor<never, never>
  readonly cssVar?: string
}
```
- **CSS**: Emits `--ts-host-color-<name>: var(<cssVar>, <fallback>)` on `:root` and `.dark`.
- **SwiftUI**: Emits dynamic `ThemedColor` lookup with precomputed light/dark fallbacks.
- **Rune / Symbolic Resolver**: Preserves `{ kind: "host", token, fallback }` leaves for O(1) root palette updates.

### Structured Shadows
Shadows are structured data (never raw CSS strings):
```ts
export interface ShadowLayer<Ref extends string = string, Host extends string = never> {
  readonly x: number
  readonly y: number
  readonly blur: number
  readonly spread?: number
  readonly color: ColorValue<Ref, Host>
  readonly inset?: boolean
}
```
Shadows can reference semantic or host colors and compose cleanly with `ring`.

### Symbolic Color Mode & Rune Serialization
In `colorMode: "symbolic"`, `resolveColor` evaluates semantic `ref` chains against the active surface's token table and canonicalizes the resulting `SymbolicColor` AST:
1. Evaluates light and dark branches independently; collapses equal branches (emitting `{ kind: "themed", light, dark }` only when `colorScheme === "both"` and branches differ).
2. Folds pure-static subtrees (`alpha(rgba, a)`, `mix(rgba1, p, rgba2)`) to `{ kind: "rgba" }`.
3. Collapses nested alphas (`alpha(alpha(x, a1), a2)` → `alpha(x, a1 * a2)`), `alpha(x, 0)` → `transparent`, `alpha(x, 1)` → `x`, `mix(x, 100, y)` → `x`, `mix(x, 0, y)` → `y`.
4. Stores `mix.ratio` in `0..1` alongside `space: "oklab" | "srgb"`.

Because Rune's native `Tree::tint` parser supports a flat 1-operation-per-scheme grammar (`light|dark`, `a+b@p`, `a@p`), `src/style/rune.ts` provides:
- `isRuneSerializable(sym)` — checks whether an expression maps directly to a native Rune tint string.
- `serializeRuneColor(sym)` — emits a native Rune tint string (throwing explicitly on unsupported nested/oklab forms rather than silently freezing dynamic colors).
- `internRuneColor(sym, derivedTable)` — lowers direct expressions to native tint strings and interns complex/oklab expressions as named derived entries in `derivedTable`, evaluated once per palette revision (keeping theme drags O(1)!).

---

## 2. Canonical Declarations IR & Normalization

### Value Types
- **`Length<Space>`**: space token key `Space`, `{ px: number }`, `{ step: Space; lessBorder: true }`, or `{ step: Space; offset?: number; negate?: boolean }`.
  - When `Space` contains numeric-looking keys (e.g. Hazel's `"4"` = 16px), bare `number` is disallowed at the type level to prevent `"4"` vs `4` footguns; use `px(n)`.
  - When `Space` has purely non-numeric keys (e.g. `"sm"`, `"md"` or `never`), bare `number` is permitted as a shorthand for `{ px: n }`.
- **`SizeLength<Space>`**: `Length<Space> | { pct: number } | "full" | "auto"`.
- **`MaxSizeLength<Space>`**: `Length<Space> | { pct: number } | "full" | "none"` (never invalid `"auto"`).
- **`null` clears**: `undefined` inherits from earlier layers; `null` explicitly clears an inherited property across all three backends (`"none"` is accepted as author sugar on effect/constraint properties and normalizes to `null`).

### Author Sugar → Canonical Longhands
`normalizeDeclarations` runs once before any backend or resolver evaluates a layer:

| Author Sugar | Canonical IR |
|---|---|
| `fill: true` / `fillHeight: true` | `width: "full"` / `height: "full"` |
| `size: s` | `width: s`, `height: s` (`width`/`height` win over `size` > `fill`) |
| `padding`, `paddingX`, `paddingY` | `paddingTop`, `paddingBottom`, `paddingStart`, `paddingEnd` |
| `margin`, `marginX`, `marginY`, `bleedX` | `marginTop`, `marginBottom`, `marginStart`, `marginEnd` |
| `radius`, `radiusTop`, `radiusBottom`, `radiusCorners` | `radiusTopStart`, `radiusTopEnd`, `radiusBottomEnd`, `radiusBottomStart` |
| `strong: true \| false` | `weight: "strong" \| "regular"` (`weight` wins over `strong`) |
| `mono: true` | `font: "mono"` |
| `nowrap: true` | `whitespace: "nowrap"` |
| `truncate: true` | `lineClamp: 1`, `minWidth: { px: 0 }` |
| `divider` / `dividerTop` / `dividerStart` | `ruleBottom` / `ruleTop` / `ruleStart` |
| `overflow` (`"visible" \| "clip" \| "scrollX" \| "scrollY" \| "scroll"`) | Single canonical overflow property |

### Structural Overlays & Pins
Instead of arbitrary CSS `position: absolute`, overlay placement is **structural**:
- `PartSpec`: `PartKind | { kind: PartKind; in?: Part; layer?: "overlay" | "underlay"; hoverGroup?: true }` where `PartKind = "part" | "slot" | "children" | "pseudo"`.
- Declarative `pin`: `{ at: "fill" | OverlayAnchor; inset?; top?; bottom?; start?; end?; offsetX?; offsetY? }`.
  - **CSS**: owner gets `position: relative` (unless itself pinned); overlay/underlay part gets `position: absolute` + logical inset/offsets.
  - **SwiftUI**: owner renders overlay/underlay parts via `.overlay(alignment:)` / `.background(alignment:)`.
  - **Rune**: maps directly to `pin(left, top, right, bottom)` or `absolute(x, y)`.

### Container Dividers
Instead of child-level `:not(:first-child)` structural states (which break SwiftUI `LazyVStack`), linear containers declare:
- `divideColor`, `divideInset`, `divideInsetStart`, `divideInsetEnd`
- **CSS**: `> :not([hidden]) ~ :not([hidden])` cross-axis hairline border.
- **SwiftUI**: container draws hairlines between participating children.
- **Rune**: container emits `ruleTop` on participating children after the first.

### Hover Groups & Interaction States
- `dataStates`: `"selected" | "emphasized" | "disabled" | "loading" | "destructive" | "linked" | "checked" | "current" | "open" | "invalid"`
- `interactionStates`: `"hover" | "pressed" | "focus" | "focusVisible" | "focusWithin" | "groupHover"`
- `inert` states suppress all interaction states **and** suppress `hoverGroup` activation.
- `selected` styled beside interaction states suppresses only `hover` and `pressed` (never `focus`, `focusVisible`, `focusWithin`, or `groupHover` unless explicitly styled beside it).
- `hoverGroup` is structural (`.hoverGroup()` on `UI` builders → `data-ts-hover-group`, or static `hoverGroup: true` on `Recipe`/`PartSpec`), never conditional inside `Declarations`.
- In CSS, `groupHover` matches `:hover` (inside `@media (hover: hover)`) and `:focus-within` (for keyboard accessibility) using `@scope (<H>:not(...)) to (:scope <H>)`.

### Typed Host Escape Hatch
`Declarations.host` provides typed per-host slots (`web`, `swift`, `rune`, or custom app-defined host types via `createStyleBuilder(tokens).withHost<MyHost>()`). Each backend reads only its own slot and ignores others.

---

## 3. Recipes, Surfaces, and Vocabulary Hooks

### Recipe Targets
Every canonical `Recipe` has a single `target: RecipeTarget`:
- `{ kind: "primitive", name: string }` → CSS `[data-ts="<name>"]`
- `{ kind: "extension", name: string }` → CSS `[data-ts="ext"][data-ext="<name>"]`
- `{ kind: "role", name: string }` → CSS `[data-ts-role="<name>"]`

`defineRecipe` accepts mutually-exclusive `{ primitive } | { extension } | { role } | { target }` and normalizes to `target`. For backward compatibility with existing consumers, primitive recipes also expose `primitive` cleanly.

### Vocabulary Integration
Every `UI` primitive builder (`HzBuilder`) and extension builder (`HzExtension`) supports:
- `.styleSurface(surface)` → wire prop `styleSurface` → web `data-ts-surface`
- `.styleRole(role)` → wire prop `styleRole` → web `data-ts-role`
- `.hoverGroup(on?)` → wire prop `hoverGroup` → web `data-ts-hover-group`

This avoids all collisions with `frame.surface`, `screen.surface`, `list.role`, and `text.role`.

### Surfaces
```ts
export interface Surface<T extends TokenNames = TokenNames, Host = HostDeclarations> {
  readonly name: string
  readonly extends?: string
  readonly colorScheme?: "light" | "dark" | { readonly hostScheme: string; readonly cssVar?: string }
  readonly tokens?: TokenOverrides<T>
  readonly recipes?: ReadonlyArray<RecipeOverride<T, Host>>
}
```
- **Token overrides**: Remap any `color`, `hostColor`, `space`, `radius`, `text`, `shadow`, or `duration` token. All derived tokens that transitively reference an overridden token are automatically re-evaluated for that surface across CSS, SwiftUI, and Rune.
- **Recipe overrides**:
  - `extendRecipe(base, patch)`: deep-merges `base`, `options.values`, `flags`, `states`, `partStates`; appends `compounds` and `motion`; replaces `inert` when specified.
  - `replaceRecipe(base, replacement)`: replaces the recipe completely for this surface with zero inherited base declarations (eliminating imperative resets).

---

## 4. Backend Compilation Guarantees

1. **CSS (`scripts/css.ts`)**:
   - Emits `:where([data-ts-surface])` zero-specificity resets for all tokens mutated by any surface, plus transitive dependency closures per surface (and responsive `tokens.text` in `@media`).
   - Partitions targets overridden by any surface into mutually-exclusive `@scope (...) to (:scope [data-ts-surface])` blocks, emitting both `:where(:scope)<sel>` (self) and `<sel>` (descendant). Unmodified targets emit plain global rules.
   - Composes `ring` + `shadow` via `--ts-ring-shadow` / `--ts-drop-shadow`, transforms via `--ts-tx` / `--ts-ty` / `--ts-rot` / `--ts-scale` on `transform` (leaving individual `translate`/`scale` free for `@keyframes`), and `backgroundGradient` + `backgroundOverlay` via `--ts-bg-grad` / `--ts-bg-overlay` on `background-image` — all reset on every Tessera box so they never inherit!
   - Emits `::placeholder` (`opacity: 1`) and `::selection` (`sel::selection, sel ::selection`) pseudo-element rules.
   - Supports `layers?: boolean` (`@layer ts.reset, ts.base, ts.renderer, ts.role`) with unlayered mode for legacy/happy-dom environments.

2. **SwiftUI (`scripts/swift.ts`)**:
   - Generic `generateSwift(system, options)` with optional `namespace`, `vocabularyEnums`, `defaultPalette`, and `appleTarget: "compat" | "modern"` (`compat` supports `#if canImport(UIKit)` / `#elseif canImport(AppKit)` for both iOS & macOS; `modern` emits iOS 17+/macOS 14+ `ShapeStyle` + `Color.Resolved`).
   - Pre-resolves per-surface color tables & surface recipe overrides at codegen time (zero Oklab runtime port needed in Swift!).
   - Emits `SurfaceID`, `@Environment(\.tesseraSurface)`, `.tesseraSurface(_:)`, `RecipeTarget`, structured `ShadowLayer`, `OverlayPin`, `LinearGradient`, and `FocusRing`.
   - Uses explicit non-ambiguous clear sentinels (never bare `.none` on optional enums).

3. **Runtime Resolver & JSON/Rune Export (`src/style/resolve.ts`, `scripts/json.ts`)**:
   - `compileTheme(system, options)` builds an immutable, revisioned snapshot with bounded memoization caches.
   - `compiled.resolve(query)` is the authoritative single-state evaluator; `compiled.resolveInteractive(query)` returns sparse minimal interaction diffs (`hover`, `pressed`, `hoverPressed`, `focus`, `focusVisible`, `focusWithin`, `groupHover`, `ownerHover`, plus explicit `cleared` sets and `triggersChildHover`).
   - `ResolvedShadow<C>` preserves `{ token?, light, dark?, colorScheme? }` so TopBar keeps O(1) `shadow` + `shadowScheme`.
   - `generateJson(system, { colorMode: "rgba" | "symbolic" })` exports versioned IR (`JSON_VERSION = 2` for `StyleSystem`, preserving v1 shape for legacy `(tokens, recipes)` calls).

## Linking an application

Link once at the application boundary. CSS, Swift and runtime bindings consume the same
ordered slot writes, surface graph and validated keyframe tracks. The generators still
accept a system directly for builds with one output.

```ts
import { linkSheets, compileTheme } from "@mapletechlabs/tessera/style"
import { generateCss } from "@mapletechlabs/tessera/css"
import { generateSwift } from "@mapletechlabs/tessera/swift"

const sheets = linkSheets(appSystem)
const css = generateCss(sheets)
const swift = generateSwift(sheets, swiftOptions)
const theme = compileTheme(sheets, { colorMode: "symbolic" })
const attributes = theme.bind(encodeNativeAttributes)
```

Use `builder.skin("status", { opacity: 0.6 }, { hover: { opacity: 1 } })` for a named
single slot. Structured controls retain typed parts, options and flags. A binding's encoder
must depend only on its argument and stable host resources. Its result is shared across
equivalent queries and should be treated as immutable. Keep palette references symbolic
in the result if the palette changes after linking.

The retained player helpers live at `@mapletechlabs/tessera/sheets`. Use `link` to validate
and serialize measured slots, `time` for a duration in milliseconds, `spring` for unit-mass
stiffness and damping, or `response` for an undamped period in milliseconds and bounce.
Hosts own measurement and the frame clock. A host should assign one owner to a given property.
