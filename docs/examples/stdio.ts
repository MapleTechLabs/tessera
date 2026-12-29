/** Runs the preferences screen for a host in another language: one JSON message a line, out and in. */
import { createInterface } from "node:readline"
import { Renderer } from "@effect/ui"
import { makeRemoteHost } from "@mapletechlabs/tessera/host"
import { Effect, Stream } from "effect"
import { Preferences } from "./Preferences.ts"

const main = Effect.gen(function* () {
	const host = yield* makeRemoteHost({ send: (batch) => process.stdout.write(`${batch}\n`) })
	yield* Renderer.mount(Preferences, {}, host.container).pipe(Effect.provide(host.services))
	yield* Stream.fromAsyncIterable(createInterface({ input: process.stdin }), String).pipe(Stream.runForEach(host.receive))
})

Effect.runPromise(Effect.scoped(main))
