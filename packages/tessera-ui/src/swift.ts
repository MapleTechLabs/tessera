import { generateSwift as compile, type GenerateSwiftOptions } from "@mapletechlabs/tessera/swift"
import { hazelThemes, hazelTokens } from "./style/hazel/index.ts"
import { DEFAULT_THEME_CUSTOMIZATION, themeOverrides } from "./theme.ts"

export type { GenerateSwiftOptions }

/** Generate the UI package's Swift theme with Hazel tokens and themes. */
export function generateSwift(options: Partial<GenerateSwiftOptions> = {}) {
	return compile({
		tokens: hazelTokens,
		themes: [hazelThemes.dense, hazelThemes.dark],
		overrides: themeOverrides(DEFAULT_THEME_CUSTOMIZATION),
		namespace: "HazelTheme",
		...options,
	})
}
