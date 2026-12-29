/**
 * `@mapletechlabs/tessera/rune` — Rune GPU renderer adapter for Tessera's Style Engine.
 *
 * - Strictly requires `StyleEngine<S, "symbolic">` (both compile-time and runtime checked).
 * - Owns a persistent `DerivedRunePalette` so complex Oklab/nested symbolic expressions are
 *   interned once (`ts-derived-0`, `ts-derived-1`, ...) and re-evaluated in O(derived_count)
 *   during live O(1) theme dragging.
 * - Exposes `attributes(style, ctx)` (interactive shortcuts) and `current(style, ctx)` (full snapshot).
 */
import { mixOklab, mixSrgbRgba, parseColor, toHex, transparent, withAlpha, type Rgba } from "./color.ts"
import type {
	ResolveContext,
	ResolvedInteractive,
	ResolvedStyle,
	StyleEngine,
	SymbolicColor,
} from "./engine.ts"
import type { Style } from "./style.ts"
import type { TokenSchema } from "./tokens.ts"
import type { ColorScheme } from "./values.ts"

export type RuneAttrs = Record<string, string>

export interface RuneCapabilities {
	readonly glass?: boolean | undefined
	readonly reduceTransparency?: boolean | undefined
}

const pctString = (ratio: number): string => String(Math.round(ratio * 10000) / 100)

/** Evaluates a `SymbolicColor` against live host color strings for a given color scheme. */
export const evaluateSymbolic = (
	color: SymbolicColor,
	liveColors: Readonly<Record<string, string | Rgba>>,
	scheme: ColorScheme,
): Rgba => {
	switch (color.kind) {
		case "transparent":
			return transparent
		case "rgba":
			return color.rgba
		case "host": {
			const live = liveColors[color.token]
			if (live !== undefined) return typeof live === "string" ? parseColor(live) : live
			return color.fallback[scheme]
		}
		case "alpha":
			return withAlpha(evaluateSymbolic(color.of, liveColors, scheme), color.alpha)
		case "mix": {
			const a = evaluateSymbolic(color.a, liveColors, scheme)
			const b = evaluateSymbolic(color.b, liveColors, scheme)
			const pctA = (1 - color.t) * 100
			return color.space === "srgb" ? mixSrgbRgba(a, pctA, b) : mixOklab(a, pctA, b)
		}
		case "themed":
			return evaluateSymbolic(scheme === "light" ? color.light : color.dark, liveColors, scheme)
	}
}

export interface DerivedRunePalette {
	readonly size: number
	readonly intern: (color: SymbolicColor) => string
	readonly evaluateAll: (
		liveColors: Readonly<Record<string, string | Rgba>>,
		scheme: ColorScheme,
	) => Record<string, string>
}

const symbolicKey = (c: SymbolicColor): string => {
	switch (c.kind) {
		case "transparent":
			return "T"
		case "rgba":
			return `R:${c.hex}`
		case "host":
			return `H:${c.token}`
		case "alpha":
			return `A:${c.alpha}:${symbolicKey(c.of)}`
		case "mix":
			return `M:${c.space}:${c.t}:${symbolicKey(c.a)}:${symbolicKey(c.b)}`
		case "themed":
			return `D:${symbolicKey(c.light)}|${symbolicKey(c.dark)}`
	}
}

export const createDerivedRunePalette = (): DerivedRunePalette => {
	const entries = new Map<string, { readonly key: string; readonly color: SymbolicColor }>()
	return {
		get size() {
			return entries.size
		},
		intern(color: SymbolicColor): string {
			const k = symbolicKey(color)
			const hit = entries.get(k)
			if (hit) return hit.key
			const key = `ts-derived-${entries.size}`
			entries.set(k, { key, color })
			return key
		},
		evaluateAll(liveColors, scheme) {
			const out: Record<string, string> = {}
			for (const { key, color } of entries.values()) {
				out[key] = toHex(evaluateSymbolic(color, liveColors, scheme))
			}
			return out
		},
	}
}

