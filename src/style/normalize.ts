/**
 * Single normalization, patch-merge, layer-flattening, and surface-graph resolution pass
 * shared by CSS, SwiftUI, JSON, and the runtime style resolver (`docs/style-language.md`).
 *
 * Each backend consumes the same ordered writes. Host-specific lowering and
 * limitations are covered separately in the host audit.
 */
import { parseCssShadow } from "./helpers.ts"
import type {
	AnyRecipe,
	CanonicalDeclarations,
	CanonicalGridColumns,
	CanonicalLength,
	CanonicalMaxSizeLength,
	CanonicalOverlayPin,
	CanonicalRadius,
	CanonicalSizeLength,
	CanonicalTransformOffset,
	ColorExpr,
	ColorValue,
	DataState,
	Declarations,
	GridColumnSpec,
	HostColorSpec,
	HostDeclarations,
	MaterialToken,
	InteractionState,
	Layer,
	Length,
	MaxSizeLength,
	MotionTrigger,
	BoundMotion,
	OptionMap,
	OverlayPin,
	PartDescriptor,
	PartSpec,
	PartStates,
	PartStyles,
	RadiusValue,
	RecipePatch,
	RecipeTarget,
	RingStyle,
	ShadowLayer,
	ShadowToken,
	SizeClass,
	SizeLength,
	State,
	StateLayer,
	StyleSystem,
	Surface,
	SurfaceColorScheme,
	ThemedColor,
	TokenNames,
	Tokens,
	TransformOffset,
	TypeRole,
} from "./schema.ts"
import { dataStates, interactionStates, sizeClasses } from "./schema.ts"

// ---------------------------------------------------------------------------
// Target helpers
// ---------------------------------------------------------------------------

export const targetOf = (recipe: {
	readonly target?: RecipeTarget
	readonly primitive?: string
}): RecipeTarget => {
	if (recipe.target !== undefined) return recipe.target
	if (recipe.primitive !== undefined) return { kind: "primitive", name: recipe.primitive }
	throw new Error("Recipe must declare `target` or `primitive`")
}

export const targetKey = (target: RecipeTarget): string => `${target.kind}:${target.name}`

const states = new Set<string>([...dataStates, ...interactionStates])
export function checkStates(values: Iterable<State>, context: string) {
	for (const state of values) if (!states.has(state)) throw Error(context + ": unknown state " + state)
}
export const isInteractionState = (state: State): state is InteractionState =>
	(interactionStates as ReadonlyArray<string>).includes(state)

export const normalizePartSpec = <Part extends string>(spec: PartSpec<Part>): PartDescriptor<Part> =>
	typeof spec === "string" ? { kind: spec } : spec

// ---------------------------------------------------------------------------
// Value normalization
// ---------------------------------------------------------------------------

const normalizeLength = (value: Length<string>): CanonicalLength => {
	if (typeof value === "number") return { kind: "px", px: value }
	if (typeof value === "string") return { kind: "step", step: value }
	if ("px" in value) return { kind: "px", px: value.px }
	if ("lessBorder" in value) return { kind: "step", step: value.step, offset: -1 }
	return {
		kind: "step",
		step: value.step,
		...(value.offset !== undefined && value.offset !== 0 ? { offset: value.offset } : {}),
		...(value.negate ? { negate: true } : {}),
	}
}

const negateLength = (len: CanonicalLength): CanonicalLength =>
	len.kind === "px"
		? { kind: "px", px: -len.px }
		: {
				kind: "step",
				step: len.step,
				...(len.offset !== undefined ? { offset: -len.offset } : {}),
				...(len.negate ? {} : { negate: true }),
			}

const normalizeSizeLength = (value: SizeLength<string>): CanonicalSizeLength => {
	if (value === "full") return { kind: "full" }
	if (value === "auto") return { kind: "auto" }
	if (typeof value === "object" && "pct" in value) return { kind: "pct", pct: value.pct }
	return normalizeLength(value as Length<string>)
}

const normalizeMaxSizeLength = (value: MaxSizeLength<string>): CanonicalMaxSizeLength => {
	if (value === "full") return { kind: "full" }
	if (value === "none") return { kind: "none" }
	if (typeof value === "object" && "pct" in value) return { kind: "pct", pct: value.pct }
	return normalizeLength(value as Length<string>)
}

const normalizeTransformOffset = (value: TransformOffset<string>): CanonicalTransformOffset => {
	if (typeof value === "object" && "pct" in value) return { kind: "pct", pct: value.pct }
	return normalizeLength(value as Length<string>)
}

const normalizeRadius = (value: RadiusValue<string>): CanonicalRadius =>
	typeof value === "string" ? { kind: "token", token: value } : { kind: "px", px: value.px }

const normalizeGridColumns = (value: GridColumnSpec<string>): CanonicalGridColumns => {
	if (typeof value === "number") return { kind: "fixed", count: value }
	if (value === "equal") return { kind: "equal" }
	return { kind: "adaptive", minWidth: normalizeLength(value.minWidth), fit: value.fit ?? "fill" }
}

const normalizeOverlayPin = (pin: OverlayPin<string>): CanonicalOverlayPin => {
	if (pin.at === "fill") {
		const base = pin.inset !== undefined ? normalizeLength(pin.inset) : undefined
		const top = pin.top !== undefined ? normalizeLength(pin.top) : base
		const bottom = pin.bottom !== undefined ? normalizeLength(pin.bottom) : base
		const start = pin.start !== undefined ? normalizeLength(pin.start) : base
		const end = pin.end !== undefined ? normalizeLength(pin.end) : base
		return {
			at: "fill",
			...(top !== undefined ? { top } : {}),
			...(bottom !== undefined ? { bottom } : {}),
			...(start !== undefined ? { start } : {}),
			...(end !== undefined ? { end } : {}),
		}
	}
	return {
		at: pin.at,
		...(pin.offsetX !== undefined ? { offsetX: normalizeLength(pin.offsetX) } : {}),
		...(pin.offsetY !== undefined ? { offsetY: normalizeLength(pin.offsetY) } : {}),
	}
}

const isRingStyle = (value: unknown): value is RingStyle<string, string> =>
	typeof value === "object" && value !== null && "color" in value

const normalizeBorderWidth = (value: NonNullable<Declarations["borderWidth"]>): number => {
	if (value === "none") return 0
	if (value === "hairline") return 1
	if (value === "thick") return 2
	if (value < 0) throw new Error(`borderWidth must be >= 0, got ${value}`)
	return value
}

const normalizeClearableColor = (
	value: ColorValue<string, string> | "none" | null,
): ColorValue<string, string> | null => (value === "none" || value === null ? null : value)

/**
 * Expands author-facing `Declarations` into canonical longhand `CanonicalDeclarations`.
 * Enforces deterministic intra-declaration precedence so every backend sees the exact same model.
 */
