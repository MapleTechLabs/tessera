/**
 * Author-facing builders for defining generic token sets, recipes (primitives, extensions, roles),
 * surfaces, and composable design packs (`docs/style-language.md`).
 */
import { alpha, hostColor, lit, mix, mixSrgb, ref, same, themed } from "./helpers.ts"
import { mergeRecipePatch, normalizeRecipe, targetKey, targetOf } from "./normalize.ts"
import type {
	AnyRecipe,
	ColorExpr,
	DataState,
	Declarations,
	HostDeclarations,
	Layer,
	MixSpace,
	MotionTrigger,
	BoundMotion,
	MaterialToken,
	StyleRule,
	Option,
	OptionMap,
	PartSpec,
	Recipe,
	RecipeOverride,
	RecipePatch,
	RecipeTarget,
	State,
	StyleSystem,
	Surface,
	SurfaceColorScheme,
	ThemedColor,
	TokenNames,
	TokenOverrides,
	Tokens,
} from "./schema.ts"

/** Derives exact `TokenNames` from a `const` `Tokens` object. */
export type TokenNamesOf<T extends Tokens> = {
	readonly color: keyof T["color"] & string
	readonly hostColor: T["hostColor"] extends Readonly<Record<string, unknown>>
		? keyof T["hostColor"] & string
		: never
	readonly hostScheme: T["hostScheme"] extends Readonly<Record<string, unknown>>
		? keyof T["hostScheme"] & string
		: never
	readonly text: keyof T["text"] & string
	readonly weight: keyof T["font"]["weight"] & string
	readonly space: keyof T["space"] & string
	readonly radius: keyof T["radius"] & string
	readonly material: OptionalKeys<T, "material">
	readonly shadow: keyof T["shadow"] & string
	readonly duration: keyof T["duration"] & string
	readonly easing: keyof T["easing"] & string
	readonly motion: keyof T["motion"] & string
}

/** Identity helper that preserves literal token key types via `const` inference. */
type MaterialDefinitions<N extends TokenNames> = {
	readonly material?: Readonly<Record<string, MaterialToken<N["color"], HostColorOf<N>>>>
}
export const defineTokens = <const T extends Tokens>(
	tokens: T & MaterialDefinitions<NoInfer<TokenNamesOf<T>>>,
): T => tokens

export type RecipeTargetInput<Primitive extends string = string> =
	| {
			readonly primitive: Primitive
			readonly extension?: never
			readonly role?: never
			readonly target?: never
	  }
	| {
			readonly extension: string
			readonly primitive?: never
			readonly role?: never
			readonly target?: never
	  }
	| {
			readonly role: string
			readonly primitive?: never
			readonly extension?: never
			readonly target?: never
	  }
	| {
			readonly target:
				| Exclude<RecipeTarget, { kind: "primitive" }>
				| { readonly kind: "primitive"; readonly name: Primitive }
			readonly primitive?: never
			readonly extension?: never
			readonly role?: never
	  }

type OptionInput<
	Value extends string,
	Part extends string,
	T extends TokenNames,
	Host extends HostDeclarations,
> = {
	readonly default: NoInfer<Value>
	readonly values: Readonly<Record<Value, Layer<Part, T, Host>>>
}

export type RecipeInput<
	O extends OptionMap,
	F extends string,
	P extends string,
	T extends TokenNames,
	Host extends HostDeclarations,
	Primitive extends string = string,
> = RecipeTargetInput<Primitive> & {
	readonly hoverGroup?: true
	readonly parts?: { readonly [K in P]: PartSpec<Exclude<NoInfer<P>, K>> }
	readonly base: Layer<NoInfer<P>, T, Host>
	readonly rules?: readonly StyleRule<NoInfer<P>, T, Host, NoInfer<O>, NoInfer<F>>[]
	readonly options?: { readonly [K in keyof O]: OptionInput<O[K], NoInfer<P>, T, Host> }
	readonly flags?: Readonly<Record<F, Layer<NoInfer<P>, T, Host>>>
	readonly states?: Partial<Record<State, Layer<NoInfer<P>, T, Host>>>
	readonly compounds?: ReadonlyArray<{
		readonly when: Partial<NoInfer<O>> & Partial<Record<NoInfer<F>, true>>
		readonly style: Layer<NoInfer<P>, T, Host>
	}>
	readonly inert?: ReadonlyArray<DataState>
	readonly motion?: Partial<Record<MotionTrigger, ReadonlyArray<BoundMotion<NoInfer<P>, T, NoInfer<O>>>>>
}

