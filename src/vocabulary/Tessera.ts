/**
 * The `tessera` element vocabulary (`docs/hazel-ui.md`): one typed builder per tag in `spec.ts`, runtime
 * tags `ts:*`. Props are plain data from closed sets; slots compile to `ts:slot` children; `attr`,
 * `attrs`, `prop` and `h.el` are closed (types, a throw, and `hazel/no-raw-escape`).
 */
import * as Component from "@effect/ui/Component"
import * as View from "@effect/ui/View"
import { Context, type Effect, type Schema } from "effect"
import { ANNOTATIONS_PROP, type Annotation } from "./annotations.ts"
import type { MenuGroups } from "./content.ts"
import type { Platform } from "./options.ts"
import * as Spec from "./spec.ts"
import type { PropSpec, TagKey, Tags } from "./spec.ts"

export * from "./annotations.ts"
export type { TagKey, TagName } from "./spec.ts"

/** Runtime tag names by key: `tag.button` is `"ts:button"`. */
export const tag: { readonly [K in TagKey]: `ts:${K}` } = Object.fromEntries(
	Spec.tagKeys.map((key) => [key, Spec.tagName(key)]),
) as never

export const textParents: ReadonlyArray<string> = Spec.textTags

// ---------------------------------------------------------------------------
// types derived from the spec
// ---------------------------------------------------------------------------

type SchemaType<S> = S extends Schema.Top ? S["Type"] : never

