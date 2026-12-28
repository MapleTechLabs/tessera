/**
 * An app's script in `TesseraScript`: the layers that connect it to Swift, and its start.
 *
 * ```ts
 * import "@mapletechlabs/tessera/native/globals"
 * import { layerNativeHttp, layerScriptHost, connectScript, runScript } from "@mapletechlabs/tessera/native/script"
 * ```
 */
import { Effect, Layer } from "effect"
import { HttpClient, HttpClientError, HttpClientRequest, HttpClientResponse } from "effect/http"
import { bridge, missingGlobals } from "./bridge.ts"
import { type NativeCapabilitiesOptions, nativeCapabilitiesLayer } from "./capabilities.ts"
import { controls } from "./controls.ts"
import { NativeHost, NativeTransport } from "./host.ts"
import { navigation } from "./navigation.ts"
import { primitives } from "../primitives.ts"
import type { Json } from "./wire.ts"

export type { NativeBridge, ScriptHandlers } from "./bridge.ts"

const checkGlobals = () => {
	const missing = missingGlobals()
	if (missing.length > 0)
		throw new Error(
			`Import "@mapletechlabs/tessera/native/globals" before anything else in the script. Missing: ${missing.join(", ")}.`,
		)
}

/** A setting the app passed to `TesseraScript(settings:)`. */
export const nativeSetting = (name: string): Json | undefined => bridge().settings[name]

/**
 * What the app exposed under `name` with `TesseraScript.expose`, or undefined where it exposed nothing.
 *
 * An `.action` is a function without a result, a `.function` returns a promise, and `.events` take a callback
 * and return a function that stops them.
 */
export const nativeObject = <A extends object>(name: string): A | undefined =>
	// SAFETY: Swift and the app's own types have to agree, as with any bridge.
	bridge().app[name] as A | undefined

/** Opens an address in the browser, or in the app it belongs to. */
export const openUrl = (href: string): Effect.Effect<void> => Effect.sync(() => bridge().openUrl(href))

export interface ScriptHostOptions extends NativeCapabilitiesOptions {
	/** Told as changes are sent to the screen. `connectScript` has `drew`, for when they are on it. */
	readonly onDraw?: () => void
}

/** What Tessera's Swift package draws by itself, so no app has to list it. */
const drawn = { ...primitives, ...navigation, ...controls }

/** Nobody waits longer than this to see that something happens, in milliseconds. */
const PATIENCE = 100

/**
 * Sends changes once all that follows from them is computed. A page whose answer is on the phone is drawn once, and
 * not first as it waits for it.
 */
const whenComputed = (send: () => void): void => {
	let isSent = false
	const once = () => {
		if (isSent) return
		isSent = true
		clearTimeout(timer)
		send()
	}
	const timer = setTimeout(once, PATIENCE)
	bridge().whenIdle(once)
}

/** `NativeHost.layer` that draws on the screen. */
export const layerScriptHost = ({ onDraw, definitions, ...options }: ScriptHostOptions = {}) => {
	checkGlobals()
	return NativeHost.layer.pipe(
		Layer.provide(
			NativeTransport.make(
				(batch) => {
					onDraw?.()
					bridge().post(JSON.stringify(batch))
				},
				{ later: whenComputed },
			),
		),
		Layer.provide(nativeCapabilitiesLayer({ ...options, definitions: { ...drawn, ...definitions } })),
	)
}

type Body = { readonly ok: true; readonly bytes: Uint8Array | null } | { readonly ok: false }

const bodyOf = ({ body }: HttpClientRequest.HttpClientRequest): Body => {
	switch (body._tag) {
		case "Empty":
			return { ok: true, bytes: null }
		case "Uint8Array":
			return { ok: true, bytes: body.body }
		case "Raw": {
			const raw: unknown = body.body
			if (raw instanceof Uint8Array) return { ok: true, bytes: raw }
			if (raw instanceof ArrayBuffer) return { ok: true, bytes: new Uint8Array(raw) }
			if (typeof raw === "string" || raw instanceof URLSearchParams)
				return { ok: true, bytes: bridge().encodeUtf8(String(raw)) }
			return { ok: false }
		}
		default:
			return { ok: false }
	}
}

