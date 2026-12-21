import { Renderer } from "@effect/ui"
import { NativeHost, NativeTransport, nativeCapabilitiesLayer } from "@mapletechlabs/tessera/native/host"
import { UiAppleElements, UiAppleLayer } from "@mapletechlabs/tessera/ui/style"
import { Context, Effect, Layer } from "effect"
import { Preferences } from "./Preferences.ts"

// Run inside the application's scope. Closing it releases both the screen and transport.
export const mountNative = (sendToSwift: (json: string) => void) =>
  Effect.gen(function* () {
    const host = NativeHost.layer.pipe(
      Layer.provide(nativeCapabilitiesLayer({ definitions: UiAppleElements.definitions })),
      Layer.provide(NativeTransport.make((batch) => Effect.sync(() => sendToSwift(JSON.stringify(batch))))),
    )
    const services = yield* Layer.build(Layer.merge(host, UiAppleLayer))
    const native = Context.get(services, NativeHost)
    yield* Renderer.mount(Preferences, {}, native.container).pipe(Effect.provide(services))
    return native.receive
  })
