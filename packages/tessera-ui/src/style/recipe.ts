import type { TagKey } from "../vocabulary/spec.ts"
import type { Recipe } from "@mapletechlabs/tessera/style/schema"
import type { TesseraTokenNames } from "./tokens.ts"

/**
 * Types a Hazel primitive recipe against Hazel's token names and vocabulary `TagKey`,
 * normalizing `target: { kind: "primitive", name: recipe.primitive }` on the returned recipe
 * while preserving the exact `<Options, Flags, Part>` signature for all Hazel recipe files.
 */
export const defineRecipe = <
	const Options extends Readonly<Record<string, string>>,
	Flags extends string = never,
	Part extends string = never,
>(
	recipe: Recipe<Options, Flags, Part, TesseraTokenNames> & { readonly primitive: TagKey },
): Recipe<Options, Flags, Part, TesseraTokenNames> & {
	readonly primitive: TagKey
	readonly target: { readonly kind: "primitive"; readonly name: TagKey }
} => ({
	...recipe,
	target: { kind: "primitive", name: recipe.primitive },
})
