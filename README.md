# Tessera

Build cross-platform [Effect UI](https://github.com/Effect-TS/ui) apps from one TypeScript codebase. Define the elements your app understands, then share the model, update logic, and views between web and native hosts.

- **`@mapletechlabs/tessera`** provides typed element builders, component composition, commands, web and native hosts, and a styling engine. It ships without a control catalog.
- **[`@mapletechlabs/tessera-ui`](packages/tessera-ui/README.md)** uses those APIs to provide controls, layout, renderers, icons, and themes. Start here for ready-made screens.

## Define a button once

`component` builds a reusable view. Its props and events use Effect schemas. Each event handler returns a message for the screen that owns the state.

```ts
import { Renderer, UiSchema } from "@effect/ui"
import { Effect, Schema } from "effect"
import { component, screen } from "@mapletechlabs/tessera"

const Button = component({
	props: { label: Schema.String, disabled: Schema.optional(Schema.Boolean) },
	events: { press: Schema.Void },
	view: (h, props, emit) =>
		h.pressable
			.disabled(props.disabled ?? false)
			.on("press", emit.press)
			.children(h.text(props.label)),
})

const Message = UiSchema.TaggedEnum({ Save: {} })
const Save = screen({
	name: "Save",
	props: Schema.Struct({}),
	model: Schema.Struct({ saved: Schema.Boolean }),
	message: Message,
}).make({
	init: () => ({ saved: false }),
	update: { Save: ($) => $.evolve({ saved: true }) },
	view: (_, { saved }) =>
		Button({ label: saved ? "Saved" : "Save", disabled: saved }, {
			press: () => Message.Save(),
		}),
})
```

You can also import [`Button`](packages/tessera-ui/src/Button.ts) from `@mapletechlabs/tessera-ui`. All 56 [Tessera UI components](packages/tessera-ui/README.md) run on these same hosts, including the fluent builders in `UI.component`. Both versions of Button render a pressable containing text. Each platform supplies the button behavior, including the disabled state and the accessible name from the label.

## Shared primitives

| Builder | Web | SwiftUI | Shared API |
| --- | --- | --- | --- |
| `h.box` | Flex, grid, details, dialog | Stack, grid, disclosure, sheet | Layout, scrolling, visibility, hints and dismissal |
| `h.text` | Span | Text | Weight, size, monospace, emphasis, strikethrough and truncation |
| `h.pressable` | Button or link | Button | Label, selection, disabled state, press, long press and hover |
| `h.image` | Image or mask | AsyncImage or template | URL or inline PNG, alternative text and dimensions |
| `h.input` | Input or textarea | TextField, SecureField, Slider, DatePicker or file importer | Text, edits, submission, focus, selection of files and numeric ranges |

Use `input.value(string)` with `change` and `submit` for simple inputs. Use `input.state({ text, rev, edit })` with `edit` and `commit` when the model also edits the draft. The hosts keep local keystrokes while the model catches up. The web host picks its DOM element at creation, so change the key when switching between input and textarea, button and link, or different container types.

Use `screen` for stateful Effect UI components. Compose views by calling them inside other views. A component with no events takes just its props. The [editor test](test/primitives.test.ts) shows how to forward payloads to multiple typed handlers.

## Mount on the web

```ts
import { WebHost } from "@mapletechlabs/tessera/web/host"

const web = Renderer.mount(Save, {}, document.body).pipe(Effect.provide(WebHost.layer()))
```

Run the mount effect in a scope that lives as long as the screen.

## Mount on iOS

Add the Swift package from this checkout to an iOS 17+ or macOS 14+ app. The app supplies the JavaScript runtime and transports JSON in both directions. Set up this bridge once per mount.

```ts
import { NativeHost, NativeTransport } from "@mapletechlabs/tessera/native/host"
import { Layer } from "effect"

const mountNative = (sendToSwift: (json: string) => void) =>
	Effect.gen(function* () {
		const native = yield* NativeHost
		yield* Renderer.mount(Save, {}, native.container)
		return native.receive
	}).pipe(
		Effect.provide(
			NativeHost.layer.pipe(
				Layer.provide(NativeTransport.make((batch) => Effect.sync(() => sendToSwift(JSON.stringify(batch))))),
			),
		),
	)
```

In Swift, retain one host for the mount. Deliver batches in order to `try host.apply(json)` on the main actor. Connect `sendToJS` to the returned `receive` before running the mount effect.

```swift
import Tessera

let host = TesseraHost(send: sendToJS)
let root = TesseraView(host: host)
```

The SwiftUI host implements the five core primitives, wire v2 updates, and open native component registration via `host.register("tag") { ctx in ... }` (so you can map any component to native SwiftUI views like `Toggle`, `DatePicker`, `NavigationStack`, or `.sheet` while keeping Effect UI screens host-agnostic with `HostComponent.Service` + `Layer`). It refuses imperative ref commands. The [settings screen](packages/tessera-ui/src/components.test.ts), [host mapping test](test/host-mapping.test.ts), and [Swift tests](Tests/TesseraTests/HostTests.swift) verify both shared primitives and custom native views.

For new host capabilities, see [custom elements](docs/custom-elements.md). The [styling guide](docs/style-language.md) covers typed tokens, scoped themes, composable styles, variants, and CSS, Swift, and JSON generation. The [materials guide](docs/materials.md) explains host fallbacks. Import the Rune adapter from `@mapletechlabs/tessera/rune`.

## Install

The repository root is the core package. Tessera UI is a private Bun workspace under `packages/tessera-ui`. Use Effect 4 and `@effect/ui` (tested with build `9a74c82`). The UI peer is optional for standalone style generation. For an external app, pack the packages from the same checkout and add the resulting local tarballs. Skip the second pack command for a core-only app.

```sh
bun install --frozen-lockfile
bun pm pack --destination ./dist
(cd packages/tessera-ui && bun pm pack --destination ../../dist)
```

## Migrating from the combined package

This split changes imports. Existing UI components keep their builder syntax and wire version 2. `UI` now expands those builders into primitives, so the tags on the wire and in the DOM change. Use `Legacy as UI` and `withLegacyWebHost` for apps depending on the previous control tags or platform-specific behavior.

| API | Import from |
| --- | --- |
| `UI`, `Spec`, `Content`, `TextField`, control options | `@mapletechlabs/tessera-ui` |
| `withWebHost`, default renderers, icons | `@mapletechlabs/tessera-ui/web/mount`, `/web/defaults`, `/web/icons`, `/web/tabler` |
| Native host with UI capability checks, Apple annotations | `@mapletechlabs/tessera-ui/native/host`, `/apple` |
| Default UI preset, tokens, themes, styles, Swift defaults | `@mapletechlabs/tessera-ui/style`, `/style/tokens`, `/swift` |
| `TesseraCommand`, custom hosts, wire protocol, styling engine and compilers | Keep the corresponding `@mapletechlabs/tessera` imports |

## Develop

Run `bun run check` at the repository root to verify generated icons, type-check both packages, and run their TypeScript tests. On macOS, run `swift test` for the SwiftUI host and `bun scripts/style-audit.ts --apple` for live Swift 6 + WebKit parity checks. See [LICENSE](LICENSE) and [NOTICE](NOTICE) for terms and provenance.

Run `bun run docs` to build Tessera's static documentation site (Main Docs, API References & Tessera UI Components Reference) into `docs/site/out/` via [`docs/site/build.ts`](docs/site/build.ts) using `@mapletechlabs/tessera/css`, `/swift`, and `/json`.
