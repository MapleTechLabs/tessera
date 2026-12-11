# Tessera

Build typed Effect UI screens with semantic controls and layout, a DOM renderer, and a native host protocol. Tessera extracts the shared design system from [Hazel](https://github.com/MapleTechLabs/hazel). It keeps the existing `hz:*` tags, host service keys, and CSS hooks so native clients can keep reading the same wire format.

## Install

Use Bun with a GitHub commit pin. The package ships TypeScript sources. Provide your app's own Effect 4 and `@effect/ui` (tested with the Effect-TS/ui build `9a74c82`). The UI peer is optional for build scripts that only generate themes.

```sh
bun add '@mapletechlabs/tessera@github:MapleTechLabs/tessera#v0.2.0'
```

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

## Build a host

- Use `makeRegistry` from `/web/primitives` with individual renderers or combine `primitives` from `/web/defaults` with app renderers. Pass that registry to `makeWebHost` from `/web/host`. Duplicate keys fail at startup.
- Generate CSS in a build script and load it with the page. Select the recipes your host implements, including any nested parts. Override the resulting CSS custom properties with the app theme.
- `/native/host`, `/native/tree`, and `/native/wire` provide the TypeScript side of the native bridge. SwiftUI views and platform integration live in the host app.

```ts
import { tokens } from "@mapletechlabs/tessera/style/tokens"
import { recipes } from "@mapletechlabs/tessera/style/recipes/index"
import { generateCss } from "@mapletechlabs/tessera/css"
import { generateSwift } from "@mapletechlabs/tessera/swift"

await Bun.write("tokens.css", generateCss(tokens, recipes))
await Bun.write("Theme.swift", generateSwift(tokens, recipes))
```

## Develop

Run `bun install --frozen-lockfile` and `bun run check`. Add new renderers to the default list and new recipes to the recipe index. Keep wire fixtures compatible with both clients.

See [LICENSE](LICENSE) and [NOTICE](NOTICE) for Hazel's FSL-1.1-ALv2 terms and provenance. The lightbox includes [MIT-licensed gesture code](src/web/primitives/overlays/LICENSE-ramka).
