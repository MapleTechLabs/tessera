/** Define a platform-independent vocabulary and build Effect UI components with it. */
export * from "./vocabulary/Tessera.ts"
export * from "./vocabulary/spec.ts"
export * from "./vocabulary/options.ts"
export * from "./runtime.ts"
export * as TesseraCommand from "./vocabulary/TesseraCommand.ts"
export {
	component,
	compose,
	InputState,
	InputChange,
	primitives,
	screen,
	type Builders,
} from "./primitives.ts"