const isAtom = (c: SymbolicColor): boolean =>
	c.kind === "transparent" || c.kind === "rgba" || c.kind === "host"

const serializeAtom = (c: SymbolicColor): string => {
	if (c.kind === "transparent") return "transparent"
	if (c.kind === "rgba") return c.hex
	if (c.kind === "host") return c.token
	throw new Error("Expected atomic symbolic color")
}

/** Serialize a `SymbolicColor` into Rune's flat tint grammar (`token`, `a@p`, `a+b@p`, `light|dark`). */
export const serializeRuneColor = (color: SymbolicColor, palette: DerivedRunePalette): string => {
	if (isAtom(color)) return serializeAtom(color)
	if (color.kind === "themed") {
		const l = serializeRuneColor(color.light, palette)
		const d = serializeRuneColor(color.dark, palette)
		return l === d ? l : `${l}|${d}`
	}
	if (color.kind === "alpha" && isAtom(color.of)) {
		return `${serializeAtom(color.of)}@${pctString(color.alpha)}`
	}
	if (color.kind === "mix" && color.space === "srgb" && isAtom(color.a) && isAtom(color.b)) {
		// Rune grammar `a+b@p` blends `p%` of `b` over `a`
		return `${serializeAtom(color.a)}+${serializeAtom(color.b)}@${pctString(color.t)}`
	}
	return palette.intern(color)
}

