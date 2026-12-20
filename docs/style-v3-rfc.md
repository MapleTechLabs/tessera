# Tessera v3 RFC · Write a style once, including its motion

> Historical design notes from the pre-rewrite RFC. The [current API](style-language.md) uses `defineTokens`, `createTheme`, `style`, `variants`, `dynamic`, and `.style()` / `.theme()`. See [materials](materials.md) for the renderer contract.

**19 December 2026 · Annotation API in Tessera 0.3.0 · Incremental styling and motion player in prototype**

| Status | What you can rely on |
| --- | --- |
| Package | [Typed annotations](#choosing-native-controls), optional [Apple keys](../packages/tessera-ui/src/apple.ts), native presentation negotiation and web fallback. The existing recipe system and v2 native wire stay in place. |
| Repository examples | The [prototype](../prototype/README.md) runs three slices on Web, SwiftUI for macOS and iOS, Rune and Compose Desktop. The [retained player](../prototype/README.md#applying-a-patch) publishes changed parts, motion samples and palette revisions. On [iPhone](../prototype/README.md#run-on-an-iphone) you can swap native navigation and the portable shell while keeping one model. An isolated [HazelUI integration test](../prototype/README.md#test-against-hazelui) swaps one control at runtime. |
| Proposal | `.skin`, `.theme`, the complete style program, incremental `RenderPort`, importers and production product migrations remain design targets. Code in those sections illustrates the proposed API. Android device testing remains open. |

**Decision requested.** Evaluate the proposed runtime against the acceptance gates in §9 before replacing v2. Keep the existing UI vocabulary, event model and native tree wire through that work.

The decisive change is **who knows which box this is**. The tab renderer knows it is drawing the tile for tab `Privacy`. Give it a typed handle for that tile, its tab and its current state. Today Bark throws away that fact, reconstructs it from parents in another file, asks a recipe what to do, then asks Rust to infer how it should move. Making the recipe shorter fixes only one step.

With v3 a designer changes the tilt, timing or gradient in Settings. No change lands in a CSS generator, Swift switch, Rune attribute reader or Compose view. A new host binds a finite set of visual operations and registers the parts of the controls it renders. A host that lacks a rich text editor, browser engine or tab semantics still needs those controls or a declared fallback. **A style adapter cannot implement a browser.** All presentations share semantic state and actions. Player-owned parts also share layout intent, lifecycle, motion trajectory and fallback. The operating system controls trajectories and accessibility timing for system presentations.

| Keep | Replace | Move out of the core |
| --- | --- | --- |
| Typed props, events, slots, extensions and fallbacks. Semantic tokens, color math, scoped palettes. Reusable primitive defaults. | Global recipe patching, implicit state suppression, interaction diffs and backend-specific traversals. | Product palettes and recipes to packs. Rune tint grammar to its adapter. CSS and Swift emitters to optional backends. Window behavior to the shell. |

[Evidence](#1-evidence) · [Authoring](#2-authoring) · [Program](#3-the-portable-program) · [Geometry](#4-geometry) · [Themes](#5-themes-and-capabilities) · [Motion](#6-motion) · [Hosts](#7-host-contract) · [Examples](#8-three-rewrites) · [Decision](#9-cost-proof-and-decision)

## 1. Evidence

### What grew

I inspected Tessera `054fab0` against `9749a7a`, Bark `b07d3e4` under `apps/ui`, and Hazel `ee9d1d2` under `packages/ui` and `apps/ios/HazelUI/Sources/HazelUI`. Both consumers pin that Tessera revision. Hazel's actual app pack is `src/style/system.ts` (`hazelAppSystem`). Its generation check passed. Paths below are relative to these roots. Counts are from the checkouts, including whitespace and comments.

| Measured change or snapshot | What it means |
| --- | --- |
| PR #3 added 8,245 lines and deleted 1,184 across 26 files. 1,210 additions were tests or type tests, 208 were documentation. | Net growth was 7,061 lines. The diff includes moving vocabulary sets and replacing existing implementations. |
| At HEAD, schema 919, define 479, helpers 232, normalize 1,262, resolve 1,254, Rune 328, CSS 1,458, Swift 1,076, JSON 157 lines | Those nine files account for 6,287 additions and 1,149 deletions. Their current size and the PR delta are different measures. |
| Shipped Hazel preset, evaluated with `flattenRecipe` | 69 recipes, 519 declared parts, 1,190 nonempty layers, 45 distinct canonical keys. 27 recipes bind motion. The existing per-primitive files already distribute 6,162 lines of design decisions. |
| Bark, counting each base and replacement once | 155 bases and 40 replacements yield 531 layers. Hazel's extended pack yields 1,278 layers over 76 recipes. Together they use 74 of the 84 optional fields in `CanonicalDeclarations`, including `host`. |
| Hazel's app pack is 819 lines / 21,727 bytes. Generated CSS is 10,551 lines / 333,840 bytes. Generated Swift is 2,975 lines / 332,975 bytes. | 22 CSS keyframe blocks, 67 `data-motion~` occurrences, 1,280 Swift layer literals and 26 motion specs. Generated bytes matter for builds and delivery. They are a poor proxy for author effort. |

**The multiply implemented unit is a rule.** A property such as maximum width can pass through an author type, a canonical type, normalization, a materialized type, evaluation, diffing and three serializers. Some of that work is necessary. A *rule's meaning* also gets written multiple times.

- `src/style/define.ts:123–345` types and assembles recipes. `normalize.ts:177–461,531–728,773–965,1100–1262` expands sugar, merges raw and canonical declarations, patches recipes, flattens layers and builds surface graphs. `resolve.ts:561–616,952–1224` selects and materializes them, then queries hypothetical states repeatedly to make sparse patches. A cold part query can evaluate rest, owner hover and seven interaction combinations. More combinations still exist.
- `scripts/css.ts:838–1171` and `scripts/swift.ts:427–527,894–954` walk the source layers again. Sharing declaration normalization did not unify precedence, predicates, defaults or clears. CSS adds selector specificity. Swift generates another merger. `scripts/json.ts:24–47,86–155` exports raw recipes and surface color deltas. A new non-JS host must reconstruct the evaluator and cannot reconstruct omitted surface metrics.
- `src/style/schema.ts:30–36` explicitly assigns viewport geometry, trigger timing and exit retention to renderers. `Pose` at 190–221 has opacity, two offsets and scale. Rotation exists separately on declarations. CSS hardcodes six transition properties at `scripts/css.ts:815–826`. Swift builds motion uses from root recipes keyed by target name at `scripts/swift.ts:958,1010–1037`. The runtime resolver exposes duration and ease, with no executable presence or layout plan.
- The portable layer exposes `host.web`, `host.swift` (the actual Apple key) and `host.rune` at `schema.ts:277–287`. CSS reads its dictionary. Swift's declared material options have no corresponding read in the style emitter. `src/style/index.ts` re-exports `rune.ts`, which knows Bark's single-operation tint grammar, wire attributes and interaction shortcuts. Swift imports the Hazel preset and even the CSS generator's mono role. There is no backend installation boundary.

### A falsifiable portability failure

I ran a small Bun probe against the pinned Tessera code. With the Hazel tokens, define a primitive with `maxWidth: pct(62)`, `paddingX: "2"`, `transition: "fast"`, `host.swift.material: "regular"`, a hover clear `maxWidth: null`, and a `chip` part whose opacity is 1 and becomes 0.42 on focus-visible. Surface `dense` rebinds space step `"2"` from 8 to 5. Query the chip with both selected and focus-visible.

| Path | Observed result |
| --- | --- |
| TS `compileTheme`, symbolic | Insets 5, width cap 62%, 150 ms, hover patch `cleared: ["maxWidth"]`. Chip opacity 0.42. |
| Generated CSS | Space variable 5px, cap 62%, hover `none`. The focus selector permits selected. |
| Generated Swift source | Root `Style(paddingX: 8, transition: 0.15)`, hover `Style()`. The cap, surface step and material are absent. Part matching subtracts **all** interactions on selected, so the focus rule cannot win. |
| `toRuneAttrs` and the receiving parser | `maxWidth: "62%"` and two 5-point insets. No duration or clear. Bark's `native/rune/src/wire.rs:145–175` parses the cap as `f32`, and `layout.rs:459–482` only special-cases 100% on width and height. |
| JSON v2, including symbolic mode | The dense surface contains its name, ancestry, empty colors and empty recipes. The new spacing value is missing. |

I exercised the resolver and generators and inferred native behavior from the receiving source. A fourth generator would have to choose which of these behaviors to reproduce.

There is a second, user-visible example. A regular, top-placed sheet should drop in. `src/style/recipes/sheet.ts:101–111` puts a placement override after the generic scale. Hazel's `tokens.css:8463–8485` selects the override. `Theme.swift:2938` carries both, but `Motion/HazelMotion.swift:24–31` takes the first matching trigger/part/backdrop without testing placement. The in-place Swift path therefore selects scale. `HzSheet.swift:3–38` separately delegates actual system sheets to the OS. One discrepancy is a predicate bug. The other is an intentional presentation choice that needs to be explicit.

### Why Bark grew to 150,961 bytes

| `src/rune/BarkDesign.ts` | Bytes | Contents |
| --- | ---: | --- |
| 1–291 | 12,325 | Imports, host types, measures, palette, shadows, empty keyframes and motion |
| 292–1103 | 17,029 | 28 primitive recipes, nine with zero flattened layers |
| 1104–2507 | 30,591 | 122 role recipes and five extensions, from tiny text fragments to whole controls |
| 2508–3814 | 32,068 | 13 surfaces, 40 complete replacements, 16 in Settings |
| 3815–4071 | 7,989 | Registry, symbolic resolver, shadow/color repair, wire conventions and caching |
| **Total** | **100,002** | **4,071 lines, 32 Rune declaration blocks** |

v2 permits separate files. The cost comes from the incentive to give every local difference a global name, a target, a registration and a surface replacement. An account card and a palette option happen to use `item`. Most of their design has no shared base. Even a one-line gap becomes `site.extensions`. The keyboard cap styling around lines 505 and 3290 repeats. Breaking this file into thirteen registries would preserve the expensive part.

The other **50,959 bytes** are 949 lines of `TesseraSettings.ts` and 626 of `TesseraStyles.ts`. Literal counts across both give 95 `resolveForRune(` calls, 179 `.parent` occurrences, 143 `Object.assign(` calls and 33 `Math.` occurrences. These counts help locate work. To estimate deletions, first separate the responsibilities.

| Work found in Bark | Where it should live |
| --- | --- |
| Find the owner of an icon inside a slot, reconstruct options, distinguish option/list, walk to a selected tab. `TesseraStyles.ts:90–206,531–626`, `TesseraSettings.ts:300–384,937–949` | Bind the part when constructed. `src/tessera/primitives.ts:191,465,1512` already knows the identity. |
| Frame, gutter, grid count, panel height, title cap and indicator offset. `TesseraSettings.ts:26–72,243–295,448–469`, `TesseraStyles.ts:349–403` | Constraints and measured placement. Use a weighted spacer for the account footer. Keep bespoke preview drawings in a component. |
| Tint table, gradient, compact hiding, keyboard focus, row reveal, hover tilt | Local typed styles and part state. `hotPose` duplicates `scale` and `rotate` at `BarkDesign.ts:1027`. Rune can already express this interaction. |
| Completion, caret acceptance, key routing, native select options, slider behavior, test names, shell dismissal | Control, test harness and shell. Giving a style the power to handle Tab would make portability worse. |
| `shadow: "palette"` reaches Rust as a name. TS describes one drop per scheme, while `paint.rs:90–96,147–157` supplies an edge and two drops. | Put the intended layers in the pack. Intern them by content. A backend may cache a native equivalent after proving equivalence. |

Keep the successful counterexample. `WidgetDesign.ts:20–105` reuses Hazel recipes by mapping semantic colors to ink and bar channels. `Styles.ts:417–495` computes page contrast and window paint, and `Host.ts:549–557` syncs derived entries. This is the right direction. Eliminate the widget-specific query cache and second conversion pass by preserving symbolic handles all the way to paint.

Hazel's `system.ts` adds four overrides, five extensions, two roles and one media scope. Its 40 web blocks mix missing constraints, a zero-duration press, editor shaping, masonry and genuine browser integration. `scripts/generate.ts:17–35` emits the theme twice plus a separate primitive registry. Generation alone cannot deliver parity. For example `Theme.swift:1387` contains the send press, but `Primitives/Controls/HzComposer.swift:24–31,78–96` supplies no send part press state. `HzButton.swift:191–196` codes 0.98 press by hand. **A declaration with no bound producer or consumer is dead data.**

## 2. Authoring

| Model | Strongest property | Failure under these workloads |
| --- | --- | --- |
| Global primitive recipes | Defaults, shared variants and externally supplied widgets | Local design turns into string roles, empty bases and deep overrides. |
| Free atoms on every node | Excellent for one-off boxes | Exposes control internals to callers, encourages ordering accidents, and makes static extraction of arbitrary JS impractical. |
| Typed local sheets only | Ownership, explicit inputs, small edits | Repeats every control's states and accessibility conventions. |
| **Recommended hybrid** | A typed part contract per control, optional default sheet, composable fragments, local sheets and token scopes | Requires versioned part contracts and a linker. These are explicit costs we can test. |

Use `.skin(sheet, inputs?)` to attach a style. `.style("bare")` already means a semantic variant on `searchField`. Keep it. Use `.theme(scope)` to change inherited values. A sheet targets a **contract**, never a string role or a CSS selector.

1. The vocabulary still owns data, commands, accessibility, events and slots. Add a companion part descriptor for each supported presentation. It declares parent, cardinality, kind (box, text, image, editor, slot or decoration), typed facts and values. The control mounts these directly. A repeated part has a stable application key. A slot styles its container. Child controls opt into a sheet explicitly.
2. Components export a `skin(contract, parts => ({ ... }))` beside their view. `style(...fragments)` concatenates writes in argument order. `when(test, fragment)` adds a guard. A sheet chosen explicitly is complete. `extend(base, ...)` appends writes by part. Without an explicit skin, use the pack's default for that contract. A local sheet never needs a dummy default. Token scopes cannot swap recipes.
3. Typed build-time functions and loops can create fragments. Link only reachable exports from explicit package entry modules, including a declared allowlist for remotely selected widgets. The build evaluates these modules once. No global mutable registration, arbitrary render-time style functions, source scanning or fresh IDs per render. A runtime value must use a declared input. AOT and runtime use the same linked definitions.
4. Type-check a skin against both its token pack and part descriptor. Reject unknown states, unbound inputs, invalid part paths and unit mistakes at build time. The same validator checks dynamic bundles. Source maps associate each winning write with its sheet, fragment and diagnostic location.

**A part descriptor is a real compatibility promise.** Hazel's `tabBar` uses `bar/tab/tabIcon` and Bark creates `tab/tile` plus a sibling indicator. Similarly `thumb` in Hazel's toggle is `knob` in Bark. Choose one logical shape per presentation. A common tabs presentation exposes repeated `tab(id)` with `tile`, `icon`, `label`, and one selection decoration. A native system tab strip with no tile hook must choose the portable tabs composition or advertise a distinct system presentation. Renaming a DOM node is immaterial. Removing the logical tile is a contract break.

The pack can ship reusable compositions of boxes, text, images, slots and semantic controls for tabs, cards and rows. This reduces custom native views. A composition belongs to the UI vocabulary. A style can add inert decoration to a named owner but cannot silently construct a second actionable control.

### Choosing native controls

The [implemented builder](../src/vocabulary/Tessera.ts) accepts [typed Effect keys](../src/vocabulary/annotations.ts) on individual controls. The app can leave the Apple policy at the composition boundary. Here the two decisions appear together to show the API.

```ts
import { UI } from "@mapletechlabs/tessera-ui"
import { NavigationTitle } from "@mapletechlabs/tessera-ui/apple"

h.screen.title("Appearance")
  .annotate(UI.Presentation, "adaptive")
  .annotate(NavigationTitle, "large")
```

- **Adaptive** lets a host use a system control it supports. Otherwise it keeps the portable control. **Custom** requests the product skin. **System** requires the host to declare support through `systemControls` or fail with the tag name. An omitted request leaves the client default intact. The native bridge resolves explicit requests to system or custom before sending them. The receiving adapter must implement the advertised controls. Unsupported requirements fail during rendering and may reach Effect UI's view error boundary. A capability declaration is a promise from the installed client. This experiment supplies it at startup. Version negotiation with independently deployed clients remains open.
- A key names the tags it applies to and the schema of its value. TypeScript rejects the wrong tag or value. The builder validates again at runtime and writes a new `annotations` map through the existing props operation. A later write to the same key wins on that node. Only names and encoded data cross the wire. Unknown optional keys are ignored. The web adapter consumes the map before it reaches DOM props. The optional [Apple module](../packages/tessera-ui/src/apple.ts) provides the keys. The [iOS demo policy](../prototype/ios/annotations.ts) chooses the defaults. They can refine system presentation but cannot create actions, add parts or rewrite a stylesheet.
- **Exactly one owner draws and animates each control.** In the iPhone demo SwiftUI owns navigation, forms, switches and sheet dismissal. The player supplies state and renders only the named content regions inside that shell. SwiftUI can use the platform's gesture physics, accessibility settings and transition timing. A product needing a particular gliding tab or precisely timed exit chooses custom rendering. Do not mount a second tab indicator or keep a second sheet exit timer.
- The standalone demo swaps the whole shell and rejects conflicting system and custom requirements at link time. [The Hazel test](../prototype/tests/hazel/AdaptiveTests.swift) goes further. It swaps a checked toggle between Hazel's recipe and a native `UISwitch` in a mounted settings page, checks node identity and the retained value, then pops the navigation controller. The model receives one pop. This uses a small adapter in a disposable copy of HazelUI and a local test model. It leaves the signed-in application and its dependencies unchanged.

## 3. The portable program

**Compile the decisions once. Resolve them where their inputs live.** Static values and aliases fold at link time. A button's pressed bit arrives on the host. A panel gets its constraints during layout. A paint handle may change after both. Fully resolving everything in JS would either freeze those inputs or put a bridge round trip on the interaction path.

```text
TS sheets + control descriptors + pack
          │ link, validate, expand shorthand, intern, prune
          ▼
     StyleProgram v3 ─── optional AOT projection to CSS or embedded native tables
          │
          ▼
  local player  ◀── keyed bindings, facts, environment, palette, commit events
          │
          ├── Target per part ──▶ native layout and paint
          └── Tracks + holds ◀──▶ measured boxes, display clock, presentation owner
```

### Data contract

The following is the logical wire schema. IDs index the indicated table within a bundle. Serialize as JSON first. Tuples are tagged where ambiguous. Production encodings may pack the same data. The core carries no selectors, closures, class names, platform dictionaries or product enum lists.

```ts
type Id = number                       // unsigned table index
type Key = string                      // opaque instance identity, never an index in a list
type Kind = "box" | "text" | "image" | "editor" | "slot" | "decoration"
type Atom = number | boolean | string
type Domain = "bool" | "number" | "color" | "key" | readonly string[]
type Input = { name: string, type: Domain, default?: Atom }
type Token = { name: string, type: Domain | ["field", Id] }
type Channel = Input & { default: Atom }
type Part = { name: string, parent: Id | null, kind: Kind, many: boolean, inputs: Input[] }
type Contract = { name: string, version: number, parts: Part[] } // part 0 = root
type Read = ["part", Id, Id] | ["env", Id]  // part + input, or environment input
type Test = ["eq" | "le" | "ge", Read, number | boolean | string]
type Guard = Test | ["not", Guard] | ["all" | "any", Guard[]]
type Value = ["const", Id] | ["input", Read] | ["token", Id] | ["length", Id] | ["channel", Id]
type RGBA = ["rgba", number, number, number, number]
type Composite<C> =
  | ["gradient", degrees: number, stops: [number, C][]]
  | ["shadows", layers: [number, number, number, number, boolean, C][]]
  | ["ring", width: number, offset: number, color: C]
  | ["dash", on: number, off: number] | ["point", number, number]
type Literal = Atom | ["color", Id] | Composite<Value> | Columns | Position
type Write = [field: Id, value: Value | "reset"]
type Rule = { part: Id, guard: Guard | true, writes: Write[], motion: MotionWrite[] }
type Sheet = { contract: Id, rules: Rule[] }
type Scope = { scheme: "light" | "dark" | ["channel", Id],
               bindings: [token: Id, light: Value, dark: Value][] }
type Program = {
  major: 3, minor: number, build: string, requires: string[],
  contracts: Contract[], sheets: Sheet[], defaults: [contract: Id, sheet: Id][],
  env: Input[], tokens: Token[], channels: Channel[], scopes: Scope[],
  constants: Literal[], lengths: Length[], colors: ColorNode[], clips: Clip[]
}
```

`Input` on a part includes its fact bits and value inputs. The environment declares viewport and available dimensions, direction, text scale, input capability and motion preference. The built-in interactions are hover, pressed, focus, focus-visible, focus-within and dragging. Enum values are finite. `key` is used for identity or anchor references, never for selectors. A color input is a validated color string or palette index. Every channel has a fallback. A scope is a complete indexed token table after linking, with identical rows shared. Color literals refer to nodes in the color table. The `Length`, `ColorNode` and motion types are defined below. Input references in scope tables are limited to environment or channel values. Reject part reads there.

**One field catalog.** Generate TS types, codecs, initial values, interpolation tags and the adapter coverage checklist from it. `Literal` is the appropriate member of the following closed set, according to the field ID. Structured literals contain typed value leaves, so a gradient stop can still hold a color handle. One edge, corner or transform component is one writable field. Lists such as shadows replace atomically. No property may exist solely because a renderer has a similarly named API.

| Family | Portable fields and initial meaning |
| --- | --- |
| Flow | Row, column (default), overlay or equal-column grid. Optional wrap, two gaps (0), main alignment start/center/end/between, cross alignment start/center/end/stretch/baseline, self override. Grid count is fixed or adaptive. |
| Box | Width, height (intrinsic), min (0), max (unbounded), optional aspect, grow and shrink weights (0), four logical padding and margin edges (0). Hidden removes from layout and interaction. |
| Placement | In flow by default. Underlay/overlay with owner, alignment and insets, or anchored panel. Logical stacking order then declaration order. Overflow visible/clip/scroll on declared axes, scroll inset and optional scrollbar preference. |
| Paint | Transparent fill, optional linear gradient, overlay wash, edge strokes (width, color, solid/dash), four radii (0), ordered shadow layers (x, y, blur, spread, inset, color), ring and focus ring (width, offset, color). Hairline is one device pixel. |
| Type and content | Family, size, weight, italic, line height, tracking, tabular figures, case, alignment, wrap, preserve spaces, break policy and line limit. Foreground, placeholder, caret and selection inks. Image contain/cover/stretch plus focal point. |
| Presentation | Opacity 1, translation 0, clockwise rotation 0°, uniform scale 1, pivot (0.5, 0.5), pointer participation, cursor hint. The control owns activation, text selection policy, focus, reading order and hit target minimums. |

Default text metrics and ink come from required pack roles. Only typography and foreground inherit through logical owners, with explicit ambient roles at a scope boundary. Paint outside shadows back to front (first declared on top), then fill, gradient, wash, inset shadows, strokes, clipped content, rings. An underlay sits above owner fill and below content. Clip content to the inner shape. Rings can extend outside the box within the ancestor clip. A text input can require a custom control to honor all four inks.

Expand size, insets, token typography, truncate, dividers, chips and named elevations before the host. `size: 28` becomes two writes. Within one object explicit edges override axis shorthand, which overrides all-edge shorthand. `gap` supplies both axes. Across fragments the later write wins. A divider becomes a stroke on participating siblings after the first or an equivalent container decoration. A shimmer is a clipped moving gradient box. A spinner is a stroked glyph and rotation. No dedicated shimmer, switch, count, sheet, hot-pose or palette opcode. Full CSS track syntax, inline rich text runs, masonry and shaders stay outside this field list.

### Evaluation rules

- Index rules per destination part without changing order. Read only the part, its declared logical owner chain and environment. For `tab("privacy").tile`, a test on `tab` reads that exact row. Reject ambiguous sibling reads. State crossing an independent control boundary needs an explicit input. Portals retain their logical owner.
- Fill defaults, then mask interaction facts using the control contract. Disabled and retired controls cannot hover or press. A busy but focusable button keeps keyboard focus and its ring. Selected is data. Excluding selected from hover is a guard the pack can reuse. A pointer-only pose and a keyboard-accessible reveal are different guards. A drag can suppress one or both. Touch never synthesizes hover.
- Evaluate all matching rules in source order. Last write per field or motion channel wins. Missing means unchanged within this fold. `reset` writes the catalog initial value, including the inherited text default where applicable. Always derive a fresh target relative to defaults. Diff **previous target → new target**, including resets. A disappearing guard restores the underlying value automatically.
- Intern guards, constant records and clips. Use bitsets for boolean conjunctions and direct comparisons for enum and range tests. Never enumerate all flag combinations. Cache against the facts each destination actually reads. Keys identify live instances. Unmount releases per-instance caches.
- An optional CSS projection must preserve this order with equal specificity, explicit resets and owner facts reflected onto the bound element. If a predicate or operation cannot be expressed faithfully, let the local player own that field for **all** its rules. Never split the competition for a field between CSS and the player.

For example, two repeated tiles share instructions and have independent fact records. Here is the actual shape of one linked rule. Give tab part 1 the boolean inputs selected, hover and dragging at indices 0–2. Tile is part 2, environment input 0 is reduced motion, field IDs 30 and 31 stand for scale and rotation, and the constants at 7 and 8 are 1.06 and −4. The catalog assigns real field IDs once.

```ts
const tilePose: Rule = {
  part: 2,
  guard: ["all", [
    ["eq", ["env", 0], false],
    ["any", [
      ["eq", ["part", 1, 0], true],
      ["all", [["eq", ["part", 1, 1], true], ["eq", ["part", 1, 2], false]]]
    ]]
  ]],
  writes: [[30, ["const", 7]], [31, ["const", 8]]], motion: []
}
```

An unconditional rule attaches the spring to both fields. Hovering Privacy emits `fields: [[30, 1.06], [31, -4]]` for its tile only. Leaving emits `reset: [30, 31]` unless Privacy is selected. Switching from hover to selected while still tilted produces no new track.

## 4. Geometry

The host supplies logical points (CSS px, Apple pt, Android dp), physical pixel scale, direction, text scaling, the usable viewport after safe areas and keyboard occlusion, and the incoming containing block. Text sizes respect user scaling exactly once. Use border-box sizing, non-collapsing margins and logical start/end. Resolve direction and pixel rounding at the host boundary. Preserve fractional layout until snapping adjacent edges together.

```ts
type Basis = "viewportW" | "viewportH" | "availableW" | "availableH" | "containerW" | "containerH"
type Length = ["pt", number] | ["fraction", Basis, number] | ["scalar", Value]
            | ["add" | "min" | "max", Id, Id] | ["mul", Id, number]
            | ["clamp", Id, Id, Id]                 // low, preferred, high
type Columns = ["fixed", number] | ["fit" | "fill", min: Id]
type Edge = "top" | "end" | "bottom" | "start"
type Align = "start" | "center" | "end" | "stretch"
type Position = ["flow"] | ["pin", inline: Align, block: Align, insets: [Id, Id, Id, Id]]
              | ["anchor", key: Value, sides: Edge[], gap: Id, safeInset: Id]
```

`pt` denotes one logical unit. `available` is the usable viewport. `container` is the already constrained content box of the designated enclosing layout owner. Unknown or unbounded axes cannot be a percentage basis without an explicit fallback. `scalar` accepts a numeric input or token only. Length indices form an acyclic graph. Subtraction is addition of a negative term. `auto` and `fill` are sizing policies. A fraction of self is legal only for a post-layout visual translation. No JS callback, arbitrary dependency on descendants or per-frame request to the app.

**Layout order**

1. Resolve external facts, bounds and top-down constraints. Clamp nonnegative sizes to the parent offer. The minimum wins a contradictory min/max before the hard parent cap. Aspect derives one unspecified axis. A container breakpoint reads a definite incoming size independent of the style it selects.
2. Place linear children by their fixed or intrinsic bases, gaps and margins. Distribute spare space by grow and deficit by shrink × base, freezing children at limits. Wrap greedily in source order when requested. Use intrinsic queries or a shared measure policy before final measurement. Baseline falls back to end. Text shaping and line breaks stay native.
3. For equal columns use `max(1, floor((innerWidth + gap) / (minimum + gap)))`, with positive minimum. Fit caps this by the nonzero item count, fill preserves empty tracks. Zero children yield no rows. Bark's theme grid uses 96 and 14, catalog cards 224 and 8. A 426-point theme grid fits four columns, 425 fits three. A bespoke “balance the last row” algorithm can choose a fixed count as a typed component input.
4. Measure in-flow content first. Pinned decorations never contribute to intrinsic size. An anchored overlay reads a named measured rectangle in the same scene. Try the requested sides in order, choose the first fit or greatest available area with stable tie-breaking, constrain the panel, then shift it inside the safe rect. Return side and pivot for motion. Reposition on scroll without starting a layout animation. Missing anchor hides a dependent popover and informs the owner. A top-level sheet remains independently placeable.
5. Produce target rectangles, then animate presentation. A custom canvas preview such as `TesseraSettings.ts:425–446` can own a local drawing algorithm with typed colors and measures. It does not justify a general constraint solver.

A Compose measure policy must plan from constraints and intrinsic queries without measuring a child repeatedly in one pass. A native layout that cannot offer the requested behavior needs a shared portable container or a declared limitation. See [Compose custom layouts](https://developer.android.com/develop/ui/compose/layouts/custom) and [SwiftUI Layout](https://developer.apple.com/documentation/swiftui/layout).

## 5. Themes and capabilities

### Make palette changes independent of node count

```ts
type ColorNode = RGBA | ["channel", Id]
               | ["role", Id] | ["alpha", Id, number]
               | ["mix", "srgb" | "oklab", first: Id, weightOfFirst: number, second: Id]
```

Use extended sRGB floats, alpha multiplication, premultiplied mixing in the named space, first weight in 0…1, transparent black at zero mixed alpha. Clamp for a limited output gamut only at display conversion. Gradients use ordered stops in 0…1, clockwise degrees from up and premultiplied sRGB interpolation. Preserve the existing color math in `src/style/color.ts`. Convert v2 percent weights once.

- A scope extends one explicit parent (root by default). At link time flatten overrides, then resolve references against the **new** table and validate cycles in both schemes. Nested scopes select the nearest complete table. An independent inner scope cannot accidentally inherit an outer override. Detached overlays carry their originating scope handle.
- Fold constant subtrees. Keep paint roles, gradient stops, scheme, opacity and explicitly declared live scalars as handles. Freeze ordinary spacing and type values per scope at link time. A metric change such as text scale starts a layout revision. It has no constant-time guarantee.
- Bark computes `ink.*`, `bar.*`, gradient stops, window opacity and page-dependent `bar.scheme` once per input revision. The TopBar scope maps `fg → bar.text`, so `divider = alpha(fg, .09)` follows it. A scheme switch also chooses the corresponding shadow list. Preallocate bounded gradient stops or replace the root paint record. Theme selection, contrast policy and window compositing stay in Bark. Hazel computes brand shades, gray roles and radius presets once using the existing customization policy.
- Publish one atomic, revisioned palette patch per affected root. Recompute only dirty derived nodes in topological order, intern by expression and scope, and leave all part bindings intact. Live drags bypass implicit transitions. Current animations using unchanged role handles read the latest colors. Explicit theme animation may interpolate the palette once per tick.

| Host | Update path | Work still owed |
| --- | --- | --- |
| Web | Root custom properties for each compiled scope's palette, scope-local aliases. Emit affected derived values at the right boundary. | The browser still invalidates dependent styles and paints. A variable substituted on a parent is already computed before inheritance [per CSS Variables](https://www.w3.org/TR/css-variables-1/#cycles). |
| SwiftUI | Stable environment handle to an observable palette. Drawers observe the relevant revision or resolve dynamic colors. | Re-evaluation and redraw of readers, invalidation of cached layers. |
| Rune / GPU | Replace root table or dirty buffer ranges, index colors and shadow lists at draw time. | Buffer upload, invalidation and redraw. Rune's flat tint strings can remain an adapter optimization. |
| Compose | Stable composition-local palette, read snapshot state in drawing where possible. | Draw invalidation and any composition that reads changed values. |

**O(1) means one application publication and zero per-node style queries relative to tree size.** With K changed channels, D dirty derived entries and E traversed dependencies, palette work is O(K + D + E) for a fixed set of scopes. Dynamic scope instances, renderer invalidation, layout and pixels still cost real work. Keep palette-only revisions out of selector evaluation by encoding light/dark paint as paired values.

### Capability policy

| Level | Contract | Example |
| --- | --- | --- |
| Required | Reject the target at link/install if a referenced part, fundamental field, semantics or control is missing and no portable implementation exists. | An editable completion field cannot silently become a label. |
| Portable fallback | Prefer the host acceleration when it passes the same tests. Otherwise use the local player, a portable composition or an explicitly permitted simpler result. Report which path was selected. | Sample spring locally. Render a custom overlay for exact placement. Snap an unmatched tab to its destination. |
| Optional enhancement | A separately registered, typed feature with a version, one semantic purpose and mandatory base rendering. Unsupported hosts use that base. | A translucent surface uses an opaque contrast-safe fill when material is unavailable. Grain is an optional texture. Continuous corners fall back to rounded corners. |

A pack may import `material("thin", { fallback: cardFill })` from a feature module. Link it into an optional feature side table keyed by sheet, part and rule, with an explicit same-field fallback and no opaque payload in the base program. Only the feature module and its adapter know the enhancement schema. Unknown optional entries are skippable. A platform integration such as WebRTC or a rich editor uses the existing `UI.extension` capability and fallback mechanism. Window dragging is a shell action on a declared drag region excluding controls, unavailable on touch-only shells. It never sets a paint field. Vendor CSS resets belong in the adapter. **Zero platform bags in portable sheets.**

## 6. Motion

Bark's `motion.rs:5–31,155–255` fits CSS timings to springs and averages travel and opacity to fit one presence track. `dress.rs:206–223,321–354` has shimmer, timed offset, breathing, sequences and press scale. `pseudo.rs:294–316` separates pointer tilt from keyboard reveal and drag suppression. `layout.rs:388–411` supports matched tabs and spinners. There is substantial motion capability already. The missing pieces are a reusable description, an owner for time and a protocol for removal.

### Four triggers, two curves, one timeline

```ts
type Ease = "linear" | [x1: number, y1: number, x2: number, y2: number]
type Curve = ["time", ms: number, ease: Ease] | ["spring", k: number, c: number, maxMs: number]
type Axis = "x" | "y" | "rotation" | "scale" | "opacity"
type Pose = Partial<Record<Axis, number | ["self", number]>>   // self only on x,y
type Frame = [at: number, pose: Pose, outgoing?: Ease]
type Clip = { durationMs: number, delayMs: number, frames: Frame[],
              repeat: 1 | "forever", phaseMs: number }
type MotionWrite =
  | ["change", field: Id, curve: Curve | "reset"]
  | ["presence", edge: "enter" | "exit", axis: Axis, endpoint: number | ["self", number],
     curve: Curve, delayMs: number]
  | ["bounds", mode: "position" | "crop" | "scale", curve: Curve,
     match?: [namespace: string, key: Value]]
  | ["play", name: string, trigger: "while" | "event", clip: Id,
     stagger?: [ordinal: Read, stepMs: number]]
```

A `change` follows a target change. A `presence` track moves from an offset pose to identity on enter, in reverse on exit. A `bounds` track follows measured layout, optionally matching two different nodes. A `play` track is active while its guard holds or on a keyed event. A one-shot “while” clip fires on the rising edge. Pulse, bounce and spinner use a repeating clip. Count up/down, ripple and pop are named events emitted by the component. Use the same rule predicates for every trigger, including conditional sheet placement. A backdrop is an explicit part. Stagger adds ordinal × step to delay at activation. A negative total starts that far into the clip.

The same authoring helpers cover a moving tab, a switch, a one-shot effect and an indeterminate sweep. Use a scene-wide namespace for tab identity and a local part address for the knob. The ordinal and clip phase survive unrelated patches.

```ts
const tabFlight = bounds("crop", time(320, [.32, .72, 0, 1]),
  { match: ["browser.tabs", tab.id] })
const thumb = bounds("position", time(200, [.23, 1, .32, 1]))
const pop = play.event("increment", clip(260, [
  [0, { scale: 1 }], [.45, { scale: 1.3 }], [1, { scale: 1 }]
]))
const sweep = play.while("sweep", clip(1600, [
  [0, { x: selfWidth(-1) }], [1, { x: selfWidth(2.5) }]
], { repeat: "forever" }))
```

**Sampling and composition**

These rules specify the intended player. The [experimental sampler](../prototype/player/src/motion.rs) uses absolute displacement and velocity tolerances with a two-second spring cap. Its fill track interpolates premultiplied sRGB. The [scene](../prototype/player/src/scene.rs) retains bindings and emits local patches. The stricter spring tolerances, full channel set and remaining lifecycle cases below are design targets.

- Use monotonic time and the same logical commit timestamp for participants. Cubics have x controls in [0,1]. Solve x for normalized elapsed time, sample y, permit overshoot. Zero duration snaps. For springs use unit mass and solve `x'' + c x' + k(x − target) = 0` with k,c positive, in seconds. Use the analytic damped oscillator for under-, critical and overdamping. Stop when every displacement and velocity is within 0.001 of its initial distance scale and 0.001 scale units/s respectively (scale floor 1), or at `maxMs` (default 1,000). Snap exactly on completion. Expose `spring({ stiffness, damping })` first. Perceptual presets must compile to fixed recorded coefficients, never independent platform guesses.
- Change channels are scalar translation, degrees, scale, opacity, individual corner radii, numeric width/height and solid fill/ink/stroke colors. Interpolate colors componentwise in premultiplied sRGB. Clamp opacity, color progress and nonnegative dimensions at presentation. Rotate by the signed authored angle, so 0→360 is a full turn. Discrete fields snap. A gradient can move as a box. Arbitrary shadow or gradient-list morphing is outside v3.
- State transitions use the **destination** rule. Press can snap to 0.96 and release on a 150 ms curve. Compare target values, so typing during enter never restarts it. Retarget from the current presented value, carrying per-component velocity for compatible springs. Timed curves restart their duration. Hold a delayed track's start pose. A clip has strictly increasing offsets from 0 to 1, with missing endpoints supplied as identity and omitted pose components at identity. Apply outgoing ease per segment, linear by default. Phase advances a loop modulo its duration after delay. Finite effects return to identity on completion.
- Apply matrices from outermost to innermost as **bounds → presence → event/loop → state**, with local translation after rotation and scale about the declared pivot. Opacities multiply. Match and bounds occupy the same channel. Each stage owns at most one writer per channel after rule folding. Reject concurrent independent clips that could write the same channel on one part. Use another decoration for a second effect. An event carries `(instance, name, sequence)`. Ignore duplicates. A newer sequence restarts that clip. Infinite tracks never hold a removal open.

### Lifetime is a transaction

1. **Before mutation**, coalesce the tree batch and identify real leaves. Reinsertions are moves. Keep-alive detach parks state. Recycling ends the old binding without an exit. Hiding a closed sheet is a presence edge even if its node stays mounted. Initial hydration/reset starts settled. A subsequent open or insertion enters exactly once.
2. **Close logically now.** The overlay owner cancels input, releases capture, updates modality and restores focus once to the live destination. Take an inert, accessibility-hidden visual hold before deletion. Preserve its last painted scope, clip and geometry in a presentation layer outside normal flow. Use a retained subtree or allowed snapshot. Never snapshot protected content. Stop decorative loops. A disappearing parent owns its subtree, including explicitly participating panel and scrim tracks, with no second child retirement.
3. **Run finite exits.** Issue a ticket `(scene, presenceKey, generation)`. Wait only for its registered exit tracks, all of them. Zero tracks finish in the same commit. The owner releases the visual once and may then close the shell window. Use an independent watchdog at the maximum finite track deadline plus two frame intervals, bounded by a shell deadline if supplied. If the shell budget is shorter, compress the finite schedule to fit or snap. Teardown or loss of the display clock settles immediately.
4. **Reopen mid-exit** increments the generation, cancels the old ticket and continues from the sampled presentation. The live control may reuse a visual, never a retired event handler. Late callbacks cannot remove the reopened node or signal a second shell close. On close → reopen → close, only the last generation can finish the close.

Web currently waits on animations targeting an element (`src/web/motion.ts:17–56`), and `afterRemoved` singles out toasts. An unrelated loop can keep a wait open. Native wire v2 distinguishes remove and detach, and `src/native/host.ts:131–151,298–327` frees removed nodes at flush. Keep that logical contract. Hazel already has `Tree/Tree.swift:292–328` holds and `HzToast.swift:94–130` generations. Bark's `src/overlay-exit.ts:14–19,43–60` waits 120 ms for a palette and Rust aims to finish 10 ms early. During migration respect that deadline. Finally wire the ticket's completion to the shell owner and remove the parallel sleep. A composited picture exit and a live panel exit are mutually exclusive.

### Movement and resize

- **One moving decoration.** The tab contract publishes one selection underlay pinned to the selected tab's actual border box in the bar's content coordinates. Animate from its old presented rect to that rect. With no selected row hide it. A switch thumb is an ordinary stable child whose alignment changes from start to end. Bind position motion to the thumb. Nothing moves on initial insertion.
- **Same box.** Capture the old visual rect, commit target layout, measure the new rect, apply the inverse delta and animate to identity. Position translates. Crop interpolates the visible rect while keeping text at final scale. Scale maps the entire box. Parent motion is subtracted from child deltas. Exclude scrolling, pure palette changes and virtual row recycling. Rebase for scroll during a flight.
- **Two boxes.** Match exactly one departing and one arriving endpoint by `(scene, namespace, semantic key)` within the same commit. A tab ID survives moving from a folder row to a favorite tile. Hide the duplicate visual, render one flight above both clips, then reveal the destination. Only the logical destination is accessible. Missing, duplicate, offscreen, zero-size or cross-window endpoints use ordinary local presence or snap, with diagnostics. Do not retain an unbounded history of virtual rows.
- **Actual reflow.** Use explicit numeric size changes only when neighboring layout must move every frame. This incurs layout per tick. For intrinsic or responsive resize, lay out the destination once and animate bounds. Use the measured presentation for hits on moving controls or disable the temporary flight visual. The target tree stays authoritative for commands.

### Lowering matrix

These are proposed responsibilities. Existing native shortcuts are valid only when independent timing, interruption and completion meet the reference traces. “Sample” means evaluate in the local player on the display clock and write the resulting value directly. It never means frame traffic over the application wire.

| Primitive | CSS / Web Animations | SwiftUI / Apple | Rune | Compose / generic GPU |
| --- | --- | --- | --- | --- |
| Timed state, opacity, ink, radius | Explicit CSS property transition when equivalent. Otherwise WAAPI or sample premultiplied color and radius. | Scoped timing curve or sampled animatable values for exact channels. | Tween supported channels. Add sampled color and corner writes where missing. | `tween` plus vector converter or sampled draw values. GPU writes uniforms. |
| Physical spring and interruption | Sample to WAAPI offsets with bounded error or drive via frame callback. Resample on retarget. | Physical interpolating spring where compatible, otherwise sample a layer from current presentation. | Verify parameter conversion. Existing duration/bounce or averaged presence springs cannot represent arbitrary k,c. Sample the rest. | `spring(stiffness=k, dampingRatio=c/(2√k))` with compatible thresholds and velocity, else sample. GPU uses the same solution. |
| Hover, press, group reveal, tilt | Bind pointer capability, focus-within and owner facts. Compose independent transform layers. | `ButtonStyle`, pointer and focus state feed part bindings. Apply scale and rotation locally. | Bind hot row, drag and keyboard state. Reuse `hotPose`, `hoverTurn`, `pressScale` only where their curves match. | Interaction sources and focus facts drive `graphicsLayer`. GPU uses input hit testing and a matrix. Touch exposes actions without hover. |
| Enter, exit and hold | Inert overlay or retained node. Await only owned finite WAAPI handles including cancellation. | Retained overlay host with completion or layer delegate. A system sheet owns its whole transition if requested. | Transition pair or retained picture with a shell ticket. Separate sampled travel and alpha when timings differ. | `AnimatedVisibility` with registered transition tracks or a retained overlay. GPU holds a render subtree. |
| Indicator and thumb | Measure old/new rectangles and animate transform. | Matched geometry for compatible siblings or measured overlay. | Use measured `shift` plus `shiftMs` for the supported cubic, else sample offset. | Placement/lookahead or overlay offset. GPU interpolates rects. |
| Shared element | Keyed overlay flight using measured DOM rects and clip. | Namespace and matched geometry in one transaction, explicit overlay for crop or separate trees. | Map semantic key to `matched` and `matched_crop` where applicable. | `SharedTransitionLayout` with shared bounds/element or a keyed overlay. GPU uses a flight layer. |
| Resize | Numeric width/height reflow or inverse transform plus clip for bounds. | Explicit frame update or measured clip mask. | Use native animated resize where equivalent, otherwise sampled layout or crop. | Size animation/custom layout or draw clip. GPU reflows only for explicit size. |
| Keyframes, one-shots, stagger | CSS keyframes for static loops, owned WAAPI animations for replay. | Keyframe or Core Animation tracks with explicit time offsets. | `Sequence` and beats where supported, otherwise sample. | `keyframes`, coroutine or sampled timeline. GPU samples segment curves. |
| Spinner, breath, pulse, shimmer | Infinite rotation/opacity/translation of a clipped gradient. | Repeating layer or timeline, cancelled on disappearance. | `LoopSpec` rotation, opacity or slide, otherwise sample. | Infinite transition or draw clock. GPU uses elapsed phase. |
| Reduced motion | Observe media preference and cancel active handles. | Observe accessibility environment and suppress implicit animation. | Feed `DrawEnv.reduced_motion`, bypass Rune's automatic short fade. | Observe system duration scale and app setting. GPU receives an explicit preference bit. |

**Reduced motion on player-owned parts.** Apply settled state immediately. System controls follow the operating system’s accessibility behavior. Suppress decorative transforms including static hover tilt/press scale, remove spatial movement, stop loops and one-shots, discard animation delays and finish holds now, including mid-flight. Preserve information such as checked position, focus, progress, selection and a static loading glyph with a busy label. Mark decorative state poses at authoring time so reduction can omit those writes while retaining functional transforms. A product delay before showing a skeleton belongs to the component. This changes Hazel's retained delay and Rune's usual short fade. Turning reduction off resumes eligible loops only. A nonzero system duration scale dilates the local timeline consistently.

Native constraints inform these choices. [WAAPI cancellation](https://developer.mozilla.org/en-US/docs/Web/API/Animation/cancel) can reject the current completion promise. [Apple matched geometry](https://developer.apple.com/documentation/swiftui/view/matchedgeometryeffect%28id%3Ain%3Aproperties%3Aanchor%3Aissource%3A%29) links geometry and requires a unique source. [Compose visibility](https://developer.android.com/develop/ui/compose/animation/composables-modifiers) only waits for animations registered with its transition. [Compose shared elements](https://developer.android.com/develop/ui/compose/animation/shared-elements) need a common scope. [Apple's physical spring](https://developer.apple.com/documentation/swiftui/animation/interpolatingspring%28mass%3Astiffness%3Adamping%3Ainitialvelocity%3A%29) and [Compose animation specs](https://developer.android.com/develop/ui/compose/animation/customize) are acceleration options, subject to the same sampled tests.

## 7. Host contract

### Exactly what crosses the boundary

The **compiler** emits the program once. The **player** folds rules, evaluates length expressions against supplied constraints, maintains palette dependencies, pairs bounds, samples tracks and owns tickets. The **adapter** binds real controls to parts, maps target fields to its layout/paint APIs, captures geometry and retains visuals. The **application** supplies data, event handlers and root theme inputs. No adapter decides what a selected tab looks like.

I recommend a small portable player library, with Rust as the first implementation candidate, a native C ABI with generated Swift/Kotlin bindings, direct Rust calls and a WebAssembly build for the dynamic web path. Keep the TS authoring/linker independent. Batch across language boundaries, share numeric buffers, and never require a JS engine in a native render loop. This is a material packaging decision for a TS library. Gate it on size, startup and integration measurements. An independently implemented local player must pass the same traces. The alternative of hand-writing the evaluator four times has already produced observable divergence.

The types below describe an **in-process** contract. Registration can be static. No remote measurement RPC is implied.

```ts
type Facts = [input: Id, value: Atom][]
type Address = { scene: Key, node: Key, part: Id, path: Key[] } // repeated keys, outer first
type Binding = { at: Address, sheet: Id, scope: Id, owner?: Address, facts: Facts,
                 presenceKey?: Key }
type Ticket = { scene: Key, key: Key, generation: number }
type Edit =
  | ["bind", Binding] | ["facts", Address, Facts] | ["scope", Address, Id]
  | ["visibility", Address, boolean] | ["event", Address, string, number]
  | ["move" | "park" | "resume" | "remove" | "recycle", Address]
type Batch = { scene: Key, seq: number, timeMs: number, reset: boolean, env: Facts, edits: Edit[],
               exitDeadlines?: [presenceKey: Key, monotonicMs: number][] }
type Paint = RGBA | ["palette", Id]
type Output = Atom | Paint | Composite<Paint> | ["operand", id: Id, anchorKey?: Key]
type PalettePatch = { scene: Key, revision: number, entries: [Id, Output][] }
type Rect = [x: number, y: number, width: number, height: number]
type Box = { at: Address, space: Key, target: Rect, presented: Rect, clip: Rect, scroll: [number, number] }
type Target = { at: Address, scope: Id, fields: [Id, Output][], reset: Id[] }
type Sample = { at: Address, ticket?: Ticket, fields: [Id, Output][],
                matrix: [number, number, number, number, number, number], clip?: Rect }
type End = "finished" | "cancelled" | "reduced" | "deadline" | "teardown"

interface RenderPort {
  install(build: string, contracts: Contract[], required: string[]): string[] // unmet requirements
  palette(patch: PalettePatch): void
  apply(seq: number, targets: Target[], measure: Address[], laidOut: (boxes: Box[]) => void): void
  hold(at: Address, ticket: Ticket, deadlineMs: number): boolean
  present(samples: Sample[]): void
  release(ticket: Ticket, reason: End): void
}

type Offer = { width?: number, height?: number, items: number, anchor?: Rect,
               measured?: [width: number, height: number] }
type Placement = { frame: Rect, pivot: [number, number], side?: Edge }
type MissingAnchor = { missingAnchor: Key }
interface Player {
  commit(batch: Batch): void
  channels(revision: number, values: Facts): void
  evaluate(at: Address, operand: Id, offer: Offer): number | Placement | MissingAnchor
  tick(monotonicMs: number): boolean   // true requests another frame
  clockLost(): void                    // settle holds before suspension
  close(): void
}
```

**Six adapter methods plus the existing host event loop.** `Output` contains concrete values, indexed paint handles and prepared layout operands. Hosts get complete initial fields and sparse subsequent writes/resets. A host without GPU palette indirection looks up the current values in the local patch table on draw. It never needs a color AST interpreter. An operand is a player-local handle valid until the field is replaced. `evaluate` returns the constrained length, column count or overlay placement. A pin's inset order is top, end, bottom, start. An anchored operand carries the resolved anchor key. The host looks up that key in the same scene and supplies its rectangle in `offer.anchor`. If unavailable, `evaluate` returns `{ missingAnchor: key }`. The host hides the dependent overlay and informs its owner once per loss. A later layout can provide the anchor again.

- Open one player per scene with `open(program, port, capabilities)`. Check major version, required features, bounds of all indices, unique part IDs, input domains, cycles and contract versions. Reject unknown required features. Optional chunks are length-delimited or separately keyed. Reject mismatched bundle/build IDs before resolving any numeric reference. For remote content use bounded table, depth, track and instance limits.
- The UI renderer calls `player.commit(batch)` **before** destructive mutations, with the old scene available. A binding's node is the stable logical control instance. The owner is the actual enclosing part, including across a slot or portal. A presence key marks the root of a retention group. Its descendants share the nearest such ticket. A move retaining identity preserves tracks. Rebinding supplies updated owner/path. Facts are sparse updates. Reset drops all holds, stale events, measurements and caches. Reject sequence gaps and request a full reset. The host calls `player.channels(revision, values)` independently for palette changes.
- The player obtains holds synchronously, then calls `apply` once for the layout transaction, including empty targets for a structural change. The adapter applies queued tree edits and target changes together. Containers ask the player to evaluate prepared sizes with the local proposal during measurement. Capture previous presentation from the last layout plus active tracks, or the real layer before mutation. Return requested boxes in one scene space before painting. Omitted boxes mean unavailable. Ignore callbacks for superseded commits. Never wait for an offscreen row.
- `exitDeadlines` applies only to exits started in that batch. Use the same monotonic clock as `timeMs`. The player passes the earlier of the finite track watchdog and the optional shell deadline to `hold`. For each accepted hold the adapter arms a one-shot timer independent of display refresh. On expiry, call `tick(now)` if the ticket generation is still live. Cancel the timer on release. If display delivery stops, call `clockLost()` to settle the current tickets immediately. Late timer callbacks for a cancelled generation do nothing.
- The display loop calls `player.tick(monotonicMs)` after a commit or layout callback and while it requests more frames. Each sample replaces the part's presentation overlay, reverting to the underlying target for absent fields. The final sample clears the overlay. Explicit animated dimensions request local layout. A hold failure settles that exit immediately. Every ticket gets exactly one release, including a no-hold settlement for a skipped exit, so the shell cannot hang. `player.close()` drains all tickets. Clocks, watchdogs, measurements and ordinary input remain host-local.
- Optional acceleration can claim an entire channel with a cancellable handle, sample-at-time and completion tied to its generation. The player remains authoritative for retargets and deadlines. Implement the six-method sampled path first. AOT is an optimization of storage and direct lowering. A target that cannot run a player can ship a CSS-only subset, and must reject a bundle requiring retained exits or measured motion.

Use the existing tree wire's `props` for validated skin reference, inputs and scope after negotiating a bundle at startup. Native controls generate their own internal bindings. Do not send internal part trees over the wire. `src/vocabulary/Tessera.ts:119–200,338–349` and `src/web/host.ts:128–153` are the insertion points. Old hosts keep v2 packs. Version the style program independently from `src/native/wire.ts`. If an external shell needs completion, route it through a live scene owner with a generation, never a `fire` on a removed node.

### Optional build step

The baseline adapter loads the program as data. A build plugin can replace parts of that work. Its cache key includes the program build, feature versions and backend version. A generic packager can embed unchanged bytes in Kotlin, Swift or Rust. CSS can additionally take ownership of specific fields.

```ts
type Projection = {
  assets: { path: string, bytes: Uint8Array }[]
  owns: [sheet: Id, part: Id, field: Id][]
  residual: Program
}
type Project = (program: Program, capabilities: readonly string[]) => Projection
```

Default to empty ownership and the original program. Retain all IDs in the residual. For an owned field emit every relevant rule, reset and transition, and remove those writes from the residual. Keep the whole field dynamic if another track needs its sampled value or if a selector cannot preserve guard order. Validate ownership against the same traces with projection on and off. A Swift asset bundle can thus have zero projection logic, while the web can start with static first paint and hydrate without an enter.

### Four bindings of the same contract

These sketches show the platform-specific work. Helper names below denote proposed adapter code. All four run the same ordered table and receive the same targets, including the 5-point inset and 62% cap from the probe.

**Web.** Optionally emit static classes and scoped variables at build time. The part constructor attaches a direct binding. A focusable control feeds real keyboard/pointer facts. For the probe the CSS projection may emit `max-inline-size:62%` and a later equal-specificity `none`.

```ts
const web: RenderPort = {
  install: checkDomContracts,
  palette: patch => setRootVariables(patch),
  apply(seq, targets, requested, laidOut) {
    flushDomAndStyles(seq, targets)       // reset removed properties, set logical longhands
    laidOut(readRectsTogether(requested)) // one read phase, no writes between reads
  },
  hold: (at, ticket, deadline) => overlay.retainInert(at, ticket, deadline),
  present: samples => applyTransformsClipsAndPaint(samples),
  release: (ticket, reason) => overlay.finish(ticket, reason)
}
bind(tabButton, tabAddress, { selected, tint })
bind(tileElement, tileAddress, {}, tabAddress)
```

**SwiftUI.** Embed the same program in the app bundle with typed ID constants. Generate no per-recipe `style()` function. Use the existing tree's holding mechanism and an environment palette. Apply the fixed paint order with background, overlay and clip modifiers. Collect geometry locally via a layout or anchor preferences.

```swift
let apple = Port(install: registry.check, palette: palette.publish,
    apply: store.commitAndCollectAnchors, hold: overlays.holdTreeOrLayer,
    present: layers.update, release: overlays.finish)

// The control exposes press and focus even when the view is drawn by SwiftUI.
let t = store.target(sendAddress, pressed: configuration.isPressed, focused: focused)
label.frame(width: t.width, height: t.height)
     .modifier(TesseraBox(t, palette: palette))
     .modifier(Presentation(store.layer(sendAddress)))
```

**Rune.** Bind the player to the Rust scene. At commit queue part identity with the existing patch. Lower a row to Rune row layout, colors to palette indices, shadows to actual layers. Use a typed side buffer for values the old string grammar drops. Migrate `toRuneAttrs` into the Rune package as a bridge only.

```rust
let port = Port { install: check_parts, palette: replace_root_table,
    apply: patch_scene_then_collect_bounds, hold: retain_picture_or_subtree,
    present: update_active_layers, release: finish_overlay };
let t = scene.target(tile_id);
let tile = col().w(t.width).h(t.height).fill(palette.get(t.fill));
let tile = paint_layers(tile, &t).rotate(sample.rotation.to_radians()).scale(sample.scale);
```

**Compose.** Bundle tables as assets or generated constants. Bind state at the button or row, measure with a custom policy as needed, and keep overlays in a scene-level host that outlives the source composable. Native driver acceleration is optional.

```kotlin
val port = Port(registry::check, colors::publish, scene::commitAndMeasure,
                overlay::hold, scene::present, overlay::release)
val t = scene.target(id)                  // stable until a target field changes
val interaction = remember(id) { MutableInteractionSource() }
val pressed by interaction.collectIsPressedAsState()
BindFacts(id, pressed = pressed, selected = selected)
Box(Modifier.tesseraLayout(t).tesseraPaint(t, colors)
    .graphicsLayer {
        val p = scene.presentation(id)    // draw-time read
        translationX = p.x.dp.toPx()
        translationY = p.y.dp.toPx()
        scaleX = p.scale
        scaleY = p.scale
        rotationZ = p.rotation
        alpha = p.opacity
    }.clickable(interactionSource = interaction, indication = null, onClick = onPick))
```

For example, the Compose policy converts the definite row content width to dp, calls `evaluate(title, cap, offer)` and passes `min(parentMaxPx, round(374.48 × density))` as the child maximum in the full-width palette. It measures the child once. For the probe's hover reset it removes the cap, preserving the parent's own limit. Neither path parses a percent string or knows about palettes.

The adapter maps flow to Row/Column/Box or a layout policy, draws layered effects in a draw modifier, and reports placed rects. Production controls also wire enabled, focus, hover, keyboard and accessibility. A GPUI or Flutter host can consume the same target and time samples. No new TS declaration type, state matcher, target-specific recipe or branch in the linker is necessary.

## 8. Three rewrites

These are proposed TypeScript call sites, scoped to the requested behavior. They omit imports, unrelated variants and existing application handlers. They do not purport to replace every line in either product. `ui` supplies typed contract descriptors. `p` contains part inputs and facts. `t` denotes the current pack's typed token references. Numbers are logical units, token references are never bare numeric strings. `when`, `cases`, `change`, `presence`, `bounds` and `play` build data at link time. `decorative` guards its writes with motion enabled. UI builders retain the existing command and event semantics.

### A. Bark Settings navigation

**Before.** `Settings.ts:145–180` attaches string roles and emits tabs with IDs, icons and tints. `BarkDesign.ts:979–1038,1193–1211` defines the pieces. `TesseraSettings.ts:154–178,243–295` repairs compact padding, injects gradients and sets `shift = index × 42`. The control infers vertical orientation from the presence of a tint. Changing row height requires editing the motion math.

**After.** The portable vertical tabs presentation explicitly owns orientation, selection, the underlay and repeated part bindings. Here the imported swatch table is the product's existing 13-name palette. `cases` expands its finite entries to guarded writes, with a graphite default. The named tile shadow contains the original two inset edges and one drop.

```ts
const compact = le(env.viewportW, 700)
const glide = time(230, [.32, .72, 0, 1])
const tilt = spring({ stiffness: 420, damping: 30 })
const nav = skin(ui.scroll, () => ({
  root: style({
    width: clamp(160, vw(.23), 204), paddingStart: 12, paddingEnd: 13,
    paddingBottom: 12, scroll: "y", gradient: t.navBackdrop
  }, when(compact, { width: 68 }))
}))
const navTitle = skin(ui.heading, () => ({
  root: style({ fontSize: 16, weight: 640, tracking: -.4 }, when(compact, { hidden: true }))
}))
const tabs = skin(ui.verticalTabs, p => ({
  root: { flow: "column", gap: 2, paddingBottom: 12 },
  indicator: style(
    { fill: t.card, radius: 11, shadow: t.cardShadow, pointer: "none" },
    bounds("crop", glide)
  ),
  tab: style(
    { flow: "row", align: "center", height: 40, gap: 10, paddingX: 8, radius: 11 },
    when(compact, { paddingX: 0, justify: "center" }),
    when(all(p.tab.hover, not(p.tab.selected)), { wash: t.hover }),
    when(p.tab.focusVisible, { focusRing: ring(t.muted, 1, 1) })
  ),
  tile: style(
    { size: 28, radius: 8, align: "center", justify: "center", shadow: t.tileShadow },
    cases(p.tab.tint, swatches, ([a, b]) => ({ gradient: linear(160, a, b) }), "graphite"),
    change(["scale", "rotation"], tilt),
    when(any(p.tab.selected, all(p.tab.hover, not(p.tab.dragging))),
      decorative({ scale: 1.06, rotation: -4 }))
  ),
  icon: { ink: t.white },
  label: style({ fontSize: 13.5, shrink: 1 }, when(compact, { hidden: true }))
}))

h.scroll.skin(nav).children(
  h.heading.skin(navTitle).children("Settings"),
  h.tabBar.skin(tabs).tabs(sections).selected(section).on("change", pickSection)
)
```

The proposed `verticalTabs` contract is a declared presentation of `tabBar`. The builder verifies compatibility and selects that presentation. Keep the existing mark and account control around this excerpt. The nav backdrop role uses Bark's live gradient with 0.4 strength. A grain texture is optional. The hidden label remains the tab's accessible name.

**Trace.** At viewport width 640 the nav is 68 wide. At 1,000 it is 204. General → Profiles moves the same indicator from y=0 to 84 over 230 ms for today's 40+2 rows. If the first row grows by 8 the destination is 92 with no author change. The binding for tile `Profiles` reads only its own tab's hover. A keyboard focus ring survives selection. Under reduced motion the indicator lands immediately and the selected background still identifies the row.

### B. Bark command palette

**Before.** `Palette.ts:743–775,894–921,1065–1074` already composes a sheet, bare search field and listbox. Preserve this composition. `BarkDesign.ts:296–418,470–580` names the pieces, `TesseraStyles.ts:349–466,522–626` reconstructs them, and timing is split across the shell and Rust. The Archive uses the same row with a remove action.

**After.** Panel geometry uses the usable viewport. `cap` is a validated numeric sheet input derived from the semantic detent (fit 520, medium 600, large 640). The backdrop and panel participate in one close ticket. The control owns inline completion at the caret and emits a separate inert suffix part. Title width uses the row's content box, eliminating the duplicate window formula.

```ts
const out = [.23, 1, .32, 1] as const
const fade = time(120, out)
const palette = skin(ui.sheet, p => ({
  backdrop: style({ pin: fillOwner(), fill: t.scrim },
    presence({ enter: { opacity: from(0, time(180, out)) }, exit: { opacity: to(0, fade) } })),
  panel: style({
    pin: topCenter(availableH(.18)), flow: "column", pivot: [.5, 0],
    width: clamp(1, sub(availableW(1), 48), 640),
    maxHeight: clamp(1, sub(availableH(.82), 24), p.root.cap),
    fill: t.bg, radius: 18, shadow: t.paletteShadow, overflow: "clip"
  }, presence({
    enter: { scale: from(.96, time(200, out)), opacity: from(0, time(140, out)) },
    exit: { opacity: to(0, fade) }
  }))
}))
const face = { fontSize: 17, weight: 400, tracking: -.17, spaces: "preserve" }
const search = skin(ui.searchField, () => ({
  root: { flow: "row", align: "center", height: 52, paddingX: 16, gap: 12 },
  icon: { size: 18, ink: t.muted },
  box: { grow: 1, overflow: "clip" },
  input: style(face, { width: "fill", height: 52, caret: t.accent, placeholder: t.muted,
    selectionFill: t.accent, selectionInk: t.bg }),
  completion: style(face, { fill: alpha(t.accent, .30), pointer: "none" })
}))
const results = skin(ui.list, () => ({
  root: { scroll: "y", scrollInset: 8, shrink: 1, padding: 8, paddingTop: 3,
          strokeTop: stroke(t.line, 1) }
}))
const result = skin(ui.item, p => {
  const reveal = any(p.root.current, p.control.hover, p.control.focusWithin, env.noHover)
  return {
    control: style({ flow: "row", height: 40, align: "center", gap: 12, paddingX: 10, radius: 9 },
      when(p.root.current, { fill: t.accentRow, ring: ring(t.accentRing, 1) })),
    title: { maxWidth: containerW(.62), lines: 1 },
    detail: { grow: 1, shrink: 2, fontSize: 13, ink: t.muted },
    trailing: style({ ink: t.muted }, when(p.root.current, { ink: t.fg })),
    actions: style({ opacity: 0, pointer: "none" }, change(["opacity"], fade),
      when(reveal, { opacity: 1, pointer: "auto" }))
  }
})
const rowAction = skin(ui.button, p => ({
  root: style({ size: 22, radius: 6 }, when(p.root.hover, { wash: t.line }),
    when(p.root.focusVisible, { focusRing: ring(t.accent, 2, 1) })),
  icon: { size: 14, ink: t.muted }
}))

h.sheet.skin(palette).open(open).chrome("none").placement("top").title("Command Bar")
  .on("dismiss", close).children(
    h.searchField.skin(search).style("bare").label("Search or enter URL")
      .value(query).completion(suffix).keys(keys).on("change", edit)
      .on("accept", accept).on("key", navigate),
    h.list.skin(results).role("listbox").label("Results").children(rows.map(row =>
      h.item.skin(result).key(row.id).title(row.title).detail(row.detail)
        .current(row.id === current).on("hover", highlight(row)).on("press", choose(row))
        .actions(row.actions.map(a =>
          h.button.skin(rowAction).key(a.id).icon(a.icon).iconOnly().label(a.label).on("press", a.run)))
    ))
  )
```

**Trace.** At 1,000×700 with no insets and fit, the panel spans 640 at x=180, y=126, maximum height 520. At 640×480 it spans 592 at x=24, y=86.4, cap 369.6. Short lists keep intrinsic height. At full width the 8+10 insets leave 604 for the row, so title cap is 374.48. The sheet's `open` edge starts both entry tracks once. A query edit at 50 ms changes rows without restarting entry. Closing at 80 ms fades from the current alpha. If the shell requires a single picture, bind the equivalent group fade to that picture only.

The search primitive handles IME composition, bidi shaping, selection, horizontal scrolling, autofocus, acceptance and active-descendant relationships. It can render a measured suffix or a hidden typed prefix, never both. The row action slot keeps its layout space. Keyboard discovery reveals it before focus is painted. The listbox control must expose actions through a sibling action region or accessible menu, avoiding nested interactive options. Pointer movement can change `current` through the existing event. Moving a row under a still pointer cannot. Touch gets visible actions or the control's equivalent action menu.

### C. Hazel button and composer card

**Before.** The default button has 123 flattened layers for its many variants. The composer has 28 populated destinations including root. Hazel patches the latter in `system.ts:122–186`, including `transitionDuration: "0s"` on web. A resolved regular send press has `scale: 0.96` and `transitionDuration: 150` plus that override. Keep the variant library. Factor the interaction into a reusable fragment.

**After.** The following primary treatment and composer extend pack defaults that supply their remaining sizes, icons, markup and slots. Brand and gray selection stay in Hazel's theme provider. The explicit two-mode card colors illustrate a local customization.

```ts
const fast = time(150, [.23, 1, .32, 1])
const chat = scope(hazel.theme, {
  primary: channel("brand600", "#6938ef"),
  primaryHover: mix("oklab", black, .10, role("primary")),
  card: pair("#ffffff", "#18181b"),
  border: pair("#e4e4e7", "#ffffff24"),
  borderHover: pair("#d4d4d8", "#ffffff38")
})

const push = (part: InteractivePart, amount: number) => style(
  change(["scale"], fast),
  when(part.pressed, decorative(style({ scale: amount }, change(["scale"], instant))))
)
const primaryButton = extend(hazel.button, p => ({
  root: style(
    { fill: t.primary, ink: t.primaryFg, radius: t.controlRadius, shadow: t.controlShadow },
    change(["fill", "ink"], fast), push(p.root, .98),
    when(any(p.root.hover, p.root.pressed), { fill: t.primaryHover }),
    when(p.root.focusVisible, { focusRing: ring(t.ring, 2, 2) }),
    when(p.root.loading, { opacity: .7 }), when(p.root.disabled, { opacity: .5 })
  ),
  icon: style({ ink: t.primaryIcon }, when(p.root.hover, { ink: t.primaryIconHover })),
  spinner: when(p.root.loading, play.while("spin", rotateLoop(1000)))
}))
const card = extend(hazel.composer, p => ({
  root: style({ fill: t.card, stroke: stroke(t.border, 1), radius: t.cardRadius, shadow: t.xs },
    change(["strokeColor"], fast),
    when(any(p.root.hover, p.root.focusWithin), { strokeColor: t.borderHover })),
  input: { ink: t.fg, caret: t.primary, spaces: "preserve", wrap: true, break: "anywhere" },
  send: style({ fill: transparent, ink: t.mutedFg }, change(["fill", "ink"], fast),
    when(all(p.root.canSend, not(p.root.disabled)), style(
      { fill: t.primary, ink: t.primaryFg, shadow: t.controlShadow },
      when(p.send.hover, { fill: t.primaryHover }), push(p.send, .96)
    ))),
  sendIcon: when(all(p.root.canSend, p.send.hover), { ink: t.primaryIconHover }),
  suggestions: presence({ enter: { y: from(8, fast), opacity: from(0, fast) } })
}))

h.stack.theme(chat).children(
  h.button.skin(primaryButton).variant("primary").label("Save").loading(saving).on("press", save),
  h.composer.skin(card).value(draft).canSend(canSend).disabled(readOnly)
    .on("change", editDraft).on("submit", send)
)
```

**Trace.** Press snaps the regular button to 0.98 and an enabled send to 0.96. Releasing eases back in 150 ms, including when hover remains true. A busy button retains focus and static loading information. Changing the brand updates hover and caret in the same revision. Switching scheme changes the card and quiet focus border together. Suggestions enter only when made present. The editor keeps its own revisioned text, selection, mention rendering and keyboard commands.

## 9. Cost, proof and decision

### How small can the fourth host be?

Assume a working Compose renderer with event dispatch, fonts, text, controls, a scene root and the relevant part bindings available. Count hand-authored production lines including bridge glue. Exclude tests, generated tables, dependencies and implementing missing controls. These are engineering estimates, not measured savings. The ranges reflect how much layout and compositing the host already supplies.

| Incremental work | v2 today | v3 with shared player |
| --- | ---: | ---: |
| Decode, scopes, predicate order, merging, clears, caches | 600–1,200 | 80–180 for loading and bindings |
| Geometry, layout, paint, text and palette mapping | 800–1,600 | 500–1,100 |
| Interaction, presence, clock, measurement, shared movement and completion | 700–1,500 | 250–600 |
| **Style integration** | **2,100–4,300** | **830–1,880** |

The v2 estimate assumes a native evaluator. Its comparator is today's 1,076-line Swift emitter plus generated evaluator, renderer-specific motion and control glue. Feeding TS-resolved diffs to Compose can cut that first row but inherits the probe failures and still needs a local interaction and animation path. The current Rune serializer's 328 lines cover only part of the second row.

The v3 target is **six adapter methods, six field families and four motion triggers**. Budget roughly 300–600 lines for a vertical slice with existing primitives. Supporting the full field list, faithful masks and shadows, text editing, clipping and layout is real work. Budget the shared player, linker, schemas, packaging and each language binding separately. Set a first decision gate of 3,000 handwritten lines for the shared portable implementation through the three slices, counting TS, native and bridge support together. Exceeding it triggers a design review. Generated code, tests, build time and binary size must be reported separately. An app with a new primitive needs a composition, native implementation or fallback. There is no credible fixed LOC estimate for all of Bark and Hazel from an empty renderer.

**What would falsify the design?** A fourth host requiring a new core branch, named product target, independent rule interpreter, per-frame application message or a second style file for any example fails. So does merely moving complexity into a shared runtime larger than the removed paths without measurable portability or authoring gains. Track changed files per design edit, total authored bytes including helper/descriptor costs, bridge calls, bundle bytes, startup and frame times. Do not promise that unique product art disappears.

### Staged proof after approval

1. **Capture baselines.** Record the probe and the actual Bark and Hazel cases below as language-independent input, target and presentation traces. Inventory every used field and host escape as portable, renderer-owned, optional or blocked. Require a machine-readable report with source locations. Resolve palette shadow fidelity against the shipped visual before freezing the pack.
2. **Build a one-way v2 importer.** Reuse the validated defaults, token math and part buckets. Expand options, flags, compounds, suppression and surface replacements into ordered writes and distinct sheets. Require explicit mapping of divergent part names. Flag unsupported escapes and ambiguous behavior. Preserve v2 exports and generated outputs unchanged for unmigrated roots.
3. **Prove the narrow path.** Build the Settings tabs, palette and Hazel primary/composer slices as local sheets. Start with one sampled backend and a trace recorder. Bind real Web, Rune and SwiftUI parts. Add a minimal Compose host from the published contract alone before migrating the library. It must load the same unedited bundle. Count core edits required by Compose.
4. **Compare and cut over per root.** Dual-evaluate in development, let exactly one player paint and own dismissal. Compare target records first, then native behavior. Check rollback by switching the root back to its v2 bundle. Never have both systems driving a transition.
5. **Delete on evidence.** Once coverage is green, retire the example-specific parent walks, role registry entries, mirrored timings and shadow fixes. Move v2 adapters to compatibility packages. Remove the old traversal and code generators only after all referenced sheets have a replacement, a documented fallback or an explicit product decision.

### Conformance gates

| Fixture | Pass condition on Web, SwiftUI, Rune and Compose |
| --- | --- |
| 62% probe, nested scopes and clears | At 500 available units cap is 310, hover removes it, leave restores it. Both insets 5. Selected focus-visible yields 0.42. Unsupported material reports fallback. |
| Bark `Settings.test.ts:33–67,193–224` | 640×480 and 1,000×700 frame fixtures, 700/701 boundary, 84-point travel and variable row height. Reorder, scroll and flip a switch mid-glide. No travel on mount. |
| Bark `Sheets.test.ts:30–48,88–111` and palette | Fit/medium/large caps, short and long results, IME and keyboard current row, touch actions. Close, reopen and close within 120 ms with an unrelated spinner. Zero retained visuals or duplicate shell closes. |
| Hazel top sheet, button and composer | Regular top selects drop, centered selects scale. Both press amounts snap, release animates. Busy focus, disabled send, dark media inside light chat, brand and radius changes. |
| Time and identity | Fake clock at 0, 16, 80, 120, 150, 230 ms and settled. Test spring reversal, loop phase and replay, duplicate/missing matches, reparent, park, recycle, reset, interrupted removal and reduction mid-flight. Reuse Rune's behavior tests around `motion.rs:862,1466,1564,1602,1647,1788`. |
| Performance and host coverage | Drag a fixed palette over 10, 1,000 and 10,000 rows. One publication, zero part re-resolution or geometry reads for color-only updates. No frames sent over the app bridge. Compare cold/warm builds, peak live holds, dropped frames and redraws with v2. |

Apply these trace requirements to player-owned parts. Test OS-owned presentations for state, event counts, accessibility and lifecycle separately. Compare exact IDs, guard outcomes, resets and ticket counts. Proposed tolerances at a common timestamp are 0.5 logical units of position, 0.005 opacity/scale, 0.5° rotation and one 8-bit channel step after display conversion. Require completion within one display interval of reference time. Use platform-specific visual baselines for fonts, optical shadows, input affordances and materials. Include RTL, enlarged type, small viewports, keyboard-only use and reduction. A visual snapshot cannot prove a hold was released.

### Review conclusions and approval

The Astra critique exposed the need for pre-removal capture, generation-safe completion and separate keyboard and pointer facts. The Opus critique pressed for finite predicate tables, limited symbolic values and native scheduling. Both support local sheets. I would adopt those constraints, retain one host-local reference sampler for unsupported or divergent curves, and reject even a quota of arbitrary platform bags. A quota still leaves the next host guessing.

| Decision | Recommendation | Cost to accept |
| --- | --- | --- |
| Authoring and compatibility | Approve `.skin`, `.theme`, typed part descriptors and explicit composition. Quarantine `defineSystem` and deep patching in the importer. | Bind real part identities in each control. Existing role names need a migration map. |
| Runtime delivery | Prototype a shared native/WebAssembly player and optional AOT projection. Keep the public contract independent of that choice. | Rust tooling, native packaging and web startup may outweigh the reuse. Compare size and build cost before committing to distribution. |
| Fidelity | Use adaptive presentation for supported system controls and custom presentation for exact placement and motion. Apply instant reduction to player-owned tracks. | The OS owns system transitions and their accessibility behavior. Native sheet timing can differ. |
| Scope of approval | Use one instrumented product root to test the adapter and conformance suite next. | No full migration until the adapter, runtime budget and removal tests pass. |

**Prototype evidence.** The [Settings trace and list tests](../prototype/README.md#evidence-and-limits) exercise the incremental path. WebAssembly responses across 108 steps fell from 1,721,679 to 154,098 bytes after load. Editing a fixed palette touched zero slots at 10, 1,000 and 10,000 rows. The larger binary, modal-wide updates and native repaint cost still matter.

**Next gate.** Bind one real product root behind a development flag. Compare v2 and the player for startup, frame time, invalidations, editor focus and cancelled exits. Require measurements on real mobile hardware and a tested rollback before migrating a product.