export const normalizeDeclarations = (d: Declarations): CanonicalDeclarations => {
	const out: { -readonly [K in keyof CanonicalDeclarations]: CanonicalDeclarations[K] } = {}

	// Layout
	if (d.layout !== undefined) out.layout = d.layout
	if (d.columns !== undefined) out.columns = d.columns === null ? null : normalizeGridColumns(d.columns)
	if (d.wrap !== undefined) out.wrap = d.wrap
	if (d.align !== undefined) out.align = d.align
	if (d.alignSelf !== undefined) out.alignSelf = d.alignSelf
	if (d.justify !== undefined) out.justify = d.justify

	// With an explicit column or grid, gap also supplies the row gap.
	if (d.gap !== undefined) {
		const g = normalizeLength(d.gap)
		out.columnGap = g
		if (d.rowGap === undefined && (d.layout === "column" || d.layout === "grid")) out.rowGap = g
	}
	if (d.columnGap !== undefined) out.columnGap = normalizeLength(d.columnGap)
	if (d.rowGap !== undefined) out.rowGap = normalizeLength(d.rowGap)
	if (d.grow !== undefined) out.grow = d.grow
	if (d.shrink !== undefined) out.shrink = d.shrink
	if (d.hidden !== undefined) out.hidden = d.hidden

	// Container dividers
	if (d.divideColor !== undefined) out.divideColor = normalizeClearableColor(d.divideColor)
	if (d.divideInset !== undefined) {
		const inset = d.divideInset === null ? null : normalizeLength(d.divideInset)
		out.divideInsetStart = inset
		out.divideInsetEnd = inset
	}
	if (d.divideInsetStart !== undefined)
		out.divideInsetStart = d.divideInsetStart === null ? null : normalizeLength(d.divideInsetStart)
	if (d.divideInsetEnd !== undefined)
		out.divideInsetEnd = d.divideInsetEnd === null ? null : normalizeLength(d.divideInsetEnd)

	// Sizing: width/height > size > fill/fillHeight
	if (d.fill !== undefined) out.width = d.fill ? { kind: "full" } : { kind: "auto" }
	if (d.fillHeight !== undefined) out.height = d.fillHeight ? { kind: "full" } : { kind: "auto" }
	if (d.size !== undefined) {
		const s = d.size === null ? null : normalizeSizeLength(d.size)
		out.width = s
		out.height = s
	}
	if (d.width !== undefined) out.width = d.width === null ? null : normalizeSizeLength(d.width)
	if (d.height !== undefined) out.height = d.height === null ? null : normalizeSizeLength(d.height)
	if (d.minWidth !== undefined) out.minWidth = d.minWidth === null ? null : normalizeSizeLength(d.minWidth)
	if (d.maxWidth !== undefined)
		out.maxWidth = d.maxWidth === null ? null : normalizeMaxSizeLength(d.maxWidth)
	if (d.minHeight !== undefined)
		out.minHeight = d.minHeight === null ? null : normalizeSizeLength(d.minHeight)
	if (d.maxHeight !== undefined)
		out.maxHeight = d.maxHeight === null ? null : normalizeMaxSizeLength(d.maxHeight)
	if (d.aspectRatio !== undefined) out.aspectRatio = d.aspectRatio

	// Padding: edge > axis > all
	if (d.padding !== undefined) {
		const p = normalizeLength(d.padding)
		out.paddingTop = p
		out.paddingBottom = p
		out.paddingStart = p
		out.paddingEnd = p
	}
	if (d.paddingX !== undefined) {
		const px = normalizeLength(d.paddingX)
		out.paddingStart = px
		out.paddingEnd = px
	}
	if (d.paddingY !== undefined) {
		const py = normalizeLength(d.paddingY)
		out.paddingTop = py
		out.paddingBottom = py
	}
	if (d.paddingTop !== undefined) out.paddingTop = normalizeLength(d.paddingTop)
	if (d.paddingBottom !== undefined) out.paddingBottom = normalizeLength(d.paddingBottom)
	if (d.paddingStart !== undefined) out.paddingStart = normalizeLength(d.paddingStart)
	if (d.paddingEnd !== undefined) out.paddingEnd = normalizeLength(d.paddingEnd)

	// Margin: edge > axis/bleedX > all
	if (d.margin !== undefined) {
		const m = normalizeLength(d.margin)
		out.marginTop = m
		out.marginBottom = m
		out.marginStart = m
		out.marginEnd = m
	}
	if (d.marginX !== undefined) {
		const mx = normalizeLength(d.marginX)
		out.marginStart = mx
		out.marginEnd = mx
	}
	if (d.bleedX !== undefined) {
		const bx = negateLength(normalizeLength(d.bleedX))
		out.marginStart = bx
		out.marginEnd = bx
	}
	if (d.marginY !== undefined) {
		const my = normalizeLength(d.marginY)
		out.marginTop = my
		out.marginBottom = my
	}
	if (d.marginTop !== undefined) out.marginTop = normalizeLength(d.marginTop)
	if (d.marginBottom !== undefined) out.marginBottom = normalizeLength(d.marginBottom)
	if (d.marginStart !== undefined) out.marginStart = normalizeLength(d.marginStart)
	if (d.marginEnd !== undefined) out.marginEnd = normalizeLength(d.marginEnd)

	// Overflow, scroll & overlay placement
	if (d.overflow !== undefined) out.overflow = d.overflow
	if (d.scrollPadding !== undefined)
		out.scrollPadding = d.scrollPadding === null ? null : normalizeLength(d.scrollPadding)
	if (d.scrollbar !== undefined) out.scrollbar = d.scrollbar
	if (d.pin !== undefined) out.pin = d.pin === null ? null : normalizeOverlayPin(d.pin)
	if (d.zIndex !== undefined) out.zIndex = d.zIndex
	if (d.pointerEvents !== undefined) out.pointerEvents = d.pointerEvents

	// Surface, fill, borders, rules, radii, elevation
	if (d.material !== undefined) out.material = d.material
	if (d.background !== undefined) out.background = d.background
	if (d.backgroundOverlay !== undefined)
		out.backgroundOverlay = normalizeClearableColor(d.backgroundOverlay)
	if (d.backgroundGradient !== undefined)
		out.backgroundGradient =
			d.backgroundGradient === "none" || d.backgroundGradient === null ? null : d.backgroundGradient
	if (d.color !== undefined) out.color = d.color
	if (d.borderColor !== undefined) out.borderColor = d.borderColor
	if (d.borderWidth !== undefined) out.borderWidth = normalizeBorderWidth(d.borderWidth)
	if (d.borderStyle !== undefined) out.borderStyle = d.borderStyle

	// Edge hairlines: ruleBottom/Top/Start > divider/dividerTop/dividerStart
	if (d.divider !== undefined) out.ruleBottom = normalizeClearableColor(d.divider)
	if (d.dividerTop !== undefined) out.ruleTop = normalizeClearableColor(d.dividerTop)
	if (d.dividerStart !== undefined) out.ruleStart = normalizeClearableColor(d.dividerStart)
	if (d.ruleBottom !== undefined) out.ruleBottom = normalizeClearableColor(d.ruleBottom)
	if (d.ruleTop !== undefined) out.ruleTop = normalizeClearableColor(d.ruleTop)
	if (d.ruleStart !== undefined) out.ruleStart = normalizeClearableColor(d.ruleStart)

	// Radii: individual corners > radiusCorners > radiusTop/Bottom > radius
	if (d.radius !== undefined) {
		const r = normalizeRadius(d.radius)
		out.radiusTopStart = r
		out.radiusTopEnd = r
		out.radiusBottomEnd = r
		out.radiusBottomStart = r
	}
	if (d.radiusTop !== undefined) {
		const rt = normalizeRadius(d.radiusTop)
		out.radiusTopStart = rt
		out.radiusTopEnd = rt
	}
	if (d.radiusBottom !== undefined) {
		const rb = normalizeRadius(d.radiusBottom)
		out.radiusBottomEnd = rb
		out.radiusBottomStart = rb
	}
	if (d.radiusCorners !== undefined) {
		out.radiusTopStart = normalizeRadius(d.radiusCorners[0])
		out.radiusTopEnd = normalizeRadius(d.radiusCorners[1])
		out.radiusBottomEnd = normalizeRadius(d.radiusCorners[2])
		out.radiusBottomStart = normalizeRadius(d.radiusCorners[3])
	}
	if (d.radiusTopStart !== undefined) out.radiusTopStart = normalizeRadius(d.radiusTopStart)
	if (d.radiusTopEnd !== undefined) out.radiusTopEnd = normalizeRadius(d.radiusTopEnd)
	if (d.radiusBottomEnd !== undefined) out.radiusBottomEnd = normalizeRadius(d.radiusBottomEnd)
	if (d.radiusBottomStart !== undefined) out.radiusBottomStart = normalizeRadius(d.radiusBottomStart)
	if (d.cornerShape !== undefined) out.cornerShape = d.cornerShape

	if (d.ring !== undefined) {
		if (d.ring === "none" || d.ring === null) out.ring = null
		else if (isRingStyle(d.ring))
			out.ring = { color: d.ring.color, width: d.ring.width ?? 1, inset: d.ring.inset ?? true }
		else out.ring = { color: d.ring, width: 1, inset: true }
	}
	if (d.focusRing !== undefined) {
		if (d.focusRing === "none" || d.focusRing === null) out.focusRing = null
		else
			out.focusRing = {
				color: d.focusRing.color,
				width: d.focusRing.width ?? 2,
				offset: d.focusRing.offset ?? 2,
			}
	}
	if (d.shadow !== undefined) out.shadow = d.shadow === "none" || d.shadow === null ? null : d.shadow
	if (d.opacity !== undefined) out.opacity = d.opacity

	// Transforms
	if (d.scale !== undefined) out.scale = d.scale
	if (d.rotate !== undefined) out.rotate = d.rotate
	if (d.translateX !== undefined)
		out.translateX = d.translateX === null ? null : normalizeTransformOffset(d.translateX)
	if (d.translateY !== undefined)
		out.translateY = d.translateY === null ? null : normalizeTransformOffset(d.translateY)

	// Typography: weight > strong; font > mono; lineClamp > truncate; whitespace > nowrap
	if (d.text !== undefined) out.text = d.text
	if (d.mono !== undefined) out.font = d.mono ? "mono" : "sans"
	if (d.font !== undefined) out.font = d.font
	if (d.fontSize !== undefined) out.fontSize = d.fontSize
	if (d.leading !== undefined) {
		if (d.leading === null) out.leading = null
		else if (typeof d.leading === "object" && "multiple" in d.leading)
			out.leading = { kind: "multiple", multiple: d.leading.multiple }
		else out.leading = normalizeLength(d.leading)
	}
	if (d.tracking !== undefined) out.tracking = d.tracking
	if (d.strong !== undefined) out.weight = d.strong ? "strong" : "regular"
	if (d.weight !== undefined) out.weight = d.weight
	if (d.italic !== undefined) out.italic = d.italic
	if (d.uppercase !== undefined) out.uppercase = d.uppercase
	if (d.textAlign !== undefined) out.textAlign = d.textAlign
	if (d.nowrap !== undefined) out.whitespace = d.nowrap ? "nowrap" : "normal"
	if (d.whitespace !== undefined) out.whitespace = d.whitespace
	if (d.textWrap !== undefined) out.textWrap = d.textWrap
	if (d.overflowWrap !== undefined) out.overflowWrap = d.overflowWrap
	if (d.truncate !== undefined) {
		if (d.truncate) {
			out.lineClamp = 1
			if (out.minWidth === undefined) out.minWidth = { kind: "px", px: 0 }
		} else {
			out.lineClamp = null
		}
	}
	if (d.lineClamp !== undefined) out.lineClamp = d.lineClamp
	if (d.numeric !== undefined) out.numeric = d.numeric
	if (d.selectable !== undefined) out.selectable = d.selectable
	if (d.stroke !== undefined) out.stroke = d.stroke

	// Text input chrome
	if (d.caretColor !== undefined) out.caretColor = d.caretColor
	if (d.placeholderColor !== undefined) out.placeholderColor = d.placeholderColor
	if (d.selectionBackground !== undefined) out.selectionBackground = d.selectionBackground
	if (d.selectionColor !== undefined) out.selectionColor = d.selectionColor

	// Media & pointer
	if (d.objectFit !== undefined) out.objectFit = d.objectFit
	if (d.objectPosition !== undefined) out.objectPosition = d.objectPosition
	if (d.cursor !== undefined) out.cursor = d.cursor

	// Transitions
	if (d.transition !== undefined)
		out.transition = d.transition === "none" || d.transition === null ? null : d.transition
	if (d.transitionEase !== undefined) out.transitionEase = d.transitionEase

	if (d.host !== undefined) out.host = d.host

	return out
}

