import * as Component from "@effect/ui/Component"
import * as Renderer from "@effect/ui/Renderer"
import type * as View from "@effect/ui/View"
import { Schema } from "effect"
import type {
	BrandedStyleInput,
	BrandedTheme,
	DesignSystem,
	LayoutStyleInput,
	ScaleSchema,
} from "./style/designSystem.ts"
import { StyleContractError } from "./style/errors.ts"
import { composeStyles, isStyle, type StyleInput } from "./style/style.ts"
import type { AnyTheme } from "./style/theme.ts"
import type { TokenSchema } from "./style/tokens.ts"
import { defineElement, count, flag, option, text, controlled, value, type Definitions } from "./vocabulary/spec.ts"
import {
	defineVocabulary,
	type Elements,
	type NoTextContent,
	type NoTextInput,
	type TesseraTags,
} from "./vocabulary/Tessera.ts"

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

/** The rows of a box that are on the screen or about a screen away from it, by their places among its children. */
export const NearRange = Schema.Struct({ first: Schema.Int, last: Schema.Int })

const boxSemantics = {
	role: value(Schema.Literals(["table", "row", "columnheader", "cell", "group", "status"])),
	sort: value(Schema.Literals(["ascending", "descending"])),
	choices: flag,
}
/**
 * What a press feels like on a phone. Left out, a pressable with `selected` ticks, one with a `press` handler taps
 * lightly, and a link is silent. Browsers have none.
 */
export const Feedback = Schema.Literals([
	"none",
	"selection",
	"light",
	"medium",
	"heavy",
	"soft",
	"rigid",
	"success",
	"warning",
	"error",
])
export type Feedback = typeof Feedback.Type
const heading = value(Schema.Literals(["1", "2", "3", "4", "5", "6"]))

