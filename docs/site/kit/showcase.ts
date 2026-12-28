import { Renderer } from "@effect/ui"
import { withWebHost } from "@mapletechlabs/tessera/web/host"
import { Effect, Layer } from "effect"
import { KitShowcaseScreen } from "./ShowcaseScreen.ts"
import { kit } from "@mapletechlabs/tessera/kit"

Effect.runFork(Layer.launch(withWebHost(Renderer.mount(KitShowcaseScreen, {}, document.body), { designSystem: kit })))
