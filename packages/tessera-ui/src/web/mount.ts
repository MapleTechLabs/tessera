import {
	WebHost,
	type WebHostLayerOutput,
	type WebHostOptions,
	withWebHost as coreWithWebHost,
} from "@mapletechlabs/tessera/web/host"
import { makeRegistryResult, WebPrimitives } from "@mapletechlabs/tessera/web/primitives"
import { Effect, Function as Fn, Layer, Result, type Scope } from "effect"
import { primitives } from "./defaults.ts"

const defaultLegacyRegistry = Result.getOrThrow(makeRegistryResult(primitives))
const defaultLegacyPrimitivesLayer: Layer.Layer<never> = Layer.succeed(WebPrimitives, defaultLegacyRegistry)

/** Web host layer using the 5 shared Tessera primitives. */
export const webHostLayer = (options?: WebHostOptions): Layer.Layer<WebHostLayerOutput> =>
	WebHost.layer(options)

/** Web host layer using Tessera UI's legacy full primitive set. */
export const legacyWebHostLayer = (options?: WebHostOptions): Layer.Layer<WebHostLayerOutput> =>
	WebHost.layer(options).pipe(Layer.provide(defaultLegacyPrimitivesLayer))

/** Keep the legacy web host alive for the lifetime of the mount, composable with `Layer.provide`. */
export const withLegacyWebHost: {
	(
		options?: WebHostOptions,
	): <A, E, R>(
		mounting: Effect.Effect<A, E, R>,
	) => Layer.Layer<never, E, Exclude<R, WebHostLayerOutput | Scope.Scope>>
	<A, E, R>(
		mounting: Effect.Effect<A, E, R>,
		options?: WebHostOptions,
	): Layer.Layer<never, E, Exclude<R, WebHostLayerOutput | Scope.Scope>>
} = Fn.dual(
	(args) => Effect.isEffect(args[0]),
	<A, E, R>(mounting: Effect.Effect<A, E, R>, options?: WebHostOptions) =>
		Layer.effectDiscard(mounting).pipe(Layer.provide(legacyWebHostLayer(options))),
)

/** Keep the shared web host alive for the lifetime of the mount, composable with `Layer.provide`. */
export const withWebHost = coreWithWebHost
