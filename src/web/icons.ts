import type { IconName } from "../vocabulary/options.ts"

/** Hosts own their artwork. Only register trusted, build-time SVG strings. */
const icons = new Map<string, string>()
export const registerIcons = (artwork: Partial<Record<IconName, string>>) => {
	for (const [name, markup] of Object.entries(artwork)) icons.set(name, markup)
}

/** An icon's SVG; an unknown name draws an empty 18pt box, so a bad name never throws in a view. */
export const svg = (name: string) => icons.get(name) ?? '<svg viewBox="0 0 18 18" aria-hidden="true"></svg>'

/** Draws icon `name` filling `container` (a part with its own recipe size); undefined clears it. */
export const glyph = (container: HTMLElement, name: string | undefined) => {
	container.innerHTML = name === undefined ? "" : svg(name)
	const drawn = container.firstElementChild
	if (!(drawn instanceof SVGElement)) return
	drawn.style.display = "block"
	drawn.style.width = "100%"
	drawn.style.height = "100%"
}
