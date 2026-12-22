import { Renderer } from "@effect/ui"
import { withWebHost } from "@mapletechlabs/tessera/web/host"
import { Effect, Layer } from "effect"
import { KitShowcaseScreen } from "../src/demo/ShowcaseScreen.ts"
import { kit } from "../src/index.ts"

Effect.runFork(Layer.launch(withWebHost(Renderer.mount(KitShowcaseScreen, {}, document.body), { designSystem: kit })))