const send = HttpClient.make((request, url) =>
	Effect.callback<HttpClientResponse.HttpClientResponse, HttpClientError.HttpClientError>((resume) => {
		const native = bridge()
		const fail = (reason: HttpClientError.HttpClientError["reason"]) =>
			resume(Effect.fail(new HttpClientError.HttpClientError({ reason })))
		const body = bodyOf(request)
		if (!body.ok) {
			fail(
				new HttpClientError.EncodeError({
					request,
					description: `A native request cannot send a ${request.body._tag} body. Send JSON, text or bytes.`,
				}),
			)
			return
		}
		const id = native.request(
			request.method,
			url.toString(),
			request.headers,
			body.bytes,
			(status, headers, bytes) => {
				const response = {
					status,
					url: url.toString(),
					headers: new Map(Object.entries(headers)),
					body: null,
					arrayBuffer: () => Promise.resolve(bytes),
					text: () => Promise.resolve(native.decodeUtf8(bytes)),
				}
				// SAFETY: these are the members `fromWeb` reads of a body that is not streamed.
				resume(Effect.succeed(HttpClientResponse.fromWeb(request, response as unknown as Response)))
			},
			(message) => fail(new HttpClientError.TransportError({ request, description: message })),
		)
		return Effect.sync(() => native.cancel(id))
	}),
)

/**
 * Requests through `URLSession`. A script has no origin of its own: `origin` goes in front of each address that
 * starts with a slash, as the page's own does in a browser. Bodies are sent and read whole, not streamed.
 */
export const layerNativeHttp = (options: { readonly origin?: string } = {}): Layer.Layer<HttpClient.HttpClient> =>
	Layer.succeed(
		HttpClient.HttpClient,
		HttpClient.mapRequest(send, (request) =>
			options.origin !== undefined && request.url.startsWith("/")
				? HttpClientRequest.prependUrl(request, options.origin)
				: request,
		),
	)

/**
 * Lets Swift in: its events go to the host, and links to `open`, such as `router.navigate`. Links that came
 * before are handed over at once, so connect once the screen is there to follow them.
 */
export const connectScript = Effect.fn("tessera.native.connect")(function* <E, R, E2 = never, R2 = never>(options: {
	readonly open: (href: string) => Effect.Effect<unknown, E, R>
	/** Told how long the main thread was busy with the changes sent before, for measuring. */
	readonly drew?: (milliseconds: number, changes: number) => void
	/** Runs when the app goes to the background. The system gives it a few seconds. */
	readonly leave?: Effect.Effect<unknown, E2, R2>
}) {
	const host = yield* NativeHost
	const run = Effect.runForkWith(yield* Effect.context<R | R2>())
	const { drew, leave } = options
	yield* Effect.sync(() =>
		bridge().connect({
			receive: (message) => void run(host.receive(message).pipe(reported("A message from Swift was refused"))),
			receiveMany: (messages) =>
				void run(host.receiveMany(messages).pipe(reported("Messages from Swift were refused"))),
			open: (href) => void run(options.open(href).pipe(reported(`Could not open ${href}`))),
			...(drew === undefined ? undefined : { drew }),
			...(leave === undefined
				? undefined
				: {
						leave: (done) =>
							void run(leave.pipe(reported("The script did not finish as the app was left"), Effect.ensuring(Effect.sync(done)))),
					}),
		}),
	)
})

const reported =
	(what: string) =>
	<A, E, R>(effect: Effect.Effect<A, E, R>) =>
		Effect.tapCause(effect, (cause) => Effect.logError(what, cause))

/** Runs the whole app. If it ends in a failure, that is logged. */
export const runScript = <A, E>(app: Effect.Effect<A, E>): void =>
	void Effect.runFork(app.pipe(reported("The script failed")))
