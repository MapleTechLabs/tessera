import { Effect, Function as Fn } from "effect"
import {
	StyleContractError,
	StyleLookupError,
	type StyleValidationError,
	UnsupportedHostWritesError,
} from "./errors.ts"
import { linkSheets, type SheetSource } from "./link.ts"
import type { CompiledWhen } from "./normalize.ts"
import type { CanonicalDeclarations, RecipeTarget } from "./schema.ts"

export type HostSupport = "native" | "lowered" | "fallback" | "unsupported"
type Field = keyof CanonicalDeclarations
export interface WriteLocation {
	readonly target: RecipeTarget
	readonly surface?: string
	readonly part: string | null
	readonly index: number
	readonly when: CompiledWhen
}
export type StyleWrite = WriteLocation &
	{
		[K in Field]-?: { readonly field: K } & (
			| { readonly operation: "set"; readonly value: NonNullable<CanonicalDeclarations[K]> }
			| (null extends CanonicalDeclarations[K]
					? { readonly operation: "clear"; readonly value: null }
					: never)
		)
	}[Field]
export type HostReport = { readonly support: HostSupport; readonly reason?: string }
export type HostPolicy = (write: StyleWrite, siblings: readonly StyleWrite[]) => HostReport
export type HostFinding = StyleWrite & HostReport & { readonly scope: "control" | "role-only" | "combined" }

export interface InspectHostOptions {
	readonly surface?: string
	readonly target?: RecipeTarget | string
	readonly role?: string
	readonly strict?: boolean
}

export type InspectHostError =
	| StyleValidationError
	| StyleLookupError
	| StyleContractError
	| UnsupportedHostWritesError

/**
 * Inspect effective writes, including inherited recipes, before selecting a renderer.
 * When `strict: true`, accumulates every unsupported write into `UnsupportedHostWritesError`.
 */
export const inspectHost: {
	(
		policy: HostPolicy,
		options?: InspectHostOptions,
	): (source: SheetSource) => Effect.Effect<ReadonlyArray<HostFinding>, InspectHostError>
	(
		source: SheetSource,
		policy: HostPolicy,
		options?: InspectHostOptions,
	): Effect.Effect<ReadonlyArray<HostFinding>, InspectHostError>
} = Fn.dual(
	(args) => typeof args[0] === "object" && args[0] !== null && ("recipes" in args[0] || "graph" in args[0]),
	Effect.fn("tessera.style.inspectHost")(function* (
		source: SheetSource,
		policy: HostPolicy,
		options: InspectHostOptions = {},
	) {
		const program = yield* linkSheets(source)
		const { surface, target } = options
		const registry =
			surface === undefined ? program.graph.rootRecipes : program.graph.surfaces.get(surface)?.recipes
		if (!registry) {
			return yield* Effect.fail(new StyleLookupError({ kind: "surface", target: String(surface) }))
		}
		const sheets =
			target === undefined
				? [...registry.values()].map(program.sheet)
				: [yield* Effect.fromResult(program.lookupResult(target, surface))]
		const combined = options.role !== undefined
		if (options.role !== undefined) {
			if (target === undefined) {
				return yield* Effect.fail(
					new StyleContractError({
						target: options.role,
						reason: "A combined inspection requires a target",
					}),
				)
			}
			const role = yield* Effect.fromResult(
				program.lookupResult({ kind: "role", name: options.role }, surface),
			)
			const base = sheets[0]!.target
			if (role.recipe.control && (base.kind !== "primitive" || base.name !== role.recipe.control)) {
				return yield* Effect.fail(
					new StyleContractError({
						target: base.name,
						reason: `Role ${options.role} cannot style ${base.name}`,
					}),
				)
			}
			sheets.push(role)
		}
		const results: HostFinding[] = []
		const unsupported: HostFinding[] = []
		const groups = combined ? [sheets] : sheets.map((sheet) => [sheet])
		for (const group of groups) {
			const scope = combined ? "combined" : group[0]!.target.kind === "role" ? "role-only" : "control"
			const writes: StyleWrite[] = []
			const parts = new Map<string | null, StyleWrite[]>()
			for (const sheet of group)
				sheet.layers.forEach(({ part, when, declarations }, index) => {
					let siblings = parts.get(part)
					if (!siblings) {
						siblings = []
						parts.set(part, siblings)
					}
					for (const [field, value] of Object.entries(declarations)) {
						if (value === undefined) continue
						const write = {
							target: sheet.target,
							...(surface !== undefined && { surface }),
							part,
							when,
							index,
							field,
							value,
							operation: value === null ? "clear" : "set",
						} as StyleWrite
						writes.push(write)
						siblings.push(write)
					}
				})
			for (const write of writes) {
				const report = policy(write, parts.get(write.part)!)
				const finding: HostFinding = { ...write, ...report, scope }
				if (options.strict && report.support === "unsupported") {
					unsupported.push(finding)
				}
				results.push(finding)
			}
		}
		if (unsupported.length > 0) {
			return yield* Effect.fail(new UnsupportedHostWritesError({ findings: unsupported }))
		}
		return results
	}),
)