const resolveTargetInput = (input: RecipeTargetInput<string>): RecipeTarget => {
	if ("target" in input && input.target !== undefined) return input.target
	if ("primitive" in input && input.primitive !== undefined)
		return { kind: "primitive", name: input.primitive }
	if ("extension" in input && input.extension !== undefined)
		return { kind: "extension", name: input.extension }
	if ("role" in input && input.role !== undefined) return { kind: "role", name: input.role }
	throw new Error("defineRecipe requires `primitive`, `extension`, `role`, or `target`")
}

type HostColorOf<T extends TokenNames> = Exclude<T["hostColor"], undefined>
type HostSchemeOf<T extends TokenNames> = Exclude<T["hostScheme"], undefined>

export interface StyleBuilder<
	Tok extends Tokens,
	T extends TokenNames = TokenNamesOf<Tok>,
	Host extends HostDeclarations = HostDeclarations,
	Primitive extends string = string,
> {
	readonly tokens: Tok

	/** Specialize the typed `host` escape hatch (e.g. `.withHost<BarkHost>()`). */
	readonly withHost: <NextHost extends HostDeclarations>() => StyleBuilder<Tok, T, NextHost, Primitive>

	/** Narrow allowed primitive names (e.g. `.withPrimitives<TagKey>()`). */
	readonly withPrimitives: <NextPrimitive extends string>() => StyleBuilder<Tok, T, Host, NextPrimitive>

	/** A single named slot. Fragments can share typed declarations across independent sheets. */
	readonly role: <const Name extends string>(
		name: Name,
		root: Declarations<T, Host>,
		states?: Partial<Record<State, Declarations<T, Host>>>,
	) => Recipe<{}, never, never, T, Host> & {
		readonly control?: never
		readonly target: { readonly kind: "role"; readonly name: Name }
	}

	/** Define a recipe targeting a primitive, extension, or semantic role with zero manual type args. */
	readonly defineRecipe: (<
		const N extends string,
		const O extends OptionMap = {},
		const F extends string = never,
		const P extends string = never,
	>(
		input: RecipeInput<O, F, P, T, Host, Primitive> & { role: N },
	) => Recipe<O, F, P, T, Host> & {
		readonly control?: never
		readonly target: { readonly kind: "role"; readonly name: N }
	}) &
		(<const O extends OptionMap = {}, const F extends string = never, const P extends string = never>(
			input: RecipeInput<O, F, P, T, Host, Primitive>,
		) => Recipe<O, F, P, T, Host>) & {
			/** Opt-in closed-option exhaustiveness while still inferring `Flags` and `Parts`. */
			readonly withOptions: <const O extends OptionMap>() => <
				const F extends string = never,
				const P extends string = never,
			>(
				input: RecipeInput<O, F, P, T, Host, Primitive>,
			) => Recipe<O, F, P, T, Host>
		}

	/** Type-safe `mode: "extend"` override of an existing recipe (autocompletes base Options, Flags, and Parts). */
	readonly extendRecipe: <
		Options extends OptionMap,
		Flags extends string,
		Part extends string,
		const ExtraParts extends Readonly<Record<string, PartSpec<string>>> = {},
	>(
		base: Recipe<Options, Flags, Part, TokenNames, HostDeclarations>,
		patch: RecipePatch<
			NoInfer<Options>,
			NoInfer<Flags>,
			NoInfer<Part | (keyof ExtraParts & string)>,
			T,
			Host
		> & { readonly parts?: ExtraParts },
	) => RecipeOverride<T, Host>

	/** Type-safe `mode: "replace"` override (starts clean with zero inherited base declarations). */
	readonly replaceRecipe: <
		const O extends OptionMap = {},
		const F extends string = never,
		const P extends string = never,
	>(
		base: AnyRecipe<TokenNames, HostDeclarations> | RecipeTarget,
		replacement: Omit<
			RecipeInput<O, F, P, T, Host, Primitive>,
			"primitive" | "extension" | "role" | "target"
		>,
	) => RecipeOverride<T, Host>

	/** Define a named cascading Surface (token remappings + extend/replace recipe overrides). */
	readonly defineSurface: <const Name extends string>(input: {
		readonly name: Name
		readonly extends?: string | Surface
		readonly colorScheme?: SurfaceColorScheme<HostSchemeOf<T>>
		readonly tokens?: TokenOverrides<T>
		readonly recipes?: ReadonlyArray<RecipeOverride<T, Host>>
	}) => Surface<T, Host> & { readonly name: Name }

	/** Assemble a complete `StyleSystem` bound to this token set. */
	readonly defineSystem: (input: {
		readonly name: string
		readonly recipes: ReadonlyArray<AnyRecipe<T, Host>>
		readonly surfaces?: ReadonlyArray<Surface<T, Host>>
	}) => StyleSystem<Tok, T, Host>

	/** Bound colour expression helpers typed against this system's exact `color` and `hostColor` keys. */
	readonly color: {
		readonly lit: typeof lit
		readonly ref: <const R extends T["color"]>(name: R) => { readonly ref: R }
		readonly host: <const H extends HostColorOf<T>>(name: H) => { readonly host: H }
		readonly mix: (
			a: T["color"] | ColorExpr<T["color"], HostColorOf<T>>,
			percent: number,
			b: T["color"] | ColorExpr<T["color"], HostColorOf<T>>,
			space?: MixSpace,
		) => ColorExpr<T["color"], HostColorOf<T>>
		readonly mixSrgb: (
			a: T["color"] | ColorExpr<T["color"], HostColorOf<T>>,
			percent: number,
			b: T["color"] | ColorExpr<T["color"], HostColorOf<T>>,
		) => ColorExpr<T["color"], HostColorOf<T>>
		readonly alpha: (
			of: T["color"] | ColorExpr<T["color"], HostColorOf<T>>,
			value: number,
		) => ColorExpr<T["color"], HostColorOf<T>>
		readonly same: (
			value: T["color"] | ColorExpr<T["color"], HostColorOf<T>>,
		) => ThemedColor<T["color"], HostColorOf<T>>
		readonly themed: (
			light: T["color"] | ColorExpr<T["color"], HostColorOf<T>>,
			dark: T["color"] | ColorExpr<T["color"], HostColorOf<T>>,
		) => ThemedColor<T["color"], HostColorOf<T>>
	}
}

