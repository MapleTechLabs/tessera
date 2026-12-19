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

/** Inspect effective writes, including inherited recipes, before selecting a renderer. */
export function inspectHost(
	source: SheetSource,
	policy: HostPolicy,
	options: { surface?: string; target?: RecipeTarget | string; role?: string; strict?: boolean } = {},
) {
	const program = linkSheets(source)
	const { surface, target } = options
	const registry =
		surface === undefined ? program.graph.rootRecipes : program.graph.surfaces.get(surface)?.recipes
	if (!registry) throw Error("Unknown surface " + surface)
	const sheets =
		target === undefined ? [...registry.values()].map(program.sheet) : [program.lookup(target, surface)]
	const combined = options.role !== undefined
	if (options.role !== undefined) {
		if (target === undefined) throw Error("A combined inspection requires a target")
		const role = program.lookup({ kind: "role", name: options.role }, surface)
		const base = sheets[0]!.target
		if (role.recipe.control && (base.kind !== "primitive" || base.name !== role.recipe.control))
			throw Error("Role " + options.role + " cannot style " + base.name)
		sheets.push(role)
	}
	const results: HostFinding[] = []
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
			if (options.strict && report.support === "unsupported") {
				const path = [
					surface,
					write.target.kind,
					write.target.name,
					write.part ?? "root",
					write.index,
					write.field,
				]
					.filter((v) => v !== undefined)
					.join(".")
				throw Error(path + ": " + (report.reason ?? "unsupported"))
			}
			results.push({ ...write, ...report, scope })
		}
	}
	return results
}
