/**
 * Rune GPU renderer adapter helpers (`docs/style-language.md`).
 *
 * Bridges Tessera's platform-agnostic `SymbolicColor` AST and `ResolvedInteractive<SymbolicColor>`
 * to Rune's flat tint grammar (`light|dark`, `a+b@p`, `a@p`, `#rrggbbaa`, host palette keys) and
 * attribute maps — with explicit derived-palette interning for nested/oklab expressions so live
 * theme drags stay O(1) without silently degrading dynamic colours to static RGBA.
 */
import { mixOklab, mixSrgbRgba, type Rgba, toHex, transparent, withAlpha } from "./color.ts"
import type {
	ResolvedInteractive,
	ResolvedShadowLayer,
	ResolvedStyle,
	SymbolicColor,
} from "./resolve.ts"

const formatNumber = (n: number): string => String(Math.round(n * 10000) / 10000)

const isAtom = (c: SymbolicColor): boolean =>
	c.kind === "host" || c.kind === "rgba" || c.kind === "transparent"

const serializeAtom = (c: SymbolicColor): string => {
	if (c.kind === "host") return c.token
	if (c.kind === "transparent") return "#00000000"
	if (c.kind === "rgba") return c.hex
	throw new Error(`Expected Rune colour atom, got "${c.kind}"`)
}

const isSingleSchemeRuneSerializable = (c: SymbolicColor): boolean => {
	if (isAtom(c)) return true
	if (c.kind === "alpha") return isAtom(c.of)
	if (c.kind === "mix") return c.space === "srgb" && isAtom(c.a) && isAtom(c.b)
	return false
}

/**
 * True if `sym` maps 1:1 into Rune's native single-operation tint grammar
 * (`light|dark`, `a+b@p` in sRGB, `a@p`, host key, or `#rrggbbaa`).
 */
export const isRuneSerializable = (sym: SymbolicColor): boolean => {
	if (sym.kind === "themed") {
		return isSingleSchemeRuneSerializable(sym.light) && isSingleSchemeRuneSerializable(sym.dark)
	}
	return isSingleSchemeRuneSerializable(sym)
}

const serializeSingleScheme = (c: SymbolicColor): string => {
	if (isAtom(c)) return serializeAtom(c)
	if (c.kind === "alpha" && isAtom(c.of)) return `${serializeAtom(c.of)}@${formatNumber(c.alpha)}`
	if (c.kind === "mix" && c.space === "srgb" && isAtom(c.a) && isAtom(c.b)) {
		return `${serializeAtom(c.a)}+${serializeAtom(c.b)}@${formatNumber(c.ratio)}`
	}
	throw new Error(
		`Colour expression (${c.kind}) cannot be serialized directly to Rune's flat tint grammar. Use \`internRuneColor\` with a derived palette table.`,
	)
}

/**
 * Serializes a 1-operation `SymbolicColor` directly to a Rune `Tree::tint` string.
 * Fails loudly on nested or oklab symbolic expressions so live theme dragging never breaks silently.
 */
export const serializeRuneColor = (sym: SymbolicColor): string => {
	if (sym.kind === "themed") {
		return `${serializeSingleScheme(sym.light)}|${serializeSingleScheme(sym.dark)}`
	}
	return serializeSingleScheme(sym)
}

/**
 * Evaluates a `SymbolicColor` against a live host palette map (used to recompute interned derived
 * palette entries in O(derived_count) once per theme drag revision!).
 */
export const evaluateSymbolic = (
	sym: SymbolicColor,
	hostPalette: Readonly<Record<string, Rgba>>,
	scheme: "light" | "dark",
): Rgba => {
	switch (sym.kind) {
		case "transparent":
			return transparent
		case "rgba":
			return sym.rgba
		case "host": {
			const live = hostPalette[sym.token]
			if (live !== undefined) return live
			if (sym.fallback === undefined) return transparent
			return "r" in sym.fallback ? sym.fallback : sym.fallback[scheme]
		}
		case "alpha":
			return withAlpha(evaluateSymbolic(sym.of, hostPalette, scheme), sym.alpha)
		case "mix": {
			const a = evaluateSymbolic(sym.a, hostPalette, scheme)
			const b = evaluateSymbolic(sym.b, hostPalette, scheme)
			return sym.space === "srgb" ? mixSrgbRgba(a, sym.ratio * 100, b) : mixOklab(a, sym.ratio * 100, b)
		}
		case "themed":
			return evaluateSymbolic(sym[scheme], hostPalette, scheme)
	}
}

