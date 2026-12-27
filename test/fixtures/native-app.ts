/** A small app as one would bundle it for `TesseraScript`. */
import "../../src/native/globals.ts"
import { Renderer, UiSchema } from "@effect/ui"
import { Effect, Layer, Schema, Stream } from "effect"
import { HttpClient, HttpClientRequest } from "effect/http"
import { screen } from "../../src/index.ts"
import { NativeHost } from "../../src/native/host.ts"
import { connectScript, layerNativeHttp, layerScriptHost, nativeObject, nativeSetting, runScript } from "../../src/native/script.ts"

const Message = UiSchema.TaggedEnum({ Pressed: {} })

const Greeting = screen({
	name: "Greeting",
	props: Schema.Struct({ greeting: Schema.String }),
	model: Schema.Struct({ count: Schema.Int }),
	message: Message,
}).make({
	init: () => ({ count: 0 }),
	update: { Pressed: ($) => $.evolve({ count: $.model.count + 1 }) },
	view: (h, { count }) =>
		h.box(h.text(h.props.greeting), h.pressable.on("press", Message.Pressed()).children(h.text(`Pressed ${count}`))),
})

const app = Effect.gen(function* () {
	const http = yield* HttpClient.HttpClient
	const user = nativeObject<{ readonly name: () => Promise<string> }>("user")
	const name = user === undefined ? "nobody" : yield* Effect.promise(user.name)
	const text = yield* http.get("/greeting?for=" + encodeURIComponent(name)).pipe(
		Effect.flatMap((response) => response.text),
		Effect.orElseSucceed(() => "offline"),
	)
	const native = yield* NativeHost
	yield* Renderer.mount(Greeting, { greeting: text }, native.container)
	// Something that computes for as long as the app runs.
	const work = () => void setTimeout(work, 0)
	if (nativeSetting("busy") === true) work()
	yield* connectScript({
		drew: (milliseconds, changes) => localStorage.setItem("drew", `${milliseconds} ${changes}`),
		leave: Effect.sync(() => localStorage.setItem("left", "yes")).pipe(Effect.delay("5 millis")),
		open: (href) =>
			Effect.gen(function* () {
				localStorage.setItem("last", new URL(href, "https://app.test").pathname)
				const request = HttpClientRequest.bodyJsonUnsafe(HttpClientRequest.post("/visits"), { href })
				yield* http.execute(request)
				yield* http.execute(HttpClientRequest.bodyStream(HttpClientRequest.post("/upload"), Stream.empty)).pipe(
					Effect.catch((error) => Effect.sync(() => localStorage.setItem("refused", error.message))),
				)
			}),
	})
	return yield* Effect.never
}).pipe(Effect.scoped, Effect.provide(Layer.merge(layerScriptHost(), layerNativeHttp({ origin: String(nativeSetting("origin")) }))))

runScript(app)
