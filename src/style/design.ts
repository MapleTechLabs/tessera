import { resolveSurfaceGraph, normalizePartSpec, targetKey, targetOf } from "./normalize.ts"
import type { ResolveQuery } from "./resolve.ts"
import type {
	AnyRecipe,
	BoundMotion,
	Recipe,
	MotionTrigger,
	HostDeclarations,
	Layer,
	PartStyles,
	State,
	StyleRule,
	StyleSystem,
	Surface,
	TokenNames,
	Tokens,
	TokenOverrides,
} from "./schema.ts"

type Parts<R extends AnyRecipe> = keyof R["parts"] & string
type Flags<R extends AnyRecipe> = keyof NonNullable<R["flags"]> & string
type Options<R extends AnyRecipe> = { [K in keyof R["options"]]: keyof R["options"][K]["values"] & string }
type Body<R extends AnyRecipe, T extends TokenNames, H extends HostDeclarations> = Pick<
	PartStyles<Parts<R>, T, H>,
	"root" | "parts"
> & {
	readonly variants?: [keyof Options<R>] extends [never]
		? never
		: { [K in keyof Options<R>]?: Record<Options<R>[K], Layer<Parts<R>, T, H>> }
	readonly rules?: readonly StyleRule<Parts<R>, T, H, Options<R>, Flags<R>>[]
}
const styleHandle: unique symbol = Symbol("control style")
export interface ControlStyle<K extends string, Name extends string = string> {
	readonly [styleHandle]: K
	readonly control: K
	readonly target: { readonly kind: "role"; readonly name: Name }
}

type Query<R extends AnyRecipe, K extends string> = Pick<ResolveQuery, "sizeClass" | "surface" | "states"> & {
	readonly part?: Parts<R>
	readonly flags?: readonly Flags<R>[]
	readonly options?: [keyof Options<R>] extends [never] ? never : Readonly<Partial<Options<R>>>
	readonly partStates?: [Parts<R>] extends [never]
		? never
		: Readonly<Partial<Record<Parts<R>, readonly State[]>>>
	readonly styles?: ControlStyle<K>
}

function sameContract(key: string, a: AnyRecipe, b: AnyRecipe) {
	const sameKeys = (x: object, y: object) =>
		Object.keys(x).length === Object.keys(y).length && Object.keys(x).every((k) => Object.hasOwn(y, k))
	const parts = Object.entries(a.parts).every(([k, spec]) => {
		const x = normalizePartSpec(spec),
			y = b.parts[k] && normalizePartSpec(b.parts[k])
		return y && x.kind === y.kind && x.in === y.in && x.layer === y.layer
	})
	const options = Object.entries(a.options).every(
		([k, x]) => x.default === b.options[k]?.default && sameKeys(x.values, b.options[k].values),
	)
	if (
		!parts ||
		!options ||
		!sameKeys(a.parts, b.parts) ||
		!sameKeys(a.options, b.options) ||
		!sameKeys(a.flags ?? {}, b.flags ?? {}) ||
		(a.inert ?? []).length !== (b.inert ?? []).length ||
		a.inert?.some((k) => !b.inert?.includes(k))
	)
		throw Error("Incompatible control contract for " + key)
}

type ContractRecipe<R extends AnyRecipe, T extends TokenNames, H extends HostDeclarations> = Recipe<
	Options<R>,
	Flags<R>,
	Parts<R>,
	T,
	H
>
const replacement: unique symbol = Symbol("control replacement")
export interface ControlReplacement<K extends string> {
	readonly [replacement]: K
	readonly target: { readonly kind: "primitive"; readonly name: K }
	readonly primitive: K
}

/** Bind local styles to installed control contracts. Nothing executable enters a linked sheet. */
export function design<
	Tok extends Tokens,
	T extends TokenNames,
	H extends HostDeclarations,
	const Registry extends Record<string, AnyRecipe<T, H>>,
