/** The same host for a platform in another language or process: it gets elements as JSON, ready to draw. */
import type { Renderer } from "@effect/ui"
import { Context, Effect, Layer, Result, Schema, type Scope } from "effect"
import { type Json, parseJson, WireError } from "../native/wire.ts"
import type * as Tessera from "../vocabulary/Tessera.ts"
import { type Asked, type HostElement, type HostShape, receiptOf, type ScreenOptions, watchElements } from "./elements.ts"
import type { HostStyle } from "./style.ts"

/** `RemoteHost` sends this in `v`. It changes when the messages do. */
export const REMOTE_VERSION = 1 as const

/** All there is to know about an element. It comes again as a whole when any of it changes. */
export interface RemoteElement {
	readonly id: number
	readonly kind: string
	readonly props: Readonly<Record<string, Json>>
	/** All the words of an element that has any of its own, which is a `text`. */
	readonly text?: string
	/** Its words and the ids of its elements in order, for a `text` with others inside, such as one bold word. */
	readonly content?: ReadonlyArray<string | number>
	readonly style: HostStyle
	readonly events: ReadonlyArray<string>
	/** The ids of what is in it, in order. */
	readonly children: ReadonlyArray<number>
}

/** What changed. Keep the elements by their id, put these in, take the `removed` ones out, and draw element 0. */
export interface RemoteBatch {
	readonly v: typeof REMOTE_VERSION
	readonly seq: number
	/** Everything is in this one: forget what was before. */
	readonly reset?: true
	readonly elements: ReadonlyArray<RemoteElement>
	readonly removed: ReadonlyArray<number>
	/** What the screen asks for. Do it after drawing, and answer each with a `reply`. */
	readonly commands?: ReadonlyArray<Asked>
}

const Finite = Schema.Finite
const Payload = Schema.Any as unknown as Schema.Codec<Json>

export const RemoteMessage = Schema.Union([
	/** Someone did something with an element. `seq` is that of the last batch that was drawn. */
	Schema.Tuple([Schema.Literal("fire"), Finite, Schema.String, Payload, Finite]),
	/** Someone points at an element, presses it or has the focus on it, or no longer does. */
	Schema.Tuple([
		Schema.Literal("state"), Finite, Schema.Literals(["hover", "press", "focus", "focusVisible"]), Schema.Boolean,
	]),
	Schema.Tuple([
		Schema.Literal("viewport"),
		Schema.Struct({
			sizeClass: Schema.optionalKey(Schema.Literals(["compact", "regular"])),
			colorScheme: Schema.optionalKey(Schema.Literals(["light", "dark"])),
			reducedMotion: Schema.optionalKey(Schema.Boolean),
		}),
	]),
	/** A command was done, or why not: `"unsupported"` where the host cannot do it. */
	Schema.Tuple([Schema.Literal("reply"), Finite, Schema.Boolean, Schema.optional(Payload)]),
	/** Asks for everything, such as when a host connects or has lost track. */
	Schema.Tuple([Schema.Literal("start")]),
])
export type RemoteMessage = typeof RemoteMessage.Type

export interface RemoteHostOptions extends ScreenOptions {
	/** Gets a `RemoteBatch` as JSON after every change. */
	readonly send: (batch: string) => void
}

export interface RemoteHostShape extends HostShape {
	/** Takes a `RemoteMessage` as JSON. */
	readonly receive: (message: string) => Effect.Effect<void, WireError>
}

const decode = Schema.decodeUnknownResult(RemoteMessage)

/** A host in another language or process, for as long as the scope is open. */
export class RemoteHost extends Context.Service<RemoteHost, RemoteHostShape>()("@mapletechlabs/tessera/host/RemoteHost") {
	static make = ({ send, ...options }: RemoteHostOptions): Effect.Effect<RemoteHostShape, never, Scope.Scope> =>
		Effect.gen(function* () {
			/** Each element as it was last sent. */
			let sent = new Map<number, string>()
			const waiting = new Map<number, Asked>()
			let latest = 0

			const sendChanges = (root: HostElement, asked: ReadonlyArray<Asked>, reset = false) => {
				const before = reset ? new Map<number, string>() : sent
				const [now, elements] = [new Map<number, string>(), new Array<string>()]
				const visit = (element: HostElement) => {
					const { id, kind, props, style, events, children, content } = element
					const hasWords = content.some((part) => typeof part === "string")
					const described: RemoteElement = {
						id, kind, props, style, events, children: children.map((child) => child.id),
						...((hasWords || kind === "text") && { text: element.text }),
						...(hasWords && children.length > 0 && {
							content: content.map((part) => (typeof part === "string" ? part : part.id)),
						}),
					}
					const json = JSON.stringify(described)
					now.set(id, json)
					if (before.get(id) !== json) elements.push(json)
					children.forEach(visit)
				}
				visit(root)
				const removed = [...before.keys()].filter((id) => !now.has(id))
				sent = now
				if (!reset && elements.length === 0 && removed.length === 0 && asked.length === 0) return
				for (const command of asked) waiting.set(command.request, command)
				const { elements: _, ...rest }: RemoteBatch = {
					v: REMOTE_VERSION, seq: latest, ...(reset && { reset }), elements: [], removed,
					...(asked.length > 0 && { commands: asked }),
				}
				// The elements are JSON already, and most of a batch.
				send(`${JSON.stringify(rest).slice(0, -1)},"elements":[${elements.join()}]}`)
			}

			const { host, native, elementOf } = yield* watchElements(options, (root, asked, seq) => {
				latest = seq
				sendChanges(root, asked)
			})

			const receive = Effect.fn("tessera.remote.receive")(function* (json: string) {
				const decoded = decode(yield* parseJson(json))
				if (Result.isFailure(decoded)) return yield* new WireError({ reason: String(decoded.failure) })
				const message = decoded.success
				switch (message[0]) {
					case "fire":
						// A press on an element that is disabled by now, or that says something else than what was drawn, is none.
						if (elementOf(message[1])?.props.disabled !== true) yield* native.receive(json)
						break
					case "state":
						elementOf(message[1])?.setState(message[2], message[3])
						break
					case "viewport":
						host.setViewport(message[1])
						break
					case "reply": {
						const [, request, ok, result] = message
						const command = waiting.get(request)
						waiting.delete(request)
						if (!command) break
						yield* native.receive(
							JSON.stringify(["reply", request, ok, ok ? receiptOf(command, result) : (result ?? "refused")]),
						)
						break
					}
					case "start":
						// Commands may have been lost as well, or asked before anyone was there to do them.
						for (const [request, { id }] of waiting) if (!elementOf(id)) waiting.delete(request)
						sendChanges(host.root, [...waiting.values()], true)
				}
			})

			return { ...host, receive }
		})

	/** `RemoteHost` with all that `Renderer.mount` needs. */
	static layer = (options: RemoteHostOptions): Layer.Layer<RemoteHost | Renderer.Renderer | Tessera.ElementCommands> =>
		Layer.effectContext(Effect.map(RemoteHost.make(options), (host) => Context.add(host.context, RemoteHost, host)))
}
