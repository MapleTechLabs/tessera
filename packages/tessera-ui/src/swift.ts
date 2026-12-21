import { generateSwift as compile, type GenerateSwiftOptions } from "@mapletechlabs/tessera/swift"
import { uiThemes, uiTokens } from "./style/default/index.ts"

export type { GenerateSwiftOptions }

/** Generate the UI package's Swift theme with default Tessera UI tokens and themes. */
export function generateSwift(options: Partial<GenerateSwiftOptions> = {}) {
	return compile({
		tokens: uiTokens,
		themes: [uiThemes.dense, uiThemes.dark],
		namespace: "TesseraTheme",
		...options,
	})
}