/** The shared rendering contract. A component expands into these elements before either host sees it. */
export const primitives = {
	box: defineElement({
		content: "elements",
		props: {
			...boxSemantics,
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
		events: { dismiss: empty, reachStart: empty, reachEnd: empty, near: NearRange },
	}),
	text: defineElement({
		content: "text",
		props: { heading, strong: flag, size: count, mono: flag, truncate: flag, italic: flag, strike: flag },
	}),
	pressable: defineElement({
		content: "elements",
		props: {
			disabled: flag,
			label: text,
			selected: value(Schema.Boolean),
			mixed: flag,
			expanded: value(Schema.Boolean),
			href: text,
			feedback: value(Feedback),
		},
		events: { press: empty, longPress: empty, hover: Schema.Struct({ active: Schema.Boolean }) },
	}),
	image: defineElement({ props: { src: text, alt: text, width: count, height: count, template: flag } }),
	input: defineElement({
		props: {
			state: controlled(InputState),
			hint: text,
			invalid: flag,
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
			/** What may be filled in, in the words of the web: "email", "current-password", "one-time-code". */
			autocomplete: text,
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
	function composeExtended<Msg>(): <A>(view: (h: ExtendedBuilders<Msg>) => A) => A
	function composeExtended<Msg, A>(view: (h: ExtendedBuilders<Msg>) => A): A
	function composeExtended(view?: (h: any) => unknown): unknown {
		return composed(vocab.vocabulary.tags, view)
	}
	return { ...vocab, compose: composeExtended }
}

/** A stateful Effect UI component with the shared primitives in its view. */
export const screen = base.component

export type Builders<Msg> = Pick<TesseraTags<typeof primitives, Msg>, keyof typeof primitives>

/**
 * Effect UI erases the tag-specific methods in `Vocabulary.tags`. Builders are immutable and unbound until the
 * view attaches this screen's message handlers.
 */
const composed = (tags: unknown, view: ((h: any) => unknown) | undefined): unknown =>
	view === undefined ? (later: (h: any) => unknown) => later(tags) : view(tags)

/**
 * Build a view with the immutable shared elements, including when adapting an existing schema.
 *
 * To name the messages and leave the rest to be inferred, what the view requires included, call it twice:
 * `compose<Msg>()((h) => ...)`.
 */
export function compose<Msg>(): <A>(view: (h: Builders<Msg>) => A) => A
export function compose<Msg, A>(view: (h: Builders<Msg>) => A): A
export function compose(view?: (h: any) => unknown): unknown {
	return composed(base.vocabulary.tags, view)
}

export type ComponentEvents = Readonly<Record<string, Schema.Top>>
export type ComponentHandlers<E extends ComponentEvents, Msg> = {
	readonly [K in keyof E]: [E[K]["Type"]] extends [void] ? () => Msg : (payload: E[K]["Type"]) => Msg
}

export interface ComponentStyleProps {
	readonly key?: string | undefined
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
			if (values.key !== undefined) {
				if (typeof built?.key === "function") built = built.key(values.key)
				else if (isEl) {
					built = { ...built, key: values.key, props: { ...built.props, key: values.key } }
				}
			}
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

// ---------------------------------------------------------------------------
// Strict Design-System-Bound Primitives, Screen, and Component Builders
// ---------------------------------------------------------------------------

/**
 * Shared primitives with raw pixel styling props (`box.padding/gap/width/height`, `text.size`,
 * `image.width/height`) removed so all visual styling flows through `DesignSystem` tokens & scales.
 */
export const strictPrimitives = {
	box: defineElement({
		content: "elements",
		props: {
			...boxSemantics,
			axis: option(Schema.Literals(["vertical", "horizontal"]), "vertical"),
			fill: flag,
			grow: flag,
			hidden: flag,
			label: text,
			persistent: flag,
			modal: flag,
			hint: text,
			disclosure: text,
			align: option(Schema.Literals(["start", "center", "end", "stretch"]), "stretch"),
			scroll: option(Schema.Literals(["vertical", "horizontal", "none"]), "none"),
		},
		events: { dismiss: empty, reachStart: empty, reachEnd: empty, near: NearRange },
	}),
	text: defineElement({
		content: "text",
		props: { heading, strong: flag, mono: flag, truncate: flag, italic: flag, strike: flag },
	}),
	pressable: primitives.pressable,
	image: defineElement({ props: { src: text, alt: text, template: flag } }),
	input: primitives.input,
}

const strictBase = defineVocabulary(strictPrimitives)

export type StrictBuilders<Brand extends string, S extends TokenSchema, Msg> = Pick<
	TesseraTags<typeof strictPrimitives, Msg, BrandedStyleInput<Brand>, BrandedTheme<Brand, S>>,
	keyof typeof strictPrimitives
>

export interface StrictElements<Brand extends string, S extends TokenSchema>
	extends Elements<
		typeof strictPrimitives,
		keyof typeof strictPrimitives,
		BrandedStyleInput<Brand>,
		BrandedTheme<Brand, S>
	> {
	readonly "~system": Brand
}

export type StrictStyleSlot = "layout" | "full" | "none"

export type StrictComponentStyleProps<
	Brand extends string,
	S extends TokenSchema,
	Slot extends StrictStyleSlot = "layout",
> = (Slot extends "none"
	? { readonly style?: never }
	: Slot extends "full"
		? { readonly style?: BrandedStyleInput<Brand> | undefined }
		: { readonly style?: LayoutStyleInput<Brand> | undefined }) & {
	readonly key?: string | undefined
	readonly theme?: BrandedTheme<Brand, S> | false | null | undefined
	readonly group?: string | boolean | null | undefined
}

type StrictChildrenProp<Mode extends "elements" | "text" | "none", Msg, R = never> = Mode extends "elements"
	? { readonly children?: NoTextInput<Msg, R> | undefined }
	: Mode extends "text"
		? { readonly children?: View.Input<Msg, R> | undefined }
		: {}

export interface StrictStatelessComponent<
	Brand extends string,
	S extends TokenSchema,
	P extends Schema.Struct.Fields,
	E extends ComponentEvents,
	Slot extends StrictStyleSlot = "layout",
	Children extends "elements" | "text" | "none" = "none",
> {
	<
		ChildMsg = never,
		ChildR = never,
		const H extends ComponentHandlers<E, unknown> = ComponentHandlers<E, never>,
	>(
		values: Schema.Struct<P>["Type"] &
			StrictComponentStyleProps<Brand, S, Slot> &
			StrictChildrenProp<Children, ChildMsg, ChildR>,
		...args: keyof E extends never ? [] : [handlers: H & Record<Exclude<keyof H, keyof E>, never>]
	): NoTextContent<
		(Children extends "none" ? never : ChildMsg) | (keyof E extends never ? never : ReturnType<H[keyof E]>),
		Children extends "none" ? never : ChildR
	>
	readonly props: Schema.Struct<P>
	readonly events: E | undefined
	readonly styleSlot: Slot
}

export interface BoundDesignSystemUI<Brand extends string, S extends TokenSchema> {
	readonly screen: ReturnType<typeof Component.withElements<StrictElements<Brand, S>>>
	readonly compose: {
		<Msg>(): <A>(view: (h: StrictBuilders<Brand, S, Msg>) => A) => A
		<Msg, A>(view: (h: StrictBuilders<Brand, S, Msg>) => A): A
	}
	/**
	 * Type-safe `Renderer.mount` restricted to screens created with this design system's `screen(...)`.
	 * Passing a screen created with raw `screen(...)` or a different design system is a TypeScript error.
	 */
	readonly mount: <
		Name extends string,
		Props,
		Model,
		Msg,
		Events,
		R,
		V extends StrictElements<Brand, S>,
		RF = never,
		RP = never,
	>(
		component: Component.Members<Name, Props, Model, Msg, Events, R, V, any>,
		props: Component.PropsInput<Props, never, RP>,
		container: unknown,
		options?: Parameters<typeof Renderer.mount<Name, Props, Model, Msg, Events, R, V, RF, RP>>[3],
	) => ReturnType<typeof Renderer.mount<Name, Props, Model, Msg, Events, R, V, RF, RP>>
	readonly component: <
		const P extends Schema.Struct.Fields,
		const E extends ComponentEvents = {},
		const Slot extends StrictStyleSlot = "layout",
		const Children extends "elements" | "text" | "none" = "none",
	>(options: {
		readonly props: P
		readonly events?: E
		readonly styleSlot?: Slot
		readonly children?: Children
		readonly view: <Msg>(
			h: StrictBuilders<Brand, S, Msg>,
			props: Schema.Struct<P>["Type"] & StrictChildrenProp<Children, Msg, never>,
			emit: ComponentHandlers<E, Msg>,
		) => NoTextContent<Msg, any>
	}) => StrictStatelessComponent<Brand, S, P, E, Slot, Children>
}

/**
 * Bind a strict `DesignSystem` to Tessera's primitive builders, producing:
 * - `screen`: Effect UI screen factory with branded `StrictBuilders` (no raw pixel props, no unbranded styles).
 * - `component`: Stateless component factory whose callers can only pass `LayoutStyle<Brand>` by default
 *   (`styleSlot: "layout"`), preventing callers from repainting component internals.
 * - `compose`: Helper for building branded view fragments.
 */
export function bindDesignSystem<Brand extends string, S extends TokenSchema, Sc extends ScaleSchema>(
	ds: DesignSystem<Brand, S, Sc>,
): BoundDesignSystemUI<Brand, S> {
	const strictVocab = strictBase.vocabulary as unknown as View.Vocabulary<StrictElements<Brand, S>>
	const boundScreen = Component.withElements<StrictElements<Brand, S>>(strictVocab)

	const boundCompose = ((view?: (h: any) => unknown) =>
		composed(strictBase.vocabulary.tags, view)) as BoundDesignSystemUI<Brand, S>["compose"]

	const assertStyleInput = (input: unknown, slot: StrictStyleSlot): void => {
		if (!input) return
		if (Array.isArray(input)) {
			for (const item of input) assertStyleInput(item, slot)
			return
		}
		if (slot === "none") {
			throw new StyleContractError({
				reason: `[${ds.name}] component forbids caller style overrides (styleSlot: "none")`,
			})
		}
		ds.assertStyle(input, "component.style")
		if (slot === "layout" && !ds.isLayoutStyle(input)) {
			throw new StyleContractError({
				reason: `[${ds.name}] component accepts layout-only overrides; pass ${ds.name}.layout(...) instead of a paint/typography style`,
			})
		}
	}

	const boundComponent: BoundDesignSystemUI<Brand, S>["component"] = (options) => {
		const props = Schema.Struct(options.props)
		const slot = (options.styleSlot ?? "layout") as StrictStyleSlot
		function render(values: any, ...args: any[]): any {
			if (values.style !== undefined) assertStyleInput(values.style, slot)
			if (values.theme) ds.assertTheme(values.theme, "component.theme")
			return boundCompose((h) => {
				let built = options.view(h, values, (args[0] ?? {}) as any) as any
				const isEl = built && typeof built === "object" && built._tag === "Element"
				if (values.key !== undefined) {
					if (typeof built?.key === "function") built = built.key(values.key)
					else if (isEl) {
						built = { ...built, key: values.key, props: { ...built.props, key: values.key } }
					}
				}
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
		return Object.assign(render, { props, events: options.events, styleSlot: slot }) as any
	}

	return Object.freeze({
		screen: boundScreen,
		compose: boundCompose,
		mount: Renderer.mount as BoundDesignSystemUI<Brand, S>["mount"],
		component: boundComponent,
	})
}
