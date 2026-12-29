# An iPhone app

The Swift package draws a Tessera view with SwiftUI and can run its script too. An app needs Swift only for elements of its own, and for what belongs to the phone, such as a sign-in SDK.

Take the npm package and the Swift package from the same commit. What passes between them changes with releases, and a script of another version is refused, with both versions in the system log.

## The script

`TesseraScript` runs a bundle in JavaScriptCore on a thread of its own. JavaScriptCore has no web APIs, so import the ones Tessera brings before anything else:

```ts
// entry.ts
import "@mapletechlabs/tessera/native/globals"
import { Renderer } from "@effect/ui"
import { NativeHost } from "@mapletechlabs/tessera/native/host"
import { connectScript, layerNativeHttp, layerScriptHost, nativeSetting, runScript } from "@mapletechlabs/tessera/native/script"
import { Effect, Layer } from "effect"
import { App, definitions } from "./App.ts"

const layers = Layer.merge(
	layerScriptHost({ definitions }),
	layerNativeHttp({ origin: String(nativeSetting("origin")) }),
)

runScript(
	Effect.gen(function* () {
		const native = yield* NativeHost
		yield* Renderer.mount(App, {}, native.container)
		yield* connectScript({ open: (href) => Effect.log("open", href) })
		return yield* Effect.never
	}).pipe(Effect.scoped, Effect.provide(layers)),
)
```

Bundle it as one classic script, for example with `bun build entry.ts --format iife --target browser --minify --outfile app.js`, and add the file to the app.

```swift
import SwiftUI
import Tessera

@main
struct MyApp: App {
    @State private var script = {
        let script = TesseraScript(
            settings: ["origin": "https://example.com"], storage: .keychain(service: "com.example.app.storage")
        )
        script.host.register("map") { MapView(element: $0) }
        script.start(Bundle.main.url(forResource: "app", withExtension: "js")!)
        return script
    }()

    var body: some Scene {
        WindowGroup {
            TesseraView(host: script.host).onOpenURL { script.open($0.absoluteString) }
        }
    }
}
```

### What the script has

| | |
| --- | --- |
| `setTimeout`, `setInterval`, `queueMicrotask`, `performance` | As on the web. Timers wait while the app is suspended. |
| `console` | Goes to the system log, as do errors nothing caught. `script.onError` gets those too. |
| `localStorage` | Kept where `storage` says: the keychain, the app's settings, or closures of yours. |
| `URL`, `URLSearchParams` | From core-js. |
| `TextEncoder`, `TextDecoder` | UTF-8 only. |
| `AbortController`, `AbortSignal` | As on the web. |
| `crypto` | `getRandomValues` and `randomUUID`. |
| `HttpClient` | `layerNativeHttp`, through `URLSession`. Bodies are JSON, text or bytes, sent and read whole. |
| `fetch`, `FormData` | Not supported. Using one is an error that says so. |
| `window`, `document` | Not there. |

A script that starts without the globals, or in a context that lacks some, throws an error that lists what is missing.

### Calling into the app

Expose functions before the script starts. They run on the main actor.

```swift
script.expose("account", [
    "signIn": .action { _ in account.isSigningIn = true },
    "token": .function { _ in Value(try await account.token()) },
    "changes": .events { account.people },   // an AsyncStream<Value>
])
```

```ts
interface Account {
	readonly signIn: () => void
	readonly token: () => Promise<string | null>
	/** Returns a function that ends it. */
	readonly changes: (changed: (person: Person) => void) => () => void
}

const account = nativeObject<Account>("account") // undefined where the app exposes none
```

## The system's own controls

`button`, `picker` with its `choice`s, `search`, `rows` of `row`s and `toggle`s, `stepper` and `confirm` are the system's. `layerScriptHost` knows them and the Swift package draws them, so there is nothing to list or to register. [`src/native/controls.ts`](../src/native/controls.ts) says what each takes.

Pages should not have to know which platform they are on. Give a control of your design system a `native` view beside its `view`, with the same props and events:

```ts
export const Switch = kitComponent<SwitchProps, typeof events>({
	name: "Switch",
	events,
	view: (h, p, on) => h.pressable.selected(p.checked).on("press", () => on.change?.({ checked: !p.checked })).children(/* … */),
	native: (h, p, on) =>
		h.toggle.label(p.label).checked(p.checked).on("change", ({ checked }) => on.change?.({ checked })),
})
```

