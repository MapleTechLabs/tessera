/**
 * `DesignSystem.make(tokens, config)` — Strict, token-closed design system enforcement.
 *
 * Unlike the unrestricted `style()` / `createStyles()` primitives, a `DesignSystem` binds every
 * style, variant, layout override, and theme to one specific `TokenSystem` + nominal `Brand`:
 *
 * - **Closed token domain (compile-time + runtime):** forbids raw hex/oklch colors, raw px spacing
 *   or radii, raw `fontSize`/`lineHeight`/`letterSpacing`, raw shadows, raw border widths, raw ms
 *   transitions, inline `light`/`dark` blocks, `host.web` escape hatches, and foreign token systems.
 * - **Named scales (`size`, `opacity`, `scale`, `zIndex`, `focusRing`):** eliminate magic numbers
 *   like `height: 36`, `opacity: 0.5`, `scale: 0.98`, or `{ width: 2, offset: 2 }` with zero wire changes.
 * - **Layout-only overrides (`ds.layout(...)`):** produce `LayoutStyle<Brand>` values that components
 *   can accept without letting callers repaint `background`, `color`, `radius`, `shadow`, or typography.
 * - **Runtime auditing (`ds.validateStyle`, `ds.assertStyle`):** catches `as any` bypasses in tests
 *   and `WebHost.layer({ designSystem: ds })`.
 */
import { StyleContractError, type StyleIssue } from "./errors.ts"
import {
	composeStyles as rawComposeStyles,
	defineStyle,
	dynamic as rawDynamic,
	EMPTY_STYLE,
	getStyleSystem,
	isRegisteredLayoutStyle,
	isStyle,
	registerLayoutStyle,
	registerStyleSystem,
	style as rawStyle,
	variants as rawVariants,
	type CanonicalDeclarations,
	type DynamicStyleDeclarations,
	type Style,
	type StyleDef,
} from "./style.ts"
import {
	getThemeData,
	isTheme,
	Theme,
	type ThemeOverridesInput,
} from "./theme.ts"
import { getTokenData, getTokenRefOwner, type TokenSchema, type TokenSystem } from "./tokens.ts"
import {
	isTokenRef,
	linearGradient as rawLinearGradient,
	neg as rawNeg,
	type FocusRingDef,
	type NegLength,
	type Percent,
	type TokenCategory,
	type TokenRef,
} from "./values.ts"
import {
	type BrandedTokenRef,
	type BrandedTokenSystem,
	type ScaleCategory,
	type ScaleRef,
	type ScaleRefMap,
	type ScaleSchema,
	type FocusRingScaleDef,
	type DesignSystemScalesInput,
	type ExtractScaleSchema,
	type BrandedNegLength,
	type BrandedLinearGradient,
	type BrandedStyle,
	type LayoutStyle,
	type BrandedStyleInput,
	type LayoutStyleInput,
	type BrandedTheme,
	type StrictColor,
	type StrictStyleDef,
	type StrictLayoutDef,
	MeasuredLength,
	type StrictDynamicDeclarations,
	type StrictStyleEntryInput,
	type StrictVariantMap,
	type StrictVariantsDef,
	type BrandedVariantStyle,
	type BrandedDynamicStyle,
	type StrictStyleSheetInput,
	type CompiledBrandedStyleSheet,
	type DesignSystemConfig,
	type DesignSystem as DesignSystemOf,
	type AnyDesignSystem,
} from "./designSystemTypes.ts"

export * from "./designSystemTypes.ts"

// ---------------------------------------------------------------------------
// Internal Scale Registry & Runtime Enforcement
// ---------------------------------------------------------------------------

interface ScaleEntry {
	readonly systemTag: object
	readonly category: ScaleCategory
	readonly name: string
	readonly value: unknown
}

const scaleRegistry = new WeakMap<object, ScaleEntry>()
const gradientSystemMap = new WeakMap<object, object>()
const callableSystemMap = new WeakMap<object, object>()
const dsTagMap = new WeakMap<object, object>()

const getScaleEntry = (value: unknown): ScaleEntry | undefined =>
	typeof value === "object" && value !== null ? scaleRegistry.get(value) : undefined

const isPercent = (v: unknown): v is Percent =>
	typeof v === "string" && /^-?\d+(?:\.\d+)?%$/.test(v)

const COLOR_KEYS = new Set([
	"background",
	"backgroundOverlay",
	"color",
	"borderColor",
	"divideColor",
	"caretColor",
	"placeholderColor",
	"selectionBackground",
	"selectionColor",
])

const BORDER_EDGE_KEYS = new Set(["borderTop", "borderBottom", "borderStart", "borderEnd"])

const PADDING_SPACE_KEYS = new Set([
	"gap",
	"columnGap",
	"rowGap",
	"padding",
	"paddingX",
	"paddingY",
	"paddingTop",
	"paddingBottom",
	"paddingStart",
	"paddingEnd",
	"scrollPadding",
	"divideInsetStart",
	"divideInsetEnd",
])