/** The typed payload of each event a tag raises. */
export type EventsOf<K extends TagKey> = {
	readonly [E in keyof Tags[K]["events"]]: SchemaType<Tags[K]["events"][E]>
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
type NoTextContent<Msg, R = never> =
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

type ChildInput<Msg, K extends TagKey> = Tags[K]["content"] extends "text"
	? View.Input<Msg, any>
	: Tags[K]["content"] extends "elements"
		? // Any requirement here: `children` infers the inputs' own (`View.Requirements<C>`).
			NoTextInput<Msg, any>
		: never

/** A header action that opens a menu: its entries and the message for the chosen entry's id. */
export interface ActionMenu<Msg> {
	readonly _tag: "TesseraActionMenu"
	readonly entries: MenuGroups
	readonly select: (choice: { readonly id: string }) => Msg
}

/** `section.action(icon, actionMenu(entries, select), label)`: the "+" that opens a menu. */
export const actionMenu = <Msg>(
	entries: MenuGroups,
	select: (choice: { readonly id: string }) => Msg,
): ActionMenu<Msg> => ({ _tag: "TesseraActionMenu", entries, select })

const isActionMenu = (value: unknown): value is ActionMenu<unknown> =>
	typeof value === "object" && value !== null && "_tag" in value && value._tag === "TesseraActionMenu"

/**
 * Per-tag methods that are not a prop or a slot: a section's one header `action` (an `ts:action`
 * child), which raises a message on press or, given an `actionMenu`, opens a menu.
 */
type Extra<Msg, R, K extends TagKey> = K extends "section"
	? {
			readonly action: (
				content: NoTextContent<Msg>,
				message: Msg | ActionMenu<Msg>,
				label?: string,
			) => Hz<Msg, R, K>
		}
	: {}

type Chain<Msg, R, K extends TagKey> = Extra<Msg, R, K> & {
	readonly [P in keyof Tags[K]["props"]]: Setter<Tags[K]["props"][P], Hz<Msg, R, K>>
} & {
	// A slot's content adds its own requirements to the element's, as `children` does.
	readonly [S in Tags[K]["slots"][number]]: <const C extends ReadonlyArray<NoTextInput<Msg, any>>>(
		...content: C
	) => Hz<Msg, R | View.Requirements<C[number]>, K>
}

/** A `tessera` element of tag `K`: its chain methods are its props and slots from `spec.ts`. */
export type Hz<Msg, R, K extends TagKey> = HzBuilder<Msg, R, K> & Chain<Msg, R, K>

// ---------------------------------------------------------------------------
// builders
// ---------------------------------------------------------------------------

/**
 * The wire prop every keyed `ts:*` element carries (`row-key`): hosts name rows by it (`move`,
 * `scrollTo({key})`, `popover.anchorTo`); the web host writes it as `data-ts-key`.
 */
export const KEY_PROP = "key"

/** Universal styling scope prop (`data-ts-surface` on web, `@Environment(\.tesseraSurface)` on SwiftUI). */
export const SURFACE_PROP = "styleSurface"

/** Universal named semantic role prop (`data-ts-role` on web, role recipe overlay on native/GPU). */
export const ROLE_PROP = "styleRole"

/** Universal structural hover/focus-within group boundary (`data-ts-hover-group` on web). */
export const HOVER_GROUP_PROP = "hoverGroup"

export type StyleSurfaceRef = string | { readonly name: string }
export type StyleRoleRef =
	| string
	| { readonly control?: never; readonly target?: { readonly kind: "role"; readonly name: string } }

const banned = (what: string) =>
	new Error(`tessera elements take no raw ${what}: use the vocabulary's typed props (docs/hazel-ui.md)`)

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
 * tag from `spec.ts` (`builders` below), and typed by `Hz`.
 */
export class HzBuilder<Msg, R, K extends TagKey> extends View.ElementBuilder<
	Msg,
	R,
	EventsOf<K>,
	unknown,
	`ts:${K}`
> {
	/** Phantom: keeps the tag's chain methods through `View.WithRequirements`. */
	declare readonly "~With"?: Hz<Msg, R | this["~Add"], K>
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
		const tag = Spec.keyOf(this.tag)
		if (tag === undefined) throw banned("annotation target")
		const previous = this.elementProps[ANNOTATIONS_PROP]
		const annotations = {
			...(previous && typeof previous === "object" ? previous : {}),
			[key.key]: key.encodeFor(tag as K, value),
		}
		return merge(this, { [ANNOTATIONS_PROP]: annotations })
	}
	/** Scopes this subtree to a named Surface (cascading token remappings and recipe overrides). */
	styleSurface(surface: StyleSurfaceRef | undefined): this {
		const name = typeof surface === "string" ? surface : surface?.name
		return merge(this, { [SURFACE_PROP]: name })
	}
	/** Attach a control-bound style. Only its stable name crosses the wire. */
	styles(value: import("../style/design.ts").ControlStyle<K> | undefined): this {
		if (value && value.control !== Spec.keyOf(this.tag))
			throw Error("Style target mismatch for " + this.tag)
		return this.styleRole(value?.target.name)
	}
	/** Attaches a named semantic style Role recipe layered over this element's primitive recipe. */
	styleRole(role: StyleRoleRef | undefined): this {
		const name = typeof role === "string" ? role : role?.target?.name
		return merge(this, { [ROLE_PROP]: name })
	}
	/** Marks this element structurally as a hover/focus-within group boundary (`groupHover`). */
	hoverGroup(on = true): this {
		return merge(this, { [HOVER_GROUP_PROP]: on ? true : undefined })
	}
	children<This extends HzBuilder<Msg, R, K>, const C extends ReadonlyArray<ChildInput<Msg, K>>>(
		this: This,
		...inputs: C
	): View.WithRequirements<This, View.Requirements<C[number]>> {
		const key = Spec.keyOf(this.tag)
		const content = key === undefined ? "elements" : Spec.tags[key].content
		if (content === "none") throw new Error(`${this.tag} is a leaf: its content is props, not children`)
		const all = inputs as ReadonlyArray<View.Input<Msg, any>>
		return (
			content === "text" ? View.withContent(this, all) : View.withNoTextContent(this, all, vocabulary)
		) as never
	}
}

const slot = (name: string, content: ReadonlyArray<View.Input<any, any>>) =>
	View.withNoTextContent(
		merge(new HzBuilder<any, never, "slot">(Spec.tagName("slot")), { name }),
		content,
		{
			name: "tessera",
			textParents,
		},
	)