/** Registry of complex/oklab symbolic colours interned into named host palette keys. */
export interface DerivedRunePalette {
	readonly intern: (sym: SymbolicColor) => string
	readonly entries: () => ReadonlyArray<readonly [key: string, expr: SymbolicColor]>
	/** Recomputes every interned entry as `#rrggbbaa` for the current live host palette in one pass. */
	readonly evaluateAll: (
		hostPalette: Readonly<Record<string, Rgba>>,
		scheme: "light" | "dark",
	) => Readonly<Record<string, string>>
}

export const createDerivedRunePalette = (prefix = "ts-derived-"): DerivedRunePalette => {
	const byExpr = new Map<string, string>()
	const entries: Array<readonly [string, SymbolicColor]> = []
	let nextId = 0

	return {
		intern: (sym) => {
			if (isRuneSerializable(sym)) return serializeRuneColor(sym)
			const signature = JSON.stringify(sym)
			const existing = byExpr.get(signature)
			if (existing !== undefined) return existing
			const key = `${prefix}${nextId++}`
			byExpr.set(signature, key)
			entries.push([key, sym])
			return key
		},
		entries: () => entries,
		evaluateAll: (hostPalette, scheme) => {
			const out: Record<string, string> = {}
			for (const [key, expr] of entries) {
				out[key] = toHex(evaluateSymbolic(expr, hostPalette, scheme))
			}
			return out
		},
	}
}

const formatShadowLayers = (
	layers: ReadonlyArray<ResolvedShadowLayer<SymbolicColor>>,
	color: (c: SymbolicColor) => string,
): string =>
	layers
		.map(
			(l) =>
				`${formatNumber(l.x)} ${formatNumber(l.y)} ${formatNumber(l.blur)} ${formatNumber(l.spread)} ${color(l.color)}${l.inset ? " inset" : ""}`,
		)
		.join(";")

/**
 * Reference conversion of a `ResolvedInteractive<SymbolicColor>` into Rune wire attributes.
 * Demonstrates exact 1:1 fidelity with Rune's `dress.rs`, `layout.rs`, and `paint.rs`.
 */
