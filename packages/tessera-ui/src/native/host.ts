import { primitives, type AnyExtension, type Platform } from "@mapletechlabs/tessera"
import {
	NativeCapabilities,
	nativeCapabilitiesLayer,
	NativeHost,
	NativeTestHarness,
	NativeTransport,
} from "@mapletechlabs/tessera/native/host"
import { type Batch } from "@mapletechlabs/tessera/native/wire"
import { Layer, Result } from "effect"
import { tags, type TagKey } from "../vocabulary/spec.ts"
import { linkResult, MissingHostBindingError, requirements, type Profile } from "./capabilities.ts"

export {
	NativeCapabilities,
	NativeHost,
	type NativeHostShape,
	type NativeNode,
	NativeTestHarness,
	type NativeTestHarnessShape,
	NativeTransport,
	nativeBatchesTotal,
	nativeInvalidEventsTotal,
	nativeResyncsTotal,
} from "@mapletechlabs/tessera/native/host"
export * from "./capabilities.ts"

export interface TesseraUiNativeHostOptions {
	readonly profile?: Profile
	readonly systemControls?: ReadonlyArray<TagKey>
	readonly extensions?: ReadonlyArray<AnyExtension>
	readonly installedExtensions?: {
		readonly platform: Platform
		readonly providers: Readonly<Record<string, readonly string[]>>
	}
}

const capabilitiesOptions = (options: TesseraUiNativeHostOptions = {}) => ({
	definitions: { ...primitives, ...tags },
	systemControls: options.systemControls ?? [],
	extensions: options.extensions ?? [],
	...(options.installedExtensions ? { installedExtensions: options.installedExtensions } : {}),
	...(options.profile ? { supportsRevealRow: options.profile["list.scrollTo"] } : {}),
	validateNode(node: import("@mapletechlabs/tessera/native/host").NativeNode) {
		if (options.profile) return linkResult(options.profile, requirements(node))
		if (node.tag === "ts:textField" && node.sent.get("secret")?.value === true) {
			return Result.fail(new MissingHostBindingError({ features: ["textField.secret"] }))
		}
		return Result.void
	},
})

/** Capabilities layer bound to Tessera UI's schemas and product obligations. */
export const tesseraUiCapabilitiesLayer = (options: TesseraUiNativeHostOptions = {}) =>
	nativeCapabilitiesLayer(capabilitiesOptions(options))

/** Composable native host layer requiring `NativeTransport` and providing `NativeHost | Renderer | Host`. */
export const nativeHostLayer = (options: TesseraUiNativeHostOptions = {}) =>
	NativeHost.layer.pipe(Layer.provide(tesseraUiCapabilitiesLayer(options)))

/** Deterministic test layer for Tessera UI native hosts with `Tree` verification. */
export const nativeHostTestLayer = (
	options: TesseraUiNativeHostOptions & {
		readonly applyToTree?: boolean
		readonly onBatch?: (batch: Batch) => void
	} = {},
) => NativeHost.testLayer({ ...capabilitiesOptions(options), ...options })
