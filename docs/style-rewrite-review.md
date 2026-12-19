# Tessera style rewrite review

20 December 2026 · Working tree based on `3bf1a46` · TypeScript 7.0.2 on macOS

## Resolution

The eight findings below describe the pre-fix rewrite. The current [authoring guide](style-language.md) documents the corrected API.

- The [public consumer tests](../test/style-consumer.typetest.ts) exercise mode inference, typed patches, motion predicates, token lookups, pack membership and readonly queries. The declaration build runs during `bun run check`.
- [Runtime regressions](../src/style/design.test.ts) cover control replacements, combined Rune output, unsupported CSS predicates, malformed artifacts, numeric domains and both cache orders. The decoder validates compiled data. Pass `theme.program` directly to generators.
- The [Apple audit](../scripts/style-audit.swift) checks empty motion conditions in compiled Swift and exercises scoped typography and clears in WebKit. CSS rejects unsupported structural group guards. A surface appearance is a host hint.
- Native Rune glass, compositor behavior and Bark exit animations remain external renderer responsibilities.

## Original findings

**Keep the control-bound API. Fix the color-mode contract before shipping.** I reproduced a runtime exception with a strict TypeScript consumer using only public exports, with no casts or explicit type arguments. Several other mistakes compile but fail at link time. A third category reaches a host and changes presentation without a diagnostic.

The [authoring guide](style-language.md) describes the intended API. The [earlier review](style-api-review.md) records the baseline. This review covers the current implementation, including the new materials path.

## 1. High · The symbolic theme can contain RGBA values

