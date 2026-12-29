# Your own host

A host draws Tessera's screens on a platform. Tessera brings one for the web, one for SwiftUI and [one for Android](../android/README.md), and you can write others: for a terminal, a TV or a game engine. Screens do not change for it.

You write one function that draws. Tessera runs the screen, keeps the elements up to date and works out how each one looks. Your function gets elements with final numbers and colors, so it never sees a design token, a theme or a hover rule.

| Your platform | Use |
| --- | --- |
| Runs in the same JavaScript | [`Host`](#in-the-same-javascript) |
| Is written in another language, or runs elsewhere | [`RemoteHost`](#in-another-language) |
| Has a DOM | `WebHost`, as in [a web app](web-app.md) |

## In the same JavaScript

```ts
import { Renderer } from "effect/ui"
import { Host, type HostElement } from "@mapletechlabs/tessera/host"
import { Effect } from "effect"

const draw = (element: HostElement) => {
	if (element.kind === "text") console.log(element.text, element.style.fontSize, element.style.color)
	element.children.forEach(draw)
}

const main = Effect.gen(function* () {
	const host = yield* Host
	yield* Renderer.mount(Preferences, {}, host.container)
	yield* Effect.never
}).pipe(Effect.provide(Host.layer({ draw })))
Effect.runFork(Effect.scoped(main))
```

`Host.make({ draw })` gives you the host itself, for when a layer does not fit. Provide its `host.context` to `Renderer.mount`.

`draw` gets the outermost element after every change, once for all that changed at the same time. An element has:

| | |
| --- | --- |
| `kind`, `props` | What it is, and what the screen says about it |
| `children`, `parent` | The elements in it and around it |
| `text` | All the words in it. `content` has words and elements in order, for one bold word in a sentence |
| `style` | How it looks: [final values](#styles) |
| `fire("press")` | Call this when someone presses it |
| `setState("hover", true)` | Call this when the pointer is over it, for styles that depend on it. Also `press`, `focus` and `focusVisible` |

[`terminal.ts`](examples/terminal.ts) is a whole host in 54 lines. Run it in a clone of this repository with `bun docs/examples/terminal.ts`. It draws the [preferences screen](examples/Preferences.ts), and typing `1` presses the first control:

```
Workspace Preferences
1.  [x] Sync across devices
2.  Save changes
```

## In another language

`RemoteHost` sends the same elements as JSON, over whatever connection you have. [`stdio.ts`](examples/stdio.ts) uses standard output, one message a line:

```ts
const layer = RemoteHost.layer({ send: (batch) => process.stdout.write(`${batch}\n`) })
```

There is one kind of message to read. It has every element that changed, whole:

```json
{ "v": 1, "seq": 2, "removed": [], "elements": [
	{ "id": 5, "kind": "pressable", "props": { "label": "Save changes" }, "style": { "layout": "row", "paddingTop": 6 }, "events": ["press"], "children": [6] }
] }
```

So keeping up takes a few lines. This is Python:

```python
if batch.get("reset"):
    elements.clear()
for element in batch["elements"]:
    elements[element["id"]] = element
for id in batch["removed"]:
    del elements[id]
```

Then draw element `0`, and what its `children` name. Only an element with words of its own has `text`, so the words of a button are in the `text` elements inside of it. [`terminal.py`](examples/terminal.py) does it in 49 lines: `python3 docs/examples/terminal.py`.

Give what people do to `host.receive` as JSON, and run the Effect it returns:

| Message | When |
| --- | --- |
| `["fire", id, event, payload, seq]` | Someone did something. `seq` is that of the last batch you drew |
| `["state", id, "hover", true]` | The pointer is over an element, or `press`, `focus` or `focusVisible` |
| `["viewport", { "colorScheme": "dark" }]` | The screen changed. Also `sizeClass` and `reducedMotion` |
| `["reply", request, ok, result]` | You did one of the batch's [`commands`](#commands), or could not |
| `["start"]` | You want everything, for example after connecting again. The answer has `reset` |

## The five elements

The whole kit is made of these.

| Kind | Start with these props | Events it sends |
| --- | --- | --- |
| `box` | `modal` | `dismiss` |
| `text` | `heading` | |
| `pressable` | `label`, `selected`, `disabled`, `href` | `press` |
| `image` | `src`, `alt` | |
| `input` | `kind`, `value`, `placeholder`, `label` | `change` and `submit`, each with `{ value }` |

An input that has a `state` instead of a `value` uses `edit` and `commit`. The [primitives](../src/primitives.ts) have every prop and event. An element you do not know can draw its children until you get to it.

## Styles

`style` has nothing left to look up. Lengths are in points, colors have `r`, `g`, `b` and `a` from 0 to 1, and text styles are already passed down from the elements around. Themes, light and dark, screen size, hover and focus are worked out as well. [`HostStyle`](../src/host/style.ts) lists what can be in it.

Tell Tessera about the screen with `viewport`, and call `host.setViewport` when it changes:

```ts
const layer = Host.layer({ draw, viewport: { sizeClass: "compact", colorScheme: "dark" } })
```

A size class is `compact` for a phone and `regular` for anything larger.

What is left for you is to place the elements and paint them. Tessera lays out by the web's flex and grid rules, so a platform with a flexbox layout has a head start. Transitions are not in `style`: a change shows at once. You may ignore any style, as the terminal ignores nearly all.

## Commands

A screen can ask for the focus, to select text, to scroll or for the size of an element. Add the ones your platform can do:

```ts
const layer = Host.layer({
	draw,
	commands: { focus: (element) => Effect.sync(() => fields.get(element.id)?.focus()) },
})
```

Each returns an Effect, and runs after drawing. To refuse one, fail with a `CommandRefusedError` and its reason. The screen hears that any you leave out is unsupported.

A remote host finds them in the batch as `{ request, id, name, args }`. For one it cannot do, it replies `["reply", request, false, "unsupported"]`.

## Good to know

- Batches have a version, `v`, which is 1 now. It may change between releases, so take the TypeScript and your host from the same commit, and refuse a `v` you do not know.
- To draw a control as the platform's own, add it as [an element of your own](custom-elements.md) and pass its `definitions` to `Host` or `RemoteHost`.
- The SwiftUI host works one level lower, with `NativeHost`. It gets smaller messages and styles as tokens, and works them out itself, so hover and transitions need no JavaScript. [`wire.ts`](../src/native/wire.ts) defines those messages, if you ever need the same.
