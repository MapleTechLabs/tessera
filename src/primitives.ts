import { Schema } from "effect"
import { composeStyles, isStyle, type StyleInput } from "./style/style.ts"
import type { AnyTheme } from "./style/theme.ts"
import { defineElement, count, flag, option, text, controlled, value, type Definitions } from "./vocabulary/spec.ts"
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

/**
 * Extend Tessera's 5 core primitives (`box`, `text`, `pressable`, `image`, `input`) with any
 * number of additional primitives or host-native elements (e.g. SwiftUI `Toggle`, `DatePicker`,
 * `NavigationStack`, `Sheet`, or custom Web controls).
 */
export const extendPrimitives = <const Extra extends Definitions>(extra: Extra) => {
	const merged = { ...primitives, ...extra } as Omit<typeof primitives, keyof Extra> & Extra
	const vocab = defineVocabulary(merged)
	type ExtendedBuilders<Msg> = Omit<TesseraTags<typeof merged, Msg>, "el" | "extension" | "custom">
	const composeExtended = <Msg, A>(view: (h: ExtendedBuilders<Msg>) => A): A =>
		view(vocab.vocabulary.tags as unknown as ExtendedBuilders<Msg>)
	return { ...vocab, compose: composeExtended }
}

/** A stateful Effect UI component with the shared primitives in its view. */
export const screen = base.component

export type Builders<Msg> = Pick<TesseraTags<typeof primitives, Msg>, keyof typeof primitives>
/** Build a view with the immutable shared elements, including when adapting an existing schema. */
export function compose<Msg, A>(view: (h: Builders<Msg>) => A): A {
	// Effect UI erases the tag-specific methods in Vocabulary.tags. Builders are immutable
	// and unbound until the view attaches this screen's message handlers.
	return view(base.vocabulary.tags as unknown as Builders<Msg>)
}

export type ComponentEvents = Readonly<Record<string, Schema.Top>>
export type ComponentHandlers<E extends ComponentEvents, Msg> = {
	readonly [K in keyof E]: [E[K]["Type"]] extends [void] ? () => Msg : (payload: E[K]["Type"]) => Msg
}

export interface ComponentStyleProps {
	readonly style?: StyleInput | undefined
	readonly theme?: AnyTheme | false | null | undefined
	readonly group?: string | boolean | null | undefined
}

export interface StatelessComponent<P extends Schema.Struct.Fields, E extends ComponentEvents> {
	<const H extends ComponentHandlers<E, unknown>>(
		values: Schema.Struct<P>["Type"] & ComponentStyleProps,
		...args: keyof E extends never ? [] : [handlers: H & Record<Exclude<keyof H, keyof E>, never>]
	): NoTextContent<ReturnType<H[keyof E]>>
	readonly props: Schema.Struct<P>
	readonly events: E | undefined
}

/** A stateless, typed view. Event handlers return messages for the enclosing screen. */
export function component<const P extends Schema.Struct.Fields, const E extends ComponentEvents = {}>(options: {
	readonly props: P
	readonly events?: E
	readonly view: <Msg>(
		h: Builders<Msg>,
		props: Schema.Struct<P>["Type"],
		emit: ComponentHandlers<E, Msg>,
	) => NoTextContent<Msg>
}): StatelessComponent<P, E> {
	const props = Schema.Struct(options.props)
	function render<const H extends ComponentHandlers<E, unknown>>(
		values: typeof props.Type & ComponentStyleProps,
		...args: keyof E extends never ? [] : [handlers: H & Record<Exclude<keyof H, keyof E>, never>]
	): NoTextContent<ReturnType<H[keyof E]>> {
		type Msg = ReturnType<H[keyof E]>
		return compose<Msg, NoTextContent<Msg>>((h) => {
			let built = options.view(h, values, (args[0] ?? {}) as ComponentHandlers<E, Msg>) as any
			const isEl = built && typeof built === "object" && built._tag === "Element"
			if (values.style !== undefined) {
				if (typeof built?.style === "function") built = built.style(values.style)
				else if (isEl) {
					const next = composeStyles(isStyle(built.props?.style) ? built.props.style : undefined, values.style)
					built = {
						...built,
						props: { ...built.props, style: next.entries.length > 0 || next.dynamic ? next : undefined },
					}
				}
			}
			if (values.theme !== undefined) {
				if (typeof built?.theme === "function") built = built.theme(values.theme)
				else if (isEl) {
					built = { ...built, props: { ...built.props, theme: values.theme || undefined } }
				}
			}
			if (values.group !== undefined) {
				if (typeof built?.group === "function") built = built.group(values.group)
				else if (isEl) {
					if (typeof values.group === "string" && !values.group.trim()) {
						throw new Error("Group name must not be empty")
					}
					built = { ...built, props: { ...built.props, group: values.group || undefined } }
				}
			}
			return built
		})
	}
	return Object.assign(render, { props, events: options.events }) as StatelessComponent<P, E>
}
