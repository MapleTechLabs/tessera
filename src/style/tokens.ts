/**
 * `Tokens.make(...)` & `.extend((t, p) => ...)`:
 *
 * - Returns a `TokenSystem<S>` whose properties are strongly-typed `TokenRef`s (`t.color.fg`, `t.space[2]`).
 * - Erases raw token values from the TypeScript return type (keeping flat string-literal unions only),
 *   so arbitrarily long `.extend()` chains stay O(1) in `.d.ts` output and never hit TS7056.
 * - Keeps raw `palette` separate from semantic `color` tokens (usable in `.extend((t, p) => ...)` only).
 * - Tracks owning `TokenSystem` metadata in a module-private `WeakMap` (zero private symbol leaks).
 */
import { Effect, Result } from "effect"
import { parseColor } from "./color.ts"
import { StyleValidationError, type StyleIssue } from "./errors.ts"
import {
	hashString,
	isColorOp,
	isThemedColor,
	isTokenRef,
	stableJson,
	type ColorInput,
	type ColorLiteral,
	type HostColorDef,
	type HostSchemeDef,
	type KeyString,
	type KeyframeStop,
	type MaterialDef,
	type MotionDef,
	type Opt,
	type ShadowLayer,
	type TextTokenDef,
	type ThemedShadow,
	type TokenCategory,
	type TokenRef,
	type TypeMetrics,
} from "./values.ts"

export interface TokenSchema {
	readonly palette: string
	readonly color: string
	readonly hostColor: string
	readonly hostScheme: string
	readonly space: string
	readonly radius: string
	readonly duration: string
	readonly easing: string
	readonly weight: string
	readonly text: string
	readonly shadow: string
	readonly material: string
	readonly keyframes: string
	readonly motion: string
}

export type MergeSchema<A extends TokenSchema, B extends Partial<TokenSchema>> = {
	readonly [K in keyof TokenSchema]: A[K] | (K extends keyof B ? Exclude<B[K], undefined> : never)
}

export interface FontInput {
	readonly sans?: string | undefined
	readonly mono?: string | undefined
	readonly features?: string | undefined
	readonly weight?: Readonly<Record<string, number>> | undefined
}

export interface TokenDefinitions {
	readonly palette?: Readonly<Record<string, ColorLiteral>> | undefined
	readonly hostColor?: Readonly<Record<string, HostColorDef>> | undefined
	readonly hostScheme?: Readonly<Record<string, HostSchemeDef>> | undefined
	readonly color?: Readonly<Record<string, ColorInput>> | undefined
	readonly space?: Readonly<Record<string | number, number>> | undefined
	readonly radius?: Readonly<Record<string | number, number>> | undefined
	readonly duration?: Readonly<Record<string, number>> | undefined
	readonly easing?: Readonly<Record<string, readonly [number, number, number, number]>> | undefined
	readonly font?: FontInput | undefined
	readonly weight?: Readonly<Record<string, number>> | undefined
	readonly text?: Readonly<Record<string, TextTokenDef>> | undefined
	readonly shadow?: Readonly<Record<string, ThemedShadow<ColorInput>>> | undefined
	readonly material?: Readonly<Record<string, MaterialDef<ColorInput>>> | undefined
	readonly keyframes?: Readonly<Record<string, readonly KeyframeStop[]>> | undefined
	readonly motion?: Readonly<Record<string, MotionDef>> | undefined
	readonly breakpoint?: { readonly regular?: number | undefined } | undefined
	readonly reducedMotion?: "instant" | "none" | undefined
}

type ExtractSchema<D extends TokenDefinitions> = {
	readonly palette: KeyString<D["palette"]>
	readonly color: KeyString<D["color"]>
	readonly hostColor: KeyString<D["hostColor"]>
	readonly hostScheme: KeyString<D["hostScheme"]>
	readonly space: KeyString<D["space"]>
	readonly radius: KeyString<D["radius"]>
	readonly duration: KeyString<D["duration"]>
	readonly easing: KeyString<D["easing"]>
	readonly weight:
		| KeyString<D["weight"]>
		| (D["font"] extends { readonly weight?: infer W } ? KeyString<W> : never)
	readonly text: KeyString<D["text"]>
	readonly shadow: KeyString<D["shadow"]>
	readonly material: KeyString<D["material"]>
	readonly keyframes: KeyString<D["keyframes"]>
	readonly motion: KeyString<D["motion"]>
}

