import { Context, Data, Effect, Layer, Result } from "effect"
import { primitives } from "../primitives.ts"
import type { Platform } from "../vocabulary/options.ts"
import type { Definitions } from "../vocabulary/spec.ts"
import type { AnyExtension } from "../vocabulary/Tessera.ts"
import type { NativeNode } from "./host.ts"

export type ExtensionLinkIssue =
	| { readonly _tag: "DuplicateExtension"; readonly name: string }
	| { readonly _tag: "MissingExtension"; readonly name: string }
	| { readonly _tag: "UndeclaredExtension"; readonly name: string }
	| { readonly _tag: "UnexpectedExtensionEvent"; readonly name: string; readonly event: string }
	| { readonly _tag: "MissingExtensionEvent"; readonly name: string; readonly event: string }

const formatIssue = (issue: ExtensionLinkIssue): string => {
	switch (issue._tag) {
		case "DuplicateExtension":
			return `Duplicate extension: ${issue.name}`
		case "MissingExtension":
			return `Missing extension: ${issue.name}`
		case "UndeclaredExtension":
			return `Undeclared extension: ${issue.name}`
		case "UnexpectedExtensionEvent":
			return `Unexpected extension event: ${issue.name}.${issue.event}`
		case "MissingExtensionEvent":
			return `Missing extension event: ${issue.name}.${issue.event}`
	}
}

export class ExtensionLinkError extends Data.TaggedError("ExtensionLinkError")<{
	readonly platform: Platform
	readonly issues: ReadonlyArray<ExtensionLinkIssue>
}> {
	override get message() {
		return this.issues.map(formatIssue).join("; ")
	}
}

/**
 * Negotiate extension names and events with installed providers before the first mount.
 * Accumulates every mismatch into a single `ExtensionLinkError`.
 */
export function linkExtensionsResult(
	platform: Platform,
	definitions: readonly AnyExtension[],
	installed: Readonly<Record<string, readonly string[]>>,
): Result.Result<void, ExtensionLinkError> {
	const issues: ExtensionLinkIssue[] = []
	const names = new Set<string>()
	for (const definition of definitions) {
		if (!definition.platforms.includes(platform)) continue
		const { name, events } = definition
		if (names.has(name)) {
			issues.push({ _tag: "DuplicateExtension", name })
			continue
		}
		names.add(name)
		const provided = installed[name]
		if (!Object.hasOwn(installed, name) || !Array.isArray(provided)) {
			issues.push({ _tag: "MissingExtension", name })
			continue
		}
		const seen = new Set<string>()
		for (const event of provided) {
			if (seen.has(event) || !Object.hasOwn(events, event)) {
				issues.push({ _tag: "UnexpectedExtensionEvent", name, event })
			} else {
				seen.add(event)
			}
		}
		for (const event of Object.keys(events)) {
			if (!seen.has(event)) {
				issues.push({ _tag: "MissingExtensionEvent", name, event })
			}
		}
	}
	for (const name of Object.keys(installed)) {
		if (!names.has(name)) {
			issues.push({ _tag: "UndeclaredExtension", name })
		}
	}
	return issues.length === 0 ? Result.void : Result.fail(new ExtensionLinkError({ platform, issues }))
}

export const linkExtensions = (
	platform: Platform,
	definitions: readonly AnyExtension[],
	installed: Readonly<Record<string, readonly string[]>>,
): Effect.Effect<void, ExtensionLinkError> =>
	Effect.fromResult(linkExtensionsResult(platform, definitions, installed))

export interface NativeCapabilitiesConfig {
	/** The same definitions used by `defineVocabulary`, including any internal elements. */
	readonly definitions: Definitions
	/** Product-specific capability checks before publishing a batch. */
	readonly validateNode?: (node: NativeNode) => Result.Result<void, Error> | void
	readonly supportsRevealRow?: boolean
	/** Controls for which the installed host has a system presentation. */
	readonly systemControls: ReadonlyArray<string>
	/** Extensions whose props are encoded and whose events are decoded with their Schemas. */
	readonly extensions: ReadonlyArray<AnyExtension>
}

export const NativeCapabilities = Context.Reference<NativeCapabilitiesConfig>(
	"@mapletechlabs/tessera/NativeCapabilities",
	{
		defaultValue: () => ({
			definitions: primitives,
			systemControls: [],
			extensions: [],
		}),
	},
)

export interface NativeCapabilitiesOptions {
	readonly definitions?: Definitions
	readonly validateNode?: (node: NativeNode) => Result.Result<void, Error> | void
	readonly supportsRevealRow?: boolean
	readonly systemControls?: ReadonlyArray<string>
	readonly extensions?: ReadonlyArray<AnyExtension>
	/** When supplied, validates installed provider extensions at Layer construction time. */
	readonly installedExtensions?: {
		readonly platform: Platform
		readonly providers: Readonly<Record<string, readonly string[]>>
	}
}

export const nativeCapabilitiesLayer = (
	options: NativeCapabilitiesOptions = {},
): Layer.Layer<never, ExtensionLinkError> =>
	Layer.effect(
		NativeCapabilities,
		Effect.gen(function* () {
			const extensions = options.extensions ?? []
			if (options.installedExtensions) {
				yield* linkExtensions(
					options.installedExtensions.platform,
					extensions,
					options.installedExtensions.providers,
				)
			}
			return {
				definitions: options.definitions ?? primitives,
				systemControls: options.systemControls ?? [],
				extensions,
				...(options.validateNode ? { validateNode: options.validateNode } : {}),
				...(options.supportsRevealRow !== undefined
					? { supportsRevealRow: options.supportsRevealRow }
					: {}),
			}
		}),
	)