- An app of `TesseraScript` draws `native`, and every other host `view`. Where `native` gives `undefined`, the app draws `view` too. `Switch`, `Select`, `RadioGroup` and `CheckboxGroup` of the [kit](kit.md) work like this.
- A control shows what someone chose at once. If the script has not taken it over after a second, it goes back.
- Your own `host.register("toggle") { … }` takes the place of Tessera's view.
- `drawsNatively()` from `@mapletechlabs/tessera/platform` says whether it is an app, for the rare thing that is not a control.

## Tabs, pages and Back

`native/navigation` has the system's tab bar and navigation stacks as elements, and a Router history that keeps a stack of pages for each tab. Pages are drawn by the same screens as on the web, with the same links.

```ts
import { defineTabs, navigation } from "@mapletechlabs/tessera/native/navigation"

export const Tabs = defineTabs({ home: "/", sets: "/sets" })
export const shell = extendPrimitives({ ...navigation })

// The Router, on the tabs' history. `load` gets addresses that are none of the app's pages.
const layerTabs = Tabs.layer({ routes: AppRoute, load: (href) => void Effect.runFork(openUrl(href)) })
```

The shell keeps `Tabs.OpenTabs` in its model, follows `Tabs.changes`, and draws every open page:

```ts
subscriptions: () => [Subscription.make("tabs", Stream.map(Tabs.changes, (tabs) => Message.ChangedTabs({ tabs })))],
update: {
	ChangedTabs: ($, { tabs }) => $.evolve({ tabs }),
	Selected: ($, { tab }) => $.run(Tabs.Select.make({ tab })),
	Popped: ($, { tab, depth }) => $.run(Tabs.PopTo.make({ tab, depth })),
},
// Every open page sets a title. Without this they are reported as a conflict.
head: () => [Head.reduce(() => ({ title: "My app" }))],
view: (h, { tabs }) =>
	h.tabs
		.items([{ name: "home", label: "Home", symbol: "house" }, { name: "sets", label: "Sets", symbol: "square.stack" }])
		.active(tabs.active)
		.on("select", ({ tab }) => Message.Selected({ tab }))
		.children(
			tabs.tabs.map(({ tab, pages }) =>
				h.stack
					.key(tab)
					.name(tab)
					.on("popped", ({ depth }) => Message.Popped({ tab, depth }))
					.children(pages.map(({ id, url }) => h.screen.key(`${id}`).children(pageAt(h, `${id}`, url)))),
			),
		),
```

Pass `shell.definitions` to `layerScriptHost`, and give `connectScript` the Router's `navigate` as `open`, so links from outside go to the right tab.

- A tab that was not opened yet has no stack, and so reads nothing.
- A link to where a tab starts goes to that tab and shows its first page. The pages open there close. Every other link goes onto the tab in front. Choosing the tab in front again goes back to its first page.
- A page's `id` is the key of the screen and of the page. It stays when the page's search is replaced, and when a link leads to a tab's first page. Any other link opens a new page, also one that only changes the search.
- While a block of the Router is held, a page that is swiped away comes back after half a second, and a tab that is chosen does not open. `onAttempt` hears of it, and `retry` does it after all. The Router reports no attempt between two pages at the same depth of their tabs.
- The bar's title is `title`, or else the first level 1 heading in the page, shown once that has scrolled away. A page can name itself with a [`bar`](#what-a-page-puts-in-its-bar).
- `leading`, `trailing` and `bottom` are slots of `screen`, `overlay` is one of `tabs`. A `fixed` screen does not scroll.
- `tabs`, or a `stack` without tabs, fills the window. Of what stands next to it only sheets are drawn: put anything else that goes over the tabs into their `overlay`.
- The style's `caretColor` on `tabs` is the accent of the bar.

### What a page puts in its bar

The shell makes the `screen`, but the page knows its title and what one can do on it. A `bar` anywhere inside the page brings those to the bar over it:

```ts
h.bar.title("Base Set").titleSize("large").children(
	h.action.label("Share").symbol("square.and.arrow.up").on("press", () => Message.Shared()),
	h.menu.label("Sort and filter").symbol("line.3.horizontal.decrease").active(rarity !== "any").children(
		h.choices
			.label("Order")
			.value(order)
			.options([{ value: "number", label: "Number" }, { value: "value", label: "Value" }])
			.on("select", ({ value }) => Message.Ordered({ order: value })),
		h.choices.label("Rarity").folded(true).value(rarity).options(rarities).on("select", ({ value }) => Message.Filtered({ rarity: value })),
	),
)
```