type RefMap<Cat extends TokenCategory, Keys extends string> = {
	readonly [K in Keys]: TokenRef<Cat, K>
}

export interface TokenSystem<S extends TokenSchema = TokenSchema> {
	readonly $tokens: true
	readonly id: string
	readonly color: RefMap<"color", S["color"]>
	readonly hostColor: RefMap<"hostColor", S["hostColor"]>
	readonly hostScheme: RefMap<"hostScheme", S["hostScheme"]>
	readonly space: RefMap<"space", S["space"]>
	readonly radius: RefMap<"radius", S["radius"]>
	readonly duration: RefMap<"duration", S["duration"]>
	readonly easing: RefMap<"easing", S["easing"]>
	readonly font: {
		readonly sans: TokenRef<"font", "sans">
		readonly mono: TokenRef<"font", "mono">
	}
	readonly weight: RefMap<"weight", S["weight"]>
	readonly text: RefMap<"text", S["text"]>
	readonly shadow: RefMap<"shadow", S["shadow"]>
	readonly material: RefMap<"material", S["material"]>
	readonly keyframes: RefMap<"keyframes", S["keyframes"]>
	readonly motion: RefMap<"motion", S["motion"]>
	readonly extend: <const D extends TokenDefinitions>(
		ext: D | ((tokens: TokenSystem<S>, palette: RefMap<"palette", S["palette"]>) => D),
	) => TokenSystem<MergeSchema<S, ExtractSchema<D>>>
}

/** Normalized runtime representation of a `TokenSystem` (stored privately in a WeakMap). */
export interface NormalizedTextToken {
	readonly compact: TypeMetrics
	readonly regular: TypeMetrics
	readonly font?: "sans" | "mono" | undefined
	readonly weight?: TokenRef<"weight", string> | number | undefined
	readonly uppercase?: boolean | undefined
	readonly numeric?: boolean | undefined
}

export interface NormalizedShadowToken {
	readonly light: readonly ShadowLayer<ColorInput>[]
	readonly dark: readonly ShadowLayer<ColorInput>[]
}

export interface TokenSystemData {
	readonly id: string
	readonly palette: Readonly<Record<string, ColorLiteral>>
	readonly hostColor: Readonly<Record<string, HostColorDef>>
	readonly hostScheme: Readonly<Record<string, HostSchemeDef>>
	readonly color: Readonly<Record<string, ColorInput>>
	readonly space: Readonly<Record<string, number>>
	readonly radius: Readonly<Record<string, number>>
	readonly duration: Readonly<Record<string, number>>
	readonly easing: Readonly<Record<string, readonly [number, number, number, number]>>
	readonly font: {
		readonly sans: string
		readonly mono: string
		readonly features?: string | undefined
	}
	readonly weight: Readonly<Record<string, number>>
	readonly text: Readonly<Record<string, NormalizedTextToken>>
	readonly shadow: Readonly<Record<string, NormalizedShadowToken>>
	readonly material: Readonly<Record<string, MaterialDef<ColorInput>>>
	readonly keyframes: Readonly<Record<string, readonly KeyframeStop[]>>
	readonly motion: Readonly<Record<string, MotionDef>>
	readonly regularBreakpoint: number
	readonly reducedMotion: "instant" | "none"
	/** Reverse dependency graph: `category:name` -> dependent `category:name` keys. */
	readonly reverseDeps: ReadonlyMap<string, ReadonlySet<string>>
}

const tokenDataMap = new WeakMap<object, TokenSystemData>()
const refOwnerMap = new WeakMap<object, TokenSystemData>()

/** Internal accessor for compilers, themes, and runtime engines. */
export const getTokenData = (tokens: TokenSystem<any>): TokenSystemData => {
	const data = tokenDataMap.get(tokens)
	if (!data) throw new Error("Invalid TokenSystem handle")
	return data
}

