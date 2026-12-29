/**
 * Strict token-closed component factory for `@mapletechlabs/tessera/kit`.
 *
 * Wraps `kit.compose(...)` with the exact same compile-time and runtime `DesignSystem<"tessera-kit">`
 * enforcement as `kit.component(...)` (`LayoutStyleInput<"tessera-kit">` layout-only overrides by default,
 * branded `BrandedTheme<"tessera-kit">` checks), while supporting:
 * - Optional props argument when all props are optional (`Separator()`, `Spinner()`)
 * - Optional partial event handlers (`Input({ value }, { change: ... })` without dummy handlers)
 * - Composable `children` (element children or text/element children)
 * - A `native` view of the system's own controls, beside the one every host can draw
 */
import type * as View from "effect/ui/View"
import type {
	ComponentEvents,
	NoTextContent,
	NoTextInput,
	StrictBuilders,
	StrictComponentStyleProps,
	StrictStyleSlot,
} from "../index.ts"
import { assertCallerProps, withCallerProps } from "../caller-props.ts"
import { composeControls, type ControlBuilders } from "../native/controls.ts"
import { drawsNatively } from "../platform.ts"
import { kit, type KitTokenSchema } from "./style/index.ts"

export type KitBuilders<Msg> = StrictBuilders<"tessera-kit", KitTokenSchema, Msg>
/** The kit's elements, and the system's own controls. */
export type KitNativeBuilders<Msg> = KitBuilders<Msg> & ControlBuilders<Msg>
export type KitNode<Msg, R = any> = NoTextInput<Msg, R>
export type KitTextOrNode<Msg, R = any> = View.Input<Msg, R>

export type KitPartialHandlers<E extends ComponentEvents, Msg> = {
	readonly [K in keyof E]?:
		| ([E[K]["Type"]] extends [void] ? () => Msg : (payload: E[K]["Type"]) => Msg)
		| undefined
}

type HandlerMsg<H> = H extends Readonly<Record<string, unknown>>
	? {
			[K in keyof H]-?: NonNullable<H[K]> extends (...args: never[]) => infer R ? Exclude<R, undefined> : never
		}[keyof H]
	: never

type ChildMessages<T> = T extends readonly (infer C)[]
	? ChildMessages<C>
	: T extends View.ElementBuilder<infer M, any, any, any> | View.Child<infer M, any> | View.Element<infer M, any>
		? M
		: never

type ExtractSlotMessages<P> = ChildMessages<
	P[Extract<keyof P, "children" | "trigger" | "footer" | "header" | "action" | "actions" | "leading" | "trailing" | "icon">]
>

type ExtractSlotRequirements<P> = View.Requirements<
	P[Extract<keyof P, "children" | "trigger" | "footer" | "header" | "action" | "actions" | "leading" | "trailing" | "icon">]
>

export type KitStyleProps<Slot extends StrictStyleSlot = "layout"> = StrictComponentStyleProps<
	"tessera-kit",
	KitTokenSchema,
	Slot
>

type HasRequiredKeys<T> = {} extends T ? false : true

export function kitComponent<
	P extends object = {},
	const E extends ComponentEvents = {},
	const Slot extends StrictStyleSlot = "layout",
>(options: {
	readonly name: string
	readonly events?: E
	readonly styleSlot?: Slot
	readonly view: <Msg>(
		h: KitBuilders<Msg>,
		props: P,
		on: KitPartialHandlers<E, Msg>,
	) => NoTextContent<Msg, any>
	/**
	 * Drawn in place of `view` in an app of `TesseraScript`. It takes the same props, so no page has to know.
	 * Where it gives `undefined`, such as for a size the system has not, `view` is drawn there too.
	 */
	readonly native?:
		| (<Msg>(
				h: KitNativeBuilders<Msg>,
				props: P,
				on: KitPartialHandlers<E, Msg>,
		  ) => NoTextContent<Msg, any> | undefined)
		| undefined
}) {
	const slot = (options.styleSlot ?? "layout") as Slot

	function render<
		const PropsArg extends P & KitStyleProps<Slot> = P & KitStyleProps<Slot>,
		const HandlersArg extends KitPartialHandlers<E, unknown> = {},
	>(
		...args: HasRequiredKeys<P> extends true
			? keyof E extends never
				? [props: PropsArg]
				: [
						props: PropsArg,
						on?: HandlersArg &
							KitPartialHandlers<E, unknown> &
							Record<Exclude<keyof HandlersArg, keyof E>, never>,
					]
			: keyof E extends never
				? [props?: PropsArg]
				: [
						props?: PropsArg,
						on?: HandlersArg &
							KitPartialHandlers<E, unknown> &
							Record<Exclude<keyof HandlersArg, keyof E>, never>,
					]
	): NoTextContent<
		ExtractSlotMessages<PropsArg> | HandlerMsg<HandlersArg>,
		ExtractSlotRequirements<PropsArg>
	> {
		const values = (args[0] ?? {}) as P & KitStyleProps<Slot>
		const handlers = (args[1] ?? {}) as KitPartialHandlers<E, any>
		assertCallerProps(kit, values, slot)
		return kit.compose<any, any>((h) => {
			const { native } = options
			const own =
				native !== undefined && drawsNatively()
					? composeControls<any, unknown>((system) => native({ ...system, ...h }, values, handlers))
					: undefined
			return withCallerProps(own ?? options.view(h, values, handlers), values)
		})
	}

	return Object.assign(render, {
		componentName: options.name,
		events: options.events,
		styleSlot: slot,
	})
}
