# Tessera style API review

> Historical design notes from the pre-rewrite recipe engine. The [current API](style-language.md) uses `defineTokens`, `createTheme`, `style`, `variants`, `dynamic`, and `.style()` / `.theme()`. See [materials](materials.md) for the renderer contract.

19 December 2026 · Tessera 0.4.0 · Reviewed at `3bf1a46`

**Rewrite the part of the engine that decides what a rule means on each host. Keep the recipes and the linker.** Two shipped controls and a one-line role demonstrate why. A regular-only stack still carries the hidden flag in regular native style records. A badge picks different padding on web. A role overrides a button only when the CSS generator gets the right flag. A designer cannot fix those consistently by writing a better recipe.

The next public API should let someone take a typed button, style its icon for one interaction, attach that style to a button, and inspect which rule won on each host. Today TypeScript loses the connection between those steps. Fix the connection before adding more properties, inventing a shorter syntax, or porting evaluation to Rust.

[Reproduce](#evidence) · [Failures](#where-rules-change-meaning) · [Author API](#where-the-types-stop-helping) · [Comparisons](#what-to-borrow) · [Proposed API](#proposed-authoring-api) · [Implementation](#what-to-rewrite) · [Migration](#shipping-order)

## Evidence

Run from the repository root with the locked dependencies installed.

```sh
bun run check
bun scripts/style-audit.ts
# macOS with Swift, AppKit and WebKit
bun scripts/style-audit.ts --apple
```

The [audit](../scripts/style-audit.ts) reports observations. It deliberately exits successfully when two hosts disagree so the current bugs do not become expected behavior in CI. The [Apple fixture](../scripts/style-audit.swift) compiles and executes the emitted Swift and reads computed styles from an offscreen 1,100px WebKit view. It tests default CSS, layered CSS and one isolated change to the generated selectors. All generated files live in a temporary directory. The fixture supplies the generator's external palette and radius hooks with identity scaling and no live overrides.

**Scope.** All 121 repository tests and both TypeScript checks passed. I ran Swift 6.4.4 on macOS, using the default compatibility output. The checks cover Swift style records, CSS on fixture markup, TypeScript evaluation, Rune attributes and both JSON v2 modes. They do not measure painting, full application renderer CSS, a production Swift host, the receiving Rune parser, Compose or device performance. The [Bark example](../src/style/bark-example.test.ts) is a repository fixture. The [older RFC](style-v3-rfc.md) describes separate product checkouts that I did not re-audit.

| Shipped Hazel preset | Measured here |
| --- | ---: |
| Recipes / declared parts / nonempty ordered layers | 69 / 519 / 1,190 |
| Distinct canonical declaration keys used / recipes binding motion | 45 / 27 |
| Recipe option defaults matching the corresponding vocabulary default | 68 of 68 |
| CSS / Swift / JSON v2 bytes, generic entry points, uncompressed | 299,153 / 308,516 / 227,615 |

The shipped recipe files contain 6,162 lines including comments, excluding the index and tests. They encode design work worth preserving. The default counts also show a good opportunity to remove duplication without changing any existing choices. The byte counts are baselines for future comparisons.

### What changed since the RFC

[linkSheets](../src/style/link.ts#L78) now builds the surface graph, validates motion references and shares ordered part buckets between [TypeScript](../src/style/resolve.ts#L955), [CSS](../scripts/css.ts#L1214) and [Swift](../scripts/swift.ts#L216). In compiled Swift, selected plus focus-visible gave the chip opacity **0.42**, and `Motion.binding("sheet", .exit, part: "panel", options: ["placement": "top"])` picked **dropOut** for regular size. Keep those as positive controls. An external app that still performs its own first-match lookup would need to adopt the generated helper.

The shared structure ends too early. The CSS emitter still uses selector weight to decide winners. Swift converts each partial write into an optional host representation before merging. The interactive resolver guesses the states a host might need. JSON v2 exports recipe source. Each path can lose something different.

## Where rules change meaning

### 1. High · Shipped badge padding depends on CSS specificity

The [badge recipe](../src/style/recipes/badge.ts#L98) applies the pill compound for regular or small size, then the plain compound removes horizontal padding. Both match a plain pill. TypeScript and compiled Swift give zero for the regular example. These are the competing CSS selectors, abbreviated only inside their bodies.

```css
[data-ts="badge"]:is([data-size="regular"], :not([data-size]))[data-pill] {
  padding-inline: var(--ts-space-2);
}
[data-ts="badge"][data-style="plain"] {
  padding-inline: var(--ts-space-0);
}
```

[CSS generation](../scripts/css.ts#L948) turns each condition into another specificity contribution. The earlier rule has weight 0-3-0 and the later one 0-2-0. [CSS specificity rules](https://developer.mozilla.org/en-US/docs/Web/CSS/Guides/Cascade/Specificity) explain why source order cannot repair that.

I compared computed inline-start padding with the TS resolver for all six tones × five styles × three sizes × four severities × pill on/off. **48 of 720 differed** in each production CSS mode. All were plain pills. Regular measured 8px and small measured 6px, across every tone and severity. That rate applies only to this property on this control.

**Counterexperiment.** Wrapping just the size test of the two pill compounds in `:where(...)` produced **0 of 720** mismatches. The audit rewrites the fixture in memory. A production fix should generate equal-weight predicates structurally, with tests for pseudo-classes, scope, child selectors and renderer styles. Avoid string surgery in the generator.

The same issue appears across recipes. With `b.skin("roomy", { paddingX: "8" })` on a default button, TS and Swift give 32. WebKit gives 12px by default and 32px with `layers: true`. [The generator](../scripts/css.ts#L1237) emits roles last, which only helps ties. Layers separate role from base, but both badge rules still share one layer. Test both boundaries. Moving the entire application to layers also changes precedence against existing unlayered renderer CSS.

### 2. High · A regular-only stack carries contradictory instructions

[stack.ts](../src/style/recipes/stack.ts#L67) sets `hidden: true`. Its regular compounds write layout to bring the stack back. At regular size, WebKit computes `display: flex`. TS returns `{ layout: "column", hidden: true, … }`, Swift returns `hidden == true` and Rune emits `hidden="1"`. This can remove a whole subtree for hosts that honor the bit.

Write `hidden: false` for the regular branch, like [button](../src/style/recipes/button.ts#L324). Then define visibility independently from layout in the compiler. [CSS](../scripts/css.ts#L449) maps both to `display` and only handles true explicitly. [Text's renderer](../src/web/primitives/content/styles.ts#L52) already restores three different display modes manually. Test both directions across a resize, all three stack axes, and a text clamp that must retain its display mode.

### 3. High · The interactive API cannot represent valid resolved states

- **An ancestor interaction disappears.** In [choiceGroup](../src/style/recipes/choiceGroup.ts#L113), hover on `option` colors `mark`. Its path is `option → indicator → box → mark`. Direct resolution with `partStates: { option: ["hover"] }` yields light `#52525c33` and dark `#9f9fa933`. The interactive result for the resting mark contains no hover patches. [ownerHover](../src/style/resolve.ts#L1143) tries only the immediate parent, `box`. Even climbing the tree would leave one patch unable to distinguish two independently interactive ancestors.
- **A disabled button changes under a role.** Give the button a role with rest opacity 1 and hover opacity 0.25. Direct resolution of disabled + hover gives 0.25. The disabled interactive result has no hover patch. [Direct evaluation](../src/style/resolve.ts#L1022) filters interactions separately per recipe. [Interactive evaluation](../src/style/resolve.ts#L1116) takes the union of inert sets. Pick one policy. I recommend the control govern interactions for all visual layers attached to it, with focus policy specified separately for disabled and busy controls.
- **Adding a sibling changes a rule.** [suppressesSelected](../src/style/normalize.ts#L761) infers exclusions from nearby keys. [Part matching](../src/style/resolve.ts#L572) suppresses hover and press on selected even without a sibling. A harmless selected text-color addition can therefore change an unrelated hover background. Preserve the old exclusions when importing recipes. Require explicit conditions for new styles.

Use the actual state set, including the identity of the part that owns each state. Keep interactive patches as an optimization for hosts that can represent all reachable conditions. A missing patch must never stand in for “unsupported.”

### 4. High · The same surface and clear produce different host records

The audit adds a `dense` surface with space step 2 changed from 8 to 5 and fast duration from 150 to 75ms. A probe requests 62% maximum width, horizontal padding 2, a fast transition, regular Swift material and a hover clear.

| Observation | TS | WebKit | Compiled Swift | Rune attributes |
| --- | --- | --- | --- | --- |
| Horizontal inset | 5 | 5px | 8 | 5 |
| Fast transition | 75ms | 0.075s | 0.15s | absent |
| Maximum width at rest | 62% | 62% | nil | string `62%` |
| Hover clear | `cleared: ["maxWidth"]` | generator emits `none`¹ | no width to clear | no clear encoded |

¹ The hover case was inspected in CSS output, while rest values were read from WebKit. A separate fixed-width control isolates clearing from percentage support. Clearing 100 on hover removes the limit in TS and leaves **100** in executed Swift.

[Swift's scalar conversions](../scripts/swift.ts#L222) close over root tokens and its [size branches](../scripts/swift.ts#L318) skip percentages and null. The later optional merge interprets omission as inheritance. The typed [Swift material](../src/style/schema.ts#L277) also has no emitter branch. Simply adding percent support would still leave clearing broken. Preserve units, token references and explicit clears until selection finishes. Make unsupported host effects visible during generation.

[JSON v2](../scripts/json.ts#L26) gives the surface only name, ancestry, color and recipes in this fixture, in both modes. A consumer cannot reconstruct 5 or 75 from that data. Keep v1/v2 readable. Add a separately versioned compiled export containing effective token deltas for every supported family, ordered predicates and motion bindings, with a round-trip test that has no access to the original system.

### 5. High for symbolic palettes · The default Rune encoder can return unresolvable keys

Two different host-dependent Oklab mixes passed to separate [toRuneAttrs](../src/style/rune.ts#L154) calls each yield `ts-derived-0`. The implicit table is recreated and discarded. A shared table yields `ts-derived-0` and `ts-derived-1` and lets the host publish both values. Simple tints bypass the problem. Today callers can do this safely for one theme lifetime.

```ts
const palette = createDerivedRunePalette()
const theme = compileTheme(sheets, { colorMode: "symbolic" })
const attributes = theme.bind(style => toRuneAttrs(style, palette))
// After encoding, publish palette.evaluateAll(hostColors, scheme) with these attributes.
```

Ship a host encoder that owns both the binding and the table. Reject an unrepresentable expression if no persistent table is available. Re-evaluation scales with the number and complexity of derived expressions, even when it is independent of the number of views.

### 6. Medium · Patches and layers disagree about order

Base `paddingStart: "4"` followed by a dense patch `paddingX: "2"` yields **[16, 5]**. [Raw patching](../src/style/normalize.ts#L554) spreads objects and [normalization](../src/style/normalize.ts#L241) subsequently prioritizes the longhand. Two ordered writes would yield **[5, 5]**. The first interpretation is defensible for editing an existing declaration. The API does not separate that operation clearly from composing a new style. Keep legacy deep edits stable, make new composition append canonical writes and show both origins in an inspector.

## Where the types stop helping

The best part of the current API is its local inference. [createStyleBuilder](../src/style/define.ts#L124) knows the token names, distinguishes `"4"` from `px(4)` for a numeric scale and can infer part names and variant values. [The Bark fixture](../src/style/bark-example.test.ts#L242) shows how little machinery a new control actually needs. Keep that experience.

I checked the following examples with the repository's TypeScript compiler and exercised the runtime cases with Bun. The surprising part is that valid composition fails while several misspellings cross the boundary.

| Operation | Current outcome | Recommended contract |
| --- | --- | --- |
| Pass `b.skin("status", …)` or `b.defineRecipe({ role: "status", … })` to `styleRole` | TS2322 when assigned to [StyleRoleRef](../src/vocabulary/Tessera.ts#L129). Both return a recipe with an optional, broad `RecipeTarget`. | Preserve a required literal role target in the result. Add a positive type test for the actual builder chain. |
| Use `hazelBuilder.defineRecipe({ primitive: "buton", … })` then try `target: { kind: "primitive", name: "buton" }` | The first typo fails. [The alternate input](../src/style/define.ts#L56) accepts the second. | Apply the same primitive constraint to both forms. Keep the wide form at an explicit import boundary. |
| Use `padding: "typoSpace"` inside the first and then second `extendSystem` callback | First rejected, second accepted. [The return type](../src/style/define.ts#L443) widens the token object to `Tokens`, which feeds the next key derivation. | Carry the existing name union through each extension. Preserve host and primitive constraints too. |
| Build a Hazel system by spreading `hazelSystem.recipes` into `hazelBuilder.defineSystem` | TS2322. The [preset index](../src/style/recipes/index.ts#L72) erases the recipe types to `ReadonlyArray<Recipe>`. `extendSystem` works. | Keep an exact keyed registry internally and a wide iteration view for emitters. |
| Call `theme.resolve({target: "buton", part: "iocn", options: {varinat: "xxxl"}})` | [ResolveQuery](../src/style/resolve.ts#L454) accepts this. Unknown target alone returns `{}`. | Infer queries from a control handle. Provide a checked dynamic lookup for decoded host inputs. |
| Call `compileTheme(hazelSystem).resolveColor("fg", {colorScheme: "both"})` | Type-checks, then [throws](../src/style/resolve.ts#L259) for distinct light and dark colors. Identical colors can mask it. | Permit `both` for symbolic resolution. Return a named pair through a separate RGBA method. |
| Call `program.sheet(originalRecipe)` immediately after building and linking | Throws “Recipe does not belong to this program.” [Normalization](../src/style/normalize.ts#L531) copies recipes, and [the map](../src/style/link.ts#L87) keys by object identity. | Public lookup by typed target plus surface. Keep interning private. |
| Register a role twice | Last silently wins. [Duplicate surfaces](../src/style/normalize.ts#L1109) throw. | Reject duplicates with both origins. Preserve explicit `replaceRecipe` for intentional replacements. |
| Assign `presence({curve: time(80)}, {curve: time(80)})` to a [Slot](../src/sheets.ts#L49) | TS2322. The helper produces two edges with poses, the slot accepts two bare curves. | Choose one wire shape, or expose a distinct host-only presence type. Check a complete helper → link → decode example. |

There is a second problem with names. The [current skin helper](../src/style/define.ts#L293) creates a global role. The [prototype skin helper](../prototype/app/skin.ts) checks part names on a record. The [RFC](style-v3-rfc.md#2-authoring) proposes a control-bound sheet. Likewise `linkSheets` returns an in-memory object with methods and maps, while [link](../src/sheets.ts#L106) returns measured slots. Both say `version: 3`. Neither is the native UI wire v2 or the JSON theme v2. Give serialized artifacts a discriminant and an independent version. Reserve one meaning per public word.

## What to borrow

These are comparisons of documented API behavior. I did not benchmark competing frameworks. The useful unit of comparison is the same design edit, such as changing the appearance of an icon inside a selected item.

| Reference | What makes the edit work | Tessera decision |
| --- | --- | --- |
| [Panda slot recipes](https://panda-css.com/docs/recipes/slot-recipes) | One declaration lists slots and groups variants by slot. Consumers can derive their variant props. | Infer slot access and accepted variants from a control contract. Keep vocabulary-owned semantic props so a product theme cannot change event or wire types. |
| [Ark UI styling](https://ark-ui.com/docs/guides/styling) | Scope, part and state are observable on the rendered element. | Make the renderer publish the contract it implements. Keep DOM attributes as a web projection. Repeated native parts need stable instance keys. |
| [StyleX composition](https://stylexjs.com/docs/learn/thinking-in-stylex/) and [resolution settings](https://stylexjs.com/docs/api/configuration/babel-plugin/) | Shorthand conflicts and application order have named semantics. | Specify one portable policy. Expand each object into longhands with explicit per-object precedence, then let later matching writes win per longhand. Avoid a selectable policy per host. |
| [React Native StyleSheet](https://reactnative.dev/docs/stylesheet) | Ordered composition has a simple override model and can retain identity when an input is absent. | Compose small typed fragments directly. Intern immutable compiled fragments. Keep structural replacement explicit. |
| [vanilla-extract theme contracts](https://vanilla-extract.style/documentation/api/create-theme-contract/) and [DTCG Resolver](https://www.designtokens.org/tr/2025.10/resolver/) | Theme names and types can be specified separately from values. Contexts describe alternative values. | Separate the semantic token contract from Hazel defaults. Model density and color as independent token inputs. Keep control replacements outside the token resolver. |
| [Flutter WidgetStateProperty](https://api.flutter.dev/flutter/widgets/WidgetStateProperty-class.html) | The resolver sees the current set of states, including simultaneous states. | Evaluate the actual set for each owner. Use serializable predicates so native hosts can execute them without callbacks into JS. |
| [React Aria interaction styling](https://react-aria.adobe.com/styling) | Controls expose interaction facts across mouse, keyboard and touch. | Have hosts produce meaningful pressed, focused and focus-visible facts. Include keyboard activation and disabled/busy behavior in conformance tests. |
| [Tamagui variants](https://tamagui.dev/docs/core/variants) and [compiler](https://tamagui.dev/docs/intro/compiler) | Variant definitions are separate from rendering. Static work can be extracted or hoisted. | Keep simple data declarations and specialize known options at link time where measurement warrants it. Tessera already owns the program, so it can do this without a React source compiler. |
| [Compose custom design systems](https://developer.android.com/develop/ui/compose/designsystems/custom) | Typed values are provided to a subtree and read by components. | Scope a small environment identifier through renderers. Resolve token changes independently of a control's part structure and interaction state. |

None of these choices requires adopting an entire framework. A web-only recipe library would still leave Tessera responsible for native state, clears and motion. A fully imperative per-host styling API would make shared output comparisons much harder.

## Proposed authoring API

The following is a design sketch. It is intentionally additive and uses the existing vocabulary builders. Only a designer building a new control needs to describe its parts. A feature author should usually need a token override or a local style.

```ts
// Proposed. The control registry supplies parts, option domains, defaults and state owners.
const ui = design(hazelSystem, controls)
const dense = ui.surface("dense", { space: { "2": 5 }, duration: { fast: 75 } })

const save = ui.skin(controls.button, "settings.save", {
  root: { paddingX: "2", transition: "fast" },
  parts: { icon: { opacity: 0.8 } },
  rules: [
    { when: { self: ["hover"], without: ["selected"] }, parts: { icon: { opacity: 1 } } },
    { when: { self: ["pressed"] }, root: { scale: 0.98 } },
  ],
})

const settings = ui.pack({ surfaces: [dense], skins: [save] })
const program = linkSheets(settings)

h.stack.styleSurface(dense).children(
  h.button.skin(save).variant("primary").label("Save").icon("check")
)
```

The stable name is a serialized identity, written once. The registry tracks availability at link time. A cross-pack reference must import the corresponding pack. For older clients, a compatible skin can lower to a role name and use today's wire. Features needing new host facts must declare that requirement and select an explicit fallback before mounting.

The proposed contract deliberately makes `h.text.skin(save)`, `parts.icno`, and `variant: "primray"` type errors. A local skin cannot add a part or assume an editor or focus target exists. A control-level recipe still owns defaults and variants. A designer can replace a control's entire presentation only by supplying a compatible part contract or an explicit mapping. Compare [Hazel tabBar](../src/style/recipes/tabBar.ts) with the [Bark fixture](../src/style/bark-example.test.ts#L242). One has `tabIcon`, the other `tile`. Mapping by string resemblance would be an unsafe migration.

### What a primitive maintainer gets

[Stack](../src/style/recipes/stack.ts#L33) and [grid](../src/style/recipes/grid.ts#L25) each restate the same eight density mappings. Stack repeats three axis choices in compounds just to restore display. Its [vocabulary](../src/vocabulary/spec.ts#L109) already knows the default axis, density, alignment and inset. The proposed primitive API can remove those three sources of duplication.

```ts
// Proposed excerpt. The mapper runs at definition time. Only data enters the program.
const density = ui.variants(controls.stack, "density", {
  tight: "0.5", snug: "1.5", compact: "2", cozy: "3",
  regular: "4", relaxed: "6", none: "0", loose: "5",
}, step => ({ root: { gap: step, rowGap: step } }))

ui.recipe(controls.stack, {
  variants: {
    density,
    axis: {
      vertical: { root: { layout: "column" } },
      horizontal: { root: { layout: "row" } },
      reflow: {
        root: { layout: "column" },
        regular: { root: { layout: "row", align: "center" } },
      },
    },
  },
  rules: [
    { when: { flags: ["regularOnly"], sizeClass: "compact" }, root: { hidden: true } },
    { when: { flags: ["compactOnly"], sizeClass: "regular" }, root: { hidden: true } },
  ],
})
```

The two rules directly describe when to hide. No rule needs to know which layout to restore. The same density fragment can attach to grid if the option domain and written parts agree. Validate exhaustiveness for each variant that a recipe chooses to style. Allow a recipe to ignore semantic props like `entering` that the renderer handles. This keeps the vocabulary independent of the design pack.

### What the renderer supplies

A multi-part interaction should name both the subject and the owner. For example, the following rule belongs to a choice group. It has no special nesting limit.

```ts
{
  when: { part: "option", all: ["hover"], none: ["disabled", "selected"] },
  parts: { mark: { background: "control-hover-fill" } },
}
```

The linker checks that `option` is an ancestor of `mark`. At render time, the control binds the specific option key. A host should be able to ask why option A's mark changed while B's stayed still. A useful answer shows the winning rule, losing candidates, state owner, token origin and any host fallback.

```text
choiceGroup[shipping].option[express].mark.background
  rule 12 matched    option[express] hovered, enabled, unselected
  value              control-hover-fill → #52525c33 (light)
  source             choiceGroup / style=list / option.hover
  Rune shortcut      unsupported owner depth, use direct evaluation
```

That trace is proposed output. The current Rune encoder cannot infer this fallback by itself.

## What to rewrite

### One definition of a winning declaration

1. **Validate once.** Check duplicate targets, defaults, part ancestry, motion part and option references, and token references including cycles. Validate identifiers after host name conversion as well. Keep source paths and original names for errors. Today [buildRecipe](../src/style/define.ts#L235), system assembly, surface resolution and flattening repeatedly normalize recipe objects.
2. **Compile ordered writes.** Retain `byPart`, symbolic colors, token keys and the existing surface graph. Each write needs a destination, predicate, order, operation and origin. Preserve legacy order including where regular branches occur. Resolve inert policy once per control instance. Compile implicit legacy exclusions to explicit predicates. Append new local styles after the control defaults and variants.
3. **Represent three outcomes.** Absence means inherit, set carries a value, clear discards the prior local value. Define the host reset per property. A cleared constraint removes the cap. A cleared text color may need to inherit. Keep percentages until the host knows the available size. Compress edges only after merging or prove compression preserves future writes.
4. **Use a reference evaluator.** Make the current single-state resolver the starting point and fix the contradictions first. Give it a complete set of owner states and a surface. Generate fast paths only for properties and predicates a host can express. The reference result defines expected values in the conformance suite. CSS can still respond locally without a JS call on every hover.
5. **Account for every host write.** Maintain a typed coverage table keyed by canonical field, refined by value form, operation, trigger and host. Report native support, equivalent lowering, declared fallback or unsupported. A field-level checkbox for `maxWidth` would have missed both percentage and clear failures. Fail strict builds on required unsupported behavior. Keep the current compatibility generator available during migration.

A possible internal record for the width example is `{ slot, guard, order, op: "clear", field: "maxWidth", source }`. Keep the actual type a discriminated union so a length cannot silently become a color. Export a versioned data format separately from JS lookup indexes. Build the JSON writer from this representation and supply an independent decoder fixture.

### Keep the host boundary small

| Area | Keep | Replace or isolate |
| --- | --- | --- |
| Authoring | Typed token expressions, exact lengths, closed variants, reusable defaults, explicit complete replacement | Repeated primitive generics, global string roles for local differences, implicit patch precedence |
| Linking | Surface graph, normalized longhands, part buckets, motion validation, cached bindings | Object-identity lookup in public APIs, silent target replacement, loss of rule origin |
| CSS | Custom properties, static rule generation, reduced-motion handling, structural scopes | Variable selector weight, conflated visibility and layout, splitting selector strings on comma-space in [scopeDualSelector](../scripts/css.ts#L1001) |
| Swift | Generated typed lookup and ordered predicate matching | Root-only metrics and [motion uses keyed only by name](../scripts/swift.ts#L931). Key by target kind, name and effective surface. Document or supply the required palette and radius runtime. |
| Rune | Symbolic colors, derived table and host-side interaction shortcuts | Ephemeral table defaults and silent loss of unsupported patches. Move the adapter out of the default authoring barrel with a compatibility re-export. |
| Motion | Host clock, measurement, cancellation and OS-owned system presentations | Competing authoring meanings for a skin, unchecked ownership and two different presence shapes |

Keep the current UI wire separate. Keep the [retained player](../prototype/README.md#evidence-and-limits) experimental. Its measured boxes, springs and presence address a different problem from CSS specificity, unknown parts or missing surface metrics. Adopting it would add native packaging and lifecycle work before it solved those issues. Revisit shared native execution if multiple hosts still require separate predicate interpreters after a data-driven backend is working.

### Performance questions worth measuring

[resolveInteractive](../src/style/resolve.ts#L1077) can request rest, owner hover and seven state combinations for one cold part. Some hit the same cache entry. [bind](../src/style/resolve.ts#L1221) avoids repeating the encoder on a cached result, while query normalization and key construction still run. Measure the cost before changing the cache. Index each part by the conditions it actually reads before considering more elaborate caching. A part with no interactions needs no hypothetical queries.

Benchmark cold link, first visible screen, warm resolution, palette updates and scroll separately. Record p50/p95, allocations, unique cache keys, host publications, native startup and compressed delivery size. Compare the same control mix and state sequence on each path. Do not trade a larger all-combinations table for an unmeasured speedup.

## Shipping order

| Change | Evidence required to ship |
| --- | --- |
| **1. Make divergence visible.** Turn the audit cases into assertions as each bug is fixed. Add a macOS job alongside [Linux CI](../.github/workflows/check.yml). Correct the unqualified guarantees in [the language guide](style-language.md). | Compiled Swift and real computed CSS execute in CI. Existing selected-focus and placement behavior stays green. The badge sweep agrees in both modes. |
| **2. Repair the small contracts.** Fix regular visibility, role target inference, primitive constraints, chained token keys, scheme typing, persistent Rune palette ownership and duplicate diagnostics. | Positive and negative consumer type tests cover actual imports, through two extensions. Exercise instance lookup and host records. Preserve explicit legacy overrides. |
| **3. Replace selection and lowering behind the existing API.** Start with badge, stack, choice group, button, sheet and the dense fixture. Add a diagnostic mode and a versioned export. | Direct, bound, CSS, Swift and decoded records agree on supported cases. Unsupported writes name the property, source and fallback. Test every subset of relevant interactions for these fixtures, repeated items, RTL, nested surfaces and clears. |
| **4. Pilot control-bound styles.** Migrate one real settings or composer feature with a stateful nested part. Compare the new and old paths in development with one painting owner. | Measure edited files, authored code including descriptors, bridge calls, startup and frame times. Require correct keyboard focus, interrupted exits, reduced motion and a rollback by root. |
| **5. Decide how much to delete.** Retire a legacy path only after cataloging its remaining users and proving its replacement. | A second host consumes the same unedited rules without adding product-specific branches. If that still requires independent evaluators, compare a shared player against the measured baseline. |

**Decision today.** Fund the evaluator and backend rewrite in stages. Make the typed attachment fix available independently. Leave the 69 recipes, native wire and product presentation choices intact while the replacement proves itself. A full rewrite earns approval only if the smaller change cannot support a real second host within measured product budgets.