const MARGIN_KEYS = new Set([
	"margin",
	"marginX",
	"marginY",
	"marginTop",
	"marginBottom",
	"marginStart",
	"marginEnd",
])

const SIZE_KEYS = new Set(["size", "width", "height", "minWidth", "minHeight"])
const MAX_SIZE_KEYS = new Set(["maxWidth", "maxHeight"])

const RADIUS_KEYS = new Set([
	"radius",
	"radiusTop",
	"radiusBottom",
	"radiusStart",
	"radiusEnd",
	"radiusTopStart",
	"radiusTopEnd",
	"radiusBottomStart",
	"radiusBottomEnd",
])

const LAYOUT_KEYS = new Set([
	"layout",
	"columns",
	"wrap",
	"align",
	"alignSelf",
	"justify",
	"gap",
	"columnGap",
	"rowGap",
	"grow",
	"shrink",
	"hidden",
	"size",
	"width",
	"height",
	"minWidth",
	"maxWidth",
	"minHeight",
	"maxHeight",
	"aspectRatio",
	"margin",
	"marginX",
	"marginY",
	"marginTop",
	"marginBottom",
	"marginStart",
	"marginEnd",
	"overflow",
	"scrollPadding",
	"scrollbar",
	"pin",
	"zIndex",
	"pointerEvents",
])

const DYNAMIC_KEYS = new Set([
	"width",
	"height",
	"minWidth",
	"maxWidth",
	"minHeight",
	"maxHeight",
	"aspectRatio",
	"grow",
	"shrink",
	"translateX",
	"translateY",
	"rotate",
	"scale",
	"opacity",
	"zIndex",
	"hidden",
	"pointerEvents",
])

const FORBIDDEN_RAW_KEYS = new Set(["fontSize", "lineHeight", "letterSpacing", "host", "rotate"])

const INTERACTION_BLOCKS = new Set(["hover", "focus", "focusWithin", "focusVisible", "press"])
const GROUP_SHORTCUT_BLOCKS = new Set(["groupHover", "groupPress", "groupFocusWithin", "groupSelected"])

/**
 * Create a strict, nominally-branded Design System bound to a `TokenSystem`.
 * Every style, variant, layout override, and theme created through the returned handle enforces
 * token-only styling at both compile time and runtime.
 */
function make<
	const Brand extends string,
	S extends TokenSchema,
	const ScIn extends DesignSystemScalesInput<S> | undefined = undefined,