const buildRecipe = <
	O extends OptionMap,
	F extends string,
	P extends string,
	T extends TokenNames,
	Host extends HostDeclarations,
>(
	input: RecipeInput<O, F, P, T, Host, string>,
): Recipe<O, F, P, T, Host> => {
	const target = resolveTargetInput(input)
	const { primitive: _p, extension: _e, role: _r, target: _t, parts, options, ...rest } = input
	const normalized = normalizeRecipe({
		...rest,
		target,
		...(target.kind === "primitive" ? { primitive: target.name } : {}),
		parts: (parts ?? {}) as Readonly<Record<string, PartSpec<string>>>,
		options: (options ?? {}) as Readonly<Record<string, Option<string, string, T, Host>>>,
	})
	return normalized as unknown as Recipe<O, F, P, T, Host>
}

const makeBuilder = <
	Tok extends Tokens,
	T extends TokenNames,
	Host extends HostDeclarations,
	Primitive extends string,
>(
	tokens: Tok,
): StyleBuilder<Tok, T, Host, Primitive> => {
	const defineRecipeFn = (<
		const O extends OptionMap = {},
		const F extends string = never,
		const P extends string = never,
	>(
		input: RecipeInput<O, F, P, T, Host, Primitive>,
	) => buildRecipe(input)) as StyleBuilder<Tok, T, Host, Primitive>["defineRecipe"]

	;(defineRecipeFn as { withOptions: unknown }).withOptions =
		<const O extends OptionMap>() =>
		<const F extends string = never, const P extends string = never>(
			input: RecipeInput<O, F, P, T, Host, Primitive>,
		) =>
			buildRecipe(input)

	return {
		tokens,
		withHost: <NextHost extends HostDeclarations>() => makeBuilder<Tok, T, NextHost, Primitive>(tokens),
		withPrimitives: <NextPrimitive extends string>() => makeBuilder<Tok, T, Host, NextPrimitive>(tokens),
		role: (role, root, states) => ({
			...defineRecipeFn({
				role,
				base: {
					root,
					...(states && {
						states: Object.fromEntries(
							Object.entries(states).map(([state, writes]) => [state, { root: writes }]),
						),
					}),
				},
			}),
			target: { kind: "role", name: role },
		}),
		defineRecipe: defineRecipeFn,
		extendRecipe: (base, patch) => ({
			mode: "extend",
			target: targetOf(base),
			patch: patch as RecipePatch<OptionMap, string, string, T, Host>,
		}),
		replaceRecipe: (base, replacement) => {
			const target = "kind" in base ? base : targetOf(base)
			return {
				mode: "replace",
				target,
				recipe: buildRecipe({ ...replacement, target }),
			}
		},
		defineSurface: (input) => ({
			name: input.name,
			...(input.extends !== undefined
				? { extends: typeof input.extends === "string" ? input.extends : input.extends.name }
				: {}),
			...(input.colorScheme !== undefined ? { colorScheme: input.colorScheme } : {}),
			...(input.tokens !== undefined ? { tokens: input.tokens } : {}),
			...(input.recipes !== undefined ? { recipes: input.recipes } : {}),
		}),
		defineSystem: (input) => ({
			name: input.name,
			tokens,
			recipes: input.recipes.map((r) => normalizeRecipe(r)),
			...(input.surfaces !== undefined ? { surfaces: input.surfaces } : {}),
		}),
		color: {
			lit,
			ref: ref as StyleBuilder<Tok, T, Host, Primitive>["color"]["ref"],
			host: hostColor as StyleBuilder<Tok, T, Host, Primitive>["color"]["host"],
			mix: mix as StyleBuilder<Tok, T, Host, Primitive>["color"]["mix"],
			mixSrgb: mixSrgb as StyleBuilder<Tok, T, Host, Primitive>["color"]["mixSrgb"],
			alpha: alpha as StyleBuilder<Tok, T, Host, Primitive>["color"]["alpha"],
			same: same as StyleBuilder<Tok, T, Host, Primitive>["color"]["same"],
			themed: themed as StyleBuilder<Tok, T, Host, Primitive>["color"]["themed"],
		},
	}
}

