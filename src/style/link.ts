import { Context, Effect, Layer, Result } from "effect"
import { StyleLookupError, StyleValidationError, type StyleIssue } from "./errors.ts"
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
	readonly lookupResult: (
		target: RecipeTarget | string,
		surface?: string,
	) => Result.Result<LinkedSheet, StyleLookupError>
	readonly name: string
	readonly surfaces: readonly (Omit<Surface, "recipes"> & { readonly overrides: readonly string[] })[]
	readonly graph: ResolvedSurfaceGraph
	readonly tracks: ReadonlyMap<string, MotionTrack>
	readonly sheet: (recipe: AnyRecipe) => LinkedSheet
}

export type SheetSource = LinkedSheets | StyleSystem

function linkTracks(tokens: Tokens, issues: StyleIssue[]) {
	const tracks = new Map<string, MotionTrack>()
	for (const [name, motion] of Object.entries(tokens.motion)) {
		const path = `Motion ${name}`
		const frames = tokens.keyframes[motion.keyframes]
		const milliseconds = tokens.duration[motion.duration]
		const delayMs = motion.delay === undefined ? 0 : tokens.duration[motion.delay]
		let ok = true
		if (!frames?.length) {
			issues.push({
				_tag: "InvalidMotion",
				path,
				reason: `unknown or empty keyframes ${motion.keyframes}`,
			})
			ok = false
		}
		if (
			milliseconds === undefined ||
			delayMs === undefined ||
			!Number.isFinite(milliseconds) ||
			milliseconds < 0 ||
			!Number.isFinite(delayMs)
		) {
			issues.push({ _tag: "InvalidMotion", path, reason: "invalid duration or delay" })
			ok = false
		}
		if (tokens.easing[motion.easing] === undefined) {
			issues.push({ _tag: "InvalidMotion", path, reason: `unknown easing ${motion.easing}` })
			ok = false
		}
		let previous = -1
		for (const { at, easing } of frames ?? []) {
			if (!(at >= 0 && at <= 1 && at > previous)) {
				issues.push({ _tag: "InvalidMotion", path, reason: `invalid keyframe offset ${at}` })
				ok = false
			}
			if (easing !== undefined && tokens.easing[easing] === undefined) {
				issues.push({ _tag: "InvalidMotion", path, reason: `unknown easing ${easing}` })
				ok = false
			}
			previous = at
		}
		if (!ok || !frames) continue
		tracks.set(name, {
			...motion,
			name,
			milliseconds: milliseconds!,
			delayMs: delayMs!,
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

/** Link a `StyleSystem` (or pass through an existing `LinkedSheets`), accumulating all validation issues. */
export const linkSheets = <S extends SheetSource>(
	source: S,
): Effect.Effect<LinkedSheets<SourceNames<S>>, StyleValidationError> =>
	"graph" in source
		? Effect.succeed(source as LinkedSheets<SourceNames<S>>)
		: (assembleSheets(source, flattenRecipe) as Effect.Effect<
				LinkedSheets<SourceNames<S>>,
				StyleValidationError
			>)

/** Synchronous Result variant of `linkSheets`. */
export const linkSheetsResult = <S extends SheetSource>(
	source: S,
): Result.Result<LinkedSheets<SourceNames<S>>, StyleValidationError> =>
	"graph" in source
		? Result.succeed(source as LinkedSheets<SourceNames<S>>)
		: (assembleSheetsResult(source, flattenRecipe) as Result.Result<
				LinkedSheets<SourceNames<S>>,
				StyleValidationError
			>)

/** The data reader supplies precompiled layers. Both paths validate and index the same records. */
export function assembleSheetsResult(
	source: StyleSystem,
	compile: (recipe: AnyRecipe, surface?: string) => CompiledRecipe,
	initialIssues: readonly StyleIssue[] = [],
): Result.Result<LinkedSheets, StyleValidationError> {
	const issues: StyleIssue[] = [...initialIssues]
	let graph: ResolvedSurfaceGraph
	try {
		graph = resolveSurfaceGraph(source)
	} catch (error) {
		issues.push({ _tag: "GraphError", reason: error instanceof Error ? error.message : String(error) })
		return Result.fail(new StyleValidationError({ issues }))
	}
	const scopes = new Map<string, ReadonlyMap<string, MotionTrack>>()
	const tracks = linkTracks(source.tokens, issues)
	const track = (name: string, path: string): MotionTrack | undefined => {
		const found = tracks.get(name)
		if (!found) {
			issues.push({ _tag: "InvalidMotion", path, reason: `Unknown motion ${name}` })
			return undefined
		}
		return found
	}
	const compiled = new Map<AnyRecipe, LinkedSheet>()
	function add(recipe: AnyRecipe, surface?: string) {
		if (compiled.has(recipe)) return
		let base: CompiledRecipe
		try {
			base = compile(recipe, surface)
		} catch (error) {
			issues.push({ _tag: "GraphError", reason: error instanceof Error ? error.message : String(error) })
			return
		}
		const target = targetKey(base.target)
		validateNumbers(recipe.motion, target + ".motion", issues)
		const bindings: Binding[] = []
		for (const [trigger, uses] of Object.entries(recipe.motion ?? {})) {
			if (!motionTriggers.some((t) => t === trigger)) {
				issues.push({
					_tag: "InvalidMotion",
					path: target,
					reason: `invalid motion trigger ${trigger}`,
				})
				continue
			}
			for (const use of uses ?? []) {
				if (use.part && !base.parts[use.part]) {
					issues.push({
						_tag: "InvalidMotion",
						path: target,
						reason: `unknown motion part ${use.part}`,
					})
				}
				for (const [k, v] of Object.entries(use.when ?? {})) {
					if (v !== undefined && !Object.hasOwn(recipe.options[k]?.values ?? {}, v)) {
						issues.push({
							_tag: "InvalidMotion",
							path: target,
							reason: `invalid motion option ${k}=${v}`,
						})
					}
				}
				const primary = track(use.motion, target)
				const regular = use.regular === undefined ? undefined : track(use.regular, target)
				if (primary) {
					bindings.push({
						trigger: trigger as MotionTrigger,
						use,
						track: primary,
						...(regular === undefined ? {} : { regular }),
					})
				}
			}
		}
		compiled.set(recipe, { ...base, bindings })
	}
	for (const recipe of graph.rootRecipes.values()) add(recipe)
	for (const surface of graph.surfaces.values())
		for (const recipe of surface.recipes.values()) add(recipe, surface.name)

	function validate(registry: typeof graph.rootRecipes, tokens: Tokens, name: string) {
		const check = validateTokens(tokens, name, issues)
		for (const recipe of registry.values()) {
			const sheet = compiled.get(recipe)
			if (!sheet) continue
			check(sheet)
			if (recipe.control) {
				const control = registry.get("primitive:" + recipe.control)
				validateControl(sheet, control && compiled.get(control), issues)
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
		) {
			issues.push({
				_tag: "UnknownHostScheme",
				surface: surface.name,
				hostScheme: surface.colorScheme.hostScheme,
			})
		}
		scopes.set(surface.name, surface.overriddenDuration.size ? linkTracks(surface.tokens, issues) : tracks)
	}

	if (issues.length > 0) {
		return Result.fail(new StyleValidationError({ issues }))
	}

	function lookupResult(
		target: RecipeTarget | string,
		surface?: string,
	): Result.Result<LinkedSheet, StyleLookupError> {
		const registry = surface === undefined ? graph.rootRecipes : graph.surfaces.get(surface)?.recipes
		if (!registry) return Result.fail(new StyleLookupError({ kind: "surface", target: String(surface) }))
		const key = typeof target === "string" ? "primitive:" + target : targetKey(target)
		const r = registry.get(key)
		if (!r) return Result.fail(new StyleLookupError({ kind: "target", target: key }))
		return Result.succeed(compiled.get(r)!)
	}
	function lookup(target: RecipeTarget | string, surface?: string): LinkedSheet {
		return Result.getOrThrow(lookupResult(target, surface))
	}

	const linked: LinkedSheets = {
		kind: "tessera.program",
		lookup,
		lookupResult,
		motion(
			target: RecipeTarget | string,
			trigger: MotionTrigger,
			{ surface, part, backdrop = false, options = {}, sizeClass = "regular" }: MotionQuery = {},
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
		sheet(recipe: AnyRecipe) {
			const result = compiled.get(recipe)
			return result ?? lookup(targetOf(recipe))
		},
	}
	return Result.succeed(linked)
}

export const assembleSheets = Effect.fn("tessera.style.assembleSheets")(
	(
		source: StyleSystem,
		compile: (recipe: AnyRecipe, surface?: string) => CompiledRecipe,
		initialIssues: readonly StyleIssue[] = [],
	): Effect.Effect<LinkedSheets, StyleValidationError> =>
		Effect.fromResult(assembleSheetsResult(source, compile, initialIssues)),
)

/** Effect service holding a linked `LinkedSheets` style program for emitters and runtimes. */
export class StyleProgram extends Context.Service<StyleProgram, LinkedSheets>()(
	"@mapletechlabs/tessera/StyleProgram",
) {
	static layer = (source: SheetSource): Layer.Layer<StyleProgram, StyleValidationError> =>
		Layer.effect(StyleProgram, linkSheets(source))
}
