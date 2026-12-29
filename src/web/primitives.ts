/** Each web host supplies its renderers via `WebPrimitives` Layer. No process-wide globals. */
import { Context, Data, Effect, Layer, Result } from "effect"
import { primitivesWeb } from "./defaults.ts"
import type { Primitive, WebPrimitive } from "./primitives/define.ts"
import { primitive as ext } from "./primitives/layout/ext.ts"
import { primitive as slot } from "./primitives/layout/slot.ts"

export * from "./primitives/define.ts"

export class DuplicatePrimitiveError extends Data.TaggedError("DuplicatePrimitiveError")<{
	readonly key: string
}> {
	override get message() {
		return `two web renderers for ts:${this.key}`
	}
}

export class MissingWebRendererError extends Data.TaggedError("MissingWebRendererError")<{
	readonly tag: string
}> {
	override get message() {
		return `Missing web renderer for ${this.tag}`
	}
}

export interface Registry {
	readonly create: (
		document: Document,
		tag: string,
		props?: Readonly<Record<string, unknown>>,
	) => Primitive | undefined
	readonly primitiveOf: (node: Node) => Primitive | undefined
	readonly release: (node: Node) => void
	readonly implemented: () => ReadonlyArray<string>
	readonly isImplemented: (key: string) => boolean
}

export const makeRegistryResult = (
	implementations: readonly WebPrimitive[],
): Result.Result<Registry, DuplicatePrimitiveError> => {
	const registry = new Map<string, WebPrimitive>()
	/** Each live primitive by its outer node: the host's commands and removal reach it here. */
	const live = new WeakMap<Node, Primitive>()

	const primitiveOf = (node: Node): Primitive | undefined => live.get(node)
	for (const found of implementations) {
		if (registry.has(found.key)) {
			return Result.fail(new DuplicatePrimitiveError({ key: found.key }))
		}
		registry.set(found.key, found)
	}

	for (const internal of [slot, ext]) if (!registry.has(internal.key)) registry.set(internal.key, internal)

	const implemented = (): ReadonlyArray<string> =>
		[...registry.values()].filter((found) => found.stub !== true).map((found) => found.key)

	const isImplemented = (key: string): boolean => {
		const found = registry.get(key)
		return found !== undefined && found.stub !== true
	}

	const create = (
		document: Document,
		tag: string,
		props: Readonly<Record<string, unknown>> = {},
	): Primitive | undefined => {
		if (!tag.startsWith("ts:")) return undefined
		const key = tag.slice(3)
		const renderer = registry.get(key)
		if (renderer === undefined) throw new MissingWebRendererError({ tag })
		const outer = (tagName: string) => {
			const node = document.createElement(tagName)
			node.dataset.ts = key
			return node
		}
		const self = (node: HTMLElement, set: Primitive["set"]): Primitive => ({
			tag,
			outer: node,
			content: node,
			set,
			events: undefined,
		})
		const primitive = renderer.create({ document, tag, props, outer, self })
		live.set(primitive.outer, primitive)
		return primitive
	}

	const release = (node: Node) => {
		if (!(node instanceof Element)) return
		for (const element of [node, ...node.querySelectorAll("[data-ts]")]) {
			const primitive = live.get(element)
			if (primitive === undefined) continue
			live.delete(element)
			primitive.dispose?.()
		}
	}

	return Result.succeed({ create, primitiveOf, release, implemented, isImplemented })
}

export const makeRegistry = (
	implementations: readonly WebPrimitive[],
): Effect.Effect<Registry, DuplicatePrimitiveError> =>
	Effect.fromResult(makeRegistryResult(implementations))

const defaultRegistry = Result.getOrThrow(makeRegistryResult(primitivesWeb))

const Primitives = Context.Reference<Registry>("@mapletechlabs/tessera/WebPrimitives", {
	defaultValue: () => defaultRegistry,
})

const layer = (
	implementations: readonly WebPrimitive[],
): Layer.Layer<never, DuplicatePrimitiveError> => Layer.effect(Primitives, makeRegistry(implementations))

/**
 * Extend (or override) the 5 built-in Web primitives with custom renderers.
 * Duplicate keys inside `extra` still fail with `DuplicatePrimitiveError`; a key matching
 * a built-in primitive cleanly overrides that built-in renderer.
 */
const layerExtend = (
	extra: readonly WebPrimitive[],
): Layer.Layer<never, DuplicatePrimitiveError> => {
	const overrides = new Set(extra.map((p) => p.key))
	const base = primitivesWeb.filter((p) => !overrides.has(p.key))
	return layer([...base, ...extra])
}

/** Configurable web primitive registry. Defaults to the 5 core Tessera primitives. */
export const WebPrimitives = Object.assign(Primitives, { layer, layerExtend })
