import { Renderer } from "@effect/ui"
import { NativeHost, NativeTransport } from "@mapletechlabs/tessera/native/host"
import { Context, Effect, Layer } from "effect"
import { Preferences } from "./Preferences.ts"

// Run inside the application's scope. Closing it releases both the screen and transport.
export const mountNative = (sendToSwift: (json: string) => void) =>
	Effect.gen(function* () {
		const transport = NativeTransport.layer((batch) => Effect.sync(() => sendToSwift(JSON.stringify(batch))))
		const services = yield* Layer.build(NativeHost.layer.pipe(Layer.provide(transport)))
		const native = Context.get(services, NativeHost)
		yield* Renderer.mount(Preferences, {}, native.container).pipe(Effect.provide(services))
		return native.receive
	})