/** One builder per tag, its prototype carrying the tag's setters and slots. */
const builderFor = (key: TagKey): HzBuilder<any, never, TagKey> => {
	class Tag extends HzBuilder<any, never, TagKey> {}
	const props: Readonly<Record<string, PropSpec>> = Spec.tags[key].props
	for (const [name, spec] of Object.entries(props)) {
		Object.defineProperty(Tag.prototype, name, {
			value: function (this: HzBuilder<any, never, TagKey>, value?: unknown) {
				return merge(this, {
					[name]: stored(spec, spec.kind === "flag" && value === undefined ? true : value),
				})
			},
		})
	}
	for (const name of Spec.tags[key].slots) {
		Object.defineProperty(Tag.prototype, name, {
			value: function (
				this: HzBuilder<any, never, TagKey>,
				...content: ReadonlyArray<View.Input<any, any>>
			) {
				return View.withContent(this, [slot(name, content)])
			},
		})
	}
	if (key === "section") {
		Object.defineProperty(Tag.prototype, "action", {
			value: function (
				this: HzBuilder<any, never, TagKey>,
				content: View.Input<any, any>,
				message: unknown,
				label?: string,
			) {
				const base = new HzBuilder<any, never, "action">(Spec.tagName("action"))
				const action = isActionMenu(message)
					? merge(base, { label, entries: message.entries }).on("select", message.select as never)
					: merge(base, { label }).on("press", message as never)
				return View.withContent(this, [
					View.withNoTextContent(action, [content], { name, textParents }),
				])
			},
		})
	}
	return new Tag(Spec.tagName(key))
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
export class HzExtension<
	out Msg,
	out R,
	in out Ev,
	out C extends ExtensionContent = "none",
> extends View.ElementBuilder<Msg, R, Ev, unknown, "ts:ext"> {
	/** Phantom: keeps `fallback` and `children` through `View.WithRequirements`. */
	declare readonly "~With"?: HzExtension<Msg, R | this["~Add"], Ev, C>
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
	/** Scopes this extension subtree to a named Surface. */
	styleSurface(surface: StyleSurfaceRef | undefined): this {
		const name = typeof surface === "string" ? surface : surface?.name
		return merge(this, { [SURFACE_PROP]: name })
	}
	/** Attaches a named semantic style Role recipe layered over this extension's recipe. */
	styleRole(role: StyleRoleRef | undefined): this {
		const name = typeof role === "string" ? role : role?.target?.name
		return merge(this, { [ROLE_PROP]: name })
	}
	/** Marks this extension structurally as a hover/focus-within group boundary (`groupHover`). */
	hoverGroup(on = true): this {
		return merge(this, { [HOVER_GROUP_PROP]: on ? true : undefined })
	}
	children<
		This extends HzExtension<Msg, R, Ev, C>,
		const Inputs extends ReadonlyArray<C extends "elements" ? NoTextInput<Msg, any> : never>,
	>(this: This, ...inputs: Inputs): View.WithRequirements<This, View.Requirements<Inputs[number]>> {
		if (!this.allowsChildren)
			throw new Error('ts:ext takes no children: declare content: "elements" or use .fallback(...)')
		return View.withNoTextContent(
			this,
			inputs as ReadonlyArray<View.Input<Msg, any>>,
			vocabulary,
		) as never
	}
	/** What a platform that does not implement it draws, as an `ts:slot` named `fallback`. */
	fallback<
		This extends HzExtension<Msg, R, Ev, C>,
		const Inputs extends ReadonlyArray<NoTextInput<Msg, any>>,
	>(this: This, ...content: Inputs): View.WithRequirements<This, View.Requirements<Inputs[number]>> {
		return View.withContent(this, [
			slot("fallback", content as ReadonlyArray<View.Input<any, any>>),
		]) as never
	}
}

class HzContainerExtension extends HzExtension<any, any, any, "elements"> {
	protected override get allowsChildren(): boolean {
		return true
	}
}

const makeExtension = (definition: AnyExtension, props: unknown) =>
	merge(
		definition.content === "elements"
			? new HzContainerExtension(Spec.tagName("ext"))
			: new HzExtension(Spec.tagName("ext")),
		{
			ext: definition.name,
			args: props,
		},
	)

// ---------------------------------------------------------------------------
// governed composites (`h.custom`, `src/custom/`)
// ---------------------------------------------------------------------------

/**
 * A composite built only from `tessera` primitives (`docs/hazel-ui.md`, "Settled with the user"). Defined
 * in `packages/ui/src/custom/<Name>.ts`, capped by `hazel/custom-cap`; it never takes raw styling.
 */
export interface Composite<out Name extends string, in out P, out Ev extends string> {
	readonly _tag: "TesseraComposite"
	readonly name: Name
	readonly props: Schema.Codec<P, any>
	readonly events: ReadonlyArray<Ev>
	readonly view: <Msg>(h: H<Msg>, props: P, on: { readonly [K in Ev]?: Msg }) => NoTextContent<Msg>
}
export type AnyComposite = Composite<string, any, string>

export const composite = <const Name extends string, P, const Ev extends string = never>(options: {
	readonly name: Name
	readonly props: Schema.Codec<P, any>
	readonly events?: ReadonlyArray<Ev>
	readonly view: <Msg>(h: H<Msg>, props: P, on: { readonly [K in Ev]?: Msg }) => NoTextContent<Msg>
}): Composite<Name, P, Ev> => ({
	_tag: "TesseraComposite",
	name: options.name,
	props: options.props,
	events: options.events ?? [],
	view: options.view,
})

function makeCustom(
	this: H<unknown>,
	definition: AnyComposite,
	props: unknown,
	on?: Readonly<Record<string, unknown>>,
) {
	return definition.view(this, props, on ?? {})
}

// ---------------------------------------------------------------------------
// commands
// ---------------------------------------------------------------------------

export interface Rect {
	readonly x: number
	readonly y: number
	readonly width: number
	readonly height: number
}

/** A node from `Renderer.Refs`: a DOM node on the web, a `NativeNode` on iOS. Each host knows which. */
export interface HostNode {}

/** Where `scrollTo` goes: an edge, or a keyed child. */
/**
 * An edge, a keyed row, or a page. `selectText` also selects the row's text (iOS's "Select Text" from
 * a message's menu); a host without native selection only scrolls. `center` brings the row to the
 * middle (a jump to a message), else just into view. A page scrolls by most of the viewport (PageUp,
 * PageDown from a field); a host without one ignores it.
 */
export type ScrollTarget =
	| { readonly to: "start" | "end" }
	| { readonly key: string; readonly selectText?: boolean; readonly center?: boolean }
	| { readonly page: "up" | "down" }

/**
 * Imperative element operations for Commands (`spec.commandNames`), by `Renderer.Refs` node. The
 * native host sends each as a `command` op and resolves it with Swift's `reply`.
 */
export type Outcome<A> =
	| { readonly kind: "applied"; readonly observed: A }
	| { readonly kind: "refused"; readonly reason: string }
	| { readonly kind: "timedOut" | "cancelled" }
export type FocusReceipt = { readonly focused: boolean }
export type SelectionRange = { readonly start: number; readonly end: number }
export type SelectionReceipt = SelectionRange & { readonly focused: true }
export const validRange = (range: SelectionRange) =>
	Number.isSafeInteger(range.start) &&
	Number.isSafeInteger(range.end) &&
	range.start >= 0 &&
	range.end >= range.start
export type RowReceipt = {
	readonly key: string
	readonly placement: "exact" | "nearest" | "clamped"
	readonly delta: number
}
export type RowRequest = Extract<ScrollTarget, { key: string }>
export class Host extends Context.Service<
	Host,
	{
		readonly focus: (node: HostNode) => Effect.Effect<void>
		readonly blur: (node: HostNode) => Effect.Effect<void>
		/** Commit-time request followed by a responder readback. A missing method means an older host. */
		readonly focusChecked?: (node: HostNode, focused: boolean) => Effect.Effect<Outcome<FocusReceipt>>
		readonly selectChecked?: (
			node: HostNode,
			range: SelectionRange,
		) => Effect.Effect<Outcome<SelectionReceipt>>
		readonly scrollToChecked?: (node: HostNode, target: RowRequest) => Effect.Effect<Outcome<RowReceipt>>
		readonly scrollTo: (node: HostNode, target: ScrollTarget) => Effect.Effect<void>
		readonly measure: (node: HostNode) => Effect.Effect<Rect>
		readonly select: (
			node: HostNode,
			range: { readonly start: number; readonly end: number },
		) => Effect.Effect<void>
	}
>()("@mapletechlabs/tessera/Host") {}

// ---------------------------------------------------------------------------
// the vocabulary
// ---------------------------------------------------------------------------

/** Tags a screen names: all but the internal ones (`slot`, `ext`, `action`). */
export type PublicKey = Exclude<TagKey, "slot" | "ext" | "action">

type TagBuilder<Msg, K extends TagKey> = Tags[K]["content"] extends "none"
	? Hz<Msg, never, K>
	: View.Shorthand<Hz<Msg, never, K>>

export type TesseraTags<Msg> = { readonly [K in PublicKey]: TagBuilder<Msg, K> } & {
	readonly extension: <D extends AnyExtension>(
		definition: D,
		props: PropsOf<D>,
	) => HzExtension<Msg, never, ExtensionEvents<D>, ExtensionContentOf<D>>
	readonly custom: <P, Ev extends string>(
		definition: Composite<string, P, Ev>,
		props: NoInfer<P>,
		on?: { readonly [K in NoInfer<Ev>]?: Msg },
	) => NoTextContent<Msg>
	/** Closed: a shared screen names only `tessera` tags (`hazel/no-raw-escape` covers runtime). */
	readonly el: never
}

/** The builders a component may use. A host accepts any subset of its renderers. */
export interface Requires<K extends PublicKey> extends View.Elements {
	readonly "~tessera/keys": K
	readonly Host: Host
}

export interface Elements extends Requires<PublicKey> {
	readonly Tags: TesseraTags<this["Msg"]>
}

/** `h` for reusable `tessera` view functions. */
export type H<Msg> = View.WithTags<Msg, unknown, Elements>

export const Elements: Elements | undefined = undefined
export const name = "tessera"

const tags: Record<string, unknown> = {}
for (const key of Spec.tagKeys) {
	if (key === "slot" || key === "ext" || key === "action") continue
	const builder = builderFor(key)
	tags[key] = Spec.tags[key].content === "none" ? builder : View.shorthand(builder as never)
}
// Installed on the helper's prototype like the builders: `h.extension(def, props)`, `h.custom(def, props)`.
tags.extension = makeExtension
tags.custom = makeCustom

export const vocabulary: View.Vocabulary<Elements> = {
	name,
	tags: tags as never,
	textParents,
}

/** `Component.define` with the `tessera` vocabulary. */
export const component: Component.Define<Elements> = Component.withElements(vocabulary)

/** A product can expose just the builders its host supports. Internal slots remain host-owned. */
export interface Subset<K extends PublicKey> extends Requires<K> {
	// Extensions and composites stay: a product's own pieces, whatever tags it draws.
	readonly Tags: Pick<TesseraTags<this["Msg"]>, K | "el" | "extension" | "custom">
}

export const subset = <K extends PublicKey>(keys: readonly K[]): Component.Define<Subset<K>> =>
	Component.withElements<Subset<K>>({
		name,
		textParents,
		// Object.fromEntries loses the relationship between each key and its builder.
		tags: Object.fromEntries([
			...keys.map((key) => [key, tags[key]]),
			["extension", makeExtension],
			["custom", makeCustom],
		]) as View.Vocabulary<Subset<K>>["tags"],
	})

/** The design system without Hazel's product tags (`Spec.hazelKeys`): what a product outside chat uses. */
export type CoreKey = Exclude<PublicKey, Spec.HazelKey>

const isCoreKey = (key: Spec.TagKey): key is CoreKey =>
	key !== "slot" &&
	key !== "ext" &&
	key !== "action" &&
	!(Spec.hazelKeys as ReadonlyArray<string>).includes(key)

/** Every core tag, in the vocabulary's order. */
export const coreKeys: ReadonlyArray<CoreKey> = Spec.tagKeys.filter(isCoreKey)

/** `Component.define` with the core vocabulary: every tag but Hazel's product ones. */
export const core: Component.Define<Subset<CoreKey>> = subset(coreKeys)