>(
	tokens: TokenSystem<S>,
	config: DesignSystemConfig<Brand, S, ScIn>,
): DesignSystem<Brand, S, ExtractScaleSchema<ScIn>> {
	if (!config.name || !config.name.trim()) {
		throw new StyleContractError({ reason: "DesignSystem name must be a non-empty string" })
	}

	const brand = config.name
	const tokenData = getTokenData(tokens)
	const systemTag = Object.freeze({ brand, tokenId: tokenData.id })

	const assertTokenOwner = (ref: TokenRef<any, any>, expectedCat: readonly TokenCategory[], path: string) => {
		if (!isTokenRef(ref)) {
			throw new StyleContractError({
				reason: `[${brand}] ${path}: expected a ${expectedCat.join(" | ")} token from "${brand}", received raw value ${JSON.stringify(ref)}`,
			})
		}
		if (!expectedCat.includes(ref.$token)) {
			throw new StyleContractError({
				reason: `[${brand}] ${path}: expected a ${expectedCat.join(" | ")} token, received ${ref.$token} token "${ref.name}"`,
			})
		}
		if (getTokenRefOwner(ref) !== tokenData) {
			throw new StyleContractError({
				reason: `[${brand}] ${path}: token "${ref.$token}.${ref.name}" belongs to a different TokenSystem`,
			})
		}
	}

	// Build and validate named scales
	const makeScaleMap = <Cat extends ScaleCategory>(
		cat: Cat,
		defs: Readonly<Record<string, unknown>> | undefined,
		validate: (name: string, value: unknown) => unknown,
	): Record<string, ScaleRef<Brand, Cat, string>> => {
		const out: Record<string, ScaleRef<Brand, Cat, string>> = {}
		if (defs) {
			for (const [k, raw] of Object.entries(defs)) {
				if (raw === undefined) continue
				const normalized = validate(k, raw)
				const ref = Object.freeze({ $scale: cat, name: k }) as ScaleRef<Brand, Cat, string>
				scaleRegistry.set(ref, { systemTag, category: cat, name: k, value: normalized })
				out[k] = ref
			}
		}
		return Object.freeze(out)
	}

	const sizeMap = makeScaleMap("size", config.scales?.size, (k, v) => {
		if (typeof v === "number") {
			if (!Number.isFinite(v) || v < 0) {
				throw new StyleContractError({ reason: `[${brand}] scales.size.${k}: must be a finite number >= 0` })
			}
			return v
		}
		assertTokenOwner(v as TokenRef, ["space"], `scales.size.${k}`)
		return v
	})

	const opacityMap = makeScaleMap("opacity", config.scales?.opacity, (k, v) => {
		if (typeof v !== "number" || !Number.isFinite(v) || v < 0 || v > 1) {
			throw new StyleContractError({ reason: `[${brand}] scales.opacity.${k}: must be a finite number in 0..1` })
		}
		return v
	})

	const scaleMap = makeScaleMap("scale", config.scales?.scale, (k, v) => {
		if (typeof v !== "number" || !Number.isFinite(v) || v <= 0) {
			throw new StyleContractError({ reason: `[${brand}] scales.scale.${k}: must be a finite number > 0` })
		}
		return v
	})

	const zIndexMap = makeScaleMap("zIndex", config.scales?.zIndex, (k, v) => {
		if (typeof v !== "number" || !Number.isFinite(v)) {
			throw new StyleContractError({ reason: `[${brand}] scales.zIndex.${k}: must be a finite number` })
		}
		return v
	})

	const focusRingMap = makeScaleMap("focusRing", config.scales?.focusRing, (k, v) => {
		if (!v || typeof v !== "object") {
			throw new StyleContractError({ reason: `[${brand}] scales.focusRing.${k}: expected focusRing definition` })
		}
		const fr = v as FocusRingScaleDef<S>
		assertTokenOwner(fr.color, ["color", "hostColor"], `scales.focusRing.${k}.color`)
		if (typeof fr.width !== "number" || !Number.isFinite(fr.width) || fr.width < 0) {
			throw new StyleContractError({ reason: `[${brand}] scales.focusRing.${k}.width: must be finite >= 0` })
		}
		if (fr.offset !== undefined && (typeof fr.offset !== "number" || !Number.isFinite(fr.offset))) {
			throw new StyleContractError({ reason: `[${brand}] scales.focusRing.${k}.offset: must be finite` })
		}
		const resolved: FocusRingDef = {
			color: fr.color,
			width: fr.width,
			...(fr.offset !== undefined ? { offset: fr.offset } : {}),
		}
		return resolved
	})

	const unwrapScale = (value: unknown, cat: ScaleCategory, path: string): unknown => {
		const entry = getScaleEntry(value)
		if (!entry || entry.systemTag !== systemTag || entry.category !== cat) {
			throw new StyleContractError({
				reason: `[${brand}] ${path}: expected a "${brand}" ${cat} scale token (e.g. ${brand}.${cat}.*), received ${JSON.stringify(value)}`,
			})
		}
		return entry.value
	}

	const checkStrictColor = (value: unknown, path: string): unknown => {
		if (value === null || value === "transparent") return value
		assertTokenOwner(value as TokenRef, ["color", "hostColor"], path)
		return value
	}

	const checkStrictSpace = (value: unknown, path: string, allowNeg: boolean): unknown => {
		if (value === null) return null
		if (allowNeg && typeof value === "object" && value !== null && (value as NegLength).$op === "neg") {
			assertTokenOwner((value as NegLength).token, ["space"], `${path}.token`)
			return value
		}
		assertTokenOwner(value as TokenRef, ["space"], path)
		return value
	}

	const checkStrictSize = (value: unknown, path: string, kind: "size" | "max"): unknown => {
		if (value === null) return null
		if (value === "full" || (kind === "size" ? value === "auto" : value === "none") || isPercent(value)) {
			return value
		}
		const scaleEntry = getScaleEntry(value)
		if (scaleEntry) {
			if (scaleEntry.systemTag !== systemTag || scaleEntry.category !== "size") {
				throw new StyleContractError({
					reason: `[${brand}] ${path}: scale ref belongs to a different DesignSystem or category`,
				})
			}
			return scaleEntry.value
		}
		assertTokenOwner(value as TokenRef, ["space"], path)
		return value
	}

	const unwrapDeclarations = (
		input: Readonly<Record<string, unknown>>,
		path: string,
		mode: "full" | "layout" | "dynamic",
	): Record<string, unknown> => {
		const out: Record<string, unknown> = {}
		for (const [key, value] of Object.entries(input)) {
			if (value === undefined) continue

			// Skip nested block keys here — handled by block walker
			if (
				INTERACTION_BLOCKS.has(key) ||
				GROUP_SHORTCUT_BLOCKS.has(key) ||
				key === "groups" ||
				key === "selected" ||
				key === "disabled" ||
				key === "compact" ||
				key === "regular" ||
				key === "reducedMotion"
			) {
				continue
			}

			if (key === "light" || key === "dark") {
				throw new StyleContractError({
					reason: `[${brand}] ${path}.${key}: inline light/dark blocks are forbidden in strict styles; define themed semantic colors in tokens instead`,
				})
			}

			if (mode === "layout" && !LAYOUT_KEYS.has(key)) {
				throw new StyleContractError({
					reason: `[${brand}] ${path}.${key}: property "${key}" is not allowed in layout-only styles (only layout, sizing, margins, overflow, pin, zIndex, and visibility are permitted)`,
				})
			}

			if (mode === "dynamic" && !DYNAMIC_KEYS.has(key)) {
				throw new StyleContractError({
					reason: `[${brand}] ${path}.${key}: property "${key}" is not allowed in strict dynamic() styles (geometry/transform/visibility only)`,
				})
			}

			if (mode !== "dynamic" && FORBIDDEN_RAW_KEYS.has(key)) {
				throw new StyleContractError({
					reason: `[${brand}] ${path}.${key}: raw "${key}" is forbidden in strict "${brand}" styles`,
				})
			}

			if (COLOR_KEYS.has(key)) {
				out[key] = checkStrictColor(value, `${path}.${key}`)
				continue
			}

			if (BORDER_EDGE_KEYS.has(key)) {
				if (value === null) {
					out[key] = null
				} else if (typeof value === "object" && "color" in (value as object) && !isTokenRef(value)) {
					const edge = value as { color: unknown; width?: unknown; style?: unknown }
					if (edge.width !== undefined && edge.width !== "none" && edge.width !== "hairline" && edge.width !== "thick") {
						throw new StyleContractError({
							reason: `[${brand}] ${path}.${key}.width: expected "none" | "hairline" | "thick", received ${JSON.stringify(edge.width)}`,
						})
					}
					out[key] = {
						...edge,
						color: checkStrictColor(edge.color, `${path}.${key}.color`),
					}
				} else {
					out[key] = checkStrictColor(value, `${path}.${key}`)
				}
				continue
			}

			if (key === "borderWidth") {
				if (value !== "none" && value !== "hairline" && value !== "thick") {
					throw new StyleContractError({
						reason: `[${brand}] ${path}.borderWidth: expected "none" | "hairline" | "thick", received ${JSON.stringify(value)}`,
					})
				}
				out[key] = value
				continue
			}

			if (key === "backgroundGradient") {
				if (value === null) {
					out[key] = null
				} else if (typeof value !== "object" || !gradientSystemMap.has(value) || gradientSystemMap.get(value) !== systemTag) {
					throw new StyleContractError({
						reason: `[${brand}] ${path}.backgroundGradient: must be created with ${brand}.linearGradient(...)`,
					})
				} else {
					out[key] = value
				}
				continue
			}

			if (PADDING_SPACE_KEYS.has(key)) {
				out[key] = checkStrictSpace(value, `${path}.${key}`, false)
				continue
			}

			if (MARGIN_KEYS.has(key)) {
				out[key] = checkStrictSpace(value, `${path}.${key}`, true)
				continue
			}

			if (mode === "dynamic" && (key === "width" || key === "height") && value instanceof MeasuredLength) {
				out[key] = value.value
				continue
			}

			if (SIZE_KEYS.has(key)) {
				out[key] = checkStrictSize(value, `${path}.${key}`, "size")
				continue
			}

			if (MAX_SIZE_KEYS.has(key)) {
				out[key] = checkStrictSize(value, `${path}.${key}`, "max")
				continue
			}

			if (RADIUS_KEYS.has(key)) {
				if (value === null) out[key] = null
				else {
					assertTokenOwner(value as TokenRef, ["radius"], `${path}.${key}`)
					out[key] = value
				}
				continue
			}

			if (key === "columns") {
				if (value === null || typeof value === "number") {
					out[key] = value
				} else if (typeof value === "object" && "minWidth" in (value as object)) {
					const g = value as { minWidth: unknown; mode?: "fill" | "fit" }
					out[key] = { ...g, minWidth: checkStrictSize(g.minWidth, `${path}.columns.minWidth`, "size") }
				} else {
					throw new StyleContractError({ reason: `[${brand}] ${path}.columns: invalid columns value` })
				}
				continue
			}

			if (key === "pin") {
				if (value === null || value === "fill") {
					out[key] = value
				} else if (typeof value === "object") {
					const p = value as Record<string, unknown>
					const nextPin: Record<string, unknown> = {}
					if ("anchor" in p) {
						nextPin.anchor = p.anchor
						if (p.offsetX !== undefined) nextPin.offsetX = checkStrictSpace(p.offsetX, `${path}.pin.offsetX`, true)
						if (p.offsetY !== undefined) nextPin.offsetY = checkStrictSpace(p.offsetY, `${path}.pin.offsetY`, true)
					} else {
						for (const side of ["top", "bottom", "start", "end"] as const) {
							if (p[side] !== undefined) nextPin[side] = checkStrictSpace(p[side], `${path}.pin.${side}`, true)
						}
					}
					out[key] = nextPin
				} else {
					throw new StyleContractError({ reason: `[${brand}] ${path}.pin: invalid pin value` })
				}
				continue
			}

			if (key === "material") {
				if (value === null) out[key] = null
				else {
					assertTokenOwner(value as TokenRef, ["material"], `${path}.material`)
					out[key] = value
				}
				continue
			}

			if (key === "shadow") {
				if (value === null) out[key] = null
				else {
					assertTokenOwner(value as TokenRef, ["shadow"], `${path}.shadow`)
					out[key] = value
				}
				continue
			}

			if (key === "ring") {
				if (value === null) out[key] = null
				else if (typeof value === "object") {
					const r = value as { color: unknown; width?: unknown; inset?: boolean }
					if (r.width !== undefined && r.width !== 1 && r.width !== 2) {
						throw new StyleContractError({ reason: `[${brand}] ${path}.ring.width: expected 1 or 2` })
					}
					out[key] = { ...r, color: checkStrictColor(r.color, `${path}.ring.color`) }
				} else {
					throw new StyleContractError({ reason: `[${brand}] ${path}.ring: invalid ring value` })
				}
				continue
			}

			if (key === "focusRing") {
				out[key] = value === null ? null : unwrapScale(value, "focusRing", `${path}.focusRing`)
				continue
			}

			if (key === "opacity") {
				if (mode === "dynamic" && typeof value === "number") {
					out[key] = value
				} else {
					out[key] = unwrapScale(value, "opacity", `${path}.opacity`)
				}
				continue
			}

			if (key === "scale") {
				if (value === null) out[key] = null
				else if (mode === "dynamic" && typeof value === "number") out[key] = value
				else out[key] = unwrapScale(value, "scale", `${path}.scale`)
				continue
			}

			if (key === "zIndex") {
				out[key] = value === null ? null : unwrapScale(value, "zIndex", `${path}.zIndex`)
				continue
			}

			if (key === "translateX" || key === "translateY") {
				if (value === null || isPercent(value) || (mode === "dynamic" && typeof value === "number")) {
					out[key] = value
				} else {
					out[key] = checkStrictSpace(value, `${path}.${key}`, true)
				}
				continue
			}

			if (key === "text") {
				assertTokenOwner(value as TokenRef, ["text"], `${path}.text`)
				out[key] = value
				continue
			}

			if (key === "font") {
				if (value === null) out[key] = null
				else {
					assertTokenOwner(value as TokenRef, ["font"], `${path}.font`)
					out[key] = value
				}
				continue
			}

			if (key === "fontWeight") {
				if (value === null) out[key] = null
				else {
					assertTokenOwner(value as TokenRef, ["weight"], `${path}.fontWeight`)
					out[key] = value
				}
				continue
			}

			if (key === "transition") {
				if (value === null) {
					out[key] = null
				} else if (isTokenRef(value)) {
					assertTokenOwner(value, ["duration"], `${path}.transition`)
					out[key] = value
				} else if (typeof value === "object") {
					const tr = value as { property?: unknown; duration?: unknown; easing?: unknown }
					assertTokenOwner(tr.duration as TokenRef, ["duration"], `${path}.transition.duration`)
					if (tr.easing !== undefined) {
						assertTokenOwner(tr.easing as TokenRef, ["easing"], `${path}.transition.easing`)
					}
					out[key] = tr
				} else {
					throw new StyleContractError({ reason: `[${brand}] ${path}.transition: must reference duration/easing tokens` })
				}
				continue
			}

			if (key === "motion") {
				if (typeof value !== "object" || value === null) {
					throw new StyleContractError({ reason: `[${brand}] ${path}.motion: expected motion map` })
				}
				const nextMotion: Record<string, unknown> = {}
				for (const [trigger, ref] of Object.entries(value as Record<string, unknown>)) {
					if (ref === undefined) continue
					if (ref === null) nextMotion[trigger] = null
					else {
						assertTokenOwner(ref as TokenRef, ["motion"], `${path}.motion.${trigger}`)
						nextMotion[trigger] = ref
					}
				}
				out[key] = nextMotion
				continue
			}

			// Remaining enum/boolean/structural properties (layout, align, justify, cursor, whiteSpace, etc.)
			out[key] = value
		}
		return out
	}

	const unwrapEnvBlock = (block: Readonly<Record<string, unknown>>, path: string): Record<string, unknown> => {
		const out = unwrapDeclarations(block, path, "full")
		for (const k of INTERACTION_BLOCKS) {
			if (block[k] !== undefined) {
				out[k] = unwrapDeclarations(block[k] as Record<string, unknown>, `${path}.${k}`, "full")
			}
		}
		for (const k of GROUP_SHORTCUT_BLOCKS) {
			if (block[k] !== undefined) {
				out[k] = unwrapDeclarations(block[k] as Record<string, unknown>, `${path}.${k}`, "full")
			}
		}
		if (block.groups !== undefined) {
			const nextGroups: Record<string, unknown> = {}
			for (const [gName, gVal] of Object.entries(block.groups as Record<string, unknown>)) {
				if (!gVal || typeof gVal !== "object") continue
				const gObj = gVal as Record<string, unknown>
				const nextG: Record<string, unknown> = {}
				for (const gk of ["hover", "press", "focusWithin"] as const) {
					if (gObj[gk] !== undefined) {
						nextG[gk] = unwrapDeclarations(gObj[gk] as Record<string, unknown>, `${path}.groups.${gName}.${gk}`, "full")
					}
				}
				if (gObj.selected !== undefined) {
					const selObj = gObj.selected as Record<string, unknown>
					const nextSel = unwrapDeclarations(selObj, `${path}.groups.${gName}.selected`, "full")
					if (selObj.hover !== undefined) {
						nextSel.hover = unwrapDeclarations(
							selObj.hover as Record<string, unknown>,
							`${path}.groups.${gName}.selected.hover`,
							"full",
						)
					}
					nextG.selected = nextSel
				}
				nextGroups[gName] = nextG
			}
			out.groups = nextGroups
		}
		if (block.selected !== undefined) {
			const selObj = block.selected as Record<string, unknown>
			const nextSel = unwrapDeclarations(selObj, `${path}.selected`, "full")
			for (const k of INTERACTION_BLOCKS) {
				if (selObj[k] !== undefined) {
					nextSel[k] = unwrapDeclarations(selObj[k] as Record<string, unknown>, `${path}.selected.${k}`, "full")
				}
			}
			out.selected = nextSel
		}
		if (block.disabled !== undefined) {
			out.disabled = unwrapDeclarations(block.disabled as Record<string, unknown>, `${path}.disabled`, "full")
		}
		return out
	}

	const stampStyle = <T extends Style>(s: T, isLayout = false): T => {
		registerStyleSystem(s, systemTag)
		if (isLayout) registerLayoutStyle(s)
		return s
	}

	const compileStrictStyle = (def: StrictStyleDef<Brand, S, ExtractScaleSchema<ScIn>>): BrandedStyle<Brand> =>
		stampStyle(defineStyle(() => unwrapStyle(def as unknown as Record<string, unknown>))) as BrandedStyle<Brand>

	const unwrapStyle = (raw: Readonly<Record<string, unknown>>): StyleDef => {
		const unwrapped = unwrapEnvBlock(raw, "style")
		if (raw.compact !== undefined) {
			unwrapped.compact = unwrapEnvBlock(raw.compact as Record<string, unknown>, "style.compact")
		}
		if (raw.regular !== undefined) {
			unwrapped.regular = unwrapEnvBlock(raw.regular as Record<string, unknown>, "style.regular")
		}
		if (raw.reducedMotion !== undefined) {
			const rm = raw.reducedMotion as Record<string, unknown>
			const nextRm = unwrapDeclarations(rm, "style.reducedMotion", "full")
			for (const k of INTERACTION_BLOCKS) {
				if (rm[k] !== undefined) {
					nextRm[k] = unwrapDeclarations(rm[k] as Record<string, unknown>, `style.reducedMotion.${k}`, "full")
				}
			}
			unwrapped.reducedMotion = nextRm
		}
		return unwrapped as StyleDef
	}

	const compileStrictLayout = (def: StrictLayoutDef<Brand, S, ExtractScaleSchema<ScIn>>): LayoutStyle<Brand> =>
		stampStyle(
			defineStyle(() => unwrapLayout(def as unknown as Record<string, unknown>)),
			true,
		) as LayoutStyle<Brand>

	const unwrapLayout = (raw: Readonly<Record<string, unknown>>): StyleDef => {
		const unwrapped = unwrapDeclarations(raw, "layout", "layout")
		if (raw.compact !== undefined) {
			unwrapped.compact = unwrapDeclarations(raw.compact as Record<string, unknown>, "layout.compact", "layout")
		}
		if (raw.regular !== undefined) {
			unwrapped.regular = unwrapDeclarations(raw.regular as Record<string, unknown>, "layout.regular", "layout")
		}
		return unwrapped as StyleDef
	}

	const toStrictStyle = (entry: StrictStyleEntryInput<Brand, S, ExtractScaleSchema<ScIn>>): BrandedStyle<Brand> => {
		if (isStyle(entry)) {
			assertStyle(entry, "variants")
			return entry as BrandedStyle<Brand>
		}
		return compileStrictStyle(entry)
	}

	const compileStrictVariants = <const V extends StrictVariantMap<Brand, S, ExtractScaleSchema<ScIn>>>(
		def: StrictVariantsDef<Brand, S, ExtractScaleSchema<ScIn>, V>,
	): BrandedVariantStyle<Brand, V> => {
		const compiledVariants: Record<string, Record<string, Style>> = {}
		for (const [axis, opts] of Object.entries(def.variants)) {
			const compiledAxis: Record<string, Style> = {}
			for (const [opt, optDef] of Object.entries(opts)) {
				compiledAxis[opt] = toStrictStyle(optDef)
			}
			compiledVariants[axis] = compiledAxis
		}
		const base = def.base ? toStrictStyle(def.base) : stampStyle(rawStyle({}))
		const inner = rawVariants({
			base,
			variants: compiledVariants,
			...(def.defaultVariants !== undefined ? { defaultVariants: def.defaultVariants as any } : {}),
			...(def.compoundVariants !== undefined
				? {
						compoundVariants: def.compoundVariants.map((c) => ({
							when: c.when as any,
							style: toStrictStyle(c.style),
						})),
					}
				: {}),
		})
		callableSystemMap.set(inner, systemTag)
		return inner as unknown as BrandedVariantStyle<Brand, V>
	}

	const compileStrictDynamic = (<Args extends readonly unknown[]>(
		first:
			| ((...args: Args) => StrictDynamicDeclarations<Brand, S, ExtractScaleSchema<ScIn>>)
			| StrictStyleEntryInput<Brand, S, ExtractScaleSchema<ScIn>>,
		second?: (...args: Args) => StrictDynamicDeclarations<Brand, S, ExtractScaleSchema<ScIn>>,
	): BrandedDynamicStyle<Brand, Args> => {
		const staticBase = typeof first === "function" ? undefined : toStrictStyle(first)
		const fn = (typeof first === "function" ? first : second!) as (
			...args: Args
		) => StrictDynamicDeclarations<Brand, S, ExtractScaleSchema<ScIn>>
		const inner = rawDynamic((...args: Args) => {
			const res = fn(...args) as unknown as Record<string, unknown>
			return unwrapDeclarations(res, "dynamic", "dynamic") as DynamicStyleDeclarations
		})
		const wrapped = ((...args: Args): BrandedStyle<Brand> => {
			const dyn = stampStyle(inner(...args))
			return (staticBase ? rawComposeStyles(staticBase, dyn) : dyn) as BrandedStyle<Brand>
		}) as BrandedDynamicStyle<Brand, Args>
		const branded = Object.assign(wrapped, {
			$dynamic: true as const,
			...(staticBase ? { base: staticBase } : {}),
		})
		callableSystemMap.set(branded, systemTag)
		return branded
	}) as DesignSystem<Brand, S, ExtractScaleSchema<ScIn>>["dynamic"]

	const compileStrictStyles = <const M extends StrictStyleSheetInput<Brand, S, ExtractScaleSchema<ScIn>>>(
		sheet: M,
	): CompiledBrandedStyleSheet<Brand, M> => {
		const out: Record<string, unknown> = {}
		for (const [k, v] of Object.entries(sheet)) {
			if (isStyle(v)) {
				assertStyle(v, k)
				out[k] = v
			} else if (typeof v === "function" && ("$variants" in v || "$dynamic" in v)) {
				if (callableSystemMap.get(v) !== systemTag) {
					throw new StyleContractError({
						reason: `[${brand}] ${k}: variants()/dynamic() entry must be created via ${brand}.variants() / ${brand}.dynamic()`,
					})
				}
				out[k] = v
			} else {
				out[k] = compileStrictStyle(v as StrictStyleDef<Brand, S, ExtractScaleSchema<ScIn>>)
			}
		}
		return Object.freeze(out) as CompiledBrandedStyleSheet<Brand, M>
	}

	const composeBranded = (...inputs: readonly BrandedStyleInput<Brand>[]): BrandedStyle<Brand> => {
		const walk = (item: BrandedStyleInput<Brand>) => {
			if (!item) return
			if (Array.isArray(item)) {
				for (const c of item) walk(c)
			} else {
				assertStyle(item, "composeStyles")
			}
		}
		for (const item of inputs) walk(item)
		const composed = rawComposeStyles(...inputs)
		if (composed === EMPTY_STYLE) return stampStyle(rawStyle({})) as BrandedStyle<Brand>
		return composed as BrandedStyle<Brand>
	}

	const composeLayoutOnly = (...inputs: readonly LayoutStyleInput<Brand>[]): LayoutStyle<Brand> => {
		const walk = (item: LayoutStyleInput<Brand>) => {
			if (!item) return
			if (Array.isArray(item)) {
				for (const c of item) walk(c)
			} else {
				assertStyle(item, "composeLayout")
				if (!isRegisteredLayoutStyle(item as Style)) {
					throw new StyleContractError({
						reason: `[${brand}] composeLayout: received a non-layout style; use ${brand}.layout(...) for layout overrides`,
					})
				}
			}
		}
		for (const item of inputs) walk(item)
		const composed = rawComposeStyles(...inputs)
		if (composed === EMPTY_STYLE) return stampStyle(rawStyle({}), true) as LayoutStyle<Brand>
		return composed as LayoutStyle<Brand>
	}

	const createBrandedTheme = <const Name extends string = string>(
		overrides: ThemeOverridesInput<S, Name>,
	): BrandedTheme<Brand, S> => {
		const theme = Theme.make(tokens, overrides)
		return theme as unknown as BrandedTheme<Brand, S>
	}

	const extendBrandedTheme = <const Name extends string = string>(
		base: BrandedTheme<Brand, S>,
		overrides: ThemeOverridesInput<S, Name>,
	): BrandedTheme<Brand, S> => {
		assertTheme(base, "extendTheme")
		return base.extend(overrides)
	}

	const validateStyle = (value: unknown, path = "style"): readonly StyleIssue[] => {
		const issues: StyleIssue[] = []
		if (!isStyle(value)) {
			issues.push({ _tag: "InvalidValue", path, reason: `expected a "${brand}" Style` })
			return issues
		}
		if (value === EMPTY_STYLE) return issues
		if (getStyleSystem(value) !== systemTag) {
			issues.push({
				_tag: "InvalidValue",
				path,
				reason: `style was not created by "${brand}" design system (raw style() or foreign design system is forbidden)`,
			})
			return issues
		}
		// In production a style is made here at the latest, and may turn out to be wrong.
		let entries: Style["entries"]
		try {
			entries = value.entries
		} catch (error) {
			issues.push({ _tag: "InvalidValue", path, reason: error instanceof Error ? error.message : String(error) })
			return issues
		}
		// Defense-in-depth: also inspect every canonical declaration for host/scheme escapes
		for (const entry of entries) {
			if (entry.condition.scheme !== undefined) {
				issues.push({
					_tag: "InvalidValue",
					path: `${path}.${entry.key}`,
					reason: `inline color-scheme block is forbidden in "${brand}"`,
				})
			}
			const decls = entry.declarations as CanonicalDeclarations
			if (decls.host !== undefined) {
				issues.push({
					_tag: "InvalidValue",
					path: `${path}.host`,
					reason: `host escape hatches are forbidden in "${brand}"`,
				})
			}
		}
		return issues
	}

	const assertStyle = (value: unknown, path = "style"): void => {
		const issues = validateStyle(value, path)
		if (issues.length > 0) {
			throw new StyleContractError({
				reason: `[${brand}] ${issues.map((i) => `${i.path}: ${i._tag === "InvalidValue" ? i.reason : i._tag}`).join("; ")}`,
			})
		}
	}

	const validateTheme = (value: unknown, path = "theme"): readonly StyleIssue[] => {
		if (!isTheme(value)) {
			return [{ _tag: "InvalidValue", path, reason: `expected a "${brand}" Theme` }]
		}
		const td = getThemeData(value)
		if (td.root !== tokenData) {
			return [{ _tag: "InvalidValue", path, reason: `theme "${td.name}" belongs to a different TokenSystem than "${brand}"` }]
		}
		return []
	}

	const assertTheme = (value: unknown, path = "theme"): void => {
		const issues = validateTheme(value, path)
		if (issues.length > 0) {
			throw new StyleContractError({
				reason: `[${brand}] ${issues.map((i) => `${i.path}: ${i._tag === "InvalidValue" ? i.reason : i._tag}`).join("; ")}`,
			})
		}
	}

	const ds: DesignSystem<Brand, S, ExtractScaleSchema<ScIn>> = Object.freeze({
		$designSystem: true as const,
		name: brand,
		id: `${brand}:${tokenData.id}`,
		tokens: tokens as unknown as BrandedTokenSystem<Brand, S>,
		rawTokens: tokens,
		size: sizeMap as ScaleRefMap<Brand, "size", ExtractScaleSchema<ScIn>["size"]>,
		opacity: opacityMap as ScaleRefMap<Brand, "opacity", ExtractScaleSchema<ScIn>["opacity"]>,
		scale: scaleMap as ScaleRefMap<Brand, "scale", ExtractScaleSchema<ScIn>["scale"]>,
		zIndex: zIndexMap as ScaleRefMap<Brand, "zIndex", ExtractScaleSchema<ScIn>["zIndex"]>,
		focusRing: focusRingMap as ScaleRefMap<Brand, "focusRing", ExtractScaleSchema<ScIn>["focusRing"]>,

		neg: <K extends S["space"]>(token: BrandedTokenRef<Brand, "space", K>) => {
			assertTokenOwner(token, ["space"], "neg")
			return rawNeg(token) as BrandedNegLength<Brand, K>
		},
		linearGradient: (
			angle: number,
			...stops: readonly (StrictColor<Brand, S> | readonly [StrictColor<Brand, S>, number])[]
		) => {
			for (let i = 0; i < stops.length; i++) {
				const s = stops[i]!
				const col = Array.isArray(s) ? s[0] : s
				checkStrictColor(col, `linearGradient.stops[${i}]`)
			}
			const grad = rawLinearGradient(angle, ...(stops as any)) as BrandedLinearGradient<Brand>
			gradientSystemMap.set(grad, systemTag)
			return grad
		},

		style: compileStrictStyle,
		layout: compileStrictLayout,
		variants: compileStrictVariants,
		dynamic: compileStrictDynamic,
		createStyles: compileStrictStyles,
		composeStyles: composeBranded,
		composeLayout: composeLayoutOnly,
		createTheme: createBrandedTheme,
		extendTheme: extendBrandedTheme,

		isStyle: (u: unknown): u is BrandedStyle<Brand> => isStyle(u) && getStyleSystem(u) === systemTag,
		isLayoutStyle: (u: unknown): u is LayoutStyle<Brand> =>
			isStyle(u) && getStyleSystem(u) === systemTag && isRegisteredLayoutStyle(u),
		isTheme: (u: unknown): u is BrandedTheme<Brand, S> => isTheme(u) && getThemeData(u).root === tokenData,
		validateStyle,
		assertStyle,
		validateTheme,
		assertTheme,
	})

	dsTagMap.set(ds, systemTag)
	return ds
}

/** `DesignSystem.make(tokens, config)`: styles and themes that take nothing but the system's tokens. */
export const DesignSystem = { make } as const
export type DesignSystem<
	Brand extends string = string,
	S extends TokenSchema = TokenSchema,
	Sc extends ScaleSchema = ScaleSchema,
> = DesignSystemOf<Brand, S, Sc>