export const toRuneAttrs = (
	resolved: ResolvedInteractive<SymbolicColor>,
	derived: DerivedRunePalette = createDerivedRunePalette(),
): Record<string, string> => {
	const color = (c: SymbolicColor) => derived.intern(c)
	const s: ResolvedStyle<SymbolicColor> = resolved.rest
	const a: Record<string, string> = {}

	if (s.hidden) a.hidden = "1"
	if (s.layout === "row" || s.layout === "inline-row") a.axis = "row"
	else if (s.layout === "column") a.axis = "column"
	if (s.wrap) a.flexWrap = "1"
	if (s.align !== undefined) a.align = s.align === "start" ? "flex-start" : s.align
	if (s.justify !== undefined) a.justify = s.justify
	if (s.layout === "column" && s.rowGap !== undefined) a.gap = formatNumber(s.rowGap)
	else if (s.columnGap !== undefined) a.gap = formatNumber(s.columnGap)
	else if (s.rowGap !== undefined) a.gap = formatNumber(s.rowGap)
	if (s.grow) a.grow = "1"
	if (s.shrink) a.shrink = "1"

	const setSize = (attr: string, v: ResolvedStyle["width"]) => {
		if (v === undefined || v === "auto") return
		if (v === "full") a[attr] = "100%"
		else if (typeof v === "number") a[attr] = formatNumber(v)
		else a[attr] = `${formatNumber(v.pct)}%`
	}
	setSize("width", s.width)
	setSize("height", s.height)
	setSize("minWidth", s.minWidth)
	setSize("minHeight", s.minHeight)
	if (s.maxWidth !== undefined && s.maxWidth !== "none") setSize("maxWidth", s.maxWidth)
	if (s.maxHeight !== undefined && s.maxHeight !== "none") setSize("maxHeight", s.maxHeight)

	if (s.paddingTop !== undefined) a["padding-top"] = formatNumber(s.paddingTop)
	if (s.paddingEnd !== undefined) a["padding-right"] = formatNumber(s.paddingEnd)
	if (s.paddingBottom !== undefined) a["padding-bottom"] = formatNumber(s.paddingBottom)
	if (s.paddingStart !== undefined) a["padding-left"] = formatNumber(s.paddingStart)
	if (s.marginTop !== undefined) a["margin-top"] = formatNumber(s.marginTop)
	if (s.marginEnd !== undefined) a["margin-right"] = formatNumber(s.marginEnd)
	if (s.marginBottom !== undefined) a["margin-bottom"] = formatNumber(s.marginBottom)
	if (s.marginStart !== undefined) a["margin-left"] = formatNumber(s.marginStart)

	if (s.overflow === "clip") a.clip = "1"
	else if (s.overflow === "scrollX" || s.overflow === "scrollY" || s.overflow === "scroll") a.scroll = "1"
	if (s.scrollPadding !== undefined) a.scrollMargin = formatNumber(s.scrollPadding)
	if (s.scrollbar === "auto") a.scrollBar = "1"
	if (s.zIndex !== undefined) a.order = String(s.zIndex)
	if (s.pointerEvents === "none") a.inert = "1"

	if (s.pin !== undefined) {
		if (s.pin.at === "fill") {
			const n = (v: number | undefined) => (v === undefined ? "0" : formatNumber(v))
			a.pin = `${n(s.pin.start)} ${n(s.pin.top)} ${n(s.pin.end)} ${n(s.pin.bottom)}`
		} else if (s.pin.at === "topStart") {
			a.absolute = "1"
			a.left = formatNumber(s.pin.offsetX ?? 0)
			a.top = formatNumber(s.pin.offsetY ?? 0)
		} else if (s.pin.at === "topEnd") {
			a.pin = `_ ${formatNumber(s.pin.offsetY ?? 0)} ${formatNumber(s.pin.offsetX ?? 0)} _`
		} else if (s.pin.at === "bottomStart") {
			a.pin = `${formatNumber(s.pin.offsetX ?? 0)} _ _ ${formatNumber(s.pin.offsetY ?? 0)}`
		} else if (s.pin.at === "bottomEnd") {
			a.pin = `_ _ ${formatNumber(s.pin.offsetX ?? 0)} ${formatNumber(s.pin.offsetY ?? 0)}`
		}
	}

	if (s.background !== undefined && s.background.kind !== "transparent") a.fill = color(s.background)
	if (s.backgroundGradient !== undefined) {
		const stops = s.backgroundGradient.stops.map((st) => `${color(st.color)} ${formatNumber(st.at)}`).join(" ")
		a.linear = `${formatNumber(s.backgroundGradient.angle)} ${stops}`
	}
	if (s.color !== undefined) a.color = color(s.color)
	if (s.borderColor !== undefined && (s.borderWidth ?? 0) > 0) a.border = color(s.borderColor)
	if (s.ruleTop !== undefined) a.ruleTop = color(s.ruleTop)
	if (s.ruleBottom !== undefined) a.ruleBottom = color(s.ruleBottom)

	const r0 = s.radiusTopStart
	const r1 = s.radiusTopEnd
	const r2 = s.radiusBottomEnd
	const r3 = s.radiusBottomStart
	if (r0 !== undefined && r0 === r1 && r0 === r2 && r0 === r3) {
		a.radius = formatNumber(r0)
	} else if (r0 !== undefined || r1 !== undefined || r2 !== undefined || r3 !== undefined) {
		a.radii = `${formatNumber(r0 ?? 0)} ${formatNumber(r1 ?? 0)} ${formatNumber(r2 ?? 0)} ${formatNumber(r3 ?? 0)}`
	}
	if (s.cornerShape === "round") a.corners = "round"

	if (s.ring !== undefined) {
		a.ring = color(s.ring.color)
		a.ringWidth = formatNumber(s.ring.width)
	}
	if (s.shadow !== undefined) {
		if (s.shadow.token !== undefined) {
			a.shadow = s.shadow.token
			if (s.shadow.colorScheme !== undefined && typeof s.shadow.colorScheme === "object") {
				a.shadowScheme = s.shadow.colorScheme.hostScheme
			}
		} else if (s.shadow.light.length > 0) {
			a.shadows = formatShadowLayers(s.shadow.light, color)
		}
	}
	if (s.opacity !== undefined) a.opacity = formatNumber(s.opacity)
	if (s.scale !== undefined) a.scale = formatNumber(s.scale)
	if (s.rotate !== undefined) a.turn = formatNumber(s.rotate)

	if (s.fontSize !== undefined) a.size = formatNumber(s.fontSize)
	if (s.lineHeight !== undefined && s.fontSize !== undefined && s.fontSize > 0) {
		a.leading = formatNumber(s.lineHeight / s.fontSize)
	}
	if (s.tracking !== undefined && s.tracking !== 0) a.tracking = formatNumber(s.tracking)
	if (s.weight !== undefined) a.weight = String(s.weight)
	if (s.font === "mono") a.family = "mono"
	if (s.uppercase) a.upper = "1"
	if (s.numeric) a.numeric = "tabular"
	if (s.textAlign === "center") a.centerText = "1"
	if (s.whitespace === "pre") a.pre = "1"
	if (s.overflowWrap === "anywhere") a.anywhere = "1"
	if (s.lineClamp !== undefined && s.lineClamp > 1) a.lines = String(s.lineClamp)
	if (s.selectable) a.selectable = "1"
	if (s.caretColor !== undefined) a.caret = color(s.caretColor)
	if (s.placeholderColor !== undefined) a.placeholderInk = color(s.placeholderColor)
	if (s.selectionBackground !== undefined) a.selection = color(s.selectionBackground)
	if (s.selectionColor !== undefined) a.selectionInk = color(s.selectionColor)
	if (s.objectFit !== undefined) a.fit = s.objectFit
	if (s.objectPosition !== undefined && s.objectPosition !== "center") a.fitAt = s.objectPosition

	// Interaction patches
	if (resolved.triggersChildHover) a.hoverGroup = "1"
	if (resolved.hover !== undefined) {
		const h = resolved.hover.set
		if (h.backgroundOverlay !== undefined) a.hover = color(h.backgroundOverlay)
		else if (h.background !== undefined) {
			if (s.background === undefined || s.background.kind === "transparent") a.hover = color(h.background)
			else a.hoverFill = color(h.background)
		}
		if (h.color !== undefined) a.hoverColor = color(h.color)
		if (h.scale !== undefined) a.hoverScale = formatNumber(h.scale)
		if (h.rotate !== undefined) a.hoverTurn = formatNumber(h.rotate)
	}
	if (resolved.pressed !== undefined) {
		const p = resolved.pressed.set
		if (p.backgroundOverlay !== undefined) a.press = color(p.backgroundOverlay)
		else if (p.background !== undefined) {
			if (s.background === undefined || s.background.kind === "transparent") a.press = color(p.background)
			else a.pressFill = color(p.background)
		}
		if (p.scale !== undefined) a.pressScale = formatNumber(p.scale)
	}
	const focusRing = resolved.focusVisible?.set.focusRing ?? resolved.focusWithin?.set.focusRing
	if (focusRing !== undefined) {
		a.focusRing = `${formatNumber(focusRing.width)} ${formatNumber(focusRing.offset)} ${color(focusRing.color)}`
	}
	const focusShadow = resolved.focusVisible?.set.shadow ?? resolved.focusWithin?.set.shadow ?? resolved.focus?.set.shadow
	if (focusShadow !== undefined && focusShadow.light.length > 0) {
		a.focusShadows = formatShadowLayers(focusShadow.light, color)
	}
	const groupPatch = resolved.groupHover ?? resolved.ownerHover
	if (groupPatch !== undefined) {
		const g = groupPatch.set
		if (s.opacity === 0 && g.opacity === 1) a.reveal = "1"
		if (g.background !== undefined) a.groupFill = color(g.background)
		if (g.color !== undefined) a.hoverColor = color(g.color)
		if (g.scale !== undefined || g.rotate !== undefined) {
			a.hotPose = `${formatNumber(g.scale ?? s.scale ?? 1)} ${formatNumber(g.rotate ?? s.rotate ?? 0)}`
		}
	}

	// Host-specific Rune escape hatch
	for (const [k, v] of Object.entries(s.host?.rune ?? {})) {
		if (v === null || v === undefined) continue
		a[k] = typeof v === "boolean" ? (v ? "1" : "0") : String(v)
	}

	return a
}