/** Merge two `CanonicalDeclarations` objects (`next` wins per key, `null` clears). */
export const mergeCanonical = (
	base: CanonicalDeclarations,
	next: CanonicalDeclarations,
): CanonicalDeclarations => {
	const out: Record<string, unknown> = { ...base }
	for (const [key, value] of Object.entries(next)) {
		if (value === undefined) continue
		if (key === "host" && value !== null && typeof value === "object") {
			const prevHost = (out.host as HostDeclarations | undefined) ?? {}
			const nextHost = value as HostDeclarations
			const mergedHost: Record<string, unknown> = { ...prevHost }
			for (const [hostKey, hostVal] of Object.entries(nextHost)) {
				if (hostVal === undefined) continue
				const prevSub = (mergedHost[hostKey] as Record<string, unknown> | undefined) ?? {}
				mergedHost[hostKey] = { ...prevSub, ...hostVal }
			}
			out.host = mergedHost
		} else {
			out[key] = value
		}
	}
	return out as CanonicalDeclarations
}

// ---------------------------------------------------------------------------
// Shadow normalization
// ---------------------------------------------------------------------------

export const normalizeShadowToken = (
	token: ShadowToken<string, string>,
): {
	readonly light: ReadonlyArray<ShadowLayer<string, string>>
	readonly dark: ReadonlyArray<ShadowLayer<string, string>>
} => ({
	light: typeof token.light === "string" ? parseCssShadow(token.light) : token.light,
	dark: typeof token.dark === "string" ? parseCssShadow(token.dark) : token.dark,
})

// ---------------------------------------------------------------------------
// Recipe validation & normalization
// ---------------------------------------------------------------------------

