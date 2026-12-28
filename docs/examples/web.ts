import { Renderer } from "@effect/ui"
import { kit } from "@mapletechlabs/tessera/kit"
import { withWebHost } from "@mapletechlabs/tessera/web/host"
import { Effect, Fiber, Layer } from "effect"
import { Preferences } from "./Preferences.ts"

const app = withWebHost(Renderer.mount(Preferences, {}, document.body), { designSystem: kit })

// Keep the scope open until the application is torn down.
const fiber = Effect.runFork(Layer.launch(app))
export const unmount = () => Effect.runPromise(Fiber.interrupt(fiber))
