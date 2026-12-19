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

## Connect a custom host

On the web, implement each element once. The registry handles slots and platform extensions. A renderer receives prop changes and owns the DOM for its element.

```ts
import { Renderer } from "@effect/ui"
import { Effect } from "effect"
import { makeWebHost } from "@mapletechlabs/tessera/web/host"
import { definePrimitive, makeRegistry } from "@mapletechlabs/tessera/web/primitives"

const web = makeWebHost(makeRegistry([
	definePrimitive("caption", ({ outer, self }) => self(outer("span"), () => {})),
	definePrimitive("row", ({ outer, self }) => self(outer("div"), () => {})),
	definePrimitive("portrait", ({ outer, self }) => {
		const node = outer("span")
		return self(node, (key, value) => {
			if (key === "label") node.textContent = String(value ?? "").slice(0, 1)
		})
	}),
]))

const screen = Renderer.mount(Profile, { name: "Ada" }, document.body)
	.pipe(Effect.provide(web.layer()))
```

On native, pass the same definitions to the bridge. The client implements `ts:row`, `ts:caption`, and `ts:portrait`, applies wire batches, and returns events through `native.receive`. The bridge decodes events with the declared schemas.

```ts
import { makeNativeHost } from "@mapletechlabs/tessera/native/host"
import type { Batch } from "@mapletechlabs/tessera/native/wire"

const mountProfile = (send: (batch: Batch) => void) => {
	const native = makeNativeHost(send, { definitions: App.definitions })
	const screen = Renderer.mount(Profile, { name: "Ada" }, native.container)
		.pipe(Effect.provide(native.layer))
	return { screen, receive: native.receive }
}
```

Run the mount effect in a scope that lives as long as the screen. See the [cross-platform counter test](../test/vocabulary.test.ts) for a complete example with updates, slots, and events. The [styling guide](style-language.md) covers tokens, recipes, and CSS, Swift, and JSON generation.