const validatePartTree = (recipe: AnyRecipe, name: string) => {
	const parts = recipe.parts ?? {}
	for (const [partName, rawSpec] of Object.entries(parts)) {
		if (!partName.trim()) throw Error(name + ": empty part name")
		const seen = new Set<string>([partName])
		let cur = normalizePartSpec(rawSpec)
		while (cur.in !== undefined) {
			if (seen.has(cur.in)) throw new Error(`${name}'s part ${partName} is inside itself`)
			const parent = parts[cur.in]
			if (parent === undefined)
				throw new Error(`${name}'s part ${partName} references unknown parent ${cur.in}`)
			seen.add(cur.in)
			cur = normalizePartSpec(parent)
		}
	}
}

const validatePinUsage = (recipe: AnyRecipe, name: string) => {
	const parts = recipe.parts ?? {}
	const checkDecls = (d: Declarations | undefined, partName: string | undefined) => {
		if (d === undefined || d.pin === undefined || d.pin === null) return
		if (partName !== undefined) {
			const spec = parts[partName]
			if (spec === undefined) throw new Error(`${name}: unknown part ${partName}`)
			const desc = normalizePartSpec(spec)
			if (desc.layer !== "overlay" && desc.layer !== "underlay") {
				throw new Error(
					`${name}'s part ${partName} sets \`pin\` without declaring \`layer: "overlay" | "underlay"\` in \`parts\``,
				)
			}
		}
	}
	const checkPartStyles = (ps: PartStyles<string> | undefined) => {
		if (ps === undefined) return
		for (const fragment of ps.before ?? []) checkPartStyles(fragment)
		checkDecls(ps.root, undefined)
		for (const [p, d] of Object.entries(ps.parts ?? {})) checkDecls(d, p)
	}
	const checkLayer = (layer: Layer<string> | undefined) => {
		if (layer === undefined) return
		checkPartStyles(layer)
		checkPartStyles(layer.regular)
		for (const st of Object.values(layer.states ?? {})) {
			if (st === undefined) continue
			checkPartStyles(st)
			checkPartStyles(st.regular)
			for (const nested of Object.values(st.states ?? {})) {
				checkPartStyles(nested)
				checkPartStyles(nested?.regular)
			}
		}
		for (const ownStates of Object.values(layer.partStates ?? {}))
			for (const st of Object.values(ownStates ?? {})) checkPartStyles(st)
	}
	for (const rule of recipe.rules ?? []) checkPartStyles(rule)
	checkLayer(recipe.base)
	for (const opt of Object.values(recipe.options ?? {}))
		for (const layer of Object.values(opt.values)) checkLayer(layer)
	for (const layer of Object.values(recipe.flags ?? {})) checkLayer(layer)
	for (const layer of Object.values(recipe.states ?? {})) checkLayer(layer)
	for (const c of recipe.compounds ?? []) checkLayer(c.style)
}

export const normalizeRecipe = <R extends AnyRecipe>(recipe: R): R & { readonly target: RecipeTarget } => {
	const target = targetOf(recipe)
	if (!target.name.trim()) throw Error("Empty recipe name")
	const normalized: AnyRecipe & { readonly target: RecipeTarget } = {
		...recipe,
		target,
		...(target.kind === "primitive" ? { primitive: target.name } : {}),
		parts: recipe.parts ?? {},
		options: recipe.options ?? {},
	}
	const label = targetKey(target)
	validatePartTree(normalized, label)
	validatePinUsage(normalized, label)
	for (const [optName, spec] of Object.entries(normalized.options)) {
		if (!optName.trim() || Object.keys(spec.values).some((k) => !k.trim()))
			throw Error(label + ": empty option identifier")
		if (!Object.hasOwn(spec.values, spec.default))
			throw new Error(`${label}'s option ${optName} has unknown default "${spec.default}"`)
	}
	return normalized as R & { readonly target: RecipeTarget }
}

// ---------------------------------------------------------------------------
// Recipe Patch Merge Algebra (`extendRecipe`)
// ---------------------------------------------------------------------------

// A patch edits an existing predicate. Keep its writes in order so that
// expanding an earlier longhand cannot override a later shorthand.
const mergePartStyles = <T extends TokenNames, H extends HostDeclarations>(
	a: PartStyles<string, T, H> | undefined,
	b: PartStyles<string, T, H> | undefined,
): PartStyles<string, T, H> | undefined => {
	if (!a) return b
	if (!b) return a
	return {
		before: [
			...(a.before ?? []),
			{ ...(a.root && { root: a.root }), ...(a.parts && { parts: a.parts }) },
			...(b.before ?? []),
		],
		...(b.root && { root: b.root }),
		...(b.parts && { parts: b.parts }),
	}
}

const mergeStateLayer = <T extends TokenNames, H extends HostDeclarations>(
	a: StateLayer<string, T, H> | undefined,
	b: StateLayer<string, T, H> | undefined,
): StateLayer<string, T, H> | undefined => {
	if (a === undefined) return b
	if (b === undefined) return a
	const base = mergePartStyles(a, b) ?? {}
	const regular = mergePartStyles(a.regular, b.regular)
	const states: Record<string, PartStyles<string, T, H> & { readonly regular?: PartStyles<string, T, H> }> =
		{
			...(a.states ?? {}),
		}
	for (const [k, v] of Object.entries(b.states ?? {})) {
		if (v === undefined) continue
		const prev = states[k]
		const merged = mergePartStyles(prev, v) ?? {}
		const nestedReg = mergePartStyles(prev?.regular, v.regular)
		states[k] = { ...merged, ...(nestedReg !== undefined ? { regular: nestedReg } : {}) }
	}
	return {
		...base,
		...(regular !== undefined ? { regular } : {}),
		...(Object.keys(states).length > 0 ? { states } : {}),
	}
}

const mergePartStates = <T extends TokenNames, H extends HostDeclarations>(
	a: PartStates<string, T, H> | undefined,
	b: PartStates<string, T, H> | undefined,
): PartStates<string, T, H> | undefined => {
	if (a === undefined) return b
	if (b === undefined) return a
	const out: Record<string, Partial<Record<State, PartStyles<string, T, H>>>> = {}
	for (const [part, states] of Object.entries(a)) out[part] = { ...states }
	for (const [part, states] of Object.entries(b)) {
		if (states === undefined) continue
		const target = { ...(out[part] ?? {}) }
		for (const [st, styles] of Object.entries(states)) {
			if (styles === undefined) continue
			const merged = mergePartStyles(target[st as State], styles)
			if (merged !== undefined) target[st as State] = merged
		}
		out[part] = target
	}
	return out
}

