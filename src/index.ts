/** Define a platform-independent vocabulary and build Effect UI components with it. */
export * from "./vocabulary/Tessera.ts"
export * from "./vocabulary/spec.ts"
export * from "./vocabulary/options.ts"
export * from "./runtime.ts"
export * as TesseraCommand from "./vocabulary/TesseraCommand.ts"
export * as TextField from "./vocabulary/TextField.ts"
export { type NearRow, nearRow, nearRows, type NearRowsOptions } from "./near-rows.ts"
export {
	bindDesignSystem,
	component,
	compose,
	extendPrimitives,
	Feedback,
	InputState,
	InputChange,
	primitives,
	screen,
	strictPrimitives,
	type BoundDesignSystemUI,
	type Builders,
	type ComponentEvents,
	type ComponentHandlers,
	type ComponentStyleProps,
	type StatelessComponent,
	type StrictBuilders,
	type StrictComponentStyleProps,
	type StrictElements,
	type StrictStatelessComponent,
	type StrictStyleSlot,
} from "./primitives.ts"