>(system: StyleSystem<Tok, T, H>, registry: Registry) {
	type Key = keyof Registry & string
	type Input<K extends Key> = Body<Registry[K], T, H>
	const controls = Object.fromEntries(Object.keys(registry).map((k) => [k, k])) as {
		readonly [K in Key]: K
	}
	const installed = new Map(system.recipes.map((r) => [targetKey(targetOf(r)), r]))
	function contract(key: Key) {
		const declaration = registry[key]
		const current = installed.get("primitive:" + key)
		if (!declaration || !current || targetKey(targetOf(declaration)) !== "primitive:" + key)
			throw Error("Missing control " + key)
		sameContract(key, declaration, current)
		return current
	}
	for (const key of Object.keys(registry)) contract(key)
	type RecipeBody<K extends Key> = Input<K> & {
		readonly motion?: Partial<
			Record<MotionTrigger, readonly BoundMotion<Parts<Registry[K]>, T, Options<Registry[K]>>[]>
		>
	}
	function recipe<K extends Key>(
		key: K,
		input: RecipeBody<NoInfer<K>>,
	): ContractRecipe<Registry[K], T, H> & ControlReplacement<K>
	function recipe<K extends Key>(key: K, input: RecipeBody<K>): AnyRecipe<T, H> & ControlReplacement<K> {
		const control = contract(key)
		const motion = input.motion ?? control.motion
		for (const name of Object.keys(input.variants ?? {})) {
			if (!Object.hasOwn(control.options, name)) throw Error(key + ": unknown variant " + name)
			const values = input.variants?.[name] ?? {}
			const domain = control.options[name]!.values
			if (
				Object.keys(values).length !== Object.keys(domain).length ||
				Object.keys(domain).some((v) => !Object.hasOwn(values, v))
			)
				throw Error(key + ": incomplete variant " + name)
		}
		const options = Object.fromEntries(
			Object.entries(control.options).map(([name, spec]) => {
				const values =
					input.variants?.[name] ??
					Object.fromEntries(Object.keys(spec.values).map((value) => [value, {}]))
				return [name, { default: spec.default, values }]
			}),
		)
		return {
			[replacement]: key,
			target: { kind: "primitive", name: key },
			primitive: key,
			parts: control.parts,
			options,
			...(control.inert && { inert: control.inert }),
			flags: Object.fromEntries(Object.keys(control.flags ?? {}).map((k) => [k, {}])),
			base: { ...(input.root && { root: input.root }), ...(input.parts && { parts: input.parts }) },
			...(input.rules && { rules: input.rules }),
			...(motion && { motion }),
			...(control.hoverGroup && { hoverGroup: control.hoverGroup }),
		}
	}
	function styles<K extends Key, const Name extends string>(
		key: K,
		name: Name extends "" ? never : Name,
		input: Input<NoInfer<K>>,
		...others: readonly Omit<Input<NoInfer<K>>, "variants">[]
	): ContractRecipe<Registry[K], T, H> & ControlStyle<K, Name>
	function styles<K extends Key>(
		key: K,
		name: string,
		input: Input<K>,
		...others: readonly Omit<Input<K>, "variants">[]
	): AnyRecipe<T, H> & ControlStyle<K> {
		if (!name.trim()) throw Error("Empty style name")
		const { [replacement]: _, motion, hoverGroup, primitive, ...base } = recipe<K>(key, input)
		const rules: StyleRule<string, T, H>[] = [...(base.rules ?? [])]
		for (const next of others) {
			if ("variants" in next) throw Error("Declare variants in the first style fragment")
			rules.push(
				{ ...(next.root && { root: next.root }), ...(next.parts && { parts: next.parts }) },
				...(next.rules ?? []),
			)
		}
		return {
			...base,
			[styleHandle]: key,
			control: key,
			target: { kind: "role", name },
			rules,
		}
	}
	function variants<
		K extends Key,
		A extends keyof Options<Registry[K]>,
		const V extends Record<Options<Registry[K]>[A], unknown>,
	>(
		key: K,
		axis: A,
		values: V & Record<Exclude<keyof V, Options<Registry[K]>[A]>, never>,
		map: (value: V[keyof V]) => Layer<Parts<Registry[K]>, T, H>,
	) {
		const spec = contract(key).options[String(axis)]
		if (!spec) throw Error("Unknown variant " + String(axis))
		if (
			Object.keys(spec.values).length !== Object.keys(values).length ||
			Object.keys(spec.values).some((k) => !Object.hasOwn(values, k))
		)
			throw Error("Missing value for " + String(axis))
		return Object.fromEntries(
			Object.keys(spec.values).map((k) => [k, map(values[k as keyof V])]),
		) as Record<Options<Registry[K]>[A], Layer<Parts<Registry[K]>, T, H>>
	}
	function query<K extends Key>(key: K, input: Query<Registry[NoInfer<K>], NoInfer<K>> = {}) {
		const { styles, options, partStates, part, surface, flags, states, sizeClass } = input
		if (styles && styles.control !== key) throw Error("Style target mismatch for " + key)
		return {
			target: key,
			...(surface !== undefined && { surface }),
			...(sizeClass !== undefined && { sizeClass }),
			...(part !== undefined && { part }),
			...(flags && { flags }),
			...(states && { states }),
			...(styles && { role: styles.target.name }),
			...(options && { options }),
			...(partStates && { partStates }),
		} as const
	}
	type Handle = AnyRecipe<T, H> & ControlStyle<Key>

	return {
		controls,
		styles,
		recipe,
		variants,
		surface<const N extends string>(
			name: N extends "" ? never : N,
			tokens: TokenOverrides<T>,
			options: Omit<Surface<T, H>, "name" | "tokens"> = {},
		) {
			return { ...options, name, tokens }
		},
		query,
		pack<
			const Styles extends readonly Handle[] = readonly [],
			const Surfaces extends readonly Surface<T, H>[] = readonly [],
		>(input: {
			name?: string
			styles?: Styles
			recipes?: readonly (AnyRecipe<T, H> & ControlReplacement<Key>)[]
			surfaces?: Surfaces
		}) {
			const installedStyles = new Set<Handle>(input.styles)
			const installedSurfaces = new Set((input.surfaces ?? []).map((s) => s.name))
			function boundQuery<K extends Key>(
				key: K,
				inputQuery: Omit<Query<Registry[NoInfer<K>], NoInfer<K>>, "styles" | "surface"> & {
					readonly styles?: Styles[number] & ControlStyle<NoInfer<K>>
					readonly surface?: Surfaces[number]["name"] | readonly Surfaces[number]["name"][]
				} = {},
			) {
				const { styles, surface } = inputQuery
				if (styles && !installedStyles.has(styles))
					throw Error("Style is not installed in this pack: " + styles.target.name)
				for (const name of typeof surface === "string" ? [surface] : (surface ?? []))
					if (!installedSurfaces.has(name)) throw Error("Unknown surface " + name)
				return query<K>(key, inputQuery)
			}
			const replacements = new Map<string, AnyRecipe<T, H>>()
			for (const r of input.recipes ?? []) {
				const k = targetKey(targetOf(r))
				if (!installed.has(k) || replacements.has(k)) throw Error("Invalid control replacement " + k)
				if (r[replacement] !== r.primitive) throw Error("Invalid control replacement " + k)
				sameContract(k, contract(r.primitive), r)
				if (k !== "primitive:" + r.primitive) throw Error("Invalid control replacement " + k)
				replacements.set(k, r)
			}
			const pack = {
				...system,
				query: boundQuery,
				name: input.name ?? system.name,
				recipes: [
					...system.recipes.map((r) => replacements.get(targetKey(targetOf(r))) ?? r),
					...(input.styles ?? []),
				],
				surfaces: [...(system.surfaces ?? []), ...(input.surfaces ?? [])],
			}
			if (pack.surfaces.some((s) => s.recipes?.length)) {
				for (const surface of resolveSurfaceGraph(pack).surfaces.values()) {
					for (const key of surface.overriddenRecipeKeys) {
						const recipe = surface.recipes.get(key)
						if (
							recipe?.target?.kind === "primitive" &&
							Object.hasOwn(registry, recipe.target.name)
						)
							sameContract(key, installed.get(key)!, recipe)
					}
				}
			}
			const typed: StyleSystem<Tok, T, H> & { readonly query: typeof boundQuery } = pack
			return typed
		},
	}
}