const mergeLayers = <T extends TokenNames, H extends HostDeclarations>(
	a: Layer<string, T, H> | undefined,
	b: Layer<string, T, H> | undefined,
): Layer<string, T, H> => {
	if (a === undefined) return b ?? {}
	if (b === undefined) return a
	const base = mergePartStyles(a, b) ?? {}
	const regular = mergePartStyles(a.regular, b.regular)
	const states: Partial<Record<State, StateLayer<string, T, H>>> = { ...(a.states ?? {}) }
	for (const [st, layer] of Object.entries(b.states ?? {})) {
		if (layer === undefined) continue
		const merged = mergeStateLayer(states[st as State], layer)
		if (merged !== undefined) states[st as State] = merged
	}
	const partStates = mergePartStates(a.partStates, b.partStates)
	return {
		...base,
		...(regular !== undefined ? { regular } : {}),
		...(Object.keys(states).length > 0 ? { states } : {}),
		...(partStates !== undefined ? { partStates } : {}),
	}
}

/**
 * Merges a `RecipePatch` onto a base `Recipe` deterministically:
 * - `parts`: atomic per-key merge (patch can add new parts or update descriptors)
 * - `base`, `options.values`, `flags`, `states`: deep merge per key
 * - `compounds` and `motion` triggers: append
 * - `inert`: replace when specified
 */
export const mergeRecipePatch = <T extends TokenNames, H extends HostDeclarations>(
	base: AnyRecipe<T, H>,
	patch: RecipePatch<OptionMap, string, string, T, H>,
): AnyRecipe<T, H> => {
	const normBase = normalizeRecipe(base)
	const options: Record<
		string,
		{ readonly default: string; readonly values: Record<string, Layer<string, T, H>> }
	> = {}
	for (const [optName, spec] of Object.entries(normBase.options)) {
		const patchOpt = patch.options?.[optName]
		const values: Record<string, Layer<string, T, H>> = { ...spec.values }
		for (const [valName, layer] of Object.entries(patchOpt?.values ?? {})) {
			if (layer === undefined) continue
			values[valName] = mergeLayers(values[valName], layer)
		}
		options[optName] = { default: patchOpt?.default ?? spec.default, values }
	}
	for (const [optName, patchOpt] of Object.entries(patch.options ?? {})) {
		if (optName in options || patchOpt === undefined) continue
		const values: Record<string, Layer<string, T, H>> = {}
		for (const [valName, layer] of Object.entries(patchOpt.values ?? {})) {
			if (layer !== undefined) values[valName] = layer
		}
		options[optName] = { default: patchOpt.default ?? Object.keys(values)[0] ?? "", values }
	}

	const flags: Record<string, Layer<string, T, H>> = { ...(normBase.flags ?? {}) }
	for (const [flagName, layer] of Object.entries(patch.flags ?? {})) {
		if (layer !== undefined) flags[flagName] = mergeLayers(flags[flagName], layer)
	}

	const states: Partial<Record<State, Layer<string, T, H>>> = { ...(normBase.states ?? {}) }
	for (const [stateName, layer] of Object.entries(patch.states ?? {})) {
		if (layer !== undefined) states[stateName as State] = mergeLayers(states[stateName as State], layer)
	}

	const compounds = [...(normBase.compounds ?? []), ...(patch.compounds ?? [])]
	const motion: Partial<Record<MotionTrigger, ReadonlyArray<BoundMotion<string, T, OptionMap>>>> = {
		...(normBase.motion ?? {}),
	}
	for (const [trigger, uses] of Object.entries(patch.motion ?? {})) {
		if (uses === undefined) continue
		const prev = motion[trigger as MotionTrigger] ?? []
		motion[trigger as MotionTrigger] = [...prev, ...uses]
	}

	return normalizeRecipe({
		...normBase,
		rules: [...(normBase.rules ?? []), ...(patch.rules ?? [])],
		...(patch.hoverGroup !== undefined ? { hoverGroup: patch.hoverGroup } : {}),
		parts: { ...normBase.parts, ...(patch.parts ?? {}) },
		base: mergeLayers(normBase.base, patch.base),
		options,
		...(Object.keys(flags).length > 0 ? { flags } : {}),
		...(Object.keys(states).length > 0 ? { states } : {}),
		...(compounds.length > 0 ? { compounds } : {}),
		...(patch.inert && { inert: patch.inert }),
		...(Object.keys(motion).length > 0 ? { motion } : {}),
	})
}

// ---------------------------------------------------------------------------
// Canonical Flattened Recipe IR (shared across CSS, SwiftUI, and Runtime Resolver)
// ---------------------------------------------------------------------------

export interface CompiledWhen {
	readonly options: Readonly<Record<string, string>>
	readonly flags: ReadonlyArray<string>
	readonly states: ReadonlyArray<State>
	readonly unless: ReadonlyArray<State>
	readonly sizeClass?: SizeClass
	readonly owner?: {
		readonly part: string
		readonly all: readonly State[]
		readonly none: readonly State[]
	}
}

export interface CompiledLayer {
	readonly when: CompiledWhen
	/** `null` = root element, string = named part/slot/children/pseudo. */
	readonly part: string | null
	readonly declarations: CanonicalDeclarations
}

export interface CompiledRecipe {
	readonly target: RecipeTarget
	readonly recipe: AnyRecipe
	readonly defaults: Readonly<Record<string, string>>
	readonly inert: ReadonlyArray<DataState>
	readonly parts: Readonly<Record<string, PartDescriptor<string>>>
	/** All flattened layers in canonical priority order: base -> options -> flags -> compounds -> states. */
	readonly layers: ReadonlyArray<CompiledLayer>
	/** Layers pre-bucketed by part (`""` = root) for O(1) part dispatch in runtime resolution. */
	readonly byPart: ReadonlyMap<string, ReadonlyArray<CompiledLayer>>
	/** True if root is statically marked `hoverGroup` OR styles child parts under root hover. */
	readonly rootTriggersChildHover: boolean
	/** Part names that are statically marked `hoverGroup` OR style descendant parts under part hover. */
	readonly hoverGroupParts: ReadonlySet<string>
}

const suppressesSelected = (
	state: State,
	beside: ReadonlyArray<string>,
	inert: ReadonlyArray<DataState>,
): ReadonlyArray<DataState> =>
	(state === "hover" || state === "pressed" || state === "groupHover") &&
	beside.includes("selected") &&
	!inert.includes("selected")
		? ["selected"]
		: []

