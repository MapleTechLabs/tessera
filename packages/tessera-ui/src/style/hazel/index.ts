/**
 * `@mapletechlabs/tessera-ui/hazel` — Hazel Design Pack preset built on the generic Tessera style engine.
 */
import type { TagKey } from "../../vocabulary/spec.ts"
import * as Sets from "../../vocabulary/sets.ts"
import { createStyleBuilder, defineSystem } from "@mapletechlabs/tessera/style/define"
import { recipes as hazelRecipes } from "../recipes/index.ts"
import { tokens as hazelTokens, type TesseraTokenNames } from "../tokens.ts"

export { hazelTokens, hazelRecipes, type TesseraTokenNames }

/** Hazel-bound style builder for extending or overriding Hazel recipes with full token typing. */
export const hazelBuilder = createStyleBuilder(hazelTokens).withPrimitives<TagKey>()

/** Complete Hazel `StyleSystem` preset (tokens + all 70 primitive recipes). */
export const hazelSystem = defineSystem({
	name: "tessera",
	tokens: hazelTokens,
	recipes: hazelRecipes,
})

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
