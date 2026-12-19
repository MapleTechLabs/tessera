/**
 * The web's extension registry (`docs/hazel-ui.md`, "Platform extensions"): what the web host draws in
 * an `ts:ext` placeholder whose extension it implements.
 */
import type { Plain } from "./primitives/define.ts"
import type * as Tessera from "../vocabulary/Tessera.ts"

export interface WebExtensionInstance<P> {
	readonly update?: (props: P) => void
	readonly dispose?: () => void
	/** Optional host element inside the extension where Tessera children are mounted. */
	readonly content?: HTMLElement
}

/** Draws an extension into `container`; `send` fires one of its declared events. */
export type WebExtension<D extends Tessera.AnyExtension> = (
	container: HTMLElement,
	props: Tessera.PropsOf<D>,
	send: <K extends keyof Tessera.ExtensionEvents<D> & string>(
		event: K,
		payload: Tessera.ExtensionEvents<D>[K],
	) => boolean,
) => WebExtensionInstance<Tessera.PropsOf<D>> | void

const registry = new Map<string, WebExtension<any>>()
const live = new WeakMap<
	Element,
	{ readonly name: string; readonly json: string; readonly instance: WebExtensionInstance<any> }
>()

export const registerWebExtension = <D extends Tessera.AnyExtension>(definition: D, draw: WebExtension<D>) => {
	registry.set(definition.name, draw)
}

/** The declared extensions that list `web` but the web has not registered (the startup check). */
export const missingWebExtensions = (declared: ReadonlyArray<Tessera.AnyExtension>) =>
	declared.filter((definition) => definition.platforms.includes("web") && !registry.has(definition.name))

/** Draws or updates `name` in `surface`. Returns the live instance when drawn, else `undefined` (fallback shows). */
export const mountExtension = (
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
	// A different extension or a draw-only implementation needs a fresh surface.
	dispose(surface)
	const draw = registry.get(name)
	if (draw === undefined) return undefined
	const instance = draw(surface, props, send as never) ?? {}
	live.set(surface, { name, json, instance })
	return instance
}

export const dispose = (surface: Element) => {
	const current = live.get(surface)
	if (!current) return
	live.delete(surface)
	current.instance.dispose?.()
	surface.replaceChildren()
}
