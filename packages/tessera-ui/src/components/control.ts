import type { View } from "@effect/ui"
import { compose, type Builders, type EventsOf, type NoTextInput } from "@mapletechlabs/tessera"
import type { Tags, TagKey } from "../vocabulary/spec.ts"

export type Child<M> = NoTextInput<M>
export type Props<K extends TagKey, M = never> = {
	readonly [P in keyof Tags[K]["props"]]?: Tags[K]["props"][P] extends { schema: { Type: infer T } }
		? T | undefined
		: never
} & {
	readonly [P in Tags[K]["slots"][number]]?: Child<M>
} & (Tags[K]["content"] extends "text"
		? { readonly children?: View.Input<M> }
		: Tags[K]["content"] extends "elements"
			? { readonly children?: Child<M> }
			: {})

export type Listeners<K extends TagKey, M> = {
	readonly [E in keyof EventsOf<Tags[K]>]?: ((payload: EventsOf<Tags[K]>[E]) => M) | undefined
}
type Result<H> = H[keyof H] extends infer F
	? F extends (...args: never[]) => infer M
		? Exclude<M, undefined>
		: never
	: never
type Messages<T> = T extends readonly (infer C)[]
	? Messages<C>
	: T extends View.ElementBuilder<infer M, never, any, any> | View.Child<infer M> | View.Element<infer M>
		? M
		: never
type ChildMessages<K extends TagKey, P> = Messages<P[Extract<keyof P, "children" | Tags[K]["slots"][number]>]>
export type Built<M> = View.ElementBuilder<M, never, any, any>

/** Use the catalog's schemas for both the fluent and the function API. Slots are view inputs,
 * not serialized props. Different handlers and children can contribute different messages. */
export function control<const K extends TagKey>(
	key: K,
	view: <M>(h: Builders<M>, props: Props<K, M>, on: Listeners<K, M>) => Built<M>,
) {
	function render<const P extends Props<K, unknown>, const H extends Listeners<K, unknown> = {}>(
		props: P & Record<Exclude<keyof P, keyof Props<K, unknown>>, never>,
		on?: H & Listeners<K, unknown> & Record<Exclude<keyof H, keyof Listeners<K, unknown>>, never>,
	): Built<ChildMessages<K, P> | Result<H>> {
		type Message = ChildMessages<K, P> | Result<H>
		return compose<Message, Built<Message>>((h) =>
			view<Message>(h, props as Props<K, Message>, (on ?? {}) as Listeners<K, Message>),
		)
	}
	return Object.assign(render, { key })
}

/** Movement uses each row's stable key. The screen owns the resulting order. */
export function rows<M>(h: Builders<M>, children: Child<M>, move: Listeners<"list", M>["move"]) {
	if (!move) return children
	const items = [children].flat().filter((row) => !!row)
	const keys = items.map((row) => (row && "elementKey" in row ? row.elementKey : undefined))
	return items.map((row, index) => {
		const id = keys[index]
		if (!id) return row
		const previous = keys[index - 1]
		const next = keys[index + 1]
		return h.box
			.key(id)
			.axis("horizontal")
			.children(
				h.box.grow().children(row),
				!!previous &&
					h.pressable
						.label("Move " + id + " up")
						.on("press", () => move({ id, before: previous }))
						.children(h.text("↑")),
				!!next &&
					h.pressable
						.label("Move " + id + " down")
						.on("press", () => move({ id, before: keys[index + 2] ?? null }))
						.children(h.text("↓")),
			)
	})
}
