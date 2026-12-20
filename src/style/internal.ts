/**
 * Internal compiler & host plumbing — not re-exported from `@mapletechlabs/tessera/style`.
 */
export { mixOklab, mixSrgbRgba, sameRgba, transparent, withAlpha } from "./color.ts"
export {
	buildReverseDeps,
	computeAffectedTokens,
	getPaletteRefs,
	getSystemHandle,
	getTokenData,
	getTokenRefOwner,
	validateTokenData,
	type NormalizedShadowToken,
	type NormalizedTextToken,
	type TokenSystemData,
} from "./tokens.ts"
export {
	getThemeData,
	resolveColorExpr,
	rgbaToWire,
	rootToWireTheme,
	serializeStyleForWire,
	themeToWireTheme,
	validateThemeData,
	type ThemeData,
	type ThemeDelta,
	type WireMaterial,
	type WireRgba,
	type WireShadowLayer,
	type WireTextToken,
	type WireTheme,
	type WireThemedRgba,
} from "./theme.ts"
export {
	collectStaticStyles,
	CONDITION_TIERS,
	conditionKey,
	conditionSpecificity,
	conditionTier,
	getStyleTokenOwners,
	normalizeDeclarations,
	type CanonicalDeclarations,
	type StyleCollectionItem,
	type StyleEntry,
} from "./style.ts"
export { resolveSymbolicExpr, sameSymbolic } from "./engine.ts"
export {
	acquireDocumentStyleSheet,
	BASE_RESET_CSS,
	compileDynamicInline,
	compileStyleAtoms,
	createWebStyleSheet,
	cssVarName,
	emitRootTokensCss,
	emitThemeCss,
	formatColorCss,
	formatLengthCss,
	formatRadiusCss,
	getDocumentStyleSheet,
	type CompiledAtom,
	type DynamicInlinePatch,
	type WebStyleSheet,
} from "./web.ts"