/** Flattens a `Recipe` into canonical ordered layers shared by all backends. */
export const flattenRecipe = (raw: AnyRecipe): CompiledRecipe => {
	const recipe = normalizeRecipe(raw)
	const target = targetOf(recipe)
	const inert = recipe.inert ?? []
	const defaults: Record<string, string> = {}
	for (const [k, spec] of Object.entries(recipe.options)) defaults[k] = spec.default

	const parts: Record<string, PartDescriptor<string>> = {}
	const hoverGroupParts = new Set<string>()
	for (const [partName, spec] of Object.entries(recipe.parts)) {
		const desc = normalizePartSpec(spec)
		parts[partName] = desc
		if (desc.hoverGroup) hoverGroupParts.add(partName)
	}

	let rootTriggersChildHover = recipe.hoverGroup === true
	const layers: CompiledLayer[] = []

	const pushPartStyles = (when: CompiledWhen, ps: PartStyles<string>) => {
		for (const fragment of ps.before ?? []) pushPartStyles(when, fragment)
		if (ps.root !== undefined) {
			const decls = normalizeDeclarations(ps.root)
			if (Object.keys(decls).length > 0) layers.push({ when, part: null, declarations: decls })
		}
		for (const [partName, rawDecls] of Object.entries(ps.parts ?? {})) {
			if (rawDecls === undefined) continue
			const decls = normalizeDeclarations(rawDecls)
			if (Object.keys(decls).length > 0) {
				if (when.states.includes("hover") || when.unless.includes("hover"))
					rootTriggersChildHover = true
				layers.push({ when, part: partName, declarations: decls })
			}
		}
	}

	const emitLayer = (
		baseWhen: {
			readonly options?: Readonly<Record<string, string>>
			readonly flags?: ReadonlyArray<string>
			readonly states?: ReadonlyArray<State>
			readonly unless?: ReadonlyArray<DataState>
		},
		layer: Layer<string>,
	) => {
		const opts = baseWhen.options ?? {}
		const flgs = baseWhen.flags ?? []
		const baseStates = baseWhen.states ?? []
		const baseUnless = baseWhen.unless ?? []

		pushPartStyles({ options: opts, flags: flgs, states: baseStates, unless: baseUnless }, layer)
		if (layer.regular !== undefined) {
			pushPartStyles(
				{ options: opts, flags: flgs, states: baseStates, unless: baseUnless, sizeClass: "regular" },
				layer.regular,
			)
		}

		// Part states (data states before interaction states)
		for (const [ownerPart, ownStates] of Object.entries(layer.partStates ?? {})) {
			if (ownStates === undefined) continue
			const entries = Object.entries(ownStates) as ReadonlyArray<
				[State, PartStyles<string> | undefined]
			>
			const ordered = [
				...entries.filter(([s]) => !isInteractionState(s)),
				...entries.filter(([s]) => isInteractionState(s)),
			]
			for (const [st, styles] of ordered) {
				if (styles === undefined) continue
				const psWhen: CompiledWhen = {
					options: opts,
					flags: flgs,
					states: baseStates,
					unless: baseUnless,
					owner: {
						part: ownerPart,
						all: [st],
						none: st === "hover" || st === "pressed" ? ["selected"] : [],
					},
				}
				if (styles.root !== undefined) {
					const decls = normalizeDeclarations(styles.root)
					if (Object.keys(decls).length > 0)
						layers.push({ when: psWhen, part: ownerPart, declarations: decls })
				}
				for (const [innerPart, rawDecls] of Object.entries(styles.parts ?? {})) {
					if (rawDecls === undefined) continue
					if (st === "hover") hoverGroupParts.add(ownerPart)
					const decls = normalizeDeclarations(rawDecls)
					if (Object.keys(decls).length > 0)
						layers.push({ when: psWhen, part: innerPart, declarations: decls })
				}
			}
		}

		// Layer states (data states before interaction states)
		const stateEntries = Object.entries(layer.states ?? {}) as ReadonlyArray<
			[State, StateLayer<string> | undefined]
		>
		const beside = stateEntries.map(([s]) => s)
		const orderedStates = [
			...stateEntries.filter(([s]) => !isInteractionState(s)),
			...stateEntries.filter(([s]) => isInteractionState(s)),
		]
		for (const [st, styles] of orderedStates) {
			if (styles === undefined) continue
			const unless = [...new Set([...baseUnless, ...suppressesSelected(st, beside, inert)])]
			const nextStates = [...baseStates, st]
			pushPartStyles({ options: opts, flags: flgs, states: nextStates, unless }, styles)
			if (styles.regular !== undefined) {
				pushPartStyles(
					{ options: opts, flags: flgs, states: nextStates, unless, sizeClass: "regular" },
					styles.regular,
				)
			}
			// 1-level nested interaction states (e.g. selected -> hover / pressed)
			for (const [nestedSt, nestedStyles] of Object.entries(styles.states ?? {})) {
				if (nestedStyles === undefined) continue
				const nestedStateList = [...nextStates, nestedSt as State]
				pushPartStyles(
					{ options: opts, flags: flgs, states: nestedStateList, unless: baseUnless },
					nestedStyles,
				)
				if (nestedStyles.regular !== undefined) {
					pushPartStyles(
						{
							options: opts,
							flags: flgs,
							states: nestedStateList,
							unless: baseUnless,
							sizeClass: "regular",
						},
						nestedStyles.regular,
					)
				}
			}
		}
	}

	// Canonical order: base -> options -> flags -> compounds -> states (data before interaction)
	emitLayer({}, recipe.base)
	for (const [optName, spec] of Object.entries(recipe.options))
		for (const [valName, layer] of Object.entries(spec.values))
			emitLayer({ options: { [optName]: valName } }, layer)
	for (const [flagName, layer] of Object.entries(recipe.flags ?? {}))
		emitLayer({ flags: [flagName] }, layer)
	for (const compound of recipe.compounds ?? []) {
		const options: Record<string, string> = {}
		const flags: string[] = []
		for (const [k, v] of Object.entries(compound.when)) {
			if (v === true) flags.push(k)
			else if (typeof v === "string") options[k] = v
		}
		emitLayer({ options, flags }, compound.style)
	}
	const recipeStates = Object.entries(recipe.states ?? {}) as ReadonlyArray<
		[State, Layer<string> | undefined]
	>
	const recipeBeside = recipeStates.map(([s]) => s)
	const orderedRecipeStates = [
		...recipeStates.filter(([s]) => !isInteractionState(s)),
		...recipeStates.filter(([s]) => isInteractionState(s)),
	]
	for (const [st, layer] of orderedRecipeStates) {
		if (layer === undefined) continue
		emitLayer({ states: [st], unless: suppressesSelected(st, recipeBeside, inert) }, layer)
	}

	for (const rule of recipe.rules ?? []) {
		const {
			options = {},
			flags = [],
			self = [],
			without = [],
			sizeClass,
			part,
			all = [],
			none = [],
		} = rule.when ?? {}
		if (!part && (all.length || none.length))
			throw Error(targetKey(target) + ": part states need an owner")
		if (part && (all.includes("hover") || none.includes("hover"))) hoverGroupParts.add(part)
		pushPartStyles(
			{
				options: Object.fromEntries(
					Object.entries(options).filter((e): e is [string, string] => e[1] !== undefined),
				),
				flags,
				states: self,
				unless: without,
				...(sizeClass && { sizeClass }),
				...(part && { owner: { part, all, none } }),
			},
			rule,
		)
	}
	return indexRecipe({
		target,
		recipe,
		defaults,
		inert,
		parts,
		layers,
		rootTriggersChildHover,
		hoverGroupParts,
	})
}