/** Look up the owning `TokenSystemData` of a `TokenRef` (used by WebHost/NativeHost lazy registration). */
export const getTokenRefOwner = (ref: TokenRef<any, any>): TokenSystemData | undefined => refOwnerMap.get(ref)

const normalizeTextDef = (def: TextTokenDef): NormalizedTextToken => {
	const font = def.font === undefined ? undefined : isTokenRef(def.font, "font") ? def.font.name : def.font
	if ("compact" in def) {
		return {
			compact: def.compact,
			regular: def.regular,
			...(font !== undefined && { font }),
			...(def.weight !== undefined && { weight: def.weight }),
			...(def.uppercase !== undefined && { uppercase: def.uppercase }),
			...(def.numeric !== undefined && { numeric: def.numeric }),
		}
	}
	const compact: TypeMetrics = {
		size: def.size,
		lineHeight: def.lineHeight,
		...(def.tracking !== undefined && { tracking: def.tracking }),
	}
	const regular: TypeMetrics = {
		size: def.regular?.size ?? def.size,
		lineHeight: def.regular?.lineHeight ?? def.lineHeight,
		...(def.regular?.tracking !== undefined
			? { tracking: def.regular.tracking }
			: def.tracking !== undefined
				? { tracking: def.tracking }
				: {}),
	}
	return {
		compact,
		regular,
		...(font !== undefined && { font }),
		...(def.weight !== undefined && { weight: def.weight }),
		...(def.uppercase !== undefined && { uppercase: def.uppercase }),
		...(def.numeric !== undefined && { numeric: def.numeric }),
	}
}

const normalizeShadowDef = (def: ThemedShadow<ColorInput>): NormalizedShadowToken =>
	Array.isArray(def) ? { light: def, dark: def } : (def as NormalizedShadowToken)

const collectColorRefs = (expr: ColorInput, out: Set<string>): void => {
	if (typeof expr === "string") return
	if (isTokenRef(expr)) {
		out.add(`${expr.$token}:${expr.name}`)
		return
	}
	if (isThemedColor(expr)) {
		collectColorRefs(expr.light, out)
		collectColorRefs(expr.dark, out)
		return
	}
	if (isColorOp(expr)) {
		if (expr.$op === "alpha") collectColorRefs(expr.of, out)
		else {
			collectColorRefs(expr.a, out)
			collectColorRefs(expr.b, out)
		}
	}
}

export const buildReverseDeps = (
	color: Readonly<Record<string, ColorInput>>,
	shadow: Readonly<Record<string, NormalizedShadowToken>>,
	material: Readonly<Record<string, MaterialDef<ColorInput>>>,
	motion: Readonly<Record<string, MotionDef>>,
	text: Readonly<Record<string, NormalizedTextToken>> = {},
	keyframes: Readonly<Record<string, readonly KeyframeStop[]>> = {},
): Map<string, Set<string>> => {
	const reverse = new Map<string, Set<string>>()
	const addEdge = (dep: string, dependent: string) => {
		let set = reverse.get(dep)
		if (!set) {
			set = new Set()
			reverse.set(dep, set)
		}
		set.add(dependent)
	}
	for (const [name, def] of Object.entries(color)) {
		const deps = new Set<string>()
		collectColorRefs(def, deps)
		for (const dep of deps) addEdge(dep, `color:${name}`)
	}
	for (const [name, def] of Object.entries(material)) {
		const deps = new Set<string>()
		collectColorRefs(def.fallback, deps)
		if (def.tint !== undefined) collectColorRefs(def.tint, deps)
		for (const dep of deps) addEdge(dep, `material:${name}`)
	}
	for (const [name, def] of Object.entries(shadow)) {
		const deps = new Set<string>()
		for (const layer of [...def.light, ...def.dark]) collectColorRefs(layer.color, deps)
		for (const dep of deps) addEdge(dep, `shadow:${name}`)
	}
	for (const [name, def] of Object.entries(text)) {
		if (isTokenRef(def.weight, "weight")) addEdge(`weight:${def.weight.name}`, `text:${name}`)
	}
	for (const [name, stops] of Object.entries(keyframes)) {
		for (const stop of stops) {
			if (stop.easing) addEdge(`easing:${stop.easing.name}`, `keyframes:${name}`)
		}
	}
	for (const [name, def] of Object.entries(motion)) {
		addEdge(`keyframes:${def.keyframes.name}`, `motion:${name}`)
		if (isTokenRef(def.duration, "duration")) addEdge(`duration:${def.duration.name}`, `motion:${name}`)
		if (isTokenRef(def.easing, "easing")) addEdge(`easing:${def.easing.name}`, `motion:${name}`)
		if (isTokenRef(def.delay, "duration")) addEdge(`duration:${def.delay.name}`, `motion:${name}`)
	}
	return reverse
}

