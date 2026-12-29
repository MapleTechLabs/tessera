/**
 * A host for another platform, made of one function that draws.
 *
 * `Host` is for one that runs in the same JavaScript: it gets the elements, with their final styles, each time
 * something changed. `RemoteHost` sends the same as JSON to one in any other language.
 */
import type { Renderer } from "@effect/ui"
import { Context, Effect, FiberSet, Layer, type Scope } from "effect"
import { type Asked, type HostElement, type HostShape, receiptOf, type ScreenOptions, watchElements } from "./host/elements.ts"
import type { Json } from "./native/wire.ts"
import type * as Tessera from "./vocabulary/Tessera.ts"

export type { HostElement, HostShape } from "./host/elements.ts"
export {
	type RemoteBatch, type RemoteElement, RemoteHost, type RemoteHostOptions, type RemoteHostShape, type RemoteMessage,
} from "./host/remote.ts"
export type { HostPin, HostState, HostStyle } from "./host/style.ts"

type Done<A> = Effect.Effect<A, Tessera.CommandRefusedError | Tessera.CommandUnsupportedError>

/**
 * What the screen can ask of an element, for example with `TesseraCommand.focus`. One that is left out is refused as
 * unsupported.
 */
export interface HostCommands {
	readonly focus?: (element: HostElement) => Done<void>
	readonly blur?: (element: HostElement) => Done<void>
	readonly select?: (element: HostElement, range: Tessera.SelectionRange) => Done<void>
	/** Returns where the row ended up if the target has a `key`. */
	readonly scrollTo?: (element: HostElement, target: Tessera.ScrollTarget) => Done<Tessera.RowReceipt | void>
	readonly measure?: (element: HostElement) => Done<Tessera.Rect>
}

export interface HostOptions extends ScreenOptions {
	/** Draws the screen. It runs after every change, once for all that changed at the same time. */
	readonly draw: (root: HostElement) => void
	readonly commands?: HostCommands
}

/**
 * A host that draws with `draw`, for as long as the scope is open.
 *
 * ```ts
 * const app = Effect.gen(function* () {
 * 	const host = yield* Host
 * 	yield* Renderer.mount(Screen, {}, host.container)
 * })
 * const main = Layer.effectDiscard(app).pipe(Layer.provide(Host.layer({ draw })))
 * ```
 */
export class Host extends Context.Service<Host, HostShape>()("@mapletechlabs/tessera/host/Host") {
	static make = ({ draw, commands = {}, ...options }: HostOptions): Effect.Effect<HostShape, never, Scope.Scope> =>
		Effect.gen(function* () {
			const fork = yield* FiberSet.makeRuntime()
			const { host, native, elementOf } = yield* watchElements(options, (root, asked) => {
				draw(root)
				for (const command of asked) {
					fork(
						Effect.flatMap(run(command), ([ok, result]) =>
							native.receive(JSON.stringify(["reply", command.request, ok, result])),
						),
					)
				}
			})
			const run = (command: Asked): Effect.Effect<readonly [ok: boolean, result: Json]> => {
				const element = elementOf(command.id)
				const does = commands[command.name] as ((element: HostElement, args: Json) => Done<Json | undefined>) | undefined
				if (!element) return Effect.succeed([false, "removed"])
				if (!does) return Effect.succeed([false, "unsupported"])
				return Effect.suspend(() => does(element, command.args)).pipe(
					Effect.map((result) => [true, receiptOf(command, result)] as const),
					Effect.catch((error) =>
						Effect.succeed([false, error._tag === "CommandRefusedError" ? error.reason : "unsupported"] as const),
					),
					// A bug in the host. The screen hears of it now, and not once it has waited in vain.
					Effect.catchDefect((defect) => Effect.as(Effect.logError(defect), [false, String(defect)] as const)),
				)
			}
			return host
		})

	/** `Host` with all that `Renderer.mount` needs. */
	static layer = (options: HostOptions): Layer.Layer<Host | Renderer.Renderer | Tessera.ElementCommands> =>
		Layer.effectContext(Effect.map(Host.make(options), (host) => Context.add(host.context, Host, host)))
}
