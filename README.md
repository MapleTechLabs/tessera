# Tessera

Build cross-platform [Effect UI](https://github.com/Effect-TS/ui) apps from one TypeScript codebase. Define the elements your app understands, then share the model, update logic, and views between web and native hosts.

## Where to start

Use the [kit](docs/kit.md) at `@mapletechlabs/tessera/kit` for ready-made controls and their design system. The root entry point is the framework alone, without them.

| Goal | API |
| --- | --- |
| Build a screen from ready-made controls | `kit.screen` and the kit's components |
| Bring your own design system | Core `screen`, `component` and `createDesignSystem` |
| Draw a control as the system's own on an iPhone | A [`native` view](docs/native-app.md#the-systems-own-controls) beside its `view` |
| Add an element of your own | [`extendPrimitives`](docs/custom-elements.md) and a renderer for each host |
| Define a vocabulary with none of Tessera's elements | [`defineVocabulary`](docs/custom-elements.md) |

Run the [preferences screen](docs/examples/Preferences.ts) with its [web entry point](docs/examples/web.ts) or [native bridge](docs/examples/native.ts). CI compiles these files against packed packages and mounts the screen on both TypeScript hosts.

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

The kit's `Button` is made the same way: a pressable with text in it. Each platform supplies the behavior of a button, including the disabled state and the accessible name from the label.

## Shared primitives

| Builder | Web | SwiftUI | Shared API |
| --- | --- | --- | --- |
| `h.box` | Flex, grid, details, dialog | Stack, grid, disclosure, sheet | Layout, scrolling, visibility, hints and dismissal |
| `h.text` | Span | Text | Weight, size, monospace, emphasis, strikethrough and truncation |
| `h.pressable` | Button or link | Button | Label, selection, disabled state, press, long press, hover and haptics |
| `h.image` | Image or mask | AsyncImage or template | URL or inline PNG, alternative text and dimensions |
| `h.input` | Input or textarea | TextField, SecureField, Slider, DatePicker or file importer | Text, edits, submission, focus, selection of files and numeric ranges |

Use `input.value(string)` with `change` and `submit` for simple inputs. Use `input.state({ text, rev, edit })` with `edit` and `commit` when the model also edits the draft. The hosts keep local keystrokes while the model catches up. The web host picks its DOM element at creation, so change the key when switching between input and textarea, button and link, or different container types.

Use `screen` for stateful Effect UI components. Compose views by calling them inside other views. A component with no events takes just its props. The [editor test](test/primitives.test.ts) shows how to forward payloads to multiple typed handlers.

## Mount on the web

```ts
import { withWebHost } from "@mapletechlabs/tessera/web/host"
import { Fiber, Layer } from "effect"

const app = withWebHost(Renderer.mount(Save, {}, document.body))
const fiber = Effect.runFork(Layer.launch(app))
const unmount = () => Effect.runPromise(Fiber.interrupt(fiber))
```

Call `unmount()` when the screen closes. Scoping just the mount effect releases the host as soon as the mount returns.

## Mount on iOS

Add the Swift package from this checkout to an iOS 18+ or macOS 15+ app. The app supplies the JavaScript runtime and transports JSON in both directions. Set up this bridge once per mount.

```ts
import { NativeHost, NativeTransport } from "@mapletechlabs/tessera/native/host"
import { Context, Layer } from "effect"

const mountNative = (sendToSwift: (json: string) => void) =>
	Effect.gen(function* () {
		const host = NativeHost.layer.pipe(
			Layer.provide(NativeTransport.make((batch) => Effect.sync(() => sendToSwift(JSON.stringify(batch))))),
		)
		const services = yield* Layer.build(host)
		const native = Context.get(services, NativeHost)
		yield* Renderer.mount(Save, {}, native.container).pipe(Effect.provide(services))
		return native.receive
	})
```

In Swift, retain one host for the mount. Deliver batches in order to `try host.apply(json)` on the main actor. Keep the mount scope alive. Once the mount returns, forward each string from `sendToJS` to `receive` and run the resulting Effect.

```swift
import Tessera

let host = TesseraHost(send: sendToJS)
let root = TesseraView(host: host)
```

The SwiftUI host draws the five primitives and the [system's own controls](docs/native-app.md#the-systems-own-controls) without any registration, and does `focus`, `blur` and `scrollTo` for a ref. It refuses `select` and `measure`. Add a view of your own with `host.register("tag") { ctx in ... }`. The [host support guide](docs/host-support.md) says where it differs from the web.

To run a whole app on an iPhone, script included, see [the iPhone guide](docs/native-app.md). For new host capabilities, see [custom elements](docs/custom-elements.md). The [styling guide](docs/style-language.md) covers typed tokens, scoped themes, composable styles, variants, and CSS, Swift, and JSON generation. The [materials guide](docs/materials.md) explains host fallbacks. Import the Rune adapter from `@mapletechlabs/tessera/rune`.

## Install

Tessera is one package. Use Effect 4 and `@effect/ui` (tested with build `9a74c82`), which is optional if you only generate styles. Pack it and install the tarball with both peers:

```sh
bun install --frozen-lockfile
bun pm pack --destination ./dist
```

## Develop

Run `bun run check` to check the types, run the tests, build the docs and use the packed package in a temporary project. On macOS, run `swift test` for the SwiftUI host and `bun scripts/style-audit.ts --apple` for live Swift 6 + WebKit parity checks. See [LICENSE](LICENSE) and [NOTICE](NOTICE) for terms and provenance.

Run `bun run docs` to build the documentation into `docs/site/out`: the guide, the API reference and the kit with a live preview of every control. `bun run docs:dev` serves it and builds it again as you edit.