/** Computes transitive reverse-dependency closure for a set of mutated `category:name` token keys. */
export const computeAffectedTokens = (
	reverseDeps: ReadonlyMap<string, ReadonlySet<string>>,
	mutated: Iterable<string>,
): Set<string> => {
	const affected = new Set<string>()
	const queue = [...mutated]
	while (queue.length > 0) {
		const key = queue.pop()!
		if (affected.has(key)) continue
		affected.add(key)
		const dependents = reverseDeps.get(key)
		if (dependents) {
			for (const next of dependents) {
				if (!affected.has(next)) queue.push(next)
			}
		}
	}
	return affected
}

const systemHandleMap = new WeakMap<TokenSystemData, TokenSystem<any>>()
const paletteRefMap = new WeakMap<TokenSystemData, Readonly<Record<string, TokenRef<"palette", string>>>>()

export const getSystemHandle = (data: TokenSystemData): TokenSystem<any> | undefined => systemHandleMap.get(data)
export const getPaletteRefs = (data: TokenSystemData): Readonly<Record<string, TokenRef<"palette", string>>> =>
	paletteRefMap.get(data) ?? {}
const makeRefMap = <Cat extends TokenCategory>(
	cat: Cat,
	keys: readonly string[],
	owner: TokenSystemData,
): Record<string, TokenRef<Cat, string>> => {
	const out: Record<string, TokenRef<Cat, string>> = {}
	for (const name of keys) {
		const ref: TokenRef<Cat, string> = Object.freeze({ $token: cat, name })
		refOwnerMap.set(ref, owner)
		out[name] = ref
	}
	return Object.freeze(out)
}

const mergeRecord = <V>(
	base: Readonly<Record<string, V>>,
	extra: Readonly<Record<string | number, V>> | undefined,
): Record<string, V> => {
	const out: Record<string, V> = { ...base }
	if (extra) {
		for (const [k, v] of Object.entries(extra)) {
			if (v !== undefined) out[k] = v
		}
	}
	return out
}

const createSystemFromData = <S extends TokenSchema>(data: TokenSystemData): TokenSystem<S> => {
	const paletteRefs = makeRefMap("palette", Object.keys(data.palette), data)
	const fontSans: TokenRef<"font", "sans"> = Object.freeze({ $token: "font", name: "sans" })
	const fontMono: TokenRef<"font", "mono"> = Object.freeze({ $token: "font", name: "mono" })
	refOwnerMap.set(fontSans, data)
	refOwnerMap.set(fontMono, data)

	const system: TokenSystem<S> = {
		$tokens: true,
		id: data.id,
		color: makeRefMap("color", Object.keys(data.color), data) as RefMap<"color", S["color"]>,
		hostColor: makeRefMap("hostColor", Object.keys(data.hostColor), data) as RefMap<"hostColor", S["hostColor"]>,
		hostScheme: makeRefMap("hostScheme", Object.keys(data.hostScheme), data) as RefMap<
			"hostScheme",
			S["hostScheme"]
		>,
		space: makeRefMap("space", Object.keys(data.space), data) as RefMap<"space", S["space"]>,
		radius: makeRefMap("radius", Object.keys(data.radius), data) as RefMap<"radius", S["radius"]>,
		duration: makeRefMap("duration", Object.keys(data.duration), data) as RefMap<"duration", S["duration"]>,
		easing: makeRefMap("easing", Object.keys(data.easing), data) as RefMap<"easing", S["easing"]>,
		font: Object.freeze({ sans: fontSans, mono: fontMono }),
		weight: makeRefMap("weight", Object.keys(data.weight), data) as RefMap<"weight", S["weight"]>,
		text: makeRefMap("text", Object.keys(data.text), data) as RefMap<"text", S["text"]>,
		shadow: makeRefMap("shadow", Object.keys(data.shadow), data) as RefMap<"shadow", S["shadow"]>,
		material: makeRefMap("material", Object.keys(data.material), data) as RefMap<"material", S["material"]>,
		keyframes: makeRefMap("keyframes", Object.keys(data.keyframes), data) as RefMap<"keyframes", S["keyframes"]>,
		motion: makeRefMap("motion", Object.keys(data.motion), data) as RefMap<"motion", S["motion"]>,
		extend<const D extends TokenDefinitions>(
			ext: D | ((tokens: TokenSystem<S>, palette: RefMap<"palette", S["palette"]>) => D),
		): TokenSystem<MergeSchema<S, ExtractSchema<D>>> {
			const defs = typeof ext === "function" ? ext(system, paletteRefs as RefMap<"palette", S["palette"]>) : ext
			const nextData = buildTokenData(data, defs)
			return createSystemFromData<MergeSchema<S, ExtractSchema<D>>>(nextData)
		},
	}

	tokenDataMap.set(system, data)
	systemHandleMap.set(data, system)
	paletteRefMap.set(data, paletteRefs)
	return Object.freeze(system)
}

