import { WebHost, type WebHostOptions, withWebHost as coreWithWebHost } from "@mapletechlabs/tessera/web/host"
import { webPrimitivesLayer } from "@mapletechlabs/tessera/web/primitives"
import { type Effect, Layer } from "effect"
import { primitives } from "./defaults.ts"

/** Web host layer using the 5 shared Tessera primitives. */
export const webHostLayer = (options?: WebHostOptions) => WebHost.layer(options)

/** Web host layer using Tessera UI's legacy full primitive set. */
export const legacyWebHostLayer = (options?: WebHostOptions) =>
	WebHost.layer(options).pipe(Layer.provide(webPrimitivesLayer(primitives)))

/** Keep the legacy web host alive for the lifetime of the mount, including browser event listeners. */
export const withLegacyWebHost = <A, E, R>(mounting: Effect.Effect<A, E, R>, options?: WebHostOptions) =>
	Layer.effectDiscard(mounting).pipe(Layer.provide(legacyWebHostLayer(options)))

/** Keep the shared web host alive for the lifetime of the mount, composable with `Layer.provide`. */
export const withWebHost = coreWithWebHost