- It takes no room where it stands. Several in one page are joined in the order they are read, so a filter can stay in the component that owns it.
- The page is called by the first `bar` with a `title`, then by the `title` of the `screen`, then by its first level 1 heading. A `large` title stands over the page, so leave out a heading that says the same.
- A large title is in the system's font, and it is what the page on top calls its way back: `backTitle` is for pages without one.
- What `host.isPlaceholder` says is still loading stays out of the bar. Give the placeholder a `bar` with `titleSize("large")` too, and the room for the title is kept until it comes.
- Menus with the same `label` are one button, wherever in the page they stand. So each filter can bring its own `menu` with its [`picker`](#the-systems-own-controls), and there is one "Sort and filter". A `picker` that `narrows` lights it while it is not on its first choice.
- A `search` in a `bar` is the system's search field. There is one to a page.
- `place("leading")` puts it on the other side. Elements other than `action` and `menu` are drawn in the bar as they are, and the slots of `screen` work as before, ahead of these.
- VoiceOver calls an `active` menu selected on iOS 26, but iOS 27 leaves that out. Say it in the `label` where it matters.
- In a sheet a `bar` is not drawn, as there is none over it.
- These are for apps whose shell has `screen`s. A page that a browser shows too draws its own buttons there.

`TesseraDocked(ctx)`, returned for an element of your own, keeps its children in view at the bottom of the screen they are on. It takes the place of `position: sticky` and `fixed`. A screen with more than 8 children makes only those near the view, and docks nothing that it has not made. Use the `bottom` slot there, or put the long list into a box of its own.

## Haptics

An iPhone plays what a press feels like by itself, as the finger lifts and without waiting for the script:

| | |
| --- | --- |
| A pressable with `selected`, such as a toggle, a tab or a filter | `selection` |
| A pressable with a `press` handler | `light` |
| A long press | `medium` |
| Another tab of the `tabs` bar | `selection` |
| A link that opens a page, or anything disabled | none, as in the system's own lists |
| What a `bar` has | none but the system's own |

Say `feedback` where that is not what the press means, such as `h.pressable.feedback("success")` for something done or `feedback("none")` for a key that is pressed many times. A `destructive` button of the kit is a `warning`. Sliders, date pickers and menus are the system's, with its haptics.

A view of your own plays through its element, and `host.feedback` changes what is played in the whole app:

```swift
element.play(.success)

script.host.feedback = { if $0 != .light { $0.play() } }   // nil for no haptics at all
```

A simulator plays nothing, so feel it on a phone. Someone who turned System Haptics off feels none.

## Fast pages

A script sends what changed once it has nothing left to compute, and after 100 milliseconds at the latest. A page that first draws a placeholder and has its answer at hand a moment later is so drawn once, with the answer.

Most of what a long page costs is making its rows, first in the script and then as views. `nearRows` makes only the rows someone gets near, on a phone and in a browser, where the rest follow in idle time. On a server all of them are made.

```ts
nearRows(h, {
	key: "cards",
	rows: cards.map((card) => nearRow(cardRow, card, owned.has(card.id))),
	style: styles.grid,
	// Stands in for a row nobody was near yet. The page stays still where it is as large as one.
	blank: styles.blankCard,
	// Made at once, before anything is known of the screen.
	start: 12,
})
```

As with `h.lazy`, declare `cardRow` outside of the view. It returns an element with a key, and runs again only when one of its arguments changes.

To see how long the screen is busy, pass `drew` to `connectScript`. It gets the milliseconds the main thread took for the changes before, up to the first frame that shows them. Instruments has the same under `draw` in the subsystem `Tessera`. `leave` runs as the app goes to the background, for example to send what was measured.

## A JavaScript runtime of your own

`TesseraScript` is optional. An app that already runs JavaScript can pass the JSON between the two sides itself, once per mount. [`native.ts`](examples/native.ts) is the TypeScript side. In Swift, keep one host for the mount:

```swift
let host = TesseraHost(send: sendToJS)
let root = TesseraView(host: host)
```

- Give each batch to `try host.apply(json)`, in order and on the main actor.
- Once the mount has returned, pass each string from `sendToJS` to `receive` and run the Effect it returns.
- Keep the scope of the mount open for as long as the screen is shown.

## Testing the bundle

A run in Node or Bun proves little, since both have the APIs a phone lacks. `launchNative` runs the bundle in an empty context with the same bridge:

```ts
import { launchNative } from "@mapletechlabs/tessera/native/testing"

const app = launchNative(readFileSync("app.js", "utf8"), {
	settings: { origin: "https://example.com" },
	respond: ({ url }) => (url.endsWith("/me") ? { body: { name: "Ada" } } : undefined),
})
await expect.poll(app.text).toContain("Ada")
app.fire(app.shown().find(({ tag }) => tag === "ts:pressable")!, "press")
expect(app.requests).toHaveLength(2)
app.stop()
```

Without `respond` the network is down.