const EMPTY_DATA: TokenSystemData = {
	id: "0",
	palette: {},
	hostColor: {},
	hostScheme: {},
	color: {},
	space: {},
	radius: {},
	duration: {},
	easing: {},
	font: {
		sans: 'system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
		mono: 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace',
	},
	weight: {},
	text: {},
	shadow: {},
	material: {},
	keyframes: {},
	motion: {},
	regularBreakpoint: 768,
	reducedMotion: "instant",
	reverseDeps: new Map(),
}

const buildTokenData = (base: TokenSystemData, defs: TokenDefinitions): TokenSystemData => {
	const palette = mergeRecord(base.palette, defs.palette)
	const hostColor = mergeRecord(base.hostColor, defs.hostColor)
	const hostScheme = mergeRecord(base.hostScheme, defs.hostScheme)
	const color = mergeRecord(base.color, defs.color)
	const space = mergeRecord(base.space, defs.space)
	const radius = mergeRecord(base.radius, defs.radius)
	const duration = mergeRecord(base.duration, defs.duration)
	const easing = mergeRecord(base.easing, defs.easing)
	const font = {
		sans: defs.font?.sans ?? base.font.sans,
		mono: defs.font?.mono ?? base.font.mono,
		...(defs.font?.features !== undefined
			? { features: defs.font.features }
			: base.font.features !== undefined
				? { features: base.font.features }
				: {}),
	}
	const weight = mergeRecord(mergeRecord(base.weight, defs.font?.weight), defs.weight)
	const text: Record<string, NormalizedTextToken> = { ...base.text }
	if (defs.text) {
		for (const [k, v] of Object.entries(defs.text)) {
			if (v !== undefined) text[k] = normalizeTextDef(v)
		}
	}
	const shadow: Record<string, NormalizedShadowToken> = { ...base.shadow }
	if (defs.shadow) {
		for (const [k, v] of Object.entries(defs.shadow)) {
			if (v !== undefined) shadow[k] = normalizeShadowDef(v)
		}
	}
	const material = mergeRecord(base.material, defs.material)
	const keyframes = mergeRecord(base.keyframes, defs.keyframes)
	const motion = mergeRecord(base.motion, defs.motion)
	const regularBreakpoint = defs.breakpoint?.regular ?? base.regularBreakpoint
	const reducedMotion = defs.reducedMotion ?? base.reducedMotion
	const reverseDeps = buildReverseDeps(color, shadow, material, motion, text, keyframes)
	const id = hashString(
		stableJson({
			palette,
			hostColor,
			hostScheme,
			color,
			space,
			radius,
			duration,
			easing,
			font,
			weight,
			text,
			shadow,
			material,
			keyframes,
			motion,
			regularBreakpoint,
			reducedMotion,
		}),
	)

	return {
		id,
		palette,
		hostColor,
		hostScheme,
		color,
		space,
		radius,
		duration,
		easing,
		font,
		weight,
		text,
		shadow,
		material,
		keyframes,
		motion,
		regularBreakpoint,
		reducedMotion,
		reverseDeps,
	}
}

