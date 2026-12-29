/** The style of an element with nothing left to look up, decide or inherit. */
import type { NativeNode } from "../native/host.ts"
import type { Json } from "../native/wire.ts"
import type { ViewportState } from "../runtime.ts"
import type { Rgba } from "../style/color.ts"
import { createEngine, resolveLength, type ResolvedStyle, type StyleEngine } from "../style/engine.ts"
import { getStyleTokenOwners, type GroupStateKey, type InteractionKey, type PrimitiveStateKey, type Style } from "../style/style.ts"
import { type AnyTheme, getThemeData, layerThemes } from "../style/theme.ts"
import { defineTokens, getSystemHandle, type TokenSystemData } from "../style/tokens.ts"
import type { ColorScheme } from "../style/values.ts"

/** What only the host knows about an element. */
export type HostState = Exclude<InteractionKey, "focusWithin">

/** Where a `pin` puts an element over its parent, in points. */
export type HostPin =
	| "fill"
	| { readonly anchor: string; readonly offsetX?: number; readonly offsetY?: number }
	| { readonly top?: number; readonly bottom?: number; readonly start?: number; readonly end?: number }

/**
 * A style to draw as it is. Lengths are in points and colours have `r`, `g`, `b` and `a` from 0 to 1. What an element
 * does not say about its text is that of the elements around it, and what nobody says is left out.
 */
export interface HostStyle extends Omit<ResolvedStyle, "columns" | "pin" | "motion" | "host" | "textRole"> {
	/** A number of columns, or as many as fit with at least this width. */
	readonly columns?: number | { readonly minWidth: number; readonly mode?: "fit" | "fill" }
	readonly pin?: HostPin
	readonly strike?: boolean
}

/** What an element passes on to those inside of it. */
export interface Around {
	readonly text: Partial<HostStyle>
	readonly themes: ReadonlyArray<AnyTheme>
	readonly scheme: ColorScheme
	readonly groups: Readonly<Record<string, ReadonlyArray<GroupStateKey>>>
}

const passedOn = [
	"color", "font", "fontSize", "fontWeight", "lineHeight", "letterSpacing", "italic", "strike", "uppercase",
	"textAlign", "textWrap", "whiteSpace", "numeric", "pointerEvents",
] as const satisfies ReadonlyArray<keyof HostStyle>

type Writable = { -readonly [K in keyof HostStyle]: HostStyle[K] }

/** For styles that use no tokens at all. */
let plain: StyleEngine | undefined
const engines = new WeakMap<TokenSystemData, StyleEngine>()

const engineFor = (system: TokenSystemData | undefined): StyleEngine => {
	const handle = system && getSystemHandle(system)
	if (!handle) return (plain ??= createEngine(defineTokens({})) as StyleEngine)
	let engine = engines.get(system)
	if (!engine) engines.set(system, (engine = createEngine(handle) as StyleEngine))
	return engine
}

const layered = new Map<string, AnyTheme | undefined>()

/** The theme a style resolves in, from those around it and the token systems it uses. */
const themeFor = (systems: ReadonlyArray<TokenSystemData>, themes: ReadonlyArray<AnyTheme>): AnyTheme | undefined => {
	if (themes.length === 0 && systems.length < 2) return undefined
	const key = [...systems, ...themes].map(({ id }) => id).join("+")
	if (!layered.has(key)) {
		if (layered.size >= 256) layered.clear()
		layered.set(key, layerThemes(systems, themes))
	}
	return layered.get(key)
}

/** Lengths inside of a `pin` or `columns` may be tokens too. */
const lengths = (value: unknown, data: TokenSystemData): unknown =>
	typeof value !== "object" || value === null
		? value
		: Object.fromEntries(
				Object.entries(value).map(([key, item]) => [key, typeof item === "object" ? resolveLength(item, data) : item]),
			)

const schemeOf = (theme: AnyTheme): ColorScheme | undefined => {
	const { colorScheme, effective } = getThemeData(theme)
	return typeof colorScheme === "object" ? effective.hostScheme[colorScheme.name]?.fallback : colorScheme
}

