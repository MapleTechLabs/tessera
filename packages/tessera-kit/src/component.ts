/**
 * Strict token-closed component factory for `@mapletechlabs/tessera-kit`.
 *
 * Wraps `kit.compose(...)` with the exact same compile-time and runtime `DesignSystem<"tessera-kit">`
 * enforcement as `kit.component(...)` (`LayoutStyleInput<"tessera-kit">` layout-only overrides by default,
 * branded `BrandedTheme<"tessera-kit">` checks, zero raw primitive props), while supporting:
 * - Optional props argument when all props are optional (`Separator()`, `Spinner()`)
 * - Optional partial event handlers (`Input({ value }, { change: ... })` without dummy handlers)
 * - Composable `children` (element children or text/element children)
 * - A `native` view of the system's own controls, beside the one every host can draw
 */
import type * as View from "@effect/ui/View"
import type {
	ComponentEvents,
	NoTextContent,
	NoTextInput,
	StrictBuilders,
	StrictComponentStyleProps,
	StrictStyleSlot,
} from "@mapletechlabs/tessera"
import { composeStyles, isStyle, StyleContractError } from "@mapletechlabs/tessera/style"
import { composeControls, type ControlBuilders } from "@mapletechlabs/tessera/native/controls"
import { drawsNatively } from "@mapletechlabs/tessera/platform"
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

function assertKitStyleInput(input: unknown, slot: StrictStyleSlot): void {
	if (!input) return
	if (Array.isArray(input)) {
		for (const item of input) assertKitStyleInput(item, slot)
		return
	}
	if (slot === "none") {
		throw new StyleContractError({
			reason: `[${kit.name}] component forbids caller style overrides (styleSlot: "none")`,
		})
	}
	kit.assertStyle(input, "component.style")
	if (slot === "layout" && !kit.isLayoutStyle(input)) {
		throw new StyleContractError({
			reason: `[${kit.name}] component accepts layout-only overrides; pass kit.layout(...) instead of a paint/typography style`,
		})
	}
}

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
		if (values.style !== undefined) assertKitStyleInput(values.style, slot)
		if (values.theme) kit.assertTheme(values.theme, "component.theme")
		return kit.compose<any, any>((h) => {
			const { native } = options
			const own =
				native !== undefined && drawsNatively()
					? composeControls<any, unknown>((system) => native({ ...system, ...h }, values, handlers))
					: undefined
			let built = (own ?? options.view(h, values, handlers)) as any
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

	return Object.assign(render, {
		componentName: options.name,
		events: options.events,
		styleSlot: slot,
	})
}