/**
 * Define a typed token system. Use `.extend((t, p) => ...)` to layer derived semantic colors,
 * materials, shadows, and motion tracks with full autocomplete and zero string typos.
 */
function make<const D extends TokenDefinitions>(defs: D): TokenSystem<ExtractSchema<D>> {
	return createSystemFromData<ExtractSchema<D>>(buildTokenData(EMPTY_DATA, defs))
}

/** `Tokens.make(defs)`: a system of tokens, for themes and styles. */
export const Tokens = { make } as const

// ---------------------------------------------------------------------------
// Accumulating Validation (`Result` + `Effect`)
// ---------------------------------------------------------------------------

const validateColorInput = (
	expr: ColorInput,
	data: TokenSystemData,
	path: string,
	issues: StyleIssue[],
): void => {
	if (typeof expr === "string") {
		try {
			parseColor(expr)
		} catch (e) {
			issues.push({ _tag: "InvalidValue", path, reason: (e as Error).message })
		}
		return
	}
	if (isTokenRef(expr)) {
		if (expr.$token === "palette" && !Object.hasOwn(data.palette, expr.name)) {
			issues.push({ _tag: "UnknownToken", path, category: "palette", name: expr.name })
		} else if (expr.$token === "color" && !Object.hasOwn(data.color, expr.name)) {
			issues.push({ _tag: "UnknownToken", path, category: "color", name: expr.name })
		} else if (expr.$token === "hostColor" && !Object.hasOwn(data.hostColor, expr.name)) {
			issues.push({ _tag: "UnknownToken", path, category: "hostColor", name: expr.name })
		} else if (expr.$token !== "palette" && expr.$token !== "color" && expr.$token !== "hostColor") {
			issues.push({ _tag: "InvalidValue", path, reason: `expected color token, got ${expr.$token}` })
		}
		return
	}
	if (isThemedColor(expr)) {
		validateColorInput(expr.light, data, `${path}.light`, issues)
		validateColorInput(expr.dark, data, `${path}.dark`, issues)
		return
	}
	if (isColorOp(expr)) {
		if (expr.$op === "alpha") {
			if (!Number.isFinite(expr.alpha) || expr.alpha < 0 || expr.alpha > 1) {
				issues.push({ _tag: "InvalidValue", path, reason: `alpha must be in 0..1` })
			}
			validateColorInput(expr.of, data, `${path}.of`, issues)
		} else {
			if (!Number.isFinite(expr.t) || expr.t < 0 || expr.t > 1) {
				issues.push({ _tag: "InvalidValue", path, reason: `mix t must be in 0..1` })
			}
			validateColorInput(expr.a, data, `${path}.a`, issues)
			validateColorInput(expr.b, data, `${path}.b`, issues)
		}
	}
}

