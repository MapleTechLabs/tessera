import {
	flattenRecipe,
	targetKey,
	targetOf,
	resolveSurfaceGraph,
	type CompiledRecipe,
	type ResolvedSurfaceGraph,
} from "./normalize.ts"
import { motionTriggers } from "./schema.ts"
import { validateTokens, validateControl, validateNumbers } from "./validate.ts"
import type {
	RecipeTarget,
	SizeClass,
	AnyRecipe,
	Keyframe,
	Motion,
	MotionTrigger,
	MotionUse,
	StyleSystem,
	Surface,
	TokenNames,
	Tokens,
} from "./schema.ts"

export interface MotionTrack extends Motion {
	readonly name: string
	readonly frames: readonly Keyframe[]
	readonly milliseconds: number
	readonly delayMs: number
}

export interface Binding {
	readonly trigger: MotionTrigger
	readonly use: MotionUse
	readonly track: MotionTrack
	readonly regular?: MotionTrack
}

export interface LinkedSheet extends CompiledRecipe {
	readonly bindings: readonly Binding[]
}

/** One link per application. Emitters and runtime views borrow the exact same ordered writes. */
export interface MotionQuery {
	readonly surface?: string
	readonly sizeClass?: SizeClass
	readonly options?: Readonly<Record<string, string>>
	readonly part?: string
	readonly backdrop?: boolean
}
declare const linkedNames: unique symbol
export interface LinkedSheets<N extends TokenNames = TokenNames> {
	readonly [linkedNames]?: N
	readonly motion: (
		target: RecipeTarget | string,
		trigger: MotionTrigger,
		query?: MotionQuery,
	) => MotionTrack | undefined
	readonly kind: "tessera.program"
	readonly version: 3
	readonly lookup: (target: RecipeTarget | string, surface?: string) => LinkedSheet
	readonly name: string
	readonly surfaces: readonly (Omit<Surface, "recipes"> & { readonly overrides: readonly string[] })[]
	readonly graph: ResolvedSurfaceGraph
	readonly tracks: ReadonlyMap<string, MotionTrack>
	readonly sheet: (recipe: AnyRecipe) => LinkedSheet
}

export type SheetSource = LinkedSheets | StyleSystem

function linkTracks(tokens: Tokens) {
	const tracks = new Map<string, MotionTrack>()
	for (const [name, motion] of Object.entries(tokens.motion)) {
		const frames = tokens.keyframes[motion.keyframes]
		const milliseconds = tokens.duration[motion.duration]
		const delayMs = motion.delay === undefined ? 0 : tokens.duration[motion.delay]
		if (!frames?.length) throw new Error(`Motion ${name}: unknown or empty keyframes ${motion.keyframes}`)
		if (
			milliseconds === undefined ||
			delayMs === undefined ||
			!Number.isFinite(milliseconds) ||
			milliseconds < 0 ||
			!Number.isFinite(delayMs)
		)
			throw new Error(`Motion ${name}: invalid duration or delay`)
		if (tokens.easing[motion.easing] === undefined)
			throw new Error(`Motion ${name}: unknown easing ${motion.easing}`)
		let previous = -1
		for (const { at, easing } of frames) {
			if (!(at >= 0 && at <= 1 && at > previous))
				throw new Error(`Motion ${name}: invalid keyframe offset ${at}`)
			if (easing !== undefined && tokens.easing[easing] === undefined)
				throw new Error(`Motion ${name}: unknown easing ${easing}`)
			previous = at
		}
		tracks.set(name, {
			...motion,
			name,
			milliseconds,
			delayMs,
			frames: [
				...(frames[0]?.at === 0 ? [] : [{ at: 0, pose: {} }]),
				...frames,
				...(previous === 1 ? [] : [{ at: 1, pose: {} }]),
			],
		})
	}
	return tracks
}

export type SourceNames<S> =
	S extends LinkedSheets<infer N> ? N : S extends StyleSystem<Tokens, infer N, infer _H> ? N : TokenNames
export function linkSheets<S extends SheetSource>(source: S): LinkedSheets<SourceNames<S>>
export function linkSheets(source: SheetSource): LinkedSheets {
	if ("graph" in source) return source
	return assembleSheets(source, flattenRecipe)
}

