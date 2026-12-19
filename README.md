# Tessera

Build typed Effect UI screens with semantic controls and layout, a DOM renderer, and a native host protocol. Tessera extracts the shared design system from [Hazel](https://github.com/MapleTechLabs/hazel). Its tags are `ts:*`, its CSS hooks `data-ts` and `--ts-*`, and its vocabulary `tessera`.

## Install

For the 0.4 host contracts, resolve main once and pin the resulting commit in your app. The package ships TypeScript sources. Provide your app's own Effect 4 and `@effect/ui` (tested with the Effect-TS/ui build `9a74c82`). The UI peer is optional for build scripts that only generate themes.

```sh
bun add '@mapletechlabs/tessera@github:MapleTechLabs/tessera#main'
```

## Host contracts in 0.4

Use `TesseraCommand.SetFocusChecked`, `SelectChecked` and `RevealRow` after a render. Inspect the returned `kind` before updating selection, opening a follow-up action or highlighting a row. A host must read back the responder or the measured key and placement. If the ref disappeared, the operation was unsupported, or a reply was invalid, the command refuses. The legacy commands still report ref lookup only.

A native shell supplies `profileFrom(installedNames)` to `makeNativeHost` as its `profile`. Derive the names from the installed views. Never copy all keys from `obligations` into a production profile. The linker checks the features used by the changed nodes before sending wire data. A protected field requires an explicit secure binding even on a legacy host. Use `linkExtensions` before mounting to check the platform's providers and event names.

For each required feature, supply the result of its independent host probe to `conformanceGaps`. Missing installations, absent probes, duplicates and skipped or failing observations block coverage. Native adapters must validate the complete batch before mutating live state, keep the last committed sequence on failure, and report event source and observed sequence. Wire version 2 remains in use.

## Compose a screen

```ts
import { Renderer, UiSchema } from "@effect/ui"
import { Schema } from "effect"
import { UI } from "@mapletechlabs/tessera"
import { withWebHost } from "@mapletechlabs/tessera/web/mount"

const Message = UiSchema.TaggedEnum({ Add: {} })
const Counter = UI.subset(["stack", "text", "button"])({
	name: "Counter",
	props: Schema.Struct({}),
	model: Schema.Struct({ count: Schema.Int }),
	message: Message,
}).make({
	init: () => ({ count: 0 }),
	update: { Add: ($) => $.evolve({ count: (count) => count + 1 }) },
	view: (h, model) =>
		h.stack.density("compact").children(
			h.text.role("display").numeric().children(String(model.count)),
			h.button.label("Add").on("press", () => Message.Add()),
		),
})

const app = withWebHost(Renderer.mount(Counter, {}, document.body))
```

Launch the returned Layer for the life of the screen. Use `UI.component` for the full vocabulary when your host implements it. The default web host includes the shared renderers. Product views such as the chat composer need app renderers. Before mounting, register your own trusted glyphs with `registerIcons` from `/web/icons`, or use the supplied Tabler set.

```ts
import { registerIcons } from "@mapletechlabs/tessera/web/icons"
import { tablerIcons } from "@mapletechlabs/tessera/web/tabler"

registerIcons(tablerIcons)
```

Include the exported `tablerLicense` in your app’s notices if you bundle those icons. Only the selected SVGs ship with the module. Run `bun run icons` to regenerate the set after changing icon names.

When defining a host mount function, use `UI.Requires<SupportedKeys>` as the vocabulary accepted by `Component.Members`. A component defined with `UI.subset(["button"])` can then run in any host that supports buttons. A component defined with `UI.component` declares the full vocabulary, even if its current view only uses one builder.

## Use the core vocabulary

`UI.component` includes Hazel's product tags: chat, calls and Hazel's own `commandPalette`, whose results are a fixed shape it filters and highlights itself. A product outside chat uses `UI.core`, which has every other tag (`Spec.hazelKeys` lists the ones it leaves out).

Compose a command palette from core tags, so the screen owns the query, the scope, the suggestion and the keyboard's row ([`demo/CommandDemo.ts`](src/demo/CommandDemo.ts)):

```ts
h.sheet.open().chrome("none").placement("top").width("wide").children(
	h.searchField
		.style("bare")
		.value(model.query)
		.completion(rest)
		.token(model.scope ?? undefined)
		.keys(["ArrowDown", "ArrowUp", "Enter"])
		.on("key", ({ chord }) => Message.Pressed({ chord }))
		.on("accept", () => Message.Accepted())
		.on("clearToken", () => Message.LeftScope()),
	h.list.role("listbox").children(
		results.map((each, at) => h.item.title(each.title).detail(each.url).current(at === model.current)),
	),
)
```

- A `listbox` list's items are options. The screen marks one `current`, and the field beside the list names it to assistive tech while keeping focus.
- `keys` are the chords the screen takes from the field, each raising `key`.
- `completion` is drawn after the caret. Tab or the right arrow at the end of the text raises `accept`.
- Backspace in an empty field raises `clearToken`.

A sheet's `width` (`narrow`, `regular` or `wide`), `placement` (`center` or `top`) and `chrome` (`none` drops the title row) apply from the regular size class. Sheets play an exit motion before they leave, and a top-placed sheet drops in rather than scaling.

## Choose a native presentation

In a shared view, annotate a semantic control once. The model still owns its value and handles the same event in each presentation.

```ts
import { UI } from "@mapletechlabs/tessera"
import * as Apple from "@mapletechlabs/tessera/apple"

h.screen.title("Appearance")
	.annotate(Apple.NavigationTitle, "large")
	.children(
		h.toggle.label("Dark mode")
			.checked(model.dark)
			.annotate(UI.Presentation, "adaptive")
			.on("change", ({ checked }) => Message.Changed({ checked })),
	)
```

| Request | Web | Native bridge |
| --- | --- | --- |
| Omitted | Existing renderer | Existing client behavior |
| `"adaptive"` | Product control | System if advertised, otherwise custom |
| `"custom"` | Product control | Product styles |
| `"system"` | View error | System if advertised, otherwise a view error |

Pass `{ systemControls: ["navigation", "toggle"] }` as the second argument to `makeNativeHost` only when the installed client implements those controls. The bridge resolves explicit requests and sends `"system"` or `"custom"` in `props.annotations["tessera.presentation"]`. The client applies the chosen presentation. Unsupported required controls throw in the host, which Effect UI can report through its view error boundary. Prefer adaptive for shared screens.

`UI.annotation("example.badge", ["button"], Schema.String)` defines a typed Effect key. The builder checks the tag and validates the encoded JSON. Later writes to a key replace that hint on the same node. The `tessera.*` namespace is reserved. The optional Apple module exports keys for title display, toolbar background, switch symbols, sheet detents and drag indicators. Web ignores these hints. Native clients decode only the keys they support.

See the [SwiftUI example](https://github.com/MapleTechLabs/tessera/tree/v0.3.0/prototype/ios), [HazelUI integration test](https://github.com/MapleTechLabs/tessera/tree/v0.3.0/prototype/tests/hazel) and [styling and motion RFC](https://github.com/MapleTechLabs/tessera/blob/v0.3.0/docs/style-v3-rfc.md). The package ships the keys and host handling. The native views and experimental player are repository examples.

## Style a control

Use `ui.styles` to define a named style for a specific control. Include it in the pack and attach it in the view with `.styles()`. TypeScript checks the parts, options, flags and tokens.

```ts
import { controls, ui } from "@mapletechlabs/tessera/hazel"
import { linkSheets, px } from "@mapletechlabs/tessera/style"

const menu = ui.styles(controls.menu, "workspace.menu", {
    parts: { panel: { material: "floating", radius: px(12), padding: px(5) } },
})
const program = linkSheets(ui.pack({ styles: [menu] }))

// In the view
h.menu.styles(menu)
```

See the [style guide](docs/style-language.md) for conditional rules, complete recipe replacements, surfaces and tracing. The [materials guide](docs/materials.md) covers glass, themed fallbacks and renderer responsibilities.

## Build a host

- Use `makeRegistry` from `/web/primitives` with individual renderers or combine `primitives` from `/web/defaults` with app renderers. Pass that registry to `makeWebHost` from `/web/host`. Duplicate keys fail at startup.
- Generate CSS in a build script and load it with the page. Select the recipes your host implements, including any nested parts. Override the resulting CSS custom properties with the app theme.
- `/native/host`, `/native/tree`, and `/native/wire` provide the TypeScript side of the native bridge. SwiftUI views and platform integration live in the host app.

```ts
// Use the linked program above for all three outputs.
import { generateCss } from "@mapletechlabs/tessera/css"
import { generateSwift } from "@mapletechlabs/tessera/swift"
import { generateJson } from "@mapletechlabs/tessera/json"

await Bun.write("tokens.css", generateCss(program))
await Bun.write("Theme.swift", generateSwift(program))
await Bun.write("theme.json", generateJson(program))
```

The JSON v3 program preserves semantic tokens and ordered writes. Pass `readJson(text)` from `/json` to `compileTheme` or any generator. Import the Rune adapter from `/rune`. Earlier JSON versions and the two-argument token/recipe generator calls are unsupported.

## Develop

Run `bun install --frozen-lockfile` and `bun run check`. Add new renderers to the default list and new recipes to the recipe index. Keep wire fixtures compatible with both clients.

Run `bun run docs` to build the style reference at `docs/site/out/index.html`. It is one self-contained page that renders every token and every recipe's options, flags, states, compounds and parts with the real web renderers and the generated CSS. Add a preview for a new primitive in [`docs/site/samples.ts`](docs/site/samples.ts).

See [LICENSE](LICENSE) and [NOTICE](NOTICE) for Hazel's FSL-1.1-ALv2 terms and provenance. The lightbox includes [MIT-licensed gesture code](src/web/primitives/overlays/LICENSE-ramka).
