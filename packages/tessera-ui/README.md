# Tessera UI

Tessera UI provides ready-made controls, layout, web renderers, icons, and the Hazel theme for [Tessera](../../README.md). Use the same typed screens with the web host or a native client that implements the corresponding views.

Install both workspace packages as described in the [repository guide](../../README.md#install). The examples use Effect 4 and `@effect/ui`.

## Shared Button

Import `Button` from `@mapletechlabs/tessera-ui` and call it in a Tessera `screen` view.

```ts
Button({ label: "Save", disabled: model.saving }, { press: () => Message.Save() })
```

This [component](src/Button.ts) uses the five-primitive host on web and iOS. The existing `h.button` builder below retains its advanced options and requires a host that implements `ts:button`.

## Host contracts in 0.4

Use `TesseraCommand.SetFocusChecked`, `SelectChecked` and `RevealRow` after a render. Inspect the returned `kind` before updating selection, opening a follow-up action or highlighting a row. A host must read back the responder or the measured key and placement. If the ref disappeared, the operation was unsupported, or a reply was invalid, the command refuses. The legacy commands still report ref lookup only.

Import `makeNativeHost`, `profileFrom`, and the conformance helpers from `@mapletechlabs/tessera-ui/native/host`. A native shell supplies `profileFrom(installedNames)` to `makeNativeHost` as its `profile`. Derive the names from the installed views. Never copy all keys from `obligations` into a production profile. The linker checks the features used by the changed nodes before sending wire data. A protected field requires an explicit secure binding even on a legacy host. Use `linkExtensions` before mounting to check the platform's providers and event names.

For each required feature, supply the result of its independent host probe to `conformanceGaps`. Missing installations, absent probes, duplicates and skipped or failing observations block coverage. Native adapters must validate the complete batch before mutating live state, keep the last committed sequence on failure, and report event source and observed sequence. Wire version 2 remains in use.

## Compose a screen

```ts
import { Renderer, UiSchema } from "@effect/ui"
import { Schema } from "effect"
import { UI } from "@mapletechlabs/tessera-ui"
import { withWebHost } from "@mapletechlabs/tessera-ui/web/mount"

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
import { registerIcons } from "@mapletechlabs/tessera-ui/web/icons"
import { tablerIcons } from "@mapletechlabs/tessera-ui/web/tabler"

registerIcons(tablerIcons)
```

Include the exported `tablerLicense` in your app’s notices if you bundle those icons. Only the selected SVGs ship with the module. Run `bun run icons` to regenerate the set after changing icon names.

When defining a host mount function, use `UI.Requires<SupportedKeys>` as the vocabulary accepted by `Component.Members`. A component defined with `UI.subset(["button"])` can then run in any host that supports buttons. A component defined with `UI.component` declares the full vocabulary, even if its current view only uses one builder.

## Use the shared controls without chat

`UI.component` includes Hazel's product tags: chat, calls and Hazel's own `commandPalette`, whose results are a fixed shape it filters and highlights itself. A product outside chat uses `UI.core`, which has every other tag (`Spec.hazelKeys` lists the ones it leaves out).

Compose a command palette from the shared controls, so the screen owns the query, the scope, the suggestion and the keyboard's row ([`demo/CommandDemo.ts`](src/demo/CommandDemo.ts)):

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
import { UI } from "@mapletechlabs/tessera-ui"
import * as Apple from "@mapletechlabs/tessera-ui/apple"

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
| `"custom"` | Product control | Product skin |
| `"system"` | View error | System if advertised, otherwise a view error |

Pass `{ systemControls: ["navigation", "toggle"] }` as the second argument to `makeNativeHost` only when the installed client implements those controls. The bridge resolves explicit requests and sends `"system"` or `"custom"` in `props.annotations["tessera.presentation"]`. The client applies the chosen presentation. Unsupported required controls throw in the host, which Effect UI can report through its view error boundary. Prefer adaptive for shared screens.

`UI.annotation("example.badge", ["button"], Schema.String)` defines a typed Effect key. The builder checks the tag and validates the encoded JSON. Later writes to a key replace that hint on the same node. The `tessera.*` namespace is reserved. The optional Apple module exports keys for title display, toolbar background, switch symbols, sheet detents and drag indicators. Web ignores these hints. Native clients decode only the keys they support.

See the [SwiftUI example](https://github.com/MapleTechLabs/tessera/tree/v0.3.0/prototype/ios), [HazelUI integration test](https://github.com/MapleTechLabs/tessera/tree/v0.3.0/prototype/tests/hazel) and [styling and motion RFC](https://github.com/MapleTechLabs/tessera/blob/v0.3.0/docs/style-v3-rfc.md). The package ships the keys and host handling. The native views and experimental player are repository examples. Existing recipe-based styling continues to work.

## Build a host

- Use `makeRegistry` from `@mapletechlabs/tessera/web/primitives` with individual renderers or combine `primitives` from `@mapletechlabs/tessera-ui/web/defaults` with app renderers. Pass that registry to `makeWebHost` from `@mapletechlabs/tessera/web/host`. Duplicate keys fail at startup.
- Generate CSS in a build script and load it with the page. Select the recipes your host implements, including any nested parts. Override the resulting CSS custom properties with the app theme.
- The UI native host binds the core bridge to the control schemas and checks capabilities. The reference tree and wire protocol live in `@mapletechlabs/tessera/native/tree` and `@mapletechlabs/tessera/native/wire`. SwiftUI views and platform integration live in the host app.

```ts
import { tokens } from "@mapletechlabs/tessera-ui/style/tokens"
import { recipes } from "@mapletechlabs/tessera-ui/style/recipes/index"
import { generateCss } from "@mapletechlabs/tessera/css"
import { generateSwift } from "@mapletechlabs/tessera-ui/swift"
import { generateJson } from "@mapletechlabs/tessera/json"

await Bun.write("tokens.css", generateCss(tokens, recipes))
await Bun.write("Theme.swift", generateSwift(tokens, recipes))
await Bun.write("theme.json", generateJson(tokens, recipes))
```

`generateJson` from `/json` writes the tokens and recipes for a host that is neither the web nor SwiftUI. Colours come resolved to `#rrggbbaa` in both schemes, and `version` changes when the shape does.

## Develop

From the repository root, run `bun install --frozen-lockfile` and `bun run check`. Add new renderers to the default list and new recipes to the recipe index. Keep wire fixtures compatible with both clients.

See [LICENSE](LICENSE) and [NOTICE](NOTICE) for Hazel's FSL-1.1-ALv2 terms and provenance. The lightbox includes [MIT-licensed gesture code](src/web/primitives/overlays/LICENSE-ramka).
