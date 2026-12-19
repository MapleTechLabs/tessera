import { generateSwift as compile, type SwiftGenerateOptions } from "@mapletechlabs/tessera/swift"
import type { AnyRecipe, SheetSource, Tokens } from "@mapletechlabs/tessera/style"
import { hazelVocabularyEnums } from "./style/hazel/index.ts"
import { DEFAULT_THEME_CUSTOMIZATION, resolveTheme } from "./theme.ts"

export type { SwiftGenerateOptions }

export function generateSwift(system: SheetSource, options?: SwiftGenerateOptions): string
export function generateSwift(
	tokens: Tokens,
	recipes: ReadonlyArray<AnyRecipe<any, any>>,
	options?: SwiftGenerateOptions,
): string
export function generateSwift(
	first: SheetSource | Tokens,
	second?: ReadonlyArray<AnyRecipe<any, any>> | SwiftGenerateOptions,
	third?: SwiftGenerateOptions,
): string {
	if ("graph" in first || ("tokens" in first && "recipes" in first))
		return compile(first, second as SwiftGenerateOptions)
	return compile(first, second as ReadonlyArray<AnyRecipe<any, any>>, {
		vocabularyEnums: hazelVocabularyEnums,
		defaultPalette: resolveTheme(DEFAULT_THEME_CUSTOMIZATION, first),
		...third,
	})
}
