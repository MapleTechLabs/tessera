/** Define a platform-independent vocabulary and build Effect UI components with it. */
export * from "./vocabulary/Tessera.ts"
export * from "./vocabulary/spec.ts"
export * from "./vocabulary/options.ts"
export * from "./runtime.ts"
export * as TesseraCommand from "./vocabulary/TesseraCommand.ts"
export * as HostComponent from "./hostComponent.ts"
export {
	component,
	compose,
	extendPrimitives,
	InputState,
	InputChange,
	primitives,
	screen,
	type Builders,
	type ComponentEvents,
	type ComponentHandlers,
	type ComponentStyleProps,
	type StatelessComponent,
} from "./primitives.ts"
