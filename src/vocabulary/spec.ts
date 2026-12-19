import type * as View from "@effect/ui/View"
import { Schema } from "effect"
import type { CommandName } from "../native/wire.ts"

/**
 * How a prop is set and sent. Every kind drops the key when it holds its default, so the wire carries
 * only what differs: `text` and `value` drop `undefined`, `count` drops 0, `flag` drops false, `option`
 * drops its default. `controlled` carries a revision the host never lets go back.
 */
export type PropSpec =
	| { readonly kind: "text"; readonly schema: Schema.Codec<string> }
	| { readonly kind: "count"; readonly schema: Schema.Codec<number> }
	| { readonly kind: "flag"; readonly schema: Schema.Codec<boolean> }
	| { readonly kind: "option"; readonly schema: Schema.Codec<string>; readonly default: string }
	| { readonly kind: "value"; readonly schema: Schema.Top }
	| { readonly kind: "controlled"; readonly schema: Schema.Top }

export const text = { kind: "text", schema: Schema.String } as const
export const count = { kind: "count", schema: Schema.Finite } as const
export const flag = { kind: "flag", schema: Schema.Boolean } as const
export const option = <const S extends Schema.Codec<string>, const D extends S["Type"]>(
	schema: S,
	value: D,
) => ({ kind: "option", schema, default: value }) as const
export const value = <const S extends Schema.Top>(schema: S) => ({ kind: "value", schema }) as const
export const controlled = <const S extends Schema.Top>(schema: S) => ({ kind: "controlled", schema }) as const

/** `elements`: element children only; `text`: text and inline elements (`textParents`); `none`: a leaf. */
export type ContentKind = "elements" | "text" | "none"

export interface TagSpec {
	readonly internal?: boolean
	readonly methods?: Readonly<Record<string, BuilderMethod<any>>>
	readonly content: ContentKind
	readonly props: Readonly<Record<string, PropSpec>>
	readonly slots: ReadonlyArray<string>
	readonly events: Readonly<Record<string, Schema.Top>>
	readonly commands: ReadonlyArray<CommandName>
}

export interface Defaults {
	readonly content: "none"
	readonly props: {}
	readonly slots: readonly []
	readonly events: {}
	readonly commands: readonly []
}

/** Declare a leaf by default. Prop setters, event handlers and slots retain their literal names. */
export function defineElement<const S extends Partial<TagSpec>>(spec: S): Omit<Defaults, keyof S> & S {
	return { content: "none", props: {}, slots: [], events: {}, commands: [], ...spec } as Omit<
		Defaults,
		keyof S
	> &
		S
}

export type Definitions = Readonly<Record<string, TagSpec>>
export type TagKey<T extends Definitions> = keyof T & string
export const tagName = <K extends string>(key: K): `ts:${K}` => `ts:${key}`

/** A chain method can accept the enclosing component's message type. */
export interface MethodArgs {
	readonly Msg: unknown
	readonly args: readonly unknown[]
}

type Builder = View.ElementBuilder<any, any, any, any>
export interface BuilderMethod<A extends MethodArgs> {
	readonly apply: (this: Builder, ...args: A["args"]) => Builder
	readonly "~args"?: A
}

export const method = <A extends MethodArgs>(apply: BuilderMethod<A>["apply"]): BuilderMethod<A> => ({
	apply,
})
