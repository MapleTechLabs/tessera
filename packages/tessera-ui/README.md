# Tessera UI

Tessera UI provides ready-made controls, layout, web renderers, icons, and the Hazel theme for [Tessera](../../README.md). Use the same typed screens with the web host or a native client that implements the corresponding views.

Install both workspace packages as described in the [repository guide](../../README.md#install). The examples use Effect 4 and `@effect/ui`.

## Use a component

All 68 controls are TypeScript functions. Use them in a Tessera `screen` or combine them with your own components. The same view runs on the default web host and SwiftUI host. Both receive only `box`, `text`, `image`, `input` and `pressable`.

```ts
import { Button, Stack, Text, Toggle } from "@mapletechlabs/tessera-ui"

const view = Stack({
	density: "compact",
	children: [
		Text({ children: "Notifications", strong: true }),
		Toggle({ label: "Email", checked: model.email }, {
			change: ({ checked }) => Message.SetEmail({ checked }),
		}),
		Button({ label: "Save", disabled: model.saving }, { press: () => Message.Save() }),
	],
})
```

Props go in the first argument and message handlers go in the second. Pass named slots as props, for example `Frame({ children: view, footer: Text({ children: "Preferences" }) })`. [Button](src/Button.ts) shows how to define a small control. The [catalog](src/components/index.ts) uses the existing schemas for controls with more options. The [settings test](src/components.test.ts) exercises a shared form on both hosts.

## Compatibility

Use `UI.component`, `UI.core` or `UI.subset` for the fluent syntax. Pass the result to the standard Tessera hosts. Built-in icons include their own masks. Include the Tabler MIT license in your app’s notices if you bundle those icons.

The shared implementations have simpler presentation and interaction in several places. Charts use bars, context menus use disclosure controls, popovers use modal panels and list reordering uses move buttons. Rich composer editing, keyboard navigation, sheet motion and control-specific styling differ from the specialized hosts. SwiftUI uses the end of the draft for composer suggestions. Set `TesseraHost.onFiles` to receive file URLs on Apple platforms.

If you depend on the specialized behavior, old wire tags, or system presentation annotations, import `Legacy as UI` from this package. Pair it with `withLegacyWebHost` or your existing product registry and native client. The SwiftUI host in the root package accepts only the shared primitives.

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

Launch the returned Layer for the life of the screen. `UI.component` exposes the full vocabulary. `UI.subset` restricts the builders available to a screen.

## Use the shared controls without chat

`UI.component` includes Hazel's product tags: chat, calls and Hazel's own `commandPalette`, whose results are a fixed shape it filters and highlights itself. A product outside chat uses `UI.core`, which has every other tag (`Spec.hazelKeys` lists the ones it leaves out).

Compose a command palette from the shared controls, so the screen owns the query, the scope, the suggestion and the keyboard's row ([`demo/CommandDemo.ts`](src/demo/CommandDemo.ts)):

```ts
h.sheet.open().chrome("none").placement("top").width("wide").children(
	h.searchField
		.appearance("bare")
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

## Legacy host contracts

Use `TesseraCommand.SetFocusChecked`, `SelectChecked` and `RevealRow` after a render. Inspect the returned `kind` before updating selection, opening a follow-up action or highlighting a row. A host must read back the responder or the measured key and placement. If the ref disappeared, the operation was unsupported, or a reply was invalid, the command refuses. The legacy commands still report ref lookup only.

Import `nativeHostLayer`, `NativeHost`, `NativeTransport`, `profileFrom`, and the conformance helpers from `@mapletechlabs/tessera-ui/native/host`. A native shell supplies `profileFrom(installedNames)` to `nativeHostLayer({ profile })` and provides `NativeTransport.make(...)`. Derive the names from the installed views. Never copy all keys from `obligations` into a production profile. The linker checks the features used by the changed nodes before sending wire data. A protected field requires an explicit secure binding even on a legacy host. Use `linkExtensions` before mounting to check the platform's providers and event names.

For each required feature, supply the result of its independent host probe to `conformanceGaps`. Missing installations, absent probes, duplicates and skipped or failing observations block coverage. Native adapters must validate the complete batch before mutating live state, keep the last committed sequence on failure, and report event source and observed sequence. Wire version 2 remains in use.

Legacy web hosts can register custom SVG icons with `registerIcons` from `@mapletechlabs/tessera-ui/web/icons`. The built-in SVG set and its license are exported by `@mapletechlabs/tessera-ui/web/tabler`.

## Choose a legacy native presentation

In a shared view, annotate a semantic control once. The model still owns its value and handles the same event in each presentation.

```ts
import { Legacy as UI } from "@mapletechlabs/tessera-ui"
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

Pass `{ systemControls: ["navigation", "toggle"] }` to `nativeHostLayer(options)` only when the installed client implements those controls. The bridge resolves explicit requests and sends `"system"` or `"custom"` in `props.annotations["tessera.presentation"]`. The client applies the chosen presentation. Unsupported required controls throw in the host, which Effect UI can report through its view error boundary. Prefer adaptive for shared screens.

`UI.annotation("example.badge", ["button"], Schema.String)` defines a typed Effect key. The builder checks the tag and validates the encoded JSON. Later writes to a key replace that hint on the same node. The `tessera.*` namespace is reserved. The optional Apple module exports keys for title display, toolbar background, switch symbols, sheet detents and drag indicators. Web ignores these hints. Native clients decode only the keys they support.

See the [styling guide](../../docs/style-language.md) and [materials guide](../../docs/materials.md) for the current token, theme, and atomic style API.

## Build a legacy host

- Use `webPrimitivesLayer` / `makeRegistry` from `@mapletechlabs/tessera/web/primitives` with individual renderers or combine `primitives` from `@mapletechlabs/tessera-ui/web/defaults` with app renderers, and provide it to `WebHost.layer()` from `@mapletechlabs/tessera/web/host`. Duplicate keys fail at startup.
- Generate CSS in a build script with `@mapletechlabs/tessera/css` and load it with the page, or let `WebHost` inject atomic styles automatically at runtime.
- The UI native host binds the core bridge to the control schemas and checks capabilities. The reference tree and wire protocol live in `@mapletechlabs/tessera/native/tree` and `@mapletechlabs/tessera/native/wire`. SwiftUI views and platform integration live in the host app.

```ts
import { hazelStyles, hazelThemes, hazelTokens } from "@mapletechlabs/tessera-ui/hazel"
import { createStyles } from "@mapletechlabs/tessera/style"
import { generateCss } from "@mapletechlabs/tessera/css"
import { generateSwift } from "@mapletechlabs/tessera/swift"
import { generateJson } from "@mapletechlabs/tessera/json"
import { Effect } from "effect"

const local = createStyles({
	panel: { material: hazelTokens.material.floating, radius: 12, padding: 5 },
})

await Bun.write("tokens.css", Effect.runSync(generateCss({ tokens: hazelTokens, themes: [hazelThemes.dense], styles: [hazelStyles, local] })))
await Bun.write("Theme.swift", Effect.runSync(generateSwift({ tokens: hazelTokens, themes: [hazelThemes.dense] })))
await Bun.write("theme.json", Effect.runSync(generateJson({ tokens: hazelTokens, themes: [hazelThemes.dense], styles: { panel: local.panel } })))
```

Attach styles and scoped themes directly to any element with `.style(hazelStyles.button({ variant: "primary" }), local.panel)` and `.theme(hazelThemes.dense)`. See the [style guide](../../docs/style-language.md) and [materials guide](../../docs/materials.md).

## Develop

From the repository root, run `bun install --frozen-lockfile` and `bun run check`. Add a shared component to the catalog and its schema to the vocabulary. The compiler checks that every public builder has an implementation. Keep wire fixtures compatible with both clients.

See [LICENSE](LICENSE) and [NOTICE](NOTICE) for Hazel's FSL-1.1-ALv2 terms and provenance. The lightbox includes [MIT-licensed gesture code](src/web/primitives/overlays/LICENSE-ramka).
