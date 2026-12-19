import { type Effect, Layer } from "effect"
import { primitives } from "./defaults.ts"
import { makeWebHost } from "@mapletechlabs/tessera/web/host"
import { makeRegistry } from "@mapletechlabs/tessera/web/primitives"

/** Keep the host alive for the lifetime of the mount, including browser event listeners. */
export const withLegacyWebHost = <A, E, R>(mounting: Effect.Effect<A, E, R>) =>
	Layer.effectDiscard(mounting).pipe(Layer.provide(makeWebHost(makeRegistry(primitives)).layer()))

export const withWebHost = <A, E, R>(mounting: Effect.Effect<A, E, R>) =>
	Layer.effectDiscard(mounting).pipe(Layer.provide(makeWebHost().layer()))