const encodeResolvedSnapshot = (
	resolved: ResolvedStyle<"symbolic">,
	palette: DerivedRunePalette,
	caps?: RuneCapabilities,
): RuneAttrs => {
	const attrs: RuneAttrs = {}
	const col = (c: SymbolicColor) => serializeRuneColor(c, palette)

	if (resolved.layout) attrs.layout = resolved.layout
	if (resolved.align) attrs.align = resolved.align
	if (resolved.justify) attrs.justify = resolved.justify
	if (resolved.columnGap !== undefined) attrs.columnGap = String(resolved.columnGap)
	if (resolved.rowGap !== undefined) attrs.rowGap = String(resolved.rowGap)
	if (resolved.grow !== undefined) attrs.grow = String(resolved.grow)
	if (resolved.shrink !== undefined) attrs.shrink = String(resolved.shrink)
	if (resolved.hidden !== undefined) attrs.hidden = resolved.hidden ? "1" : "0"

	if (resolved.width !== undefined) attrs.width = String(resolved.width)
	if (resolved.height !== undefined) attrs.height = String(resolved.height)
	if (resolved.minWidth !== undefined) attrs.minWidth = String(resolved.minWidth)
	if (resolved.maxWidth !== undefined) attrs.maxWidth = String(resolved.maxWidth)
	if (resolved.minHeight !== undefined) attrs.minHeight = String(resolved.minHeight)
	if (resolved.maxHeight !== undefined) attrs.maxHeight = String(resolved.maxHeight)

	if (resolved.paddingTop !== undefined) attrs.paddingTop = String(resolved.paddingTop)
	if (resolved.paddingBottom !== undefined) attrs.paddingBottom = String(resolved.paddingBottom)
	if (resolved.paddingStart !== undefined) attrs.paddingStart = String(resolved.paddingStart)
	if (resolved.paddingEnd !== undefined) attrs.paddingEnd = String(resolved.paddingEnd)

	if (resolved.marginTop !== undefined) attrs.marginTop = String(resolved.marginTop)
	if (resolved.marginBottom !== undefined) attrs.marginBottom = String(resolved.marginBottom)
	if (resolved.marginStart !== undefined) attrs.marginStart = String(resolved.marginStart)
	if (resolved.marginEnd !== undefined) attrs.marginEnd = String(resolved.marginEnd)

	if (resolved.material) {
		attrs.materialToken = resolved.material.token
		attrs.materialVariant = resolved.material.variant
		attrs.materialFallback = col(resolved.material.fallback)
		if (caps?.glass && !caps.reduceTransparency) {
			attrs.material = "glass"
			if (resolved.material.tint) attrs.materialTint = col(resolved.material.tint)
		} else {
			attrs.fill = col(resolved.material.fallback)
		}
	} else if (resolved.background) {
		attrs.fill = col(resolved.background)
	}
	if (resolved.backgroundOverlay) attrs.overlayFill = col(resolved.backgroundOverlay)
	if (resolved.color) attrs.color = col(resolved.color)
	if (resolved.borderColor) attrs.borderColor = col(resolved.borderColor)
	if (resolved.borderWidth !== undefined) attrs.borderWidth = String(resolved.borderWidth)

	if (resolved.radiusTopStart !== undefined) attrs.radiusTopStart = String(resolved.radiusTopStart)
	if (resolved.radiusTopEnd !== undefined) attrs.radiusTopEnd = String(resolved.radiusTopEnd)
	if (resolved.radiusBottomStart !== undefined) attrs.radiusBottomStart = String(resolved.radiusBottomStart)
	if (resolved.radiusBottomEnd !== undefined) attrs.radiusBottomEnd = String(resolved.radiusBottomEnd)

	if (resolved.focusRing) {
		attrs.focusRingColor = col(resolved.focusRing.color)
		attrs.focusRingWidth = String(resolved.focusRing.width)
		attrs.focusRingOffset = String(resolved.focusRing.offset)
	}
	if (resolved.ring) {
		attrs.ringColor = col(resolved.ring.color)
		attrs.ringWidth = String(resolved.ring.width)
	}
	if (resolved.opacity !== undefined) attrs.opacity = String(resolved.opacity)
	if (resolved.scale !== undefined) attrs.scale = String(resolved.scale)
	if (resolved.rotate !== undefined) attrs.rotate = String(resolved.rotate)
	if (resolved.translateX !== undefined) attrs.translateX = String(resolved.translateX)
	if (resolved.translateY !== undefined) attrs.translateY = String(resolved.translateY)

	if (resolved.fontSize !== undefined) attrs.fontSize = String(resolved.fontSize)
	if (resolved.fontWeight !== undefined) attrs.fontWeight = String(resolved.fontWeight)
	if (resolved.lineHeight !== undefined) {
		attrs.lineHeight =
			typeof resolved.lineHeight === "number" ? String(resolved.lineHeight) : `${resolved.lineHeight.multiple}x`
	}
	if (resolved.letterSpacing !== undefined) attrs.letterSpacing = String(resolved.letterSpacing)
	if (resolved.uppercase !== undefined) attrs.uppercase = resolved.uppercase ? "1" : "0"
	if (resolved.numeric !== undefined) attrs.numeric = resolved.numeric ? "1" : "0"
	if (resolved.lineClamp !== undefined) attrs.lineClamp = String(resolved.lineClamp)
	if (resolved.transition) attrs.transitionMs = String(resolved.transition.durationMs)

	if (resolved.host?.rune) {
		for (const [k, v] of Object.entries(resolved.host.rune)) {
			if (v === undefined || v === null) continue
			attrs[k] = typeof v === "boolean" ? (v ? "1" : "0") : String(v)
		}
	}
	return attrs
}