[Theme factory](../src/style/resolve.ts#L1001) · [Rune binding](../src/style/rune.ts#L349) · [Palette evaluation](../src/style/rune.ts#L127)

This entire example passes strict TypeScript.

```ts
import { ui, hazelSystem } from "@mapletechlabs/tessera/hazel"
import { compileTheme } from "@mapletechlabs/tessera/style"
import { bindRune } from "@mapletechlabs/tessera/rune"

const rune = bindRune(compileTheme(hazelSystem))
const query = ui.query("menu", { part: "panel" })
rune.current(query)
rune.palette.evaluateAll({}, "light")
```

The last line throws while converting an undefined color to hex. The argument position infers `M = "symbolic"` from the return type. The implementation defaults to `"rgba"` and casts that value to `M`. A standalone assignment to `CompiledTheme<"symbolic">` reproduces it too. The generic cast predates this rewrite. The new Rune binding makes it especially easy to hit.

**Use today** — Pass `{ colorMode: "symbolic" }` to `compileTheme` when binding Rune. I verified the same menu then produces `#ffffffff|#1e1e1eff` and an empty derived table.

**Fix** — Give calls with no mode a concrete RGBA return signature. Require a present mode for generic inference. Check the mode at the Rune boundary for JavaScript callers. Add negative compiler tests for contextual inference, explicit symbolic type arguments with omitted mode, and a typed options object whose symbolic mode is optional. Retain the positive symbolic palette test.

## 2. High · The authoring contract gets wider after the first call

[Style factory and pack](../src/style/design.ts#L62) · [Recipe patches](../src/style/define.ts#L181) · [Motion predicates](../src/style/schema.ts#L216) · [Rule predicates](../src/style/schema.ts#L794)

Direct literals reject an unknown button part, unknown material, wrong button size and cross-control `.styles()` attachment. These probes also used direct TypeScript calls, with no casts.

| Accepted by the compiler | Observed outcome |
| --- | --- |
| `ui.recipe("sheet", { motion: { exit: [{ motion: "dropOut", part: "panel", when: { plcement: "top" } }] } })` | Linking rejects the unknown key. The correctly spelled key with an invalid value is caught by TypeScript. |
| `ui.styles("menu", "x", { variants: { typo: { x: {} } } })` | Construction throws. Menu has no option axes, so the mapped type becomes `{}`. |
| `ui.styles("menu", "x", { rules: [{ when: { options: { typo: "x" } }, root: { opacity: 0.1 } }] })` | Linking rejects the option. |
| `ui.styles("button", "x", { rules: [{ when: { all: ["hover"] }, root: { opacity: 0.1 } }] })` | Linking requires an owner. The type permits owner-only keys without a part. |
| `hazelBuilder.extendRecipe(save, { base: { parts: { icno: { opacity: 1 } } } })` for a button style named `save` | Linking rejects the part. The style result has already widened to `AnyRecipe`. |
| `const q = ui.query("button", { options: { size: "small" } })` followed by `if (q.options) q.options.size = "gigantic"` | The inferred result exposes a mutable string dictionary. `resolveChecked` rejects the mutation. |
| A new material in `extendSystem` with `fallback: "missing"` | Linking rejects the missing color. Unlike a surface override, the extension uses the broad token type. |

Preserve the control's parts, flags and option domains in the result of `styles` and `recipe`. Derive patches and readonly query results from that contract. Replace the broad motion `when` via `Omit` before adding the typed one. Use `never` for absent option axes and a discriminated union for part predicates. Keep graph membership, ancestor checks and token cycles in the linker.

### A replacement can invalidate a previously typed query

[Pack replacement](../src/style/design.ts#L173) · [Link validation](../src/style/link.ts#L160)

```ts
const replacement = hazelBuilder.defineRecipe({
  primitive: "button",
  parts: { imaginary: "part" },
  base: { parts: { imaginary: { opacity: 1 } } },
})
const theme = compileTheme(ui.pack({ recipes: [replacement] }))
theme.resolveChecked(ui.query("button", { part: "icon" }))
```

Construction and linking succeeded. Resolution threw `Unknown part icon`. The pack accepts any recipe with an installed target key. Compatibility is checked against attached roles only. Require a contract-preserving replacement in `ui.pack`. Expose intentional changes to the control contract through a new registry.

The independent pack and query factories also allow a valid handle from an uninstalled pack. Ordinary resolution silently skipped that style. A different style with the same control and name in the active pack won even in checked mode. This follows the documented name-based identity. Offer a pack-bound query helper or a development check for imported handles if users need stronger guarantees.

## 3. High · Strict Rune reports can approve missing paint and focus feedback

[Encoder](../src/style/rune.ts#L295) · [Snapshot path](../src/style/rune.ts#L359) · [Policy](../src/style/rune.ts#L459) · [Report](../src/style/diagnostics.ts#L25)

I inspected the attached role with `inspectHost(pack, runePolicy(), { target: role.target, strict: true })`. Two independent probes showed why a field-by-field answer is insufficient.

- A ghost button hover wrote `background: "primary"` and `backgroundOverlay: "wash"`. Both were reported as lowered. The shortcut sends only the overlay because the encoder uses an `else if`. A direct snapshot contains both the fill and overlay.
- A focus-visible rule wrote `focusRing: { color: "fg" }` and a separate hover rule wrote `opacity: 0.25`. Coverage approved the ring and recommended `current()` for opacity. With both states active the snapshot had opacity 0.25 and no ring. The shortcut carried the ring. Replacing the complete attribute set as documented drops keyboard focus feedback.

Check the combined writes for a target and part, including the underlying control. Make full snapshots encode every supported active property before recommending them as a fallback. Test the actual emitted attributes for simultaneous states. A report that checks only the role should identify its limited scope.

## 4. High · A valid motion binding emits uncompilable Swift

[Swift motion emitter](../scripts/swift.ts#L912) · [Motion lookup](../src/style/link.ts#L184)

```ts
const sheet = ui.recipe("sheet", {
  motion: { exit: [{ motion: "dropOut", part: "panel", when: {} }] },
})
const swift = generateSwift(ui.pack({ recipes: [sheet] }))
```

TypeScript and linking passed. Swift rejected `when: []` with `use [:] to get an empty dictionary literal`. Empty conditions are valid and match unconditionally. The same issue occurs when all values are filtered out. Normalize empty predicates to absence once during linking or emit a Swift dictionary literal. This emitter defect also exists in the baseline.

## 5. High · WebKit can apply a conditional style unconditionally

[CSS predicate compiler](../scripts/css.ts#L919) · [Owner handling](../scripts/css.ts#L1033) · [Reference matcher](../src/style/resolve.ts#L607)

```ts
const role = ui.styles("button", "group", {
  parts: { icon: { opacity: 0.9 } },
  rules: [{
    when: { part: "icon", all: ["groupHover"] },
    parts: { icon: { opacity: 0.17 } },
  }],
})
```

With no group or interaction, TypeScript returned 0.9. Offscreen WebKit computed 0.17 both with and without cascade layers. The ordinary state selector drops `groupHover`. Special scope handling examines only positive root states. Negated group predicates are also filtered out of the generated selector. Implement the supported structural forms or reject unsupported combinations during CSS generation. Never silently remove a guard.

## 6. Medium · The same text style produces different presentation

[Text evaluation](../src/style/resolve.ts#L840) · [CSS text](../scripts/css.ts#L758) · [CSS clamp](../scripts/css.ts#L819) · [Swift text metrics](../scripts/swift.ts#L457)

I used a regular-width WebKit view with the generated stylesheet, separate from app renderer CSS. Both CSS modes produced the same results.

| Probe | TypeScript | WebKit |
| --- | --- | --- |
| Surface changes body to 18px mono, uppercase, tabular numerals | All four applied | 18px, Inter, no transform, normal numerals |
| Default body, then `fontSize: 35`, then `fontSize: null` | 14px from the text role | 16px inherited from the parent |
| `layout: "row", lineClamp: 2` then `lineClamp: null` | Row with no clamp | Display stayed `-webkit-box` |

CSS reads font facets from root tokens and only scopes selected metrics. Swift's generated text metrics contain size, line height and tracking, so the scoped font, case and numeric settings are missing there too. Define a per-property clear contract and give incidental clamp display its own reset. Add web fixtures for the three rows and assert the emitted Swift text facets.

**Appearance needs a decision.** A surface with `colorScheme: "dark"` set the computed CSS scheme to dark while the Hazel frame stayed white on a light page. TypeScript returned the light background plus a dark scheme marker. The Swift paint helper looks at the environment. If the surface should force appearance, make the token lookup follow it across hosts. If this is a renderer hint, document what the host must set, especially for material fallbacks.

## 7. Medium · The JSON reader exposes a lossy system and trusts value shapes

[Reader](../scripts/json.ts#L82) · [Linked system](../src/style/link.ts#L47) · [Validation](../src/style/validate.ts#L58)

- The linked program itself round-trips correctly in the tested cases. The decoded `.system` contains empty recipe bodies and option values. I resolved an attached opacity of 0.31 from the decoded program, then got `undefined` from `compileTheme(decoded.system)` for the same query. The type promises a reusable style system. Keep decoded metadata separate from recompilable source or reconstruct an equivalent source representation.
- Changing one serialized opacity to `"wrong"` passed `readJson` and `resolveChecked`. Calling `.toFixed()` on the purported number threw. The guide scopes this reader to trusted build artifacts. Even for trusted input, validate emitted field types at the boundary or expose an explicitly unchecked reader.
- A typed declaration using `Number.NaN` for opacity passed linking, became `null` in JSON and yielded invalid Swift. A numeric weight of 400.5 also failed Swift's integer requirement. Validate finite numbers and each integer-only domain before generation.

## 8. Medium · An empty surface name aliases the root cache

[Surface registration](../src/style/normalize.ts#L1154) · [Direct cache](../src/style/resolve.ts#L1075) · [Interactive cache](../src/style/resolve.ts#L1136)

With `ui.surface("", { space: { "2": 51 } })` and a button style using `paddingX: "2"`, querying root first returned 8 for both. In a fresh theme, querying the surface first returned 51 for both. Even `resolveChecked` admitted the empty name. Reject empty identifiers consistently or keep missing and empty surface IDs distinct in the cache. Add both query orders to the test.

## What passed and what to gate

- `bun run check` passed both TypeScript projects and 133 tests. The prototype suite passed, including 23 Rust tests.
- `bun scripts/style-audit.ts --apple` passed. The audit checked 68 option defaults and 720 badge padding cases in each CSS mode. It did not cover the new WebKit probes above.
- An external consumer importing the package entry points compiled under strict TypeScript 7.0.2, with `noUncheckedIndexedAccess`, and in a separate declaration-only build. Generated Swift with the supplied Hazel vocabulary enums also type-checked.
- Adding `exactOptionalPropertyTypes` to that consumer produced 15 package diagnostics and one at `bindRune(theme).current(ui.query(...))`. The package ships TypeScript source. Omit absent properties consistently and include this consumer configuration in CI if supported.
- This review exercised the TypeScript Rune adapter and generated Swift. Native Rune compositing, live glass rendering and exit transitions in Bark remain outside the test boundary.

**Fix order** — First lock down mode inference and the lost focus indicator. Then enforce control identity through replacement and patching, fix Swift emission and CSS predicates, and promote the host probes into CI. Keep dynamic APIs for wire consumers and make their validation guarantees explicit.