/** Creates a typed recipe/surface/system builder bound to `tokens`. */
export const createStyleBuilder = <const Tok extends Tokens>(
	tokens: Tok & MaterialDefinitions<NoInfer<TokenNamesOf<Tok>>>,
): StyleBuilder<Tok, TokenNamesOf<Tok>, HostDeclarations, string> =>
	makeBuilder<Tok, TokenNamesOf<Tok>, HostDeclarations, string>(tokens)

/** Standalone system assembler. */
export const defineSystem = <
	const Tok extends Tokens,
	T extends TokenNames = TokenNamesOf<Tok>,
	Host extends HostDeclarations = HostDeclarations,
>(
	system: StyleSystem<Tok, T, Host>,
): StyleSystem<Tok, T, Host> => ({
	...system,
	recipes: system.recipes.map((r) => normalizeRecipe(r)),
})

export interface TokenExtension {
	readonly palette?: Tokens["palette"]
	readonly hostColor?: Tokens["hostColor"]
	readonly hostScheme?: Tokens["hostScheme"]
	readonly color?: Tokens["color"]
	readonly font?: Partial<Omit<Tokens["font"], "weight">> & {
		readonly weight?: Tokens["font"]["weight"]
	}
	readonly text?: Tokens["text"]
	readonly space?: Tokens["space"]
	readonly radius?: Tokens["radius"]
	readonly duration?: Tokens["duration"]
	readonly easing?: Tokens["easing"]
	readonly material?: Tokens["material"]
	readonly shadow?: Tokens["shadow"]
	readonly keyframes?: Tokens["keyframes"]
	readonly motion?: Tokens["motion"]
	readonly regularBreakpoint?: number
	readonly hostPalette?: Tokens["hostPalette"]
}