export const toRuneAttrs = (
	interactive: ResolvedInteractive<"symbolic">,
	palette: DerivedRunePalette,
	caps?: RuneCapabilities,
): RuneAttrs => {
	const attrs = encodeResolvedSnapshot(interactive.rest, palette, caps)
	const col = (c: SymbolicColor) => serializeRuneColor(c, palette)

	const encodePatch = (
		prefix: string,
		patch?: { readonly set: ResolvedStyle<"symbolic">; readonly cleared: readonly (keyof ResolvedStyle<"symbolic">)[] },
	) => {
		if (!patch) return
		const s = patch.set
		if (s.material) {
			attrs[`${prefix}MaterialToken`] = s.material.token
			attrs[`${prefix}MaterialFallback`] = col(s.material.fallback)
			if (caps?.glass && !caps.reduceTransparency) attrs[`${prefix}Material`] = "glass"
			else attrs[`${prefix}Fill`] = col(s.material.fallback)
		} else if (s.background) {
			attrs[`${prefix}Fill`] = col(s.background)
		}
		if (s.backgroundOverlay) attrs[`${prefix}OverlayFill`] = col(s.backgroundOverlay)
		if (s.color) attrs[`${prefix}Color`] = col(s.color)
		if (s.borderColor) attrs[`${prefix}BorderColor`] = col(s.borderColor)
		if (s.borderWidth !== undefined) attrs[`${prefix}BorderWidth`] = String(s.borderWidth)
		if (s.ring) {
			attrs[`${prefix}RingColor`] = col(s.ring.color)
			attrs[`${prefix}RingWidth`] = String(s.ring.width)
		}
		if (s.opacity !== undefined) attrs[`${prefix}Opacity`] = String(s.opacity)
		if (s.scale !== undefined) attrs[`${prefix}Scale`] = String(s.scale)
		if (s.rotate !== undefined) attrs[`${prefix}Rotate`] = String(s.rotate)
		if (s.translateX !== undefined) attrs[`${prefix}TranslateX`] = String(s.translateX)
		if (s.translateY !== undefined) attrs[`${prefix}TranslateY`] = String(s.translateY)
		if (s.hidden !== undefined) attrs[`${prefix}Hidden`] = s.hidden ? "1" : "0"
		if (s.focusRing) {
			attrs[`${prefix}FocusRingColor`] = col(s.focusRing.color)
			attrs[`${prefix}FocusRingWidth`] = String(s.focusRing.width)
			attrs[`${prefix}FocusRingOffset`] = String(s.focusRing.offset)
		}
		if (s.host?.rune) {
			for (const [k, v] of Object.entries(s.host.rune)) {
				if (v === undefined || v === null) continue
				attrs[`${prefix}:${k}`] = typeof v === "boolean" ? (v ? "1" : "0") : String(v)
			}
		}
		for (const clearedKey of patch.cleared) {
			const mapped =
				clearedKey === "background"
					? "Fill"
					: clearedKey === "backgroundOverlay"
						? "OverlayFill"
						: clearedKey.charAt(0).toUpperCase() + clearedKey.slice(1)
			attrs[`${prefix}${mapped}`] = ""
		}
	}

	encodePatch("hover", interactive.hover)
	encodePatch("press", interactive.press)
	encodePatch("hoverPress", interactive.hoverPress)
	encodePatch("focus", interactive.focus)
	encodePatch("focusVisible", interactive.focusVisible)
	encodePatch("focusWithin", interactive.focusWithin)
	encodePatch("groupHover", interactive.groupHover)
	return attrs
}

export interface RuneBinding {
	readonly palette: DerivedRunePalette
	readonly attributes: (style: Style, ctx?: ResolveContext) => RuneAttrs
	readonly current: (style: Style, ctx?: ResolveContext) => RuneAttrs
}

/**
 * Bind a symbolic `StyleEngine` to Rune with a single persistent `DerivedRunePalette`.
 * Rejects RGBA engines at both compile time and runtime.
 */
export function bindRune<S extends TokenSchema>(
	engine: StyleEngine<S, "symbolic">,
	capabilities?: RuneCapabilities,
): RuneBinding {
	if (engine.colorMode !== "symbolic") {
		throw new TypeError('bindRune() requires a symbolic StyleEngine: pass `{ colorMode: "symbolic" }` to StyleEngine.make()')
	}
	const palette = createDerivedRunePalette()
	return {
		palette,
		attributes: (style, ctx) => toRuneAttrs(engine.resolveInteractive(style, ctx), palette, capabilities),
		current: (style, ctx) => encodeResolvedSnapshot(engine.resolve(style, ctx), palette, capabilities),
	}
}
