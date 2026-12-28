/** A small vocabulary of an app's own, for tests of the native host. */
import {
	controlled,
	count,
	defineElement,
	defineVocabulary,
	flag,
	primitives,
	text,
	TextField,
	value,
	type AnyExtension,
} from "@mapletechlabs/tessera"
import { NativeHost, nativeCapabilitiesLayer } from "@mapletechlabs/tessera/native/host"
import type { NativeNode } from "@mapletechlabs/tessera/native/host"
import type { Batch } from "@mapletechlabs/tessera/native/wire"
import { Data, Layer, Result, Schema } from "effect"

const none = Schema.Struct({})
const change = TextField.ChangePayload

export const definitions = {
	...primitives,
	screen: defineElement({ content: "elements", props: { title: text } }),
	section: defineElement({ content: "elements", props: { title: text } }),
	stack: defineElement({ content: "elements", commands: ["measure"] }),
	item: defineElement({
		content: "elements",
		props: { title: text, badge: count, emphasized: flag, selected: flag, href: text },
		slots: ["leading"],
		events: { press: none },
	}),
	list: defineElement({
		content: "elements",
		props: { loading: flag },
		events: { move: Schema.Struct({ id: Schema.String, before: Schema.NullOr(Schema.String) }) },
		commands: ["scrollTo"],
	}),
	icon: defineElement({ props: { name: value(Schema.String) } }),
	avatar: defineElement({ props: { initials: text } }),
	button: defineElement({ props: { label: text }, events: { press: none }, commands: ["measure"] }),
	textField: defineElement({
		props: {
			label: text,
			placeholder: text,
			value: controlled(TextField.State),
			error: text,
			secret: flag,
		},
		events: { change, submit: change },
		commands: ["focus", "blur", "select"],
	}),
	searchField: defineElement({
		props: { value: controlled(TextField.State) },
		events: { change },
		commands: ["focus", "blur", "select"],
	}),
}

export const App = defineVocabulary(definitions)

/** What this host can't draw: it refuses a protected field before any of it is sent. */
export class SecretFieldError extends Data.TaggedError("SecretFieldError") {
	override get message() {
		return "This host has no textField.secret"
	}
}

const capabilities = (extensions: ReadonlyArray<AnyExtension> = []) => ({
	definitions,
	extensions,
	validateNode: (node: NativeNode) =>
		node.tag === "ts:textField" && node.sent.get("secret")?.value === true
			? Result.fail(new SecretFieldError())
			: Result.void,
})

export const nativeHostLayer = () => NativeHost.layer.pipe(Layer.provide(nativeCapabilitiesLayer(capabilities())))

export const nativeHostTestLayer = (
	options: {
		readonly extensions?: ReadonlyArray<AnyExtension>
		readonly applyToTree?: boolean
		readonly onBatch?: (batch: Batch) => void
	} = {},
) => NativeHost.testLayer({ ...options, ...capabilities(options.extensions) })
