/** Host-neutral compiled format. Arrays preserve write order, including explicit null clears. */
import { Effect, Result } from "effect"
import { JSON_VERSION, decodeArtifactResult } from "../src/style/artifact.ts"
import {
	ArtifactDecodeError,
	type StyleIssue,
	type StyleValidationError,
} from "../src/style/errors.ts"
import {
	assembleSheets,
	linkSheets,
	StyleProgram,
	type LinkedSheets,
	type SheetSource,
} from "../src/style/link.ts"
import {
	indexRecipe,
	targetKey,
	targetOf,
	type CompiledLayer,
	type CompiledRecipe,
} from "../src/style/normalize.ts"
import type { AnyRecipe, RecipeTarget, Surface, Tokens } from "../src/style/schema.ts"

export { JSON_VERSION }

interface Table {
	readonly target: RecipeTarget
	readonly control?: string
	readonly parts: CompiledRecipe["parts"]
	readonly options: Record<string, { default: string; values: readonly string[] }>
	readonly flags: readonly string[]
	readonly inert: CompiledRecipe["inert"]
	readonly hoverGroupParts: readonly string[]
	readonly rootTriggersChildHover: boolean
	readonly layers: readonly CompiledLayer[]
	readonly motion?: NonNullable<AnyRecipe["motion"]>
}

export interface ThemeJson {
	readonly kind: "tessera.styles"
	readonly version: typeof JSON_VERSION
	readonly name: string
	readonly tokens: Tokens
	readonly recipes: readonly Table[]
	readonly surfaces: readonly (Omit<Surface, "recipes"> & { recipes: readonly Table[] })[]
}

const serializeProgram = (program: LinkedSheets): string => {
	const table = (recipe: AnyRecipe): Table => {
		const { target, parts, inert, hoverGroupParts, rootTriggersChildHover, layers } =
			program.sheet(recipe)
		return {
			target,
			...(recipe.control && { control: recipe.control }),
			parts,
			options: Object.fromEntries(
				Object.entries(recipe.options).map(([k, s]) => [
					k,
					{ default: s.default, values: Object.keys(s.values) },
				]),
			),
			flags: Object.keys(recipe.flags ?? {}),
			inert,
			hoverGroupParts: [...hoverGroupParts],
			rootTriggersChildHover,
			layers,
			...(recipe.motion && { motion: recipe.motion }),
		}
	}
	const {
		name,
		graph: { rootTokens: tokens },
	} = program
	const data: ThemeJson = {
		kind: "tessera.styles",
		version: JSON_VERSION,
		name,
		tokens,
		recipes: [...program.graph.rootRecipes.values()].map(table),
		surfaces: program.surfaces.map(({ overrides, ...surface }) => {
			const effective = program.graph.surfaces.get(surface.name)!
			return { ...surface, recipes: overrides.map((k) => table(effective.recipes.get(k)!)) }
		}),
	}
	return JSON.stringify(data) + "\n"
}

export const generateJson: (
	source: SheetSource,
) => Effect.Effect<string, StyleValidationError> = Effect.fn("tessera.json.generate")(function* (
	source: SheetSource,
) {
	const program = yield* linkSheets(source)
	return serializeProgram(program)
})

/** Emit JSON from the `StyleProgram` service in `Context`. */
export const emitJson: Effect.Effect<string, never, StyleProgram> = Effect.map(
	StyleProgram,
	serializeProgram,
)

/**
 * Read a build artifact. Validates the schema (failing with `ArtifactDecodeError`) and
 * accumulates all table/linker invariants into `StyleValidationError`.
 */
export const readJson: (
	text: string,
) => Effect.Effect<LinkedSheets, ArtifactDecodeError | StyleValidationError> = Effect.fn(
	"tessera.json.read",
)(function* (text: string) {
	let parsed: unknown
	try {
		parsed = JSON.parse(text)
	} catch (cause) {
		return yield* Effect.fail(new ArtifactDecodeError({ reason: String(cause), cause }))
	}
	const decoded = decodeArtifactResult(parsed)
	if (Result.isFailure(decoded)) {
		return yield* Effect.fail(
			new ArtifactDecodeError({ reason: String(decoded.failure), cause: decoded.failure }),
		)
	}
	const data: ThemeJson = decoded.success
	const issues: StyleIssue[] = []
	const tables = new Map<string | undefined, Map<string, Table>>()

	function install(rows: readonly Table[], surface?: string) {
		const registry = new Map<string, Table>()
		tables.set(surface, registry)
		const result: (AnyRecipe & { readonly target: RecipeTarget })[] = []
		for (const row of rows) {
			const key = targetKey(row.target)
			if (row.control && row.target.kind !== "role") {
				issues.push({ _tag: "InvalidTable", target: key, reason: "only a role may bind a control" })
			}
			if (row.hoverGroupParts.some((k) => !Object.hasOwn(row.parts, k))) {
				issues.push({ _tag: "InvalidTable", target: key, reason: "unknown hover group part" })
			}
			for (const keys of [
				row.flags,
				row.inert,
				row.hoverGroupParts,
				...Object.values(row.options).map((o) => o.values),
			]) {
				if (new Set(keys).size !== keys.length) {
					issues.push({ _tag: "InvalidTable", target: key, reason: "duplicate entry" })
				}
			}
			if (registry.has(key) || !Array.isArray(row.layers)) {
				issues.push({ _tag: "InvalidTable", target: key, reason: "Invalid or duplicate table" })
				continue
			}
			registry.set(key, row)
			result.push({
				target: row.target,
				...(row.control && { control: row.control }),
				parts: row.parts,
				base: {},
				inert: row.inert,
				...(row.motion && { motion: row.motion }),
				flags: Object.fromEntries(row.flags.map((k) => [k, {}])),
				options: Object.fromEntries(
					Object.entries(row.options).map(([k, v]) => [
						k,
						{
							default: v.default,
							values: Object.fromEntries(v.values.map((value) => [value, {}])),
						},
					]),
				),
			})
		}
		return result
	}

	const { name, tokens } = data
	const recipes = install(data.recipes)
	const surfaces = data.surfaces.map((s) => ({
		...s,
		recipes: install(s.recipes, s.name).map((recipe) => ({
			mode: "replace" as const,
			target: recipe.target,
			recipe,
		})),
	}))

	return yield* assembleSheets(
		{ name, tokens, recipes, surfaces },
		(recipe, surface) => {
			const target = targetOf(recipe)
			const row = tables.get(surface)?.get(targetKey(target))
			if (!row) throw Error("Missing compiled table " + targetKey(target))
			return indexRecipe({
				target,
				recipe,
				parts: row.parts,
				inert: row.inert,
				layers: row.layers,
				hoverGroupParts: new Set(row.hoverGroupParts),
				rootTriggersChildHover: row.rootTriggersChildHover,
				defaults: Object.fromEntries(Object.entries(row.options).map(([k, v]) => [k, v.default])),
			})
		},
		issues,
	)
})
