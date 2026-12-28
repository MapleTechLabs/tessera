/**
 * The system's own controls. `Sources/Tessera/Controls.swift` draws each, and no app has to register or list them.
 *
 * A control of a design system uses them in the `native` view beside its `view`, so that both keep to one contract.
 */
import { Schema } from "effect"
import { extendPrimitives, Feedback } from "../primitives.ts"
import type { TesseraTags } from "../vocabulary/Tessera.ts"
import { defineElement, flag, option, text, value } from "../vocabulary/spec.ts"
import { navigation } from "./navigation.ts"

const press = { press: Schema.Struct({}) }

export const controls = {
	/** In a page a button of the system. In a `bar` it is one of the bar's own, with only its `symbol` if it has one. */
	button: defineElement({
		props: {
			/** Its name, which a screen reader says. */
			label: text,
			/** What it says, where that is more than its symbol. */
			words: text,
			look: option(Schema.Literals(["filled", "bordered", "plain"]), "filled"),
			role: option(Schema.Literals(["normal", "destructive"]), "normal"),
			size: option(Schema.Literals(["small", "large"]), "large"),
			/** The name of one of the system's symbols. */
			symbol: text,
			trailingSymbol: text,
			/** Where it leads, for one without a `press` handler. */
			href: text,
			disabled: flag,
			/** Turns in place of the symbol. It does not stop presses: that is `disabled`. */
			busy: flag,
			/** As wide as what it stands in. */
			wide: flag,
			/** Left out, one that does something taps, and a link is silent. */
			feedback: value(Feedback),
		},
		events: press,
	}),
	/** One of its `choice`s: side by side in a page, a menu where they do not fit, or a part of a `menu` in a bar. */
	picker: defineElement({
		content: "elements",
		props: {
			label: text,
			disabled: flag,
			/** Any choice but the first leaves something out, which lights the `menu` it is in. */
			narrows: flag,
		},
	}),
	choice: defineElement({ props: { label: text, symbol: text, href: text, selected: flag }, events: press }),
	/** The page's search field, in the bar over it. There is one to a page, in a `bar`. */
	search: defineElement({
		props: {
			value: text,
			placeholder: text,
			/** Does not scroll away with a large title. */
			stays: flag,
		},
		events: { change: Schema.Struct({ value: Schema.String }), submit: Schema.Struct({ value: Schema.String }) },
	}),
	/** One group of `row`s and `toggle`s, as on a page of settings. */
	rows: defineElement({ content: "elements", props: { label: text } }),
	/** `tick` is one that can be chosen, `next` leads on to a page. */
	row: defineElement({
		props: {
			label: text,
			detail: text,
			symbol: text,
			kind: option(Schema.Literals(["tick", "next"]), "tick"),
			selected: flag,
			disabled: flag,
			href: text,
		},
		events: press,
	}),
	toggle: defineElement({
		props: { label: text, detail: text, checked: flag, disabled: flag },
		events: { change: Schema.Struct({ checked: Schema.Boolean }) },
	}),
	stepper: defineElement({
		props: { count: value(Schema.Int), most: value(Schema.Int), label: text, disabled: flag },
		events: { add: Schema.Struct({}), remove: Schema.Struct({}) },
	}),
	/** A question over the page while it is `open`. */
	confirm: defineElement({
		props: {
			open: flag,
			title: text,
			detail: text,
			/** What the button that agrees says. */
			action: text,
			/** The other one, "Cancel" in the language of the phone if left out. */
			cancel: text,
			destructive: flag,
		},
		events: { confirm: Schema.Struct({}), dismiss: Schema.Struct({}) },
	}),
}

/** What a `native` view builds with, besides the elements every host draws. */
const drawn = {
	...controls,
	bar: navigation.bar,
	action: navigation.action,
	menu: navigation.menu,
	choices: navigation.choices,
}

const system = extendPrimitives(drawn)

export type ControlBuilders<Msg> = Pick<TesseraTags<typeof drawn, Msg>, keyof typeof drawn>

/** Builds a view with the system's controls alone. */
export const composeControls = <Msg, A>(view: (h: ControlBuilders<Msg>) => A): A =>
	// SAFETY: these are the builders of the same definitions, among the five every host draws.
	system.compose<Msg, A>((h) => view(h as unknown as ControlBuilders<Msg>))
