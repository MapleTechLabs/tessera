import {
	flattenRecipe,
	resolveSurfaceGraph,
	type CompiledRecipe,
	type ResolvedSurfaceGraph,
} from "./normalize.ts"
import type { AnyRecipe, Keyframe, Motion, MotionTrigger, MotionUse, StyleSystem, Tokens } from "./schema.ts"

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
export interface LinkedSheets {
	readonly version: 3
	readonly system: StyleSystem<Tokens, any, any>
	readonly graph: ResolvedSurfaceGraph
	readonly tracks: ReadonlyMap<string, MotionTrack>
	readonly sheet: (recipe: AnyRecipe<any, any>) => LinkedSheet
}

export type SheetSource = LinkedSheets | LinkedSheets["system"]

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

export function linkSheets(source: SheetSource): LinkedSheets {
	if ("graph" in source) return source
	const graph = resolveSurfaceGraph(source)
	const tracks = linkTracks(source.tokens)
	const track = (name: string) => {
		const found = tracks.get(name)
		if (!found) throw new Error(`Unknown motion ${name}`)
		return found
	}
	// Inherited surfaces share the same recipe object. Only replacements need another table.
	const compiled = new Map<AnyRecipe<any, any>, LinkedSheet>()
	function add(recipe: AnyRecipe<any, any>) {
		if (compiled.has(recipe)) return
		const base = flattenRecipe(recipe)
		const bindings: Binding[] = []
		for (const [trigger, uses] of Object.entries(recipe.motion ?? {})) {
			for (const use of uses ?? []) {
				bindings.push({
					trigger: trigger as MotionTrigger,
					use,
					track: track(use.motion),
					regular: use.regular === undefined ? undefined : track(use.regular),
				})
			}
		}
		compiled.set(recipe, { ...base, bindings })
	}
	for (const recipe of graph.rootRecipes.values()) add(recipe)
	for (const surface of graph.surfaces.values()) for (const recipe of surface.recipes.values()) add(recipe)
	return {
		version: 3,
		system: source,
		graph,
		tracks,
		sheet(recipe) {
			const result = compiled.get(recipe)
			if (!result) throw new Error("Recipe does not belong to this program")
			return result
		},
	}
}
