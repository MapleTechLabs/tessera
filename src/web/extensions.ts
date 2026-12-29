/**
 * Effect-native, scoped web extension registry ("Platform extensions"):
 * zero module-global mutable state. Composed via `WebExtensions.layer([...])` and bound to
 * a host's `Document` for the lifetime of its `Scope`.
 */
import { Context, Data, Effect, Exit, Layer, Scope } from "effect"
import type * as Tessera from "../vocabulary/Tessera.ts"
import type { Plain } from "./primitives/define.ts"

export interface WebExtensionInstance<P> {
	readonly update?: (props: P) => void
	readonly dispose?: () => void
	/** Optional host element inside the extension where Tessera children are mounted. */
	readonly content?: HTMLElement
}

export type ExtensionSender<D extends Tessera.AnyExtension> = <
	K extends keyof Tessera.ExtensionEvents<D> & string,
>(
	event: K,
	payload: Tessera.ExtensionEvents<D>[K],
) => boolean

/** Draws an extension into `container` — either synchronously or as a scoped Effect. */
export type WebExtension<D extends Tessera.AnyExtension> = (
	container: HTMLElement,
	props: Tessera.PropsOf<D>,
	send: ExtensionSender<D>,
) =>
	| WebExtensionInstance<Tessera.PropsOf<D>>
	| void
	| Effect.Effect<WebExtensionInstance<Tessera.PropsOf<D>> | void, never, Scope.Scope>

export interface WebExtensionBinding {
	readonly definition: Tessera.AnyExtension
	readonly draw: WebExtension<any>
}

/** Pair an extension definition with its web implementation (sync or scoped Effect). */
export const webExtension = <D extends Tessera.AnyExtension>(
	definition: D,
	draw: WebExtension<D>,
): WebExtensionBinding => ({
	definition,
	draw,
})

export class DuplicateWebExtensionError extends Data.TaggedError("DuplicateWebExtensionError")<{
	readonly extension: string
}> {
	override get message() {
		return `Duplicate web extension registration: ${this.extension}`
	}
}

export class MissingWebExtensionsError extends Data.TaggedError("MissingWebExtensionsError")<{
	readonly missing: ReadonlyArray<string>
}> {
	override get message() {
		return `Missing web extensions: ${this.missing.join(", ")}`
	}
}

export interface WebExtensionsRegistry {
	readonly has: (name: string) => boolean
	readonly get: (name: string) => WebExtension<any> | undefined
	readonly names: () => ReadonlyArray<string>
	readonly missing: (declared: ReadonlyArray<Tessera.AnyExtension>) => ReadonlyArray<Tessera.AnyExtension>
	readonly mount: (
		surface: HTMLElement,
		name: string,
		props: Plain,
		send: (event: string, payload: Plain) => boolean,
	) => WebExtensionInstance<any> | undefined
	readonly dispose: (surface: Element) => void
}

const makeRegistryFromMap = (registry: ReadonlyMap<string, WebExtension<any>>): WebExtensionsRegistry => {
	const live = new WeakMap<
		Element,
		{
			readonly name: string
			readonly json: string
			readonly instance: WebExtensionInstance<any>
			readonly scope?: Scope.Closeable
		}
	>()

	const dispose = (surface: Element) => {
		const current = live.get(surface)
		if (!current) return
		live.delete(surface)
		current.instance.dispose?.()
		if (current.scope) {
			Effect.runFork(Scope.close(current.scope, Exit.void))
		}
		surface.replaceChildren()
	}

	const mount = (
		surface: HTMLElement,
		name: string,
		props: Plain,
		send: (event: string, payload: Plain) => boolean,
	): WebExtensionInstance<any> | undefined => {
		const current = live.get(surface)
		const json = JSON.stringify(props ?? null)
		if (current?.name === name) {
			if (current.json === json) return current.instance
			if (current.instance.update) {
				current.instance.update(props)
				live.set(surface, { ...current, json })
				return current.instance
			}
		}
		dispose(surface)
		const draw = registry.get(name)
		if (draw === undefined) return undefined
		const result = draw(surface, props, send as never)
		if (Effect.isEffect(result)) {
			const scope = Scope.makeUnsafe()
			const instance = Effect.runSync(Scope.provide(result, scope)) ?? {}
			live.set(surface, { name, json, instance, scope })
			return instance
		}
		const instance = result ?? {}
		live.set(surface, { name, json, instance })
		return instance
	}

	return {
		has: (name) => registry.has(name),
		get: (name) => registry.get(name),
		names: () => [...registry.keys()],
		missing: (declared) =>
			declared.filter((definition) => definition.platforms.includes("web") && !registry.has(definition.name)),
		mount,
		dispose,
	}
}

