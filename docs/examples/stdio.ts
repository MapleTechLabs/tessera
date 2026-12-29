/** Runs the preferences screen for a host in another language: one JSON message a line, out and in. */
import { createInterface } from "node:readline"
import { Renderer } from "@effect/ui"
import { RemoteHost } from "@mapletechlabs/tessera/host"
import { Effect, Stream } from "effect"
import { Preferences } from "./Preferences.ts"

const main = Effect.gen(function* () {
	const host = yield* RemoteHost
	yield* Renderer.mount(Preferences, {}, host.container)
	yield* Stream.fromAsyncIterable(createInterface({ input: process.stdin }), String).pipe(Stream.runForEach(host.receive))
}).pipe(Effect.provide(RemoteHost.layer({ send: (batch) => process.stdout.write(`${batch}\n`) })))

Effect.runPromise(Effect.scoped(main))