export function indexRecipe(input: Omit<CompiledRecipe, "byPart">): CompiledRecipe {
	const { target, recipe, parts, layers } = input
	const byPart = new Map<string, CompiledLayer[]>()
	for (const layer of layers) {
		if (layer.part !== null && !Object.hasOwn(parts, layer.part))
			throw Error(targetKey(target) + ": unknown part " + layer.part)
		const { when } = layer
		checkStates(
			[...when.states, ...when.unless, ...(when.owner?.all ?? []), ...(when.owner?.none ?? [])],
			targetKey(target),
		)
		if (when.sizeClass !== undefined && !sizeClasses.includes(when.sizeClass))
			throw Error(targetKey(target) + ": invalid size class")
		const owner = layer.when.owner?.part
		if (owner) {
			let p: string | undefined = layer.part ?? undefined
			while (p && p !== owner) p = parts[p]?.in
			if (!p) throw Error(targetKey(target) + ": " + layer.part + " is outside " + owner)
		}
		for (const [k, v] of Object.entries(layer.when.options))
			if (!Object.hasOwn(recipe.options[k]?.values ?? {}, v))
				throw Error(targetKey(target) + ": unknown option " + k + "=" + v)
		for (const flag of layer.when.flags)
			if (!Object.hasOwn(recipe.flags ?? {}, flag))
				throw Error(targetKey(target) + ": unknown flag " + flag)
		const key = layer.part ?? ""
		let bucket = byPart.get(key)
		if (bucket === undefined) {
			bucket = []
			byPart.set(key, bucket)
		}
		bucket.push(layer)
	}

	return { ...input, byPart }
}

// ---------------------------------------------------------------------------
// Token Dependency Graph & Surface Graph Resolution
// ---------------------------------------------------------------------------

const collectColorRefs = (expr: ColorExpr<string, string>, out: Set<string>) => {
	if ("ref" in expr) {
		if (!expr.ref.startsWith("palette.")) out.add(expr.ref)
	} else if ("host" in expr) {
		out.add(`host:${expr.host}`)
	} else if ("mix" in expr) {
		collectColorRefs(expr.mix[0], out)
		collectColorRefs(expr.mix[2], out)
	} else if ("alpha" in expr) {
		collectColorRefs(expr.alpha[0], out)
	}
}

const collectColorValueRefs = (value: ColorValue<string, string>, out: Set<string>) => {
	if (typeof value === "string") {
		if (value !== "transparent") out.add(value)
	} else if ("light" in value && "dark" in value) {
		collectColorRefs(value.light, out)
		collectColorRefs(value.dark, out)
	} else {
		collectColorRefs(value, out)
	}
}

const toThemedColor = (
	value: ThemedColor<string, string> | ColorExpr<string, string>,
): ThemedColor<string, string> =>
	"light" in value && "dark" in value ? value : { light: value, dark: value }

export interface ResolvedSurface {
	readonly name: string
	readonly ancestry: ReadonlyArray<string>
	readonly colorScheme?: SurfaceColorScheme<string>
	readonly tokens: Tokens
	/** Color token names directly overridden or transitively dependent on overridden colors/hostColors. */
	readonly affectedColors: ReadonlySet<string>
	/** Material and shadow tokens overridden directly or through fallback colors. */
	readonly affectedMaterials: ReadonlySet<string>
	readonly affectedShadows: ReadonlySet<string>
	readonly overriddenHostColors: ReadonlySet<string>
	readonly overriddenSpace: ReadonlySet<string>
	readonly overriddenRadius: ReadonlySet<string>
	readonly overriddenText: ReadonlySet<string>
	readonly overriddenDuration: ReadonlySet<string>
	/** Effective recipes keyed by `targetKey(target)` (only targets defined in base or surface). */
	readonly recipes: ReadonlyMap<string, AnyRecipe>
	/** Target keys whose effective recipe differs from the root system's recipe. */
	readonly overriddenRecipeKeys: ReadonlySet<string>
}

export interface ResolvedSurfaceGraph {
	readonly rootTokens: Tokens
	readonly rootRecipes: ReadonlyMap<string, AnyRecipe>
	readonly surfaces: ReadonlyMap<string, ResolvedSurface>
	/** Union of all color tokens affected across any surface (for CSS reset block). */
	readonly allAffectedColors: ReadonlySet<string>
	readonly allAffectedMaterials: ReadonlySet<string>
	readonly allAffectedShadows: ReadonlySet<string>
	readonly allAffectedHostColors: ReadonlySet<string>
	readonly allAffectedSpace: ReadonlySet<string>
	readonly allAffectedRadius: ReadonlySet<string>
	readonly allAffectedText: ReadonlySet<string>
	readonly allAffectedDuration: ReadonlySet<string>
}

/**
 * Computes reverse dependency closure of color, material and shadow tokens from a set of changed keys.
 */
export const computeAffectedTokens = (
	tokens: Tokens,
	directColors: ReadonlySet<string>,
	directHostColors: ReadonlySet<string>,
	directShadows: ReadonlySet<string>,
	directMaterials: ReadonlySet<string> = new Set(),
): { readonly colors: Set<string>; readonly shadows: Set<string>; readonly materials: Set<string> } => {
	// Reverse adjacency: dep -> dependents
	const colorDependents = new Map<string, Set<string>>()
	for (const [name, themed] of Object.entries(tokens.color)) {
		const deps = new Set<string>()
		collectColorRefs(themed.light, deps)
		collectColorRefs(themed.dark, deps)
		for (const dep of deps) {
			let set = colorDependents.get(dep)
			if (set === undefined) {
				set = new Set()
				colorDependents.set(dep, set)
			}
			set.add(name)
		}
	}

	const affectedColors = new Set<string>(directColors)
	const queue: string[] = [...directColors, ...[...directHostColors].map((h) => `host:${h}`)]
	const visited = new Set<string>(queue)
	while (queue.length > 0) {
		const cur = queue.shift()!
		const deps = colorDependents.get(cur)
		if (deps === undefined) continue
		for (const dep of deps) {
			affectedColors.add(dep)
			if (!visited.has(dep)) {
				visited.add(dep)
				queue.push(dep)
			}
		}
	}

	const affectedShadows = new Set<string>(directShadows)
	for (const [name, shadow] of Object.entries(tokens.shadow)) {
		if (affectedShadows.has(name)) continue
		const norm = normalizeShadowToken(shadow)
		const deps = new Set<string>()
		for (const layer of norm.light) collectColorValueRefs(layer.color, deps)
		for (const layer of norm.dark) collectColorValueRefs(layer.color, deps)
		for (const dep of deps) {
			if (affectedColors.has(dep) || (dep.startsWith("host:") && directHostColors.has(dep.slice(5)))) {
				affectedShadows.add(name)
				break
			}
		}
	}

	const materials = new Set(directMaterials)
	for (const [name, material] of Object.entries(tokens.material ?? {})) {
		const deps = new Set<string>()
		collectColorValueRefs(material.fallback, deps)
		for (const dep of deps)
			if (affectedColors.has(dep) || (dep.startsWith("host:") && directHostColors.has(dep.slice(5))))
				materials.add(name)
	}
	return { colors: affectedColors, shadows: affectedShadows, materials }
}

/**
 * Resolves the entire surface inheritance graph of a `StyleSystem`:
 * validates no cycles, computes transitive token closures, and applies `extend`/`replace` recipe overrides.
 */
