/**
 * Reactive runtime services shared across web and native screens: `Viewport` (size class,
 * color scheme, reduced motion) backed by Effect `SubscriptionRef` and bridged to `@effect/ui`
 * `Subscription`.
 */
import { Subscription } from "@effect/ui"
import { Context, Effect, Layer, Schema, Stream, SubscriptionRef } from "effect"
import { sizeClasses } from "./style/values.ts"

export const ViewportStateSchema = Schema.Struct({
	sizeClass: Schema.Literals(sizeClasses),
	colorScheme: Schema.Literals(["light", "dark"]),
	reducedMotion: Schema.Boolean,
})
export type ViewportState = typeof ViewportStateSchema.Type

export const DEFAULT_VIEWPORT: ViewportState = {
	sizeClass: "regular",
	colorScheme: "light",
	reducedMotion: false,
}

export interface ViewportShape {
	readonly ref: SubscriptionRef.SubscriptionRef<ViewportState>
	readonly get: Effect.Effect<ViewportState>
	readonly changes: Stream.Stream<ViewportState>
	readonly set: (state: ViewportState) => Effect.Effect<void>
	readonly update: (f: (state: ViewportState) => ViewportState) => Effect.Effect<void>
}

export class Viewport extends Context.Service<Viewport, ViewportShape>()("@mapletechlabs/tessera/Viewport") {
	static layer = (initial: Partial<ViewportState> = {}): Layer.Layer<Viewport> =>
		Layer.effect(
			Viewport,
			Effect.gen(function* () {
				const ref = yield* SubscriptionRef.make<ViewportState>({ ...DEFAULT_VIEWPORT, ...initial })
				return {
					ref,
					get: SubscriptionRef.get(ref),
					changes: SubscriptionRef.changes(ref),
					set: (state) => SubscriptionRef.set(ref, state),
					update: (f) => SubscriptionRef.update(ref, f),
				}
			}),
		)

	/**
	 * Scoped browser layer syncing `sizeClass`, `colorScheme`, and `reducedMotion` from `matchMedia`.
	 * Automatically removes all media-query listeners when the Scope closes.
	 */
	static browserLayer = (options?: {
		readonly window?: Window | undefined
		readonly regularBreakpoint?: number | undefined
	}): Layer.Layer<Viewport> =>
		Layer.effect(
			Viewport,
			Effect.gen(function* () {
				const win = options?.window ?? (typeof globalThis.window !== "undefined" ? globalThis.window : undefined)
				const breakpoint = options?.regularBreakpoint ?? 768
				const read = (): ViewportState => ({
					sizeClass:
						win?.matchMedia?.(`(min-width: ${breakpoint}px)`).matches === false ? "compact" : "regular",
					colorScheme:
						win?.matchMedia?.("(prefers-color-scheme: dark)").matches === true ? "dark" : "light",
					reducedMotion:
						win?.matchMedia?.("(prefers-reduced-motion: reduce)").matches === true,
				})
				const ref = yield* SubscriptionRef.make<ViewportState>(read())
				if (win && typeof win.matchMedia === "function") {
					const queries = [
						win.matchMedia(`(min-width: ${breakpoint}px)`),
						win.matchMedia("(prefers-color-scheme: dark)"),
						win.matchMedia("(prefers-reduced-motion: reduce)"),
					]
					const onChange = () => {
						Effect.runSync(SubscriptionRef.set(ref, read()))
					}
					yield* Effect.acquireRelease(
						Effect.sync(() => {
							for (const query of queries) query.addEventListener?.("change", onChange)
						}),
						() =>
							Effect.sync(() => {
								for (const query of queries) query.removeEventListener?.("change", onChange)
							}),
					)
				}
				return {
					ref,
					get: SubscriptionRef.get(ref),
					changes: SubscriptionRef.changes(ref),
					set: (state) => SubscriptionRef.set(ref, state),
					update: (f) => SubscriptionRef.update(ref, f),
				}
			}),
		)

	/** `@effect/ui` Subscription helper emitting messages whenever `Viewport` state changes. */
	static subscription = <Msg>(
		key: string,
		map: (state: ViewportState) => Msg,
	): Subscription.Subscription<Msg, Viewport> =>
		Subscription.make(
			key,
			Stream.unwrap(Effect.map(Viewport, (viewport) => Stream.map(viewport.changes, map))),
		)
}
