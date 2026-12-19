/**
 * `@mapletechlabs/tessera-ui/hazel` — Hazel Design Pack preset built on the generic Tessera style engine.
 */
import type { TagKey } from "../../vocabulary/spec.ts"
import * as Sets from "../../vocabulary/sets.ts"
import { createStyleBuilder } from "@mapletechlabs/tessera/style/define"
import { design } from "@mapletechlabs/tessera/style/design"
import { recipeMap, recipes as hazelRecipes } from "../recipes/index.ts"
import { tokens as hazelTokens, type TesseraTokenNames } from "../tokens.ts"

export { hazelTokens, hazelRecipes, type TesseraTokenNames }

/** Hazel-bound style builder for extending or overriding Hazel recipes with full token typing. */
export const hazelBuilder = createStyleBuilder(hazelTokens).withPrimitives<TagKey>()

/** Complete Hazel `StyleSystem` preset (tokens and primitive recipes). */
export const hazelSystem = hazelBuilder.defineSystem({
	name: "tessera",
	recipes: hazelRecipes,
})

type HazelDesign = ReturnType<
	typeof design<
		typeof hazelTokens,
		TesseraTokenNames,
		import("@mapletechlabs/tessera/style/schema").HostDeclarations,
		typeof recipeMap
	>
>
export const ui: HazelDesign = design(hazelSystem, recipeMap)
export const controls = ui.controls

/** Hazel vocabulary option enums emitted into SwiftUI `TesseraTheme` when generating Hazel's theme. */
export const hazelVocabularyEnums = {
	TextRole: Sets.textRoles,
	TextTone: Sets.textTones,
	ButtonVariant: Sets.buttonVariants,
	TextStep: [...Sets.textRoles, ...Sets.recipeTextSteps],
	ButtonSize: Sets.buttonSizes,
	BadgeTone: Sets.badgeTones,
	BadgeStyle: Sets.badgeStyles,
	BadgeSize: Sets.badgeSizes,
} as const
