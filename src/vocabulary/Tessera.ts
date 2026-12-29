import * as Component from "effect/ui/Component"
import * as View from "effect/ui/View"
import { Context, Duration, type Effect, Schema } from "effect"
import { ANNOTATIONS_PROP, type Annotation } from "./annotations.ts"
import { composeStyles, isStyle, type Style, type StyleInput } from "../style/style.ts"
import type { AnyTheme } from "../style/theme.ts"
import type { HostCommandError } from "./errors.ts"
import type { Platform } from "./options.ts"
import {
	tagName,
	type BuilderMethod,
	type Definitions,
	type PropSpec,
	type TagKey,
	type TagSpec,
} from "./spec.ts"

export * from "./annotations.ts"
export * from "./errors.ts"

// `h.lazy` says its result may be text, which no container takes. A row function that returns an
// element gives an element, so this overload says so. Merged overloads are tried first, and a
// function that may return text falls through to Effect UI's own signature.
declare module "effect/ui/View" {
	interface HelperBase<Msg, Props> {
		/**
		 * The element `fn` builds from `args`, built again only when an argument changes (`===`).
		 * Declare `fn` outside the view, pass the row's own object first, and read nothing in `fn`
		 * except its arguments, or the row shows old data.
		 */
		lazy<H, A extends ReadonlyArray<unknown>, C extends NoTextContent<Msg, any>>(
			this: H,
			fn: (h: H, ...args: A) => C,
			...args: A
		): Exclude<Node<Msg, Requirements<C>>, Text>
	}
}

export const name = "tessera"
type ContentRules = Pick<View.Vocabulary, "name" | "textParents">
const rules = Symbol("content rules")

// ---------------------------------------------------------------------------
// types derived from the spec
// ---------------------------------------------------------------------------

type SchemaType<S> = S extends Schema.Top ? S["Type"] : never

/** The typed payload of each event a tag raises. */
export type EventsOf<S extends TagSpec> = {
	readonly [E in keyof S["events"]]: SchemaType<S["events"][E]>
}

type Setter<P, Self> = P extends { readonly kind: "flag" }
	? (on?: boolean) => Self
	: P extends { readonly kind: "option"; readonly schema: infer S }
		? (value: SchemaType<S>) => Self
		: P extends { readonly schema: infer S }
			? (value: SchemaType<S> | undefined) => Self
			: never

/**
 * Element content (no text). `R` is what the children need from the host: a helper that takes
 * children is generic in it (`<Msg, R>(..., ...cards: ReadonlyArray<NoTextInput<Msg, R>>)`), so a
 * page's requirements reach its mount. Without it, content needs nothing (`never`).
 */
export type NoTextContent<Msg, R = never> =
	| View.Element<Msg, R>
	| View.Child<Msg, R>
	| View.Outlet
	| View.ElementBuilder<Msg, R, any, any>
export type NoTextInput<Msg, R = never> =
	| NoTextContent<Msg, R>
	| false
	| null
	| undefined
	| ReadonlyArray<NoTextContent<Msg, R> | false | null | undefined>

type ChildInput<Msg, S extends TagSpec> = S["content"] extends "text"
	? View.Input<Msg, any>
	: S["content"] extends "elements"
		? // Any requirement here: `children` infers the inputs' own (`View.Requirements<C>`).
			NoTextInput<Msg, any>
		: never

type Extra<Msg, R, K extends string, S extends TagSpec, StyleIn = StyleInput, ThemeIn = AnyTheme> = {
	readonly [M in keyof S["methods"]]: S["methods"][M] extends BuilderMethod<infer A>
		? (...args: (A & { Msg: Msg })["args"]) => TesseraElement<Msg, R, K, S, StyleIn, ThemeIn>
		: never
}

type Chain<Msg, R, K extends string, S extends TagSpec, StyleIn = StyleInput, ThemeIn = AnyTheme> = Extra<
	Msg,
	R,
	K,
	S,
	StyleIn,
	ThemeIn
> & {
	readonly [P in keyof S["props"]]: Setter<S["props"][P], TesseraElement<Msg, R, K, S, StyleIn, ThemeIn>>
} & {
	// A slot's content adds its own requirements to the element's, as `children` does.
	readonly [Slot in S["slots"][number]]: <const C extends ReadonlyArray<NoTextInput<Msg, any>>>(
		...content: C
	) => TesseraElement<Msg, R | View.Requirements<C[number]>, K, S, StyleIn, ThemeIn>
}

