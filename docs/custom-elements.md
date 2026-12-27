# Custom host elements

An element declares what a host can render. A component combines elements into a reusable view. Only new elements need platform implementations.

```ts
import { Schema } from "effect"
import { defineElement, defineVocabulary, text } from "@mapletechlabs/tessera"

const App = defineVocabulary({
	caption: defineElement({ content: "text" }),
	portrait: defineElement({ props: { label: text } }),
	row: defineElement({ content: "elements" }),
})

const Person = App.composite({
	name: "Person",
	props: Schema.Struct({ name: Schema.String }),
	view: (h, person) =>
		h.row(h.portrait.label(person.name), h.caption(person.name)),
})

const Profile = App.component({
	name: "Profile",
	props: Schema.Struct({ name: Schema.String }),
	model: Schema.Struct({}),
	message: Schema.Never,
}).make({
	init: () => ({}),
	update: {},
	view: (h) => h.custom(Person, h.props),
})
```

`defineElement` defaults to a leaf. Use `content: "elements"` for containers, `content: "text"` for text and inline children, and `slots: ["header"]` for named children. Prop setters come from `text`, `count`, `flag`, `option(schema, defaultValue)`, and `value(schema)`. Declare events with Effect schemas, for example `events: { picked: Schema.Struct({ id: Schema.String }) }`. A handler such as `.on("picked", ({ id }) => Message.Picked({ id }))` receives the inferred payload.

Use `App.subset(["caption"])` to restrict the available builders for a screen. To create a component library, export your definitions and the result of `defineVocabulary` from your own package. Apps can combine definitions before creating their vocabulary.

To use your elements inside a screen of another vocabulary, build that part with `compose` from `extendPrimitives(...)`. Name the messages in a first call, and the rest is inferred, also what the children require from their host:

```ts
const shell = extendPrimitives({ bar: defineElement({ content: "elements" }) })

view: (h) => shell.compose<Message>()((e) => e.bar.children(page(h)))
```

## Connect a custom host

On the web, implement each element once. The registry handles slots and platform extensions. A renderer receives prop changes and owns the DOM for its element.

```ts
import { Renderer } from "@effect/ui"
import { Effect, Layer } from "effect"
import { WebHost } from "@mapletechlabs/tessera/web/host"
import { definePrimitive, webPrimitivesLayer } from "@mapletechlabs/tessera/web/primitives"

const webLayer = WebHost.layer().pipe(
	Layer.provide(
		webPrimitivesLayer([
			definePrimitive("caption", ({ outer, self }) => self(outer("span"), () => {})),
			definePrimitive("row", ({ outer, self }) => self(outer("div"), () => {})),
			definePrimitive("portrait", ({ outer, self }) => {
				const node = outer("span")
				return self(node, (key, value) => {
					if (key === "label") node.textContent = String(value ?? "").slice(0, 1)
				})
			}),
		]),
	),
)

const screen = Renderer.mount(Profile, { name: "Ada" }, document.body).pipe(Effect.provide(webLayer))
```

On native, pass the same definitions to the bridge. Events of an element whose definition is missing are dropped with a warning in the log. The client implements `ts:row`, `ts:caption`, and `ts:portrait`, applies wire batches, and returns events through `native.receive`. The bridge decodes events with the declared schemas.

```ts
import { NativeHost, NativeTransport, nativeCapabilitiesLayer } from "@mapletechlabs/tessera/native/host"
import type { Batch } from "@mapletechlabs/tessera/native/wire"

const mountProfile = (send: (batch: Batch) => void) =>
	Effect.gen(function* () {
		const native = yield* NativeHost
		yield* Renderer.mount(Profile, { name: "Ada" }, native.container)
		return native.receive
	}).pipe(
		Effect.provide(
			NativeHost.layer.pipe(
				Layer.provide(nativeCapabilitiesLayer({ definitions: App.definitions })),
				Layer.provide(NativeTransport.make((batch) => Effect.sync(() => send(batch)))),
			),
		),
	)
```

Run the mount effect in a scope that lives as long as the screen. See the [cross-platform counter test](../test/vocabulary.test.ts) for a complete example with updates, slots, and events, and [test/host-mapping.test.ts](../test/host-mapping.test.ts) for idiomatic `@effect/ui` host component swapping. The [styling guide](style-language.md) covers tokens, scoped themes, composable styles, and CSS, Swift, and JSON generation.

## Extend the 5 core primitives & map native SwiftUI / Web components

Tessera ships 5 universal primitives (`box`, `text`, `pressable`, `image`, `input`) that run everywhere, and lets you add as many additional primitives or native host controls as you want with `extendPrimitives(...)` and `HostComponent.Service`:

