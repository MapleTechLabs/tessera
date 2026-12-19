import { generateSwift as compile, type SwiftGenerateOptions } from "@mapletechlabs/tessera/swift"
import type { SheetSource } from "@mapletechlabs/tessera/style"
import { hazelSystem, hazelVocabularyEnums } from "./style/hazel/index.ts"
import { DEFAULT_THEME_CUSTOMIZATION, resolveTheme } from "./theme.ts"

export type { SwiftGenerateOptions }

/** Generate the UI package's Swift theme with its vocabulary and default palette. */
export function generateSwift(source: SheetSource = hazelSystem, options: SwiftGenerateOptions = {}) {
	return compile(source, {
		vocabularyEnums: hazelVocabularyEnums,
		defaultPalette: resolveTheme(DEFAULT_THEME_CUSTOMIZATION),
		...options,
	})
}
