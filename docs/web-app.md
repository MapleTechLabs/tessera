# A web app

`WebHost` draws a Tessera view in a live document. These parts are for an app around it, and each is optional.

## Mounting and unmounting

The screen stays for as long as its scope is open. `Layer.launch` keeps it open until the fiber is interrupted, as [`web.ts`](examples/web.ts) does. A scope around the mount alone closes as soon as the mount returns, and takes the screen with it.

An element keeps the DOM node it was made with. Give it a new `key` when it changes between `input` and `textarea`, between `button` and link, or from one kind of container to another.

## Pages from a server

`web/markup` writes the HTML and CSS that `WebHost` would draw, without a document, so it runs in a Worker too:

```ts
import { Renderer } from "effect/ui"
import { renderMarkup, shortenClasses } from "@mapletechlabs/tessera/web/markup"

const { nodes } = yield* Renderer.prerender(App, props, { elements: "any" })
const { html, css } = shortenClasses(renderMarkup(nodes, { elements: { map: writeMap } }))
```

An element of your own needs a writer next to its `WebPrimitive`. One without is written as a `div`. Hold the two together with a test that mounts a page, writes it, and compares both, as [`web-markup.test.ts`](../test/web-markup.test.ts) does for Tessera's own.

In the browser the app draws its own copy out of sight, and `web/takeover` swaps it in once it is complete. Nothing has to match node by node, and what someone typed into the served page stays:

```ts
import { makeStage } from "@mapletechlabs/tessera/web/takeover"

const stage = makeStage(document.getElementById("app")!, {
	style: document.getElementById("served-style"),
	isDrawn: (container) => container.querySelector("h1") !== null,
})
// Mount into `stage.container`, and run `stage.reveal` beside it.
```

## Files

The `files` event says how many files were picked, dropped or pasted, because a message is plain data. `takeFiles()` from `web/files` gives out the files themselves, once:

```ts
import { takeFiles } from "@mapletechlabs/tessera/web/files"

h.input.kind("file").label("Photos").on("files", () => Message.Picked())
// In the command that `Picked` starts:
const files = takeFiles()
```

## Keyboard and focus

- `layerKeepFocus()` from `web/keep-focus`: where a press replaces the control it was made on, the focus goes to what took its place. It goes by the names of controls, so call those of a list alike: "Add one: Milk", "Add one: Tea". From a control that stays switched off it goes to another one of the same item, "Remove one: Milk", and to none where there is no such control.
- `options`, from `options` for the vocabulary and `web/options` for `WebPrimitives.layerExtend`: rows that a search field picks from while it keeps the focus, such as a command menu. Screen readers hear the highlighted row, and the list scrolls to it.
- A `text` with a `heading` is a real `h1` to `h6`, with the look its style gives it and none of the browser's. The tag is that of the first level it had; screen readers follow a level that changes, and a new `key` changes the tag too.
- An `input` with `autocomplete` is filled in by the browser, or on an iPhone by the system.