```ts
import { Component, Renderer, UiSchema } from "@effect/ui"
import { defineElement, extendPrimitives, flag, HostComponent, screen, text } from "@mapletechlabs/tessera"
import { StyleInputSchema } from "@mapletechlabs/tessera/style"
import { Effect, Layer, Schema } from "effect"

// 1. Declare the cross-platform component contract (props, events, optional slots)
class Toggle extends HostComponent.Service<Toggle>()("Toggle", {
	props: Schema.Struct({
		label: Schema.String,
		checked: Schema.Boolean,
		style: Schema.optional(StyleInputSchema),
	}),
	events: UiSchema.TaggedEnum({ Changed: { checked: Schema.Boolean } }),
}) {}

// 2. Share host-independent state/update logic via `@effect/ui` `Component.define(...).logic(...)`
const ToggleMsg = UiSchema.TaggedEnum({ Toggled: { checked: Schema.Boolean } })
const ToggleLogic = Component.define({
	name: "Toggle",
	props: Toggle.props,
	model: Schema.Struct({}),
	message: ToggleMsg,
	events: Toggle.events,
}).logic({
	init: () => ({}),
	update: { Toggled: ($, { checked }) => $.emit(Toggle.events.Changed({ checked })) },
})

// 3a. Portable 5-primitive implementation (works on any host)
const PortableToggle = screen(ToggleLogic).make({
	view: (h) =>
		h.pressable
			.style(h.props.style)
			.selected(h.props.checked)
			.label(h.props.label)
			.on("press", ToggleMsg.Toggled({ checked: !h.props.checked }))
			.children(h.text(h.props.label)),
})

// 3b. Extended native SwiftUI implementation (`extendPrimitives` adds `nativeToggle` alongside the 5 core primitives)
const AppleElements = extendPrimitives({
	nativeToggle: defineElement({
		props: { label: text, checked: flag },
		events: { change: Schema.Struct({ checked: Schema.Boolean }) },
	}),
})

const SwiftUIToggle = AppleElements.component(ToggleLogic).make({
	view: (h) =>
		h.nativeToggle
			.style(h.props.style)
			.label(h.props.label)
			.checked(h.props.checked)
			.on("change", ({ checked }) => ToggleMsg.Toggled({ checked })),
})

// 4. Write screens once against `Toggle.render(...)` and swap implementations purely via Effect `Layer`!
//    Web:     Effect.provide(Toggle.toLayer(PortableToggle))
//    SwiftUI: Effect.provide(Toggle.toLayer(SwiftUIToggle))
```

On SwiftUI, register any native SwiftUI view on `TesseraHost` with `host.register(...)` — `TesseraElement` gives you typed props, `ctx.children`, `ctx.slot("name")`, `ctx.emit(...)`, and `.modifier(ctx.surface)` for Tessera styles:

```swift
let host = TesseraHost(send: sendToJS)
    .register("nativeToggle") { ctx in
        SwiftUI.Toggle(ctx.string("label"), isOn: Binding(
            get: { ctx.bool("checked") },
            set: { ctx.emit("change", ["checked": $0]) }
        ))
        .modifier(ctx.surface)
    }
```

A view is drawn again when something it read from `ctx` changes, and not otherwise. If it shows state of your own, keep that state in an `@Observable` object or pass it through the environment.

To decide yourself which children to draw and where, use the nodes. `ctx.node.children` are the element's `TesseraNode`s, `TesseraChildren(nodes)` draws any of them, and `ctx.style` is the resolved style. A `TesseraResolver` in a view of your own resolves elements where that view stands.

### Sizes, places and children

The view gets the size and the place its style asks for, by the same rules as on the web. `ctx.surface` fills that size and paints it. An element that is a box with something extra can start from Tessera's own box:

```swift
host.register("fan") { ctx in
    FanView(ctx: ctx)
}

struct FanView: View {
    let ctx: TesseraElement

    var body: some View {
        // The element's own layout and paint around its own children.
        ctx.box().tesseraPlacement(ctx.style.placement)
    }
}
```

- `ctx.box(nodes)` draws other nodes in place of the children.
- `.tesseraPlacement(_:)` on the outermost view overrules the style's size, margins, `grow` and pins.
- `TesseraLayout(arrangement) { ... }` lays out any views by the web's flex and grid rules. Give a view inside of it a `.tesseraPlacement(_:)` to size it.
- `TesseraChildren(nodes)` works in any SwiftUI container. Each child is as large as its style says, or as its content.
- What is pinned, transformed or see-through stands over its siblings, as on the web. A view of yours that has to stand over such a sibling needs its own `.zIndex(1)`, where its web element has `position: relative`.
- `ctx.inherited` is what the elements around it pass down, and `ctx.textStyle` the type of its own words. `ctx.passingDown { $0.text.weight = 600 }` is the element with a change to it, whose `box()` and `children` hand the change on.

### Elements that are no box

Some elements only change what is inside of them, such as one that draws a page as blanks while it loads. On the web they are `display: contents`. Register them with `isBox: false` and return `ctx.passthrough`, and their children stand among the element's siblings. A `TesseraRestyle` changes the style of every element inside:

```swift
host.register("loading", isBox: false) { ctx in
    let isBlank = ctx.bool("blank")
    ctx.passingDown { inherited in
        guard isBlank else { return }
        inherited.text.bars = TesseraColor(r: 0.5, g: 0.5, b: 0.5, a: 0.2)
        inherited.restyles.append(TesseraRestyle("blank") { node, style in
            if node.tag == "ts:image" { style.opacity = 0 }
        })
    }
    .passthrough
    .allowsHitTesting(!isBlank)
}
```

`text.bars` draws a bar for each line of text in place of the words. Name a restyle by everything its change depends on: two with the same name count as equal.

### Typefaces, pictures

Set `host.font` to draw with your own typefaces. It gets the resolved text style and the size to draw at, and returns a `CTFont`, or nil for the system's. Each is asked for once. `TesseraPicture(address)` draws a picture in a view of your own, from the same cache as `image`.