/** A `tessera` element of tag `K`: its chain methods are its props and slots from `spec.ts`. */
export type TesseraElement<
	Msg,
	R,
	K extends string,
	S extends TagSpec,
	StyleIn = StyleInput,
	ThemeIn = AnyTheme,
> = TesseraBuilder<Msg, R, K, S, StyleIn, ThemeIn> & Chain<Msg, R, K, S, StyleIn, ThemeIn>

// ---------------------------------------------------------------------------
// builders
// ---------------------------------------------------------------------------

/**
 * The wire prop every keyed `ts:*` element carries (`row-key`): hosts name rows by it (`move`,
 * `scrollTo({key})`, `popover.anchorTo`); the web host writes it as `data-ts-key`.
 */
export const KEY_PROP = "key"

/** Universal composable style prop (`Style` value compiled to atomic CSS on web and canonical wire IR on native). */
export const STYLE_PROP = "style"

/** Universal scoped theme prop (`data-ts-theme` on web, `@Environment(\.tesseraTheme)` on SwiftUI). */
export const THEME_PROP = "theme"

/** Universal interaction group boundary (`data-ts-group` on web, `@Environment(\.tesseraGroups)` on SwiftUI). */
export const GROUP_PROP = "group"

const banned = (what: string) =>
	new Error(`tessera elements take no raw ${what}: use the vocabulary's typed props`)

const merge = <B extends View.ElementBuilder<any, any, any, any>>(
	builder: B,
	props: Readonly<Record<string, unknown>>,
): B => {
	const next = { ...builder.elementProps }
	for (const key in props) {
		const value = props[key]
		if (value === undefined) delete next[key]
		else next[key] = value
	}
	return View.withFields(builder, { elementProps: next })
}

/** What a setter stores for `value` (`undefined` drops the key: the default). */
// BOUNDARY: a setter's argument, typed per prop by `Chain`; stored as the prop's plain data.
const stored = (spec: PropSpec, value: unknown): unknown => {
	switch (spec.kind) {
		case "flag":
			return value === false ? undefined : true
		case "count":
			return value === 0 ? undefined : value
		case "option":
			return value === spec.default ? undefined : value
		default:
			return value
	}
}

/**
 * Every `ts:*` builder. `children` is typed by the tag's `content`; its chain methods are added per
 * tag from `spec.ts` (`builders` below), and typed by `TesseraElement`.
 */
export class TesseraBuilder<
	Msg,
	R,
	K extends string,
	S extends TagSpec = TagSpec,
	StyleIn = StyleInput,
	ThemeIn = AnyTheme,
> extends View.ElementBuilder<
	Msg,
	R,
	EventsOf<S>,
	unknown,
	`ts:${K}`
> {
	/** Phantom: keeps the tag's chain methods through `View.WithRequirements`. */
	declare readonly "~With"?: TesseraElement<Msg, R | this["~Add"], K, S, StyleIn, ThemeIn>
	override attr(_name: never, _value: never): this {
		throw banned("attributes")
	}
	override attrs(_attributes: never): this {
		throw banned("attributes")
	}
	override prop(_name: never, _value: never): this {
		throw banned("props")
	}
	/** Keeps the node on moves (Effect UI) and sends the key as the wire prop `key` (`row-key`). */
	override key(key: string): this {
		return merge(super.key(key), { [KEY_PROP]: key })
	}
	/** Refine host presentation without changing this control's props, children or events. */
	annotate<A>(key: Annotation<K, A>, value: NoInfer<A>): this {
		const tag = this.tag.slice(3)
		const previous = this.elementProps[ANNOTATIONS_PROP]
		const annotations = {
			...(previous && typeof previous === "object" ? previous : {}),
			[key.key]: key.encodeFor(tag as K, value),
		}
		return merge(this, { [ANNOTATIONS_PROP]: annotations })
	}
	/** Compose one or more `Style` values onto this element. Chaining `.style(a).style(b)` composes too. */
	style(...inputs: readonly StyleIn[]): this {
		const prev = isStyle(this.elementProps[STYLE_PROP]) ? (this.elementProps[STYLE_PROP] as Style) : undefined
		const next = composeStyles(prev, ...(inputs as readonly StyleInput[]))
		return merge(this, { [STYLE_PROP]: next.entries.length > 0 || next.dynamic ? next : undefined })
	}
	/** Scope a `Theme` override to this element and its entire subtree (`false | null | undefined` clears). */
	theme(theme: ThemeIn | false | null | undefined): this {
		return merge(this, { [THEME_PROP]: theme ? theme : undefined })
	}
	/** Mark this element as a default (`true`) or named (`"row"`) interaction group boundary. */
	group<const Name extends string>(name?: (Name extends "" ? never : Name) | boolean | null | undefined): this {
		if (typeof name === "string" && !name.trim()) throw new Error("Group name must not be empty")
		const val = arguments.length === 0 ? true : !name ? undefined : name
		return merge(this, { [GROUP_PROP]: val })
	}
	get [rules](): ContentRules & { content: TagSpec["content"] } {
		return { name, content: "elements" }
	}
	children<
		This extends TesseraBuilder<Msg, R, K, S, StyleIn, ThemeIn>,
		const C extends ReadonlyArray<ChildInput<Msg, S>>,
	>(
		this: This,
		...inputs: C
	): View.WithRequirements<This, View.Requirements<C[number]>> {
		const content = this[rules].content
		if (content === "none") throw new Error(`${this.tag} is a leaf: its content is props, not children`)
		const all = inputs as ReadonlyArray<View.Input<Msg, any>>
		return (
			content === "text" ? View.withContent(this, all) : View.withNoTextContent(this, all, this[rules])
		) as never
	}
}