/** The data reader supplies precompiled layers. Both paths validate and index the same records. */
export function assembleSheets(
	source: StyleSystem,
	compile: (recipe: AnyRecipe, surface?: string) => CompiledRecipe,
): LinkedSheets {
	const graph = resolveSurfaceGraph(source)
	const scopes = new Map<string, ReadonlyMap<string, MotionTrack>>()
	const tracks = linkTracks(source.tokens)
	const track = (name: string) => {
		const found = tracks.get(name)
		if (!found) throw new Error(`Unknown motion ${name}`)
		return found
	}
	// Inherited surfaces share the same recipe object. Only replacements need another table.
	const compiled = new Map<AnyRecipe, LinkedSheet>()
	function add(recipe: AnyRecipe, surface?: string) {
		if (compiled.has(recipe)) return
		const base = compile(recipe, surface)
		validateNumbers(recipe.motion, targetKey(base.target) + ".motion")
		const bindings: Binding[] = []
		for (const [trigger, uses] of Object.entries(recipe.motion ?? {})) {
			if (!motionTriggers.some((t) => t === trigger))
				throw Error(targetKey(base.target) + ": invalid motion trigger " + trigger)
			for (const use of uses ?? []) {
				if (use.part && !base.parts[use.part])
					throw Error(targetKey(base.target) + ": unknown motion part " + use.part)
				for (const [k, v] of Object.entries(use.when ?? {}))
					if (v !== undefined && !Object.hasOwn(recipe.options[k]?.values ?? {}, v))
						throw Error(targetKey(base.target) + ": invalid motion option " + k + "=" + v)
				bindings.push({
					trigger: trigger as MotionTrigger,
					use,
					track: track(use.motion),
					...(use.regular === undefined ? {} : { regular: track(use.regular) }),
				})
			}
		}
		compiled.set(recipe, { ...base, bindings })
	}
	for (const recipe of graph.rootRecipes.values()) add(recipe)
	for (const surface of graph.surfaces.values())
		for (const recipe of surface.recipes.values()) add(recipe, surface.name)
	function lookup(target: RecipeTarget | string, surface?: string) {
		const registry = surface === undefined ? graph.rootRecipes : graph.surfaces.get(surface)?.recipes
		if (!registry) throw Error("Unknown surface " + surface)
		const key = typeof target === "string" ? "primitive:" + target : targetKey(target)
		const r = registry.get(key)
		if (!r) throw Error("Unknown target " + key)
		return compiled.get(r)!
	}
	function validate(registry: typeof graph.rootRecipes, tokens: Tokens, name: string) {
		const check = validateTokens(tokens, name)
		for (const recipe of registry.values()) {
			const sheet = compiled.get(recipe)!
			check(sheet)
			if (recipe.control) {
				const control = registry.get("primitive:" + recipe.control)
				validateControl(sheet, control && compiled.get(control))
			}
		}
	}
	validate(graph.rootRecipes, source.tokens, source.name)
	for (const surface of graph.surfaces.values()) {
		validate(surface.recipes, surface.tokens, surface.name)
		if (
			surface.colorScheme &&
			typeof surface.colorScheme !== "string" &&
			!Object.hasOwn(surface.tokens.hostScheme ?? {}, surface.colorScheme.hostScheme)
		)
			throw Error(surface.name + ": unknown host scheme " + surface.colorScheme.hostScheme)
		scopes.set(surface.name, surface.overriddenDuration.size ? linkTracks(surface.tokens) : tracks)
	}
	return {
		kind: "tessera.program",
		lookup,
		motion(
			target,
			trigger,
			{ surface, part, backdrop = false, options = {}, sizeClass = "regular" } = {},
		) {
			const sheet = lookup(target, surface)
			let winner: Binding | undefined
			let specificity = -1
			for (const binding of sheet.bindings) {
				const { use } = binding
				if (binding.trigger !== trigger || use.part !== part || !!use.backdrop !== backdrop) continue
				const entries = Object.entries(use.when ?? {}).filter(([, v]) => v !== undefined)
				if (
					entries.length >= specificity &&
					entries.every(([k, v]) => (options[k] ?? sheet.defaults[k]) === v)
				) {
					winner = binding
					specificity = entries.length
				}
			}
			if (!winner) return
			const selected = sizeClass === "regular" && winner.regular ? winner.regular : winner.track
			return surface === undefined ? selected : scopes.get(surface)!.get(selected.name)
		},
		version: 3,
		name: source.name,
		surfaces: (source.surfaces ?? []).map(({ recipes, ...definition }) => ({
			...definition,
			overrides: [...new Set((recipes ?? []).map((r) => targetKey(r.target)))],
		})),
		graph,
		tracks,
		sheet(recipe) {
			const result = compiled.get(recipe)
			return result ?? lookup(targetOf(recipe))
		},
	}
}
