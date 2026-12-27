/** Type-level checks, run by `bun run typecheck`: `compose<Msg>()` infers what its view requires. */
import { type View, UiSchema } from "@effect/ui"
import { compose, defineElement, extendPrimitives, type NoTextContent } from "@mapletechlabs/tessera"
import { kit } from "@mapletechlabs/tessera/kit"
import { Schema } from "effect"

const Msg = UiSchema.TaggedEnum({ Opened: { id: Schema.String } })
type Msg = typeof Msg.Type
const shell = extendPrimitives({
	bar: defineElement({ content: "elements", events: { open: Schema.Struct({ id: Schema.String }) } }),
})
interface Users {
	readonly _: unique symbol
}
declare const page: NoTextContent<Msg, Users>

type Equal<A, B> = (<T>() => T extends A ? 1 : 2) extends <T>() => T extends B ? 1 : 2 ? true : false
const isTrue = <_ extends true>() => {}

const core = compose<Msg>()((h) => h.box.children(page))
isTrue<Equal<View.Requirements<typeof core>, Users>>()
const strict = kit.compose<Msg>()((h) => h.box.children(page))
isTrue<Equal<View.Requirements<typeof strict>, Users>>()
const own = shell.compose<Msg>()((e) => e.bar.on("open", ({ id }) => Msg.Opened({ id })).children(page))
isTrue<Equal<View.Requirements<typeof own>, Users>>()

// @ts-expect-error a view that requires something is not one that requires nothing
const needless: NoTextContent<Msg> = own
void needless