const resolve = (
	style: Style, around: Around, viewport: ViewportState, states: ReadonlyArray<InteractionKey | PrimitiveStateKey>,
): Writable => {
	const systems = [...getStyleTokenOwners(style)]
	const engine = engineFor(systems[0])
	const theme = themeFor(systems, around.themes)
	const { motion: _, host: __, textRole, pin, columns, ...rest } = engine.resolve(style, {
		theme, states, groups: around.groups,
		colorScheme: around.scheme, sizeClass: viewport.sizeClass, reducedMotion: viewport.reducedMotion,
	})
	const out: Writable = rest
	const data = theme ? getThemeData(theme).effective : systems[0]
	if (pin !== undefined) out.pin = (data ? lengths(pin, data) : pin) as HostPin
	if (columns !== undefined) out.columns = (data ? lengths(columns, data) : columns) as number
	// As on the web, what a text role leaves out is plain and not that of the elements around it.
	if (textRole !== undefined) {
		out.letterSpacing ??= 0
		out.uppercase ??= false
		out.numeric ??= false
	}
	return out
}

/** What an element's own props say about how it looks. They beat its style, as inline styles do on the web. */
const readProps = (tag: string, prop: (name: string) => Json | undefined, out: Writable, color: Rgba | undefined) => {
	const length = (name: string) => {
		const value = prop(name)
		return typeof value === "number" && value > 0 ? value : undefined
	}
	const [width, height] = [length("width"), length("height")]
	if (tag === "ts:box" || tag === "ts:image") {
		if (width !== undefined) out.width = width
		if (height !== undefined) out.height = height
	}
	if (tag === "ts:box") {
		if (prop("hidden") === true) out.hidden ??= true
		if (prop("grow") === true) out.grow = out.shrink = 1
		const [columns, gap, padding, align, scroll] =
			[length("columns"), length("gap"), length("padding"), prop("align"), prop("scroll")]
		if (columns !== undefined) {
			out.columns = columns
			out.layout ??= "grid"
		}
		if (prop("axis") === "horizontal" && out.layout !== "grid") out.layout = "row"
		if (gap !== undefined) out.columnGap = out.rowGap = gap
		if (padding !== undefined) out.paddingTop = out.paddingBottom = out.paddingStart = out.paddingEnd = padding
		if (typeof align === "string") out.align = align as NonNullable<HostStyle["align"]>
		if (scroll === "vertical") out.overflow = "scrollY"
		if (scroll === "horizontal") out.overflow = "scrollX"
		const fill = out.color ?? color
		if (prop("fill") === true && fill) out.background = fill
		out.layout ??= "column"
	}
	if (tag === "ts:text") {
		const size = length("size")
		if (size !== undefined) out.fontSize = size
		if (prop("strong") === true) out.fontWeight = 700
		if (prop("italic") === true) out.italic = true
		if (prop("strike") === true) out.strike = true
		if (prop("truncate") === true) out.truncate = true
	}
	if ((tag === "ts:text" || tag === "ts:input") && prop("mono") === true) out.font = "monospace"
}

/** Works out how `node` looks, and what it passes on. */
export const styleOf = (
	node: NativeNode, around: Around, viewport: ViewportState, active: ReadonlyArray<InteractionKey>,
): { readonly style: HostStyle; readonly within: Around } => {
	const prop = (name: string) => node.sent.get(name)?.value
	const disabled = prop("disabled") === true
	const states: Array<InteractionKey | PrimitiveStateKey> = [...active]
	if (prop("selected") === true) states.push("selected")
	if (disabled) states.push("disabled")

	const themes = node.theme && around.themes.at(-1) !== node.theme ? [...around.themes, node.theme] : around.themes
	const scheme = (node.theme && schemeOf(node.theme)) ?? around.scheme
	const own = node.style ? resolve(node.style, { ...around, themes, scheme }, viewport, states) : {}
	readProps(node.tag, prop, own, around.text.color)

	// A web button centres its words, whatever is around it. A link does not.
	if (node.tag === "ts:pressable" && !prop("href")) own.textAlign ??= "center"

	const text: Record<string, unknown> = {}
	for (const key of passedOn) {
		const value = own[key] ?? around.text[key]
		if (value !== undefined) text[key] = value
	}
	const style = { ...own, ...text } as HostStyle

	const name = prop("group")
	const groupStates = states.filter(
		(state): state is GroupStateKey =>
			state === "selected" || (!disabled && (state === "hover" || state === "press" || state === "focusWithin")),
	)
	const groups =
		name === true || typeof name === "string"
			? { ...around.groups, "*": groupStates, ...(typeof name === "string" && { [name]: groupStates }) }
			: around.groups
	return { style, within: { text, themes, scheme, groups } }
}
