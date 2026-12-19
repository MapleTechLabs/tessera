/** Each web host supplies its renderers explicitly. No bundler glob or process-wide registration. */
import { primitive as slot } from "./primitives/layout/slot.ts"
import { primitive as ext } from "./primitives/layout/ext.ts"
import type { Primitive, WebPrimitive } from "./primitives/define.ts"

export * from "./primitives/define.ts"

export const makeRegistry = (implementations: readonly WebPrimitive[]) => {
	const registry = new Map<string, WebPrimitive>()
	/** Each live primitive by its outer node: the host's commands and removal reach it here. */
	const live = new WeakMap<Node, Primitive>()

	/** The primitive whose outer node is `node`, if it is one. */
	const primitiveOf = (node: Node): Primitive | undefined => live.get(node)
	for (const found of implementations) {
		if (registry.has(found.key)) throw new Error(`two web renderers for ts:${found.key}`)
		registry.set(found.key, found)
	}

	for (const internal of [slot, ext]) if (!registry.has(internal.key)) registry.set(internal.key, internal)

	/** The tags the web draws today (a stub does not count). */
	const implemented = (): ReadonlyArray<string> =>
		[...registry.values()].filter((found) => found.stub !== true).map((found) => found.key)

	/** Whether the web draws `key` for real (not a stub, not missing). */
	const isImplemented = (key: string): boolean => {
		const found = registry.get(key)
		return found !== undefined && found.stub !== true
	}

	/** Let the browser host handle tags outside the Tessera namespace. */
	const create = (
		document: Document,
		tag: string,
		props: Readonly<Record<string, unknown>> = {},
	): Primitive | undefined => {
		if (!tag.startsWith("ts:")) return undefined
		const key = tag.slice(3)
		const renderer = registry.get(key)
		if (renderer === undefined) throw new Error(`Missing web renderer for ${tag}`)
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

	/** Before a subtree leaves: ends the extension instances in it and disposes its primitives. */
	const release = (node: Node) => {
		if (!(node instanceof Element)) return
		for (const element of [node, ...node.querySelectorAll("[data-ts]")]) {
			const primitive = live.get(element)
			if (primitive === undefined) continue
			live.delete(element)
			primitive.dispose?.()
		}
	}

	return { create, primitiveOf, release, implemented, isImplemented }
}
export type Registry = ReturnType<typeof makeRegistry>