const slot = (name: string, content: ReadonlyArray<View.Input<any, any>>, context: ContentRules) =>
	View.withNoTextContent(
		merge(new TesseraBuilder<any, never, "slot">(tagName("slot")), { name }),
		content,
		context,
	)

/** One builder per tag, its prototype carrying the tag's setters and slots. */
const builderFor = (key: string, definition: TagSpec, context: ContentRules, forward?: View.Forward) => {
	const policy = { ...context, content: definition.content }
	class Tag extends TesseraBuilder<any, never, string> {
		override get [rules]() {
			return policy
		}
	}
	const { props, slots, methods } = definition
	const builder = new Tag(tagName(key))
	const names = new Set<string>()
	for (const name of [...Object.keys(props), ...slots, ...Object.keys(methods ?? {})]) {
		if (name in builder || name === ANNOTATIONS_PROP || names.has(name))
			throw new Error(`Reserved or duplicate builder method: ${key}.${name}`)
		names.add(name)
	}
	for (const [name, spec] of Object.entries(props)) {
		Object.defineProperty(Tag.prototype, name, {
			value: function (this: TesseraBuilder<any, never, string>, value?: unknown) {
				return merge(this, {
					[name]: stored(spec, spec.kind === "flag" && value === undefined ? true : value),
				})
			},
		})
	}
	for (const name of slots) {
		Object.defineProperty(Tag.prototype, name, {
			value: function (
				this: TesseraBuilder<any, never, string>,
				...content: ReadonlyArray<View.Input<any, any>>
			) {
				return View.withContent(this, [slot(name, content, context)])
			},
		})
	}
	for (const [name, method] of Object.entries(methods ?? {})) {
		Object.defineProperty(Tag.prototype, name, { value: method.apply })
	}
	const root = forward ? builder.forward(forward) : builder
	if (definition.content === "none") return root
	const shorthand = View.shorthand(root as never)
	// A callable root's own Function fields would shadow these common prop and slot names.
	for (const field of ["name", "length"]) if (names.has(field)) Reflect.deleteProperty(shorthand, field)
	return shorthand
}

// ---------------------------------------------------------------------------
// extensions
// ---------------------------------------------------------------------------

/** A platform extension: declared once, drawn where registered, a fallback elsewhere. */
export type ExtensionContent = "none" | "elements"
export interface Extension<
	out Name extends string = string,
	in out P = unknown,
	out Ev extends Readonly<Record<string, Schema.Top>> = Readonly<Record<string, Schema.Top>>,
	out C extends ExtensionContent = ExtensionContent,
> {
	readonly _tag: "TesseraExtension"
	readonly name: Name
	readonly props: Schema.Codec<P, any>
	readonly events: Ev
	readonly content: C
	readonly platforms: ReadonlyArray<Platform>
}
export type AnyExtension = Extension<string, any, Readonly<Record<string, Schema.Top>>, ExtensionContent>
export type PropsOf<D> = D extends Extension<any, infer P, any, any> ? P : never
export type ExtensionEvents<D> =
	D extends Extension<any, any, infer Ev, any> ? { readonly [K in keyof Ev]: Ev[K]["Type"] } : never
