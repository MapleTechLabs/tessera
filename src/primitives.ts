import { Schema } from "effect"
import { defineElement, count, flag, option, text, controlled, value } from "./vocabulary/spec.ts"
import { defineVocabulary, type NoTextContent, type TesseraTags } from "./vocabulary/Tessera.ts"

const empty = Schema.Struct({})
const revision = Schema.Int.check(Schema.isGreaterThanOrEqualTo(0))
export const InputState = Schema.Struct({ text: Schema.String, rev: revision, edit: revision })
export const InputChange = Schema.Struct({
	value: Schema.String,
	rev: revision,
	edit: revision,
	inserting: Schema.optional(Schema.Boolean),
})
const inputValue = Schema.Struct({ value: Schema.String })

/** The shared rendering contract. A component expands into these elements before either host sees it. */
export const primitives = {
	box: defineElement({
		content: "elements",
		props: {
			axis: option(Schema.Literals(["vertical", "horizontal"]), "vertical"),
			gap: count,
			padding: count,
			columns: count,
			fill: flag,
			grow: flag,
			hidden: flag,
			label: text,
			width: count,
			height: count,
			persistent: flag,
			modal: flag,
			hint: text,
			disclosure: text,
			align: option(Schema.Literals(["start", "center", "end", "stretch"]), "stretch"),
			scroll: option(Schema.Literals(["vertical", "horizontal", "none"]), "none"),
		},
		events: { dismiss: empty, reachStart: empty, reachEnd: empty },
	}),
	text: defineElement({
		content: "text",
		props: { strong: flag, size: count, mono: flag, truncate: flag, italic: flag, strike: flag },
	}),
	pressable: defineElement({
		content: "elements",
		props: { disabled: flag, label: text, selected: value(Schema.Boolean), href: text },
		events: { press: empty, longPress: empty, hover: Schema.Struct({ active: Schema.Boolean }) },
	}),
	image: defineElement({ props: { src: text, alt: text, width: count, height: count, template: flag } }),
	input: defineElement({
		props: {
			state: controlled(InputState),
			autofocus: flag,
			required: flag,
			mono: flag,
			submitLabel: text,
			value: text,
			placeholder: text,
			label: text,
			disabled: flag,
			readOnly: flag,
			maxLength: count,
			kind: option(
				Schema.Literals([
					"text",
					"email",
					"url",
					"number",
					"password",
					"multiline",
					"range",
					"date",
					"time",
					"dateTime",
					"file",
				]),
				"text",
			),
			min: text,
			max: text,
			step: count,
			multiple: flag,
			accept: text,
		},
		events: {
			edit: InputChange,
			commit: InputChange,
			change: inputValue,
			submit: inputValue,
			focus: empty,
			blur: empty,
			cursor: Schema.Struct({ before: Schema.String }),
			key: Schema.Struct({ chord: Schema.String }),
			files: Schema.Struct({ count: Schema.Int }),
		},
	}),
}

const base = defineVocabulary(primitives)

/** A stateful Effect UI component with the shared primitives in its view. */
export const screen = base.component

export type Builders<Msg> = Pick<TesseraTags<typeof primitives, Msg>, keyof typeof primitives>
/** Build a view with the immutable shared elements, including when adapting an existing schema. */
export function compose<Msg, A>(view: (h: Builders<Msg>) => A): A {
	// Effect UI erases the tag-specific methods in Vocabulary.tags. Builders are immutable
	// and unbound until the view attaches this screen's message handlers.
	return view(base.vocabulary.tags as unknown as Builders<Msg>)
}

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
		return compose<Msg, NoTextContent<Msg>>((h) =>
			options.view(h, values, (args[0] ?? {}) as Handlers<E, Msg>),
		)
	}
	return Object.assign(render, { props, events: options.events })
}
