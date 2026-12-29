# Your own host

A host draws Tessera's screens on a platform. Tessera brings one for the web and one for SwiftUI, and you can write others: for Android, a terminal, a TV or a game engine. Screens do not change for it.

A platform needs two things:

- **Somewhere to run JavaScript.** That can be the same process, an engine inside your app, or another process it can send text to.
- **Something that draws**, in whatever language it is written.

## How it works

`NativeHost` runs the screen, compares each view with the one before and sends only what changed, as JSON. It knows nothing of Swift or Apple, and the SwiftUI host is one reader of these messages.

```
your screen  →  NativeHost  →  batches of changes  →  your host draws them
                            ←  "someone pressed 12"  ←
```

## An example: the terminal

[`terminal.ts`](examples/terminal.ts) is a whole host in about 160 lines. Run it in a clone of this repository with `bun docs/examples/terminal.ts`. It draws the [preferences screen](examples/Preferences.ts), and typing `1` presses the first control:

```
Workspace Preferences
1.  [x] Sync across devices
2.  Save changes
```

It has three steps, and so has every host.

### 1. Keep a copy of the tree

Each batch is `{ v, seq, ops }`. Do its `ops` in order:

| Message | What to do |
| --- | --- |
| `["create", id, tag]` | Make an element, such as `ts:box`, or a `#text` |
| `["props", id, changed]` | Set these props. `null` takes one away |
| `["text", id, text]` | Set the words of a `#text` |
| `["events", id, names]` | Note which events the screen listens to here |
| `["insert", parent, id, before]` | Put it before this sibling, or last for `null`. One that is somewhere already moves |
| `["detach", id]` | Take it out of the tree, but keep it |
| `["remove", id]` | Forget it and all that is in it |
| `["style", number, style]` | Keep a style under this number. The `style` prop of elements refers to it |
| `["command", request, id, name, args]` | Do something such as `focus`, then answer |

Element `0` is the root and is there from the start.

### 2. Draw it

There are five elements to draw. The whole kit is made of them.

| Element | Start with these props | Events it sends |
| --- | --- | --- |
| `ts:box` | `style`, `modal`, `hidden`, `scroll` | `dismiss` |
| `ts:text` | `style`, `heading` | |
| `ts:pressable` | `label`, `selected`, `disabled`, `href` | `press` |
| `ts:image` | `src`, `alt` | |
| `ts:input` | `kind`, `value`, `placeholder`, `label` | `change` and `submit`, each with `{ value }` |

An input that has a `state` instead of a `value` uses `edit` and `commit`. The [primitives](../src/primitives.ts) have every prop and event.

### 3. Send back what people do

Pass a JSON string to `native.receive`, and run the Effect it returns:

| Message | When |
| --- | --- |
| `["fire", id, event, payload, seq]` | Someone did something. `seq` is that of the last batch you drew |
| `["reply", request, ok, result]` | A command is done. For one you do not support: `false, "unsupported"` |
| `["resync", seq]` | You missed a batch. The next one has `reset: true` and everything in it |

## How much work is it?

- **Structure, text and presses are the small part.** The terminal host does no more, and that is enough for the kit's buttons, switches, tabs and lists.
- **Fields, dialogs, scrolling and focus** come next, one element at a time. An element you do not know can draw its children until then.
- **Looking the same as the web is the large part.** Styles arrive as data, such as `{ layout: "row", paddingTop: { $token: "space", name: "4" } }`, with the tokens' values in the root's `$themes`. Colors are already worked out for light and dark. Layout by the web's flex and grid rules, states such as hover, and motion are yours to draw. Tessera's Swift package has about 8,400 lines, and much of it is for this. A platform with a flexbox layout of its own has a head start.

You decide how far to go: a host may leave out any style, as the terminal leaves out nearly all.

## Good to know

- The messages have a version, `v`, which is 3 now. They may change between releases, so take the TypeScript and your host from the same commit, and refuse a `v` you do not know.
- [`wire.ts`](../src/native/wire.ts) defines every message, and [the recorded sessions](../test/native/__goldens__) are batches with the tree each one leads to. Use them to test a host in any language.
- To draw a control as the platform's own, add it as [an element of your own](custom-elements.md) and give `NativeHost` its definition.
- If the platform has a DOM, start from `WebHost` instead.