export type ExtensionContentOf<D> = D extends Extension<any, any, any, infer C> ? C : "none"

export const extension = <
	const Name extends string,
	P,
	const Ev extends Readonly<Record<string, Schema.Top>> = {},
	const C extends ExtensionContent = "none",
>(options: {
	readonly name: Name
	readonly props: Schema.Codec<P, any>
	readonly events?: Ev
	readonly content?: C
	readonly platforms: ReadonlyArray<Platform>
}): Extension<Name, P, Ev, C> => ({
	_tag: "TesseraExtension",
	name: options.name,
	props: options.props,
	events: options.events ?? ({} as Ev),
	content: (options.content ?? "none") as C,
	platforms: options.platforms,
})

/** `h.extension(def, props)`: an `ts:ext` placeholder with the extension's events, optional element children (when `content: "elements"`), and a fallback slot. */
export class ExtensionBuilder<
	out Msg,
	out R,
	in out Ev,
	out C extends ExtensionContent = "none",
> extends View.ElementBuilder<Msg, R, Ev, unknown, "ts:ext"> {
	/** Phantom: keeps `fallback` and `children` through `View.WithRequirements`. */
	declare readonly "~With"?: ExtensionBuilder<Msg, R | this["~Add"], Ev, C>
	constructor(
		tag: "ts:ext",
		readonly context: ContentRules = { name },
	) {
		super(tag)
	}
	protected get allowsChildren(): boolean {
		return false
	}
	override attr(_name: never, _value: never): this {
		throw banned("attributes")
	}
	override attrs(_attributes: never): this {
		throw banned("attributes")
	}
	override prop(_name: never, _value: never): this {
		throw banned("props")
	}
	/** Compose one or more `Style` values onto this extension element. */
	style(...inputs: readonly StyleInput[]): this {
		const prev = isStyle(this.elementProps[STYLE_PROP]) ? (this.elementProps[STYLE_PROP] as Style) : undefined
		const next = composeStyles(prev, ...inputs)
		return merge(this, { [STYLE_PROP]: next.entries.length > 0 || next.dynamic ? next : undefined })
	}
	/** Scope a `Theme` override to this extension subtree (`false | null | undefined` clears). */
	theme(theme: AnyTheme | false | null | undefined): this {
		return merge(this, { [THEME_PROP]: theme ? theme : undefined })
	}
	/** Mark this extension as a default (`true`) or named interaction group boundary. */
	group<const Name extends string>(name?: (Name extends "" ? never : Name) | boolean | null | undefined): this {
		if (typeof name === "string" && !name.trim()) throw new Error("Group name must not be empty")
		const val = arguments.length === 0 ? true : !name ? undefined : name
		return merge(this, { [GROUP_PROP]: val })
	}
	children<
		This extends ExtensionBuilder<Msg, R, Ev, C>,
		const Inputs extends ReadonlyArray<C extends "elements" ? NoTextInput<Msg, any> : never>,
	>(this: This, ...inputs: Inputs): View.WithRequirements<This, View.Requirements<Inputs[number]>> {
		if (!this.allowsChildren)
			throw new Error('ts:ext takes no children: declare content: "elements" or use .fallback(...)')
		return View.withNoTextContent(
			this,
			inputs as ReadonlyArray<View.Input<Msg, any>>,
			this.context,
		) as never
	}
	/** What a platform that does not implement it draws, as an `ts:slot` named `fallback`. */
	fallback<
		This extends ExtensionBuilder<Msg, R, Ev, C>,
		const Inputs extends ReadonlyArray<NoTextInput<Msg, any>>,
	>(this: This, ...content: Inputs): View.WithRequirements<This, View.Requirements<Inputs[number]>> {
		return View.withContent(this, [
			slot("fallback", content as ReadonlyArray<View.Input<any, any>>, this.context),
		]) as never
	}
}

class ContainerExtensionBuilder extends ExtensionBuilder<any, any, any, "elements"> {
	protected override get allowsChildren(): boolean {
		return true
	}
}

const extensionFor = (context: ContentRules) => (definition: AnyExtension, props: unknown) =>
	merge(
		definition.content === "elements"
			? new ContainerExtensionBuilder(tagName("ext"), context)
			: new ExtensionBuilder(tagName("ext"), context),
		{
			ext: definition.name,
			args: props,
		},
	)

// ---------------------------------------------------------------------------
// Reusable views composed from this vocabulary.
// ---------------------------------------------------------------------------