export const validateTokenData = (data: TokenSystemData): StyleIssue[] => {
	const issues: StyleIssue[] = []

	for (const [k, v] of Object.entries(data.palette)) {
		validateColorInput(v, data, `palette.${k}`, issues)
	}
	for (const [k, v] of Object.entries(data.hostColor)) {
		validateColorInput(v.light, data, `hostColor.${k}.light`, issues)
		validateColorInput(v.dark, data, `hostColor.${k}.dark`, issues)
	}
	for (const [k, v] of Object.entries(data.color)) {
		validateColorInput(v, data, `color.${k}`, issues)
	}
	// Detect cycles in semantic color definitions
	const state = new Map<string, 1 | 2>()
	const stack: string[] = []
	const visitColor = (name: string) => {
		const s = state.get(name)
		if (s === 2) return
		if (s === 1) {
			const idx = stack.indexOf(name)
			issues.push({ _tag: "TokenCycle", path: `color.${name}`, cycle: [...stack.slice(idx), name] })
			return
		}
		state.set(name, 1)
		stack.push(name)
		const def = data.color[name]
		if (def !== undefined) {
			const refs = new Set<string>()
			collectColorRefs(def, refs)
			for (const ref of refs) {
				if (ref.startsWith("color:")) visitColor(ref.slice(6))
			}
		}
		stack.pop()
		state.set(name, 2)
	}
	for (const name of Object.keys(data.color)) visitColor(name)

	for (const [k, v] of Object.entries(data.space)) {
		if (!Number.isFinite(v)) issues.push({ _tag: "InvalidValue", path: `space.${k}`, reason: "must be finite" })
	}
	for (const [k, v] of Object.entries(data.radius)) {
		if (!Number.isFinite(v) || v < 0)
			issues.push({ _tag: "InvalidValue", path: `radius.${k}`, reason: "must be finite >= 0" })
	}
	for (const [k, v] of Object.entries(data.duration)) {
		if (!Number.isFinite(v) || v < 0)
			issues.push({ _tag: "InvalidValue", path: `duration.${k}`, reason: "must be finite >= 0" })
	}
	for (const [k, v] of Object.entries(data.easing)) {
		if (v.length !== 4 || !v.every(Number.isFinite) || v[0] < 0 || v[0] > 1 || v[2] < 0 || v[2] > 1) {
			issues.push({ _tag: "InvalidValue", path: `easing.${k}`, reason: "invalid cubic-bezier control points" })
		}
	}
	for (const [k, v] of Object.entries(data.weight)) {
		if (!Number.isInteger(v) || v < 1 || v > 1000)
			issues.push({ _tag: "InvalidValue", path: `weight.${k}`, reason: "must be integer in 1..1000" })
	}
	if (!Number.isFinite(data.regularBreakpoint) || data.regularBreakpoint <= 0) {
		issues.push({ _tag: "InvalidValue", path: "breakpoint.regular", reason: "must be finite > 0" })
	}
	for (const [k, v] of Object.entries(data.text)) {
		for (const sz of ["compact", "regular"] as const) {
			const m = v[sz]
			if (!Number.isFinite(m.size) || m.size <= 0)
				issues.push({ _tag: "InvalidValue", path: `text.${k}.${sz}.size`, reason: "must be finite > 0" })
			if (!Number.isFinite(m.lineHeight) || m.lineHeight <= 0)
				issues.push({ _tag: "InvalidValue", path: `text.${k}.${sz}.lineHeight`, reason: "must be finite > 0" })
			if (m.tracking !== undefined && !Number.isFinite(m.tracking))
				issues.push({ _tag: "InvalidValue", path: `text.${k}.${sz}.tracking`, reason: "must be finite" })
		}
		if (isTokenRef(v.weight, "weight") && !Object.hasOwn(data.weight, v.weight.name)) {
			issues.push({ _tag: "UnknownToken", path: `text.${k}.weight`, category: "weight", name: v.weight.name })
		} else if (typeof v.weight === "number" && (!Number.isInteger(v.weight) || v.weight < 1 || v.weight > 1000)) {
			issues.push({ _tag: "InvalidValue", path: `text.${k}.weight`, reason: "must be integer in 1..1000" })
		}
	}
	for (const [k, v] of Object.entries(data.material)) {
		validateColorInput(v.fallback, data, `material.${k}.fallback`, issues)
		if (v.tint !== undefined) validateColorInput(v.tint, data, `material.${k}.tint`, issues)
	}
	for (const [k, v] of Object.entries(data.shadow)) {
		for (const scheme of ["light", "dark"] as const) {
			v[scheme].forEach((layer, i) => {
				for (const field of ["x", "y", "blur", "spread"] as const) {
					const n = layer[field]
					if (n !== undefined && !Number.isFinite(n)) {
						issues.push({ _tag: "InvalidValue", path: `shadow.${k}.${scheme}[${i}].${field}`, reason: "must be finite" })
					}
				}
				if (layer.blur !== undefined && layer.blur < 0) {
					issues.push({ _tag: "InvalidValue", path: `shadow.${k}.${scheme}[${i}].blur`, reason: "must be >= 0" })
				}
				validateColorInput(layer.color, data, `shadow.${k}.${scheme}[${i}].color`, issues)
			})
		}
	}
	for (const [k, stops] of Object.entries(data.keyframes)) {
		if (stops.length === 0) {
			issues.push({ _tag: "InvalidMotion", path: `keyframes.${k}`, reason: "must have at least one stop" })
			continue
		}
		let prev = -1
		for (const stop of stops) {
			if (!Number.isFinite(stop.at) || stop.at < 0 || stop.at > 1 || stop.at <= prev) {
				issues.push({ _tag: "InvalidMotion", path: `keyframes.${k}`, reason: `invalid stop offset ${stop.at}` })
			}
			for (const field of ["opacity", "x", "y", "scale", "rotate"] as const) {
				const n = stop[field]
				if (n !== undefined && !Number.isFinite(n)) {
					issues.push({ _tag: "InvalidMotion", path: `keyframes.${k}.${field}`, reason: "must be finite" })
				}
			}
			if (stop.easing && !Object.hasOwn(data.easing, stop.easing.name)) {
				issues.push({
					_tag: "UnknownToken",
					path: `keyframes.${k}`,
					category: "easing",
					name: stop.easing.name,
				})
			}
			prev = stop.at
		}
	}
	for (const [k, m] of Object.entries(data.motion)) {
		if (!Object.hasOwn(data.keyframes, m.keyframes.name)) {
			issues.push({ _tag: "UnknownToken", path: `motion.${k}`, category: "keyframes", name: m.keyframes.name })
		}
		if (isTokenRef(m.duration, "duration") && !Object.hasOwn(data.duration, m.duration.name)) {
			issues.push({ _tag: "UnknownToken", path: `motion.${k}`, category: "duration", name: m.duration.name })
		} else if (typeof m.duration === "number" && (!Number.isFinite(m.duration) || m.duration < 0)) {
			issues.push({ _tag: "InvalidMotion", path: `motion.${k}.duration`, reason: "must be finite >= 0" })
		}
		if (isTokenRef(m.easing, "easing") && !Object.hasOwn(data.easing, m.easing.name)) {
			issues.push({ _tag: "UnknownToken", path: `motion.${k}`, category: "easing", name: m.easing.name })
		}
		if (isTokenRef(m.delay, "duration") && !Object.hasOwn(data.duration, m.delay.name)) {
			issues.push({ _tag: "UnknownToken", path: `motion.${k}`, category: "duration", name: m.delay.name })
		} else if (typeof m.delay === "number" && (!Number.isFinite(m.delay) || m.delay < 0)) {
			issues.push({ _tag: "InvalidMotion", path: `motion.${k}.delay`, reason: "must be finite >= 0" })
		}
	}

	return issues
}

