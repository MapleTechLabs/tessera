import {
	WebHost,
	type WebHostLayerOutput,
	type WebHostOptions,
	withWebHost as coreWithWebHost,
} from "@mapletechlabs/tessera/web/host"
import type { Layer } from "effect"

/** Web host layer using the 5 shared Tessera primitives. Override with `Layer.provide(webPrimitivesLayer(...))`. */
export const webHostLayer = (options?: WebHostOptions): Layer.Layer<WebHostLayerOutput> =>
	WebHost.layer(options)

/** Keep the web host alive for the lifetime of the mount, composable with `Layer.provide(webPrimitivesLayer(...))`. */
export const withWebHost = coreWithWebHost