export interface Composite<T extends Definitions, out Name extends string, in out P, out Ev extends string> {
	readonly _tag: "TesseraComposite"
	readonly name: Name
	readonly props: Schema.Codec<P, any>
	readonly events: ReadonlyArray<Ev>
	readonly view: <Msg>(h: H<T, Msg>, props: P, on: { readonly [K in Ev]?: Msg }) => NoTextContent<Msg>
}
export type AnyComposite = Composite<any, string, any, string>

const compositeFor =
	<T extends Definitions>() =>
	<const Name extends string, P, const Ev extends string = never>(options: {
		readonly name: Name
		readonly props: Schema.Codec<P, any>
		readonly events?: ReadonlyArray<Ev>
		readonly view: <Msg>(h: H<T, Msg>, props: P, on: { readonly [K in Ev]?: Msg }) => NoTextContent<Msg>
	}): Composite<T, Name, P, Ev> => ({
		_tag: "TesseraComposite",
		name: options.name,
		props: options.props,
		events: options.events ?? [],
		view: options.view,
	})

function makeCustom(
	this: H<any, unknown>,
	definition: AnyComposite,
	props: unknown,
	on?: Readonly<Record<string, unknown>>,
) {
	return definition.view(this, props, on ?? {})
}

// ---------------------------------------------------------------------------
// commands
// ---------------------------------------------------------------------------

export const Rect = Schema.Struct({
	x: Schema.Finite,
	y: Schema.Finite,
	width: Schema.Finite,
	height: Schema.Finite,
})
export type Rect = typeof Rect.Type

/** A node from `Renderer.Refs`: a DOM node on the web, a `NativeNode` on iOS. Each host knows which. */
export interface HostNode {}

export const RowRequest = Schema.Struct({
	key: Schema.String,
	selectText: Schema.optionalKey(Schema.Boolean),
	center: Schema.optionalKey(Schema.Boolean),
})
export type RowRequest = typeof RowRequest.Type

/**
 * An edge, a keyed row, or a page. `selectText` also selects the row's text (iOS's "Select Text" from
 * a message's menu); a host without native selection only scrolls. `center` brings the row to the
 * middle (a jump to a message), else just into view. A page scrolls by most of the viewport (PageUp,
 * PageDown from a field); a host without one ignores it.
 */
export const ScrollTarget = Schema.Union([
	Schema.Struct({ to: Schema.Literals(["start", "end"]) }),
	RowRequest,
	Schema.Struct({ page: Schema.Literals(["up", "down"]) }),
])
export type ScrollTarget = typeof ScrollTarget.Type

export const FocusReceipt = Schema.Struct({
	focused: Schema.Boolean,
})
export type FocusReceipt = typeof FocusReceipt.Type

export const SelectionRange = Schema.Struct({
	start: Schema.Finite,
	end: Schema.Finite,
})
export type SelectionRange = typeof SelectionRange.Type

export const SelectionReceipt = Schema.Struct({
	focused: Schema.Literal(true),
	start: Schema.Int,
	end: Schema.Int,
})
export type SelectionReceipt = typeof SelectionReceipt.Type

export const validRange = (range: SelectionRange) =>
	Number.isSafeInteger(range.start) &&
	Number.isSafeInteger(range.end) &&
	range.start >= 0 &&
	range.end >= range.start

export const RowReceipt = Schema.Struct({
	key: Schema.String,
	placement: Schema.Literals(["exact", "nearest", "clamped"]),
	delta: Schema.Finite,
})
export type RowReceipt = typeof RowReceipt.Type

/** Default timeout for imperative host commands; override via `Effect.provideService(CommandTimeout, ...)`. */
export const CommandTimeout = Context.Reference<Duration.Duration>("@mapletechlabs/tessera/CommandTimeout", {
	defaultValue: () => Duration.millis(2500),
})

/**
 * Imperative element operations for Commands (`spec.commandNames`), by `Renderer.Refs` node.
 * Every operation returns an Effect with typed `HostCommandError` failures and verified receipts.
 */
export class ElementCommands extends Context.Service<
	ElementCommands,
	{
		readonly setFocus: (node: HostNode, focused: boolean) => Effect.Effect<FocusReceipt, HostCommandError>
		readonly select: (node: HostNode, range: SelectionRange) => Effect.Effect<SelectionReceipt, HostCommandError>
		readonly scrollTo: (node: HostNode, target: ScrollTarget) => Effect.Effect<void, HostCommandError>
		readonly revealRow: (node: HostNode, target: RowRequest) => Effect.Effect<RowReceipt, HostCommandError>
		readonly measure: (node: HostNode) => Effect.Effect<Rect, HostCommandError>
	}
