# An iPhone app

The Swift package draws a Tessera view with SwiftUI and can run its script too. An app needs Swift only for elements of its own, and for what belongs to the phone, such as a sign-in SDK.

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

### Testing the bundle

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
