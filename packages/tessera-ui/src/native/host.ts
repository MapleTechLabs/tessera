import { makeNativeHost as makeHost, type NativeHost } from "@mapletechlabs/tessera/native/host"
import { WireError, type Batch } from "@mapletechlabs/tessera/native/wire"
import { primitives, type AnyExtension } from "@mapletechlabs/tessera"
import { tags, type TagKey } from "../vocabulary/spec.ts"
import { link, requirements, type Profile } from "./capabilities.ts"

export { CommandFailed, type NativeHost, type NativeNode } from "@mapletechlabs/tessera/native/host"
export * from "./capabilities.ts"

export interface NativeHostOptions {
	readonly profile?: Profile
	readonly systemControls?: ReadonlyArray<TagKey>
	readonly extensions?: ReadonlyArray<AnyExtension>
}

/** Bind the bridge to Tessera UI's schemas and the installed client's control capabilities. */
export const makeNativeHost = (send: (batch: Batch) => void, options: NativeHostOptions = {}): NativeHost =>
	makeHost(send, {
		definitions: { ...primitives, ...tags },
		systemControls: options.systemControls ?? [],
		extensions: options.extensions ?? [],
		...(options.profile ? { supportsRevealRow: options.profile["list.scrollTo"] } : {}),
		validateNode(node) {
			if (options.profile) link(options.profile, requirements(node))
			else if (node.tag === "ts:textField" && node.sent.get("secret")?.value === true)
				throw new WireError("Missing host binding: textField.secret")
		},
	})
