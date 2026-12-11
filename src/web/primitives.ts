/** Each web host supplies its renderers explicitly. No bundler glob or process-wide registration. */
import { keyOf, notOnWeb, type TagKey } from "../vocabulary/spec.ts"
import type { Primitive, WebPrimitive } from "./primitives/define.ts"
import { dispose } from "./extensions.ts"

export type { Events, Primitive } from "./primitives/define.ts"

export const makeRegistry = (implementations: readonly WebPrimitive[]) => {
	const registry = new Map<TagKey, WebPrimitive>()
	/** Each live primitive by its outer node: the host's commands and removal reach it here. */
	const live = new WeakMap<Node, Primitive>()

	/** The primitive whose outer node is `node`, if it is one. */
	const primitiveOf = (node: Node): Primitive | undefined => live.get(node)
	for (const found of implementations) {
		if (registry.has(found.key)) throw new Error(`two web renderers for hz:${found.key}`)
		registry.set(found.key, found)
	}

	/** The tags the web draws today (a stub does not count). */
	const implemented = (): ReadonlyArray<TagKey> =>
		[...registry.values()].filter((found) => found.stub !== true).map((found) => found.key)

	/** Whether the web draws `key` for real (not a stub, not missing). */
	const isImplemented = (key: TagKey): boolean => {
		const found = registry.get(key)
		return found !== undefined && found.stub !== true
	}

	/** The DOM for `tag`; undefined for a tag that is not `hazel` (the browser host takes it). */
	const create = (document: Document, tag: string): Primitive | undefined => {
		const key = keyOf(tag)
		if (key === undefined) return undefined
		const renderer = registry.get(key)
		if (renderer === undefined) throw notOnWeb(key)
		const outer = (tagName: string) => {
			const node = document.createElement(tagName)
			node.dataset.hz = key
			return node
		}
		const self = (node: HTMLElement, set: Primitive["set"]): Primitive => ({
			tag,
			outer: node,
			content: node,
			set,
			events: undefined,
		})
		const primitive = renderer.create({ document, tag, outer, self })
		live.set(primitive.outer, primitive)
		return primitive
	}

	/** Before a subtree leaves: ends the extension instances in it and disposes its primitives. */
	const release = (node: Node) => {
		if (!(node instanceof Element)) return
		for (const element of [node, ...node.querySelectorAll("[data-hz]")]) {
			const primitive = live.get(element)
			if (primitive === undefined) continue
			live.delete(element)
			primitive.dispose?.()
		}
		const all = node.matches("[data-hz=ext]") ? [node] : []
		for (const ext of [...all, ...node.querySelectorAll("[data-hz=ext]")]) {
			const surface = ext.querySelector(":scope > [data-hz-part=surface]")
			if (surface !== null) dispose(surface)
		}
	}

	return { create, primitiveOf, release, implemented, isImplemented }
}
export type Registry = ReturnType<typeof makeRegistry>