export const emptyWebExtensions: WebExtensionsRegistry = makeRegistryFromMap(new Map())

const Extensions = Context.Reference<WebExtensionsRegistry>(
	"@mapletechlabs/tessera/WebExtensions",
	{
		defaultValue: () => emptyWebExtensions,
	},
)

/** Build an isolated `WebExtensionsRegistry`, failing on duplicate names. */
export const makeWebExtensions = (
	bindings: ReadonlyArray<WebExtensionBinding>,
): Effect.Effect<WebExtensionsRegistry, DuplicateWebExtensionError> =>
	Effect.suspend(() => {
		const map = new Map<string, WebExtension<any>>()
		for (const { definition, draw } of bindings) {
			if (map.has(definition.name)) {
				return Effect.fail(new DuplicateWebExtensionError({ extension: definition.name }))
			}
			map.set(definition.name, draw)
		}
		return Effect.succeed(makeRegistryFromMap(map))
	})

/** Layer providing `WebExtensions` (and optionally validating against `declared` extensions at startup). */
const layer = (
	bindings: ReadonlyArray<WebExtensionBinding>,
	options?: { readonly declared?: ReadonlyArray<Tessera.AnyExtension> },
): Layer.Layer<never, DuplicateWebExtensionError | MissingWebExtensionsError> =>
	Layer.effect(
		Extensions,
		Effect.gen(function* () {
			const registry = yield* makeWebExtensions(bindings)
			if (options?.declared) {
				const missing = registry.missing(options.declared)
				if (missing.length > 0) {
					return yield* Effect.fail(
						new MissingWebExtensionsError({ missing: missing.map((d) => d.name) }),
					)
				}
			}
			return registry
		}),
	)

export const WebExtensions = Object.assign(Extensions, { layer })

/** Check that all declared web extensions are registered in the current `WebExtensions` context. */
export const validateWebExtensions = (
	declared: ReadonlyArray<Tessera.AnyExtension>,
): Effect.Effect<void, MissingWebExtensionsError> =>
	Effect.gen(function* () {
		const registry = yield* WebExtensions
		const missing = registry.missing(declared)
		if (missing.length > 0) {
			return yield* Effect.fail(
				new MissingWebExtensionsError({ missing: missing.map((d) => d.name) }),
			)
		}
	})

const byDocument = new WeakMap<Document, WebExtensionsRegistry>()

/** Bind `registry` to `document` for the lifetime of the current `Scope`. */
export const bindWebExtensions = (
	document: Document,
	registry: WebExtensionsRegistry,
): Effect.Effect<void, never, Scope.Scope> =>
	Effect.acquireRelease(
		Effect.sync(() => {
			const previous = byDocument.get(document)
			byDocument.set(document, registry)
			return previous
		}),
		(previous) =>
			Effect.sync(() => {
				if (previous === undefined) byDocument.delete(document)
				else byDocument.set(document, previous)
			}),
	).pipe(Effect.asVoid)

/** Resolve the scoped `WebExtensionsRegistry` bound to `document` (or empty if unbound). */
export const webExtensionsFor = (document: Document | null | undefined): WebExtensionsRegistry =>
	(document ? byDocument.get(document) : undefined) ?? emptyWebExtensions
