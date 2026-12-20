/**
 * What each `ts:*` tag is in the DOM. Structure is built once at create time with one content parent for
 * the renderer's children; props later only change attributes, text and internal swaps.
 */
import type { Json } from "../../native/wire.ts"

/** A prop value or event payload: plain data, as the vocabulary's schemas define it. */
export type Plain = Json

export interface Events {
	readonly handlers: Readonly<Record<string, unknown>>
	readonly dispatch: (event: string, handler: any, payload: Plain) => boolean
}

/** One `ts:*` element: its outer node, the node its children go in, and how it applies a prop. */
export interface Primitive {
	readonly tag: string
	/** The renderer dispatches its own press payload instead of translating clicks. */
	readonly handlesPress?: boolean
	readonly outer: HTMLElement
	readonly content: HTMLElement
	readonly set: (name: string, value: Plain) => void
	events: Events | undefined
	/** The `select` command on a control that is not a native field (offsets in its text). */
	readonly select?: (start: number, end: number) => void
	/** Selection in source offsets, available only while this control has focus. */
	readonly readSelection?: () => { readonly start: number; readonly end: number } | undefined
	/** Called once when the host removes it for good: tear down what outlives the DOM. */
	readonly dispose?: () => void
}

export interface Context {
	readonly props?: Readonly<Record<string, unknown>>
	readonly document: Document
	readonly tag: string
	/** The primitive's outer node, `data-ts=<key>`. */
	readonly outer: (tagName: string) => HTMLElement
	/** A primitive whose outer node is its content parent. */
	readonly self: (node: HTMLElement, set: Primitive["set"]) => Primitive
}

export interface WebPrimitive {
	readonly key: string
	readonly create: (context: Context) => Primitive
	/** A placeholder its lane has not replaced yet: the runner reports it as not implemented. */
	readonly stub?: true
}

/** Dispatch a typed primitive event from a custom Web primitive back into `@effect/ui`. */
export const send = (primitive: Primitive, event: string, payload: Plain = {}): boolean => {
	const handler = primitive.events?.handlers[event]
	if (handler === undefined) return false
	return primitive.events!.dispatch(event, handler, payload)
}

export const definePrimitive = <K extends string>(
	key: K,
	create: (context: Context) => Primitive,
): WebPrimitive & { readonly key: K } => ({
	key,
	create,
})

export const part = (document: Document, tagName: string, name: string) => {
	const node = document.createElement(tagName)
	node.dataset.tsPart = name
	return node
}

/** A boolean option as `data-<name>`. */
export const flag = (node: HTMLElement, name: string, value: unknown) => {
	if (value === true) node.setAttribute(`data-${name}`, "")
	else node.removeAttribute(`data-${name}`)
}

/** A closed option as `data-<name>=<value>`. */
export const option = (node: HTMLElement, name: string, value: unknown) => {
	if (typeof value === "string") node.setAttribute(`data-${name}`, value)
	else node.removeAttribute(`data-${name}`)
}