export const validateTokensResult = <S extends TokenSchema>(
	tokens: TokenSystem<S>,
): Result.Result<TokenSystem<S>, StyleValidationError> => {
	const issues = validateTokenData(getTokenData(tokens))
	return issues.length > 0 ? Result.fail(new StyleValidationError({ issues })) : Result.succeed(tokens)
}

export const validateTokens = <S extends TokenSchema>(
	tokens: TokenSystem<S>,
): Effect.Effect<TokenSystem<S>, StyleValidationError> => Effect.fromResult(validateTokensResult(tokens))

export type TokenOverrides<S extends TokenSchema = TokenSchema> = {
	readonly color?: Opt<Record<S["color"], ColorInput>> | undefined
	readonly space?: Opt<Record<S["space"], number>> | undefined
	readonly radius?: Opt<Record<S["radius"], number>> | undefined
	readonly duration?: Opt<Record<S["duration"], number>> | undefined
	readonly easing?: Opt<Record<S["easing"], readonly [number, number, number, number]>> | undefined
	readonly weight?: Opt<Record<S["weight"], number>> | undefined
	readonly text?: Opt<Record<S["text"], TextTokenDef>> | undefined
	readonly shadow?: Opt<Record<S["shadow"], ThemedShadow<ColorInput>>> | undefined
	readonly material?: Opt<Record<S["material"], MaterialDef<ColorInput>>> | undefined
}