const mergeTokens = (base: Tokens, ext: TokenExtension | undefined): Tokens => {
	if (ext === undefined) return base
	return {
		...base,
		palette: { ...base.palette, ...(ext.palette ?? {}) },
		...(base.hostColor !== undefined || ext.hostColor !== undefined
			? { hostColor: { ...(base.hostColor ?? {}), ...(ext.hostColor ?? {}) } }
			: {}),
		...(base.hostScheme !== undefined || ext.hostScheme !== undefined
			? { hostScheme: { ...(base.hostScheme ?? {}), ...(ext.hostScheme ?? {}) } }
			: {}),
		color: { ...base.color, ...(ext.color ?? {}) },
		font: {
			...base.font,
			...(ext.font ?? {}),
			weight: { ...base.font.weight, ...(ext.font?.weight ?? {}) },
		},
		text: { ...base.text, ...(ext.text ?? {}) },
		space: { ...base.space, ...(ext.space ?? {}) },
		radius: { ...base.radius, ...(ext.radius ?? {}) },
		duration: { ...base.duration, ...(ext.duration ?? {}) },
		easing: { ...base.easing, ...(ext.easing ?? {}) },
		...(base.material || ext.material ? { material: { ...base.material, ...ext.material } } : {}),
		shadow: { ...base.shadow, ...(ext.shadow ?? {}) },
		keyframes: { ...base.keyframes, ...(ext.keyframes ?? {}) },
		motion: { ...base.motion, ...(ext.motion ?? {}) },
		...(ext.regularBreakpoint !== undefined ? { regularBreakpoint: ext.regularBreakpoint } : {}),
		...(ext.hostPalette !== undefined ? { hostPalette: ext.hostPalette } : {}),
	}
}

type KeysOf<R> = [R] extends [undefined]
	? never
	: R extends Readonly<Record<string, unknown>>
		? keyof R & string
		: never

type OptionalKeys<Obj, K extends string> = K extends keyof Obj ? KeysOf<Obj[K]> : never

type FontWeightKeys<ExtTok> = "font" extends keyof ExtTok
	? OptionalKeys<NonNullable<ExtTok["font"]>, "weight">
	: never

export type MergedTokenNames<BaseTok extends Tokens, ExtTok extends TokenExtension> = {
	readonly color: KeysOf<BaseTok["color"]> | OptionalKeys<ExtTok, "color">
	readonly hostColor: KeysOf<BaseTok["hostColor"]> | OptionalKeys<ExtTok, "hostColor">
	readonly hostScheme: KeysOf<BaseTok["hostScheme"]> | OptionalKeys<ExtTok, "hostScheme">
	readonly text: KeysOf<BaseTok["text"]> | OptionalKeys<ExtTok, "text">
	readonly weight: KeysOf<BaseTok["font"]["weight"]> | FontWeightKeys<ExtTok>
	readonly space: KeysOf<BaseTok["space"]> | OptionalKeys<ExtTok, "space">
	readonly radius: KeysOf<BaseTok["radius"]> | OptionalKeys<ExtTok, "radius">
	readonly material: OptionalKeys<BaseTok, "material"> | OptionalKeys<ExtTok, "material">
	readonly shadow: KeysOf<BaseTok["shadow"]> | OptionalKeys<ExtTok, "shadow">
	readonly duration: KeysOf<BaseTok["duration"]> | OptionalKeys<ExtTok, "duration">
	readonly easing: KeysOf<BaseTok["easing"]> | OptionalKeys<ExtTok, "easing">
	readonly motion: KeysOf<BaseTok["motion"]> | OptionalKeys<ExtTok, "motion">
}

