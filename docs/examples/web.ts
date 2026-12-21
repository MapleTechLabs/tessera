import { Renderer } from "@effect/ui"
import { withWebHost } from "@mapletechlabs/tessera/web/host"
import { ui, UiPortableLayer } from "@mapletechlabs/tessera/ui/style"
import { Effect, Fiber, Layer } from "effect"
import { Preferences } from "./Preferences.ts"

const app = withWebHost(Renderer.mount(Preferences, {}, document.body), { designSystem: ui })
  .pipe(Layer.provide(UiPortableLayer))

// Keep the scope open until the application is torn down.
const fiber = Effect.runFork(Layer.launch(app))
export const unmount = () => Effect.runPromise(Fiber.interrupt(fiber))