export const resolveSurfaceGraph = (system: StyleSystem): ResolvedSurfaceGraph => {
	if (!system.name.trim()) throw Error("Empty system name")
	const rootRecipes = new Map<string, AnyRecipe>()
	for (const raw of system.recipes) {
		const norm = normalizeRecipe(raw)
		if (rootRecipes.has(targetKey(norm.target))) throw Error("Duplicate target " + targetKey(norm.target))
		rootRecipes.set(targetKey(norm.target), norm)
	}

	const surfaceDefs = new Map<string, Surface>()
	for (const s of system.surfaces ?? []) {
		if (!s.name.trim()) throw Error("Empty surface name")
		if (surfaceDefs.has(s.name)) throw new Error(`Duplicate surface name: "${s.name}"`)
		surfaceDefs.set(s.name, s)
	}

	const resolved = new Map<string, ResolvedSurface>()
	const resolving = new Set<string>()

	const allAffectedColors = new Set<string>()
	const allAffectedMaterials = new Set<string>()
	const allAffectedShadows = new Set<string>()
	const allAffectedHostColors = new Set<string>()
	const allAffectedSpace = new Set<string>()
	const allAffectedRadius = new Set<string>()
	const allAffectedText = new Set<string>()
	const allAffectedDuration = new Set<string>()

	const resolveOne = (name: string): ResolvedSurface => {
		const cached = resolved.get(name)
		if (cached !== undefined) return cached
		if (resolving.has(name)) throw new Error(`Circular surface inheritance involving "${name}"`)
		const def = surfaceDefs.get(name)
		if (def === undefined) throw new Error(`Unknown parent surface "${name}"`)

		resolving.add(name)
		const parent = def.extends !== undefined ? resolveOne(def.extends) : undefined
		resolving.delete(name)

		const baseTokens = parent?.tokens ?? system.tokens
		const nextColor: Record<string, ThemedColor<string, string>> = { ...baseTokens.color }
		const nextHostColor: Record<string, HostColorSpec> = { ...(baseTokens.hostColor ?? {}) }
		const nextSpace: Record<string, number> = { ...baseTokens.space }
		const nextRadius: Record<string, number> = { ...baseTokens.radius }
		const nextText: Record<string, TypeRole> = { ...baseTokens.text }
		const nextMaterial: Record<string, MaterialToken> = { ...baseTokens.material }
		const nextShadow: Record<string, ShadowToken<string, string>> = { ...baseTokens.shadow }
		const nextDuration: Record<string, number> = { ...baseTokens.duration }

		const directColors = new Set<string>(parent?.affectedColors ?? [])
		const directHostColors = new Set<string>(parent?.overriddenHostColors ?? [])
		const directMaterials = new Set<string>(parent?.affectedMaterials ?? [])
		const directShadows = new Set<string>(parent?.affectedShadows ?? [])
		const overriddenSpace = new Set<string>(parent?.overriddenSpace ?? [])
		const overriddenRadius = new Set<string>(parent?.overriddenRadius ?? [])
		const overriddenText = new Set<string>(parent?.overriddenText ?? [])
		const overriddenDuration = new Set<string>(parent?.overriddenDuration ?? [])

		for (const [k, v] of Object.entries(def.tokens?.color ?? {})) {
			if (v === undefined) continue
			nextColor[k] = toThemedColor(v)
			directColors.add(k)
		}
		for (const [k, v] of Object.entries(def.tokens?.hostColor ?? {})) {
			if (v === undefined) continue
			nextHostColor[k] = v
			directHostColors.add(k)
		}
		for (const [k, v] of Object.entries(def.tokens?.space ?? {})) {
			if (v === undefined) continue
			nextSpace[k] = v
			overriddenSpace.add(k)
		}
		for (const [k, v] of Object.entries(def.tokens?.radius ?? {})) {
			if (v === undefined) continue
			nextRadius[k] = v
			overriddenRadius.add(k)
		}
		for (const [k, v] of Object.entries(def.tokens?.text ?? {})) {
			if (v === undefined) continue
			nextText[k] = v
			overriddenText.add(k)
		}
		for (const [k, v] of Object.entries(def.tokens?.material ?? {})) {
			if (v === undefined) continue
			nextMaterial[k] = v
			directMaterials.add(k)
		}
		for (const [k, v] of Object.entries(def.tokens?.shadow ?? {})) {
			if (v === undefined) continue
			nextShadow[k] = v
			directShadows.add(k)
		}
		for (const [k, v] of Object.entries(def.tokens?.duration ?? {})) {
			if (v === undefined) continue
			nextDuration[k] = v
			overriddenDuration.add(k)
		}

		const tokens: Tokens = {
			...baseTokens,
			color: nextColor,
			...(Object.keys(nextHostColor).length > 0 ? { hostColor: nextHostColor } : {}),
			space: nextSpace,
			radius: nextRadius,
			text: nextText,
			...(Object.keys(nextMaterial).length ? { material: nextMaterial } : {}),
			shadow: nextShadow,
			duration: nextDuration,
		}

		const affected = computeAffectedTokens(
			tokens,
			directColors,
			directHostColors,
			directShadows,
			directMaterials,
		)

		const recipes = new Map<string, AnyRecipe>(parent?.recipes ?? rootRecipes)
		const overriddenRecipeKeys = new Set<string>(parent?.overriddenRecipeKeys ?? [])

		for (const override of def.recipes ?? []) {
			const key = targetKey(override.target)
			if (override.mode === "replace") {
				recipes.set(key, normalizeRecipe({ ...override.recipe, target: override.target }))
				overriddenRecipeKeys.add(key)
			} else {
				const existing = recipes.get(key)
				if (existing === undefined) {
					throw new Error(
						`Surface "${name}" extends unknown target "${key}". Use mode: "replace" to define a surface-only target.`,
					)
				}
				recipes.set(key, mergeRecipePatch(existing, override.patch))
				overriddenRecipeKeys.add(key)
			}
		}

		for (const c of affected.colors) allAffectedColors.add(c)
		for (const m of affected.materials) allAffectedMaterials.add(m)
		for (const s of affected.shadows) allAffectedShadows.add(s)
		for (const h of directHostColors) allAffectedHostColors.add(h)
		for (const sp of overriddenSpace) allAffectedSpace.add(sp)
		for (const r of overriddenRadius) allAffectedRadius.add(r)
		for (const t of overriddenText) allAffectedText.add(t)
		for (const d of overriddenDuration) allAffectedDuration.add(d)

		const colorScheme = def.colorScheme ?? parent?.colorScheme
		const entry: ResolvedSurface = {
			name,
			ancestry: [...(parent?.ancestry ?? []), name],
			...(colorScheme !== undefined && { colorScheme }),
			tokens,
			affectedColors: affected.colors,
			affectedMaterials: affected.materials,
			affectedShadows: affected.shadows,
			overriddenHostColors: directHostColors,
			overriddenSpace,
			overriddenRadius,
			overriddenText,
			overriddenDuration,
			recipes,
			overriddenRecipeKeys,
		}
		resolved.set(name, entry)
		return entry
	}

	for (const s of system.surfaces ?? []) resolveOne(s.name)

	return {
		rootTokens: system.tokens,
		rootRecipes,
		surfaces: resolved,
		allAffectedColors,
		allAffectedMaterials,
		allAffectedShadows,
		allAffectedHostColors,
		allAffectedSpace,
		allAffectedRadius,
		allAffectedText,
		allAffectedDuration,
	}
}
