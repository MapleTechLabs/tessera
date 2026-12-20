/**
 * Idiomatic `@effect/ui` host-mappable components.
 *
 * Built directly on `@effect/ui`'s `Feature.Service` and Effect `Layer` DI:
 * - Declare a cross-platform component contract once (`props`, `events`, optional `slots`).
 * - Write screens against that contract using `MyControl.render(h, { key, props, onEmit, slots })`.
 * - Swap implementations per host purely via Effect `Layer`:
 *   - Portable 5-primitive styled views (`screen(...)`)
 *   - Native SwiftUI views (`extendPrimitives({ ... }).component(...)` + `host.register(...)` in Swift)
 *   - Custom Web / DOM views (`extendWebPrimitives(...)` or `Html.component(...)`)
 * - Share state machines across hosts using `@effect/ui`'s `Component.define(...).logic(...)`!
 */
import type * as Component from "@effect/ui/Component"
import * as Feature from "@effect/ui/Feature"
import type * as View from "@effect/ui/View"
import type * as Context from "effect/Context"
import * as Layer from "effect/Layer"
import type * as AsyncResult from "effect/reactivity/AsyncResult"
import * as Schema from "effect/Schema"
import type { NoTextInput } from "./vocabulary/Tessera.ts"

export type SlotRecord<Sl extends string, Msg> = [Sl] extends [never]
	? { readonly slots?: undefined }
	: { readonly slots?: { readonly [K in Sl]?: NoTextInput<Msg, any> } | undefined }

export type SlotRequirements<S> = S extends Readonly<Record<string, unknown>>
	? View.Requirements<S[keyof S]>
	: never

type EventOptions<Events, Msg> = [Events] extends [never]
	? { readonly onEmit?: never }
	: {
			readonly onEmit?:
				| ((events: Events) => Msg | undefined)
				| View.Child.EmitHandlers<Events, Msg>
				| undefined
	  }

type PropsOptions<Props> = {} extends Props
	? { readonly props?: Props | undefined }
	: { readonly props: Props }

export type HostComponentRenderOptions<Props, Events, Sl extends string, Msg, SC, RF> = {
	readonly key?: string | undefined
	readonly onFailure?: ((failure: AsyncResult.Failure<never, unknown>) => Msg | undefined) | undefined
	readonly fallback?:
		| ((
				result: AsyncResult.Initial<never, unknown> | AsyncResult.Failure<never, unknown>,
		  ) => View.Content<NoInfer<Msg>, RF>)
		| undefined
} & PropsOptions<Props> &
	EventOptions<Events, NoInfer<Msg>> &
	([Sl] extends [never]
		? { readonly slots?: undefined }
		: { readonly slots?: (SC & { readonly [K in Sl]?: NoTextInput<NoInfer<Msg>, any> }) | undefined })

/** A host-mappable `@effect/ui` component service supporting props, events, and optional typed slots. */
export interface HostComponentService<
	in out Self,
	in out Props,
	in out Events,
	in out Sl extends string = never,
> extends Context.Key<Self, Feature.Implementation<Props, Events>> {
	readonly [Feature.TypeId]: {
		readonly name: string
	}
	readonly props: Schema.Codec<Props, any>
	readonly events: Schema.Codec<Events, any>
	readonly slots: readonly Sl[]
	/**
	 * Render this host-mapped component inside any `@effect/ui` view.
	 * Supports optional typed `NoTextInput` slots, forbids dead `onEmit` when `events` is `never`,
	 * and makes `fallback` optional (defaulting to `null` when provided synchronously via `Layer`).
	 */
	render<
		Msg,
		const SC extends Readonly<Record<string, unknown>> = never,
		RF = never,
	>(
		h: View.HelperBase<Msg, unknown>,
		...args: {} extends Props
			? [options?: HostComponentRenderOptions<Props, Events, Sl, Msg, SC, RF>]
			: [options: HostComponentRenderOptions<Props, Events, Sl, Msg, SC, RF>]
	): View.Child<Msg, Self | SlotRequirements<SC> | NoInfer<RF>>
	/**
	 * Provide a host-specific implementation of this component as an Effect `Layer`.
	 * Works with `screen(...)`, `extendPrimitives(...).component(...)`, `Component.define(...)`,
	 * or host-finished `Component.logic(...)`.
	 */
	toLayer<R>(component: Component.Mountable<Props, Events, R, Sl>): Layer.Layer<Self, never, R>
}

export type Any = HostComponentService<any, any, any, any>

const emptyFallback = () => null
const emptyProps = Schema.Struct({})

/**
 * Declare a host-mappable component contract in pure `@effect/ui` style.
 *
 * ```ts
 * class Toggle extends HostComponent.Service<Toggle>()("Toggle", {
 *   props: Schema.Struct({ label: Schema.String, checked: Schema.Boolean }),
 *   events: UiSchema.TaggedEnum({ Changed: { checked: Schema.Boolean } }),
 * }) {}
 * ```
 */
export const Service =
	<Self>() =>
	<
		const Name extends string,
		Props extends Schema.Codec<any, any> = typeof emptyProps,
		Events extends Schema.Codec<any, any> = typeof Schema.Never,
		const Sl extends string = never,
	>(
		name: Name,
		schemas?: {
			readonly props?: Props | undefined
			readonly events?: Events | undefined
			readonly slots?: readonly Sl[] | undefined
		},
	): Context.ServiceClass<Self, `feature/${Name}`, Feature.Implementation<Props["Type"], Events["Type"]>> &
		HostComponentService<Self, Props["Type"], Events["Type"], Sl> & {
			readonly props: Props
			readonly events: Events
			readonly slots: readonly Sl[]
		} => {
		const propsSchema = (schemas?.props ?? emptyProps) as Props
		const Base = Feature.Service<Self>()(name, {
			props: propsSchema,
			...(schemas?.events ? { events: schemas.events } : {}),
		})
		const slotList = Object.freeze([...(schemas?.slots ?? [])]) as readonly Sl[]

		class HostMappedService extends (Base as any) {
			static readonly slots = slotList
			static render(h: View.HelperBase<any, unknown>, options?: any) {
				const opts = options ?? {}
				return (Base as any).render.call(this, h, {
					...opts,
					fallback: opts.fallback ?? emptyFallback,
				})
			}
			static toLayer(component: any) {
				return (Base as any).toLayer.call(this, component)
			}
		}

		return HostMappedService as any
	}

/** Compose multiple `HostComponent.toLayer(...)` layers into one host kit Layer. */
export const layer = <const Layers extends readonly [Layer.Any, ...Layer.Any[]]>(
	...layers: Layers
): Layer.Layer<
	Layer.Success<Layers[number]>,
	Layer.Error<Layers[number]>,
	Layer.Services<Layers[number]>
> => (Layer.mergeAll as (...args: readonly Layer.Any[]) => Layer.Any)(...layers) as any

export const isService = Feature.isService
