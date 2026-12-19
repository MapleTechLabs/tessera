import { Schema } from "effect"
import { defineElement, count, flag, option, text } from "./vocabulary/spec.ts"
import { defineVocabulary, type NoTextContent, type TesseraTags } from "./vocabulary/Tessera.ts"

const inputValue = Schema.Struct({ value: Schema.String })

/** The shared rendering contract. A component expands into these elements before either host sees it. */
export const primitives = {
	box: defineElement({
		content: "elements",
		props: {
			axis: option(Schema.Literals(["vertical", "horizontal"]), "vertical"),
			gap: count,
			padding: count,
		},
	}),
	text: defineElement({ content: "text", props: { strong: flag } }),
	pressable: defineElement({
		content: "elements",
		props: { disabled: flag, label: text },
		events: { press: Schema.Struct({}) },
	}),
	image: defineElement({ props: { src: text, alt: text, width: count, height: count } }),
	input: defineElement({
		props: { value: text, placeholder: text, label: text, disabled: flag },
		events: { change: inputValue, submit: inputValue },
	}),
}

const base = defineVocabulary(primitives)

/** A stateful Effect UI component with the shared primitives in its view. */
export const screen = base.component

type Builders<Msg> = Pick<TesseraTags<typeof primitives, Msg>, keyof typeof primitives>
type Events = Readonly<Record<string, Schema.Top>>
type Handlers<E extends Events, Msg> = {
	readonly [K in keyof E]: [E[K]["Type"]] extends [void] ? () => Msg : (payload: E[K]["Type"]) => Msg
}

/** A stateless, typed view. Event handlers return messages for the enclosing screen. */
export function component<const P extends Schema.Struct.Fields, const E extends Events = {}>(options: {
	readonly props: P
	readonly events?: E
	readonly view: <Msg>(
		h: Builders<Msg>,
		props: Schema.Struct<P>["Type"],
		emit: Handlers<E, Msg>,
	) => NoTextContent<Msg>
}) {
	const props = Schema.Struct(options.props)
	function render<const H extends Handlers<E, unknown>>(
		values: typeof props.Type,
		...args: keyof E extends never ? [] : [handlers: H & Record<Exclude<keyof H, keyof E>, never>]
	): NoTextContent<ReturnType<H[keyof E]>> {
		type Msg = ReturnType<H[keyof E]>
		// Effect UI erases the tag-specific methods in Vocabulary.tags. Builders are immutable
		// and unbound until the view attaches this screen's message handlers.
		const h = base.vocabulary.tags as unknown as Builders<Msg>
		return options.view(h, values, (args[0] ?? {}) as Handlers<E, Msg>)
	}
	return Object.assign(render, { props, events: options.events })
}