>()("@mapletechlabs/tessera/ElementCommands") {}

// ---------------------------------------------------------------------------
// the vocabulary
// ---------------------------------------------------------------------------

export type PublicKey<T extends Definitions> = {
	[K in TagKey<T>]: T[K] extends { readonly internal: true } ? never : K
}[TagKey<T>]

type TagBuilder<Msg, K extends string, S extends TagSpec, StyleIn = StyleInput, ThemeIn = AnyTheme> =
	S["content"] extends "none"
		? TesseraElement<Msg, never, K, S, StyleIn, ThemeIn>
		: View.Shorthand<TesseraElement<Msg, never, K, S, StyleIn, ThemeIn>>

export type TesseraTags<T extends Definitions, Msg, StyleIn = StyleInput, ThemeIn = AnyTheme> = {
	readonly [K in PublicKey<T>]: TagBuilder<Msg, K, T[K], StyleIn, ThemeIn>
} & {
	readonly extension: <D extends AnyExtension>(
		definition: D,
		props: PropsOf<D>,
	) => ExtensionBuilder<Msg, never, ExtensionEvents<D>, ExtensionContentOf<D>>
	readonly custom: <P, Ev extends string>(
		definition: Composite<T, string, P, Ev>,
		props: NoInfer<P>,
		on?: { readonly [K in NoInfer<Ev>]?: Msg },
	) => NoTextContent<Msg>
	readonly el: never
}

export interface Requires<K extends string> extends View.Elements {
	readonly "~tessera/keys": K
	readonly Host: ElementCommands
}

export interface Elements<
	T extends Definitions,
	K extends PublicKey<T> = PublicKey<T>,
	StyleIn = StyleInput,
	ThemeIn = AnyTheme,
> extends Requires<K> {
	readonly Tags: Pick<TesseraTags<T, this["Msg"], StyleIn, ThemeIn>, K | "el" | "extension" | "custom">
}

export type H<T extends Definitions, Msg> = View.WithTags<Msg, unknown, Elements<T>>

// Effect UI owns helper state and methods. Its text helper can be replaced by a vocabulary.
const reserved = new Set([
	"el",
	"extension",
	"custom",
	"slot",
	"ext",
	"props",
	"isRunning",
	"id",
	"lazy",
	"elements",
	"runningFn",
	"at",
	"store",
])

/** Bind one set of definitions to Effect UI. No global tag or renderer registration. */
export function defineVocabulary<const T extends Definitions>(
	definitions: T,
	/** Expand a fluent element into shared primitives after all props, children and handlers are known. */
	render?: (key: TagKey<T>, node: View.Element<unknown, unknown>) => View.Element<unknown, unknown>,
) {
	const keys = Object.keys(definitions) as TagKey<T>[]
	const tag = Object.fromEntries(keys.map((key) => [key, tagName(key)])) as {
		readonly [K in TagKey<T>]: `ts:${K}`
	}
	const textParents = keys.filter((key) => definitions[key]!.content === "text").map(tagName)
	const context = { name, textParents }
	const makeExtension = extensionFor(context)
	const builders: Record<string, unknown> = {}
	for (const key of keys) {
		const definition = definitions[key]!
		if (definition.internal) continue
		if (!key || key in builders || reserved.has(key)) throw new Error(`Reserved element name: ${key}`)
		builders[key] = builderFor(
			key,
			definition,
			context,
			render && ((node) => render(key, View.build(node, []))),
		)
	}

	const select = <K extends PublicKey<T>>(keys: readonly K[]): View.Vocabulary<Elements<T, K>> => ({
		name,
		textParents,
		tags: Object.fromEntries([
			...keys.map((key) => [key, builders[key]]),
			["extension", makeExtension],
			["custom", makeCustom],
		]) as View.Vocabulary<Elements<T, K>>["tags"],
	})
	const vocabulary = select(Object.keys(builders) as PublicKey<T>[])
	return {
		definitions,
		tag,
		textParents,
		vocabulary,
		component: Component.withElements(vocabulary),
		composite: compositeFor<T>(),
		subset: <K extends PublicKey<T>>(keys: readonly K[]) => Component.withElements(select(keys)),
	}
}
