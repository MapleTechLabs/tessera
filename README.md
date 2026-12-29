# Tessera

Write your app's screens once in TypeScript and run them on the web, iPhone and Mac.

On the web, Tessera draws HTML and CSS. On Apple platforms it draws SwiftUI views, not a web view. Both run the same state, logic and layout code.

Tessera is built on [Effect UI](https://github.com/Effect-TS/ui) and comes with:

- **A kit of more than 50 controls**, from buttons and forms to dialogs, menus and tables.
- **Native controls where they matter.** In an iPhone app, a `Switch` or `Select` from the kit is the system's own.
- **Typed styling** with design tokens, themes and variants. No build plugin needed.
- **Room for your own parts**: your own design system, or your own SwiftUI and DOM views.

## Quick start

You need [Bun](https://bun.sh). Tessera is not on npm yet, so install it from GitHub, in a new folder:

```sh
bun init -y
bun add github:MapleTechLabs/tessera effect@4.2.1 https://pkg.pr.new/Effect-TS/ui/@effect/ui@9a74c82
bun add -d vite
```

In `tsconfig.json`, let TypeScript know about the browser:

```json
"lib": ["ESNext", "DOM", "DOM.Iterable"]
```

### 1. Write a screen

```ts
// Counter.ts
import { UiSchema } from "@effect/ui"
import { Button, Card, CardPanel, CardTitle, kit } from "@mapletechlabs/tessera/kit"
import { Schema } from "effect"

// Everything that can happen on this screen.
const Message = UiSchema.TaggedEnum({ Add: {}, Reset: {} })

export const Counter = kit
	.screen({
		name: "Counter",
		props: Schema.Struct({}),
		model: Schema.Struct({ count: Schema.Int }),
		message: Message,
	})
	.make({
		// The state it starts with.
		init: () => ({ count: 0 }),
		// How each message changes the state.
		update: {
			Add: ($) => $.evolve({ count: $.model.count + 1 }),
			Reset: ($) => $.evolve({ count: 0 }),
		},
		// What the state looks like.
		view: (_, { count }) =>
			Card({
				children: CardPanel({
					children: [
						CardTitle({ text: `Count: ${count}` }),
						Button({ label: "Add one" }, { press: () => Message.Add() }),
						Button({ label: "Reset", variant: "outline", disabled: count === 0 }, { press: () => Message.Reset() }),
					],
				}),
			}),
	})
```

Every screen works like this: a press sends a **message**, `update` changes the **model**, and `view` draws the new model.

### 2. Show it on the web

```ts
// main.ts
import { Renderer } from "@effect/ui"
import { kit } from "@mapletechlabs/tessera/kit"
import { withWebHost } from "@mapletechlabs/tessera/web/host"
import { Effect, Layer } from "effect"
import { Counter } from "./Counter.ts"

const app = withWebHost(Renderer.mount(Counter, {}, document.body), { designSystem: kit })

Effect.runFork(Layer.launch(app))
```

```html
<!-- index.html -->
<!doctype html>
<meta name="viewport" content="width=device-width" />
<body style="font-family: system-ui">
	<script type="module" src="/main.ts"></script>
</body>
```

Run `bunx vite` and open the address it prints.

### 3. Show it on an iPhone or Mac

`Counter.ts` stays as it is. It only needs a second entry point:

```ts
// native.ts
import "@mapletechlabs/tessera/native/globals" // Keep this import first.
import { Renderer } from "@effect/ui"
import { NativeHost } from "@mapletechlabs/tessera/native/host"
import { connectScript, layerScriptHost, runScript } from "@mapletechlabs/tessera/native/script"
import { Effect } from "effect"
import { Counter } from "./Counter.ts"

runScript(
	Effect.gen(function* () {
		const native = yield* NativeHost
		yield* Renderer.mount(Counter, {}, native.container)
		yield* connectScript({ open: (href) => Effect.log("open", href) })
		return yield* Effect.never
	}).pipe(Effect.scoped, Effect.provide(layerScriptHost())),
)
```

Bundle it into one file:

```sh
bun build native.ts --format iife --target browser --minify --outfile app.js
```

Then, in an Xcode project for iOS 18 or macOS 15 and later:

1. Add `node_modules/@mapletechlabs/tessera` as a local Swift package. That keeps the Swift and TypeScript sides on the same version, which they have to be.
2. Add `app.js` to the app's resources.
3. Start the script and show its view:

```swift
import SwiftUI
import Tessera

@main
struct MyApp: App {
    @State private var script = {
        let script = TesseraScript()
        script.start(Bundle.main.url(forResource: "app", withExtension: "js")!)
        return script
    }()

    var body: some Scene {
        WindowGroup {
            TesseraView(host: script.host)
        }
    }
}
```

The [iPhone guide](docs/native-app.md) goes on from here with tabs, navigation, storage, network requests and calls into Swift.

## Make your own components

The kit's controls are made of five elements that every platform can draw:

| Element | What it is | Web | SwiftUI |
| --- | --- | --- | --- |
| `h.box` | Layout, scrolling, dialogs | `div`, `details`, `dialog` | Stacks, grids, sheets |
| `h.text` | Text and headings | `span`, `h1` to `h6` | `Text` |
| `h.pressable` | Anything you press | `button`, `a` | `Button` |
| `h.image` | Pictures and icons | `img` | `Image` |
| `h.input` | Text, sliders, dates, files | `input`, `textarea` | `TextField`, `Slider`, `DatePicker` |

Combine them with `component`. It takes typed props, and events that the screen turns into messages:

```ts
import { component } from "@mapletechlabs/tessera"
import { Schema } from "effect"

const Chip = component({
	props: { label: Schema.String, selected: Schema.Boolean },
	events: { press: Schema.Void },
	view: (h, props, emit) =>
		h.pressable
			.selected(props.selected)
			.on("press", emit.press)
			.children(h.text(props.label)),
})

// In a screen's view:
// Chip({ label: "Unread", selected: model.unread }, { press: () => Message.ToggleUnread() })
```

If five elements are not enough, [add your own](docs/custom-elements.md), such as a map, with a renderer for each platform.

## Guides

| I want to | Read |
| --- | --- |
| Use the ready-made controls | [The kit](docs/kit.md) |
| Style things, or bring my own design system | [Styling](docs/style-language.md) and [materials](docs/materials.md) |
| Render on a server, or manage keyboard focus | [A web app](docs/web-app.md) |
| Build an iPhone app | [An iPhone app](docs/native-app.md) |
| Add an element Tessera does not have | [Custom elements](docs/custom-elements.md) |
| Know where web and SwiftUI differ | [What each host draws](docs/host-support.md) |

There is also a documentation site with the API reference and a live preview of every control. To open it, clone this repository and run `bun install` and `bun run docs:dev`.

## Work on Tessera

```sh
bun install --frozen-lockfile
bun run check   # types, tests, docs, and the packed package in a fresh project
swift test      # the SwiftUI side, on a Mac
```

To compare styles between SwiftUI and WebKit on a Mac, run `bun scripts/style-audit.ts --apple`.

| Folder | What is in it |
| --- | --- |
| `src` | The TypeScript package: elements, kit, styling, and the web and native hosts |
| `Sources/Tessera` | The Swift package that draws with SwiftUI |
| `docs` | The guides, [examples](docs/examples) and the documentation site |
| `test`, `Tests` | The TypeScript and Swift tests |

## License

[FSL-1.1-ALv2](LICENSE). You can use Tessera for anything except a product that competes with it. Each version becomes Apache 2.0 two years after its release. [NOTICE](NOTICE) says where the code came from.