type ExtendedNames<B extends TokenNames, E extends TokenExtension> = {
	readonly [K in keyof TokenNames]-?:
		| Exclude<B[K], undefined>
		| (K extends "weight" ? FontWeightKeys<E> : OptionalKeys<E, K>)
}

/**
 * Extends an existing `StyleSystem` (such as Hazel) with additional tokens, recipe additions/overrides,
 * and surfaces. Tokens merge first, then a callback receives a `StyleBuilder` typed against the merged
 * token set so new recipes and surfaces can reference both inherited and newly added tokens.
 */
export const extendSystem = <
	BaseTok extends Tokens,
	BaseNames extends TokenNames,
	const ExtTok extends TokenExtension = {},
	Host extends HostDeclarations = HostDeclarations,
>(
	base: StyleSystem<BaseTok, BaseNames, Host>,
	options: {
		readonly name?: string
		readonly tokens?: ExtTok & MaterialDefinitions<NoInfer<ExtendedNames<BaseNames, ExtTok>>>
		readonly configure?: (
			builder: StyleBuilder<Tokens, ExtendedNames<BaseNames, ExtTok>, Host, string>,
		) => {
			readonly recipes?: ReadonlyArray<AnyRecipe<ExtendedNames<BaseNames, ExtTok>, Host>>
			readonly overrides?: ReadonlyArray<RecipeOverride<ExtendedNames<BaseNames, ExtTok>, Host>>
			readonly surfaces?: ReadonlyArray<Surface<ExtendedNames<BaseNames, ExtTok>, Host>>
		}
	},
): StyleSystem<Tokens, ExtendedNames<BaseNames, ExtTok>, Host> => {
	type MergedT = ExtendedNames<BaseNames, ExtTok>
	const mergedTokens = mergeTokens(base.tokens, options.tokens)
	const builder = makeBuilder<Tokens, MergedT, Host, string>(mergedTokens)
	const extra = options.configure?.(builder)

	const recipeMap = new Map<string, AnyRecipe<MergedT, Host>>()
	for (const r of base.recipes) {
		const norm = normalizeRecipe(r) as AnyRecipe<MergedT, Host>
		if (recipeMap.has(targetKey(targetOf(norm))))
			throw Error("Duplicate target " + targetKey(targetOf(norm)))
		recipeMap.set(targetKey(targetOf(norm)), norm)
	}
	for (const override of extra?.overrides ?? []) {
		const key = targetKey(override.target)
		if (override.mode === "replace") {
			recipeMap.set(key, normalizeRecipe({ ...override.recipe, target: override.target }))
		} else {
			const existing = recipeMap.get(key)
			if (existing === undefined) throw new Error(`extendSystem: cannot extend unknown target "${key}"`)
			recipeMap.set(key, mergeRecipePatch(existing, override.patch))
		}
	}
	for (const r of extra?.recipes ?? []) {
		const norm = normalizeRecipe(r)
		if (recipeMap.has(targetKey(norm.target))) throw Error("Duplicate target " + targetKey(norm.target))
		recipeMap.set(targetKey(targetOf(norm)), norm)
	}

	const surfaceMap = new Map<string, Surface<MergedT, Host>>()
	for (const s of base.surfaces ?? []) {
		if (surfaceMap.has(s.name)) throw Error("Duplicate surface " + s.name)
		// Extension only adds names. TypeScript cannot prove containment through the
		// optional token groups and the conditional types in a surface override.
		surfaceMap.set(s.name, s as unknown as Surface<MergedT, Host>)
	}
	for (const s of extra?.surfaces ?? []) {
		if (surfaceMap.has(s.name)) throw Error("Duplicate surface " + s.name)
		surfaceMap.set(s.name, s)
	}

	return {
		name: options.name ?? base.name,
		tokens: mergedTokens,
		recipes: [...recipeMap.values()],
		...(surfaceMap.size > 0 ? { surfaces: [...surfaceMap.values()] } : {}),
	}
}
