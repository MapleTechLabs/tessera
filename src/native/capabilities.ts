import { Spec } from "../vocabulary/index.ts"
import type { NativeNode } from "./host.ts"
import type { Json } from "./wire.ts"

type Tag = typeof Spec.tags
type Member = {
	[
		K in keyof Tag
	]: `${K}.${(keyof Tag[K]["props"] & string) | (keyof Tag[K]["events"] & string) | Tag[K]["slots"][number] | Tag[K]["commands"][number]}`
}[keyof Tag]

// Incremental contracts. Each obligation has a vocabulary member and an independent scenario.
export const obligations = {
	"textField.secret": "protectedEntry",
	"textField.copyable": "explicitCopy",
	"composer.context": "cancelContext",
	"dialog.secondaryActions": "secondaryAction",
	"contextMenu.change": "adjustRange",
	"select.footer": "searchAndCreate",
	"tabBar.move": "reorder",
	"attachmentGrid.pressMore": "mediaOverflow",
	"toggle.indeterminate": "mixedSelection",
	"list.scrollTo": "measuredJump",
} as const satisfies Partial<Record<Member, string>>
export type Feature = keyof typeof obligations
export type Profile = Readonly<Record<Feature, boolean>>
export function profileFrom(installed: readonly string[]): Profile {
	return Object.fromEntries(Object.keys(obligations).map((k) => [k, installed.includes(k)])) as Profile
}
// A submenu uses the system menu's read-only label and value on iOS.
const ranges = (groups: Json | undefined): boolean =>
	Array.isArray(groups) &&
	groups.some(
		(group) =>
			group &&
			typeof group === "object" &&
			!Array.isArray(group) &&
			Array.isArray(group.entries) &&
			group.entries.some(
				(item: Json) =>
					item &&
					typeof item === "object" &&
					!Array.isArray(item) &&
					"range" in item &&
					item.range != null,
			),
	)
export const requirements = (node: NativeNode): Feature[] => {
	const prop = (k: string) => node.sent.get(k)?.value
	const slot = (k: string) =>
		node.children.some((child) => child.tag === "ts:slot" && child.sent.get("name")?.value === k)
	switch (node.tag) {
		case "ts:textField":
			return [
				...(prop("secret") ? ["textField.secret" as const] : []),
				...(prop("copyable") ? ["textField.copyable" as const] : []),
			]
		case "ts:composer":
			return prop("context") ? ["composer.context"] : []
		case "ts:dialog":
			return slot("secondaryActions") ? ["dialog.secondaryActions"] : []
		case "ts:select":
			return slot("footer") ? ["select.footer"] : []
		case "ts:contextMenu":
			return ranges(prop("entries")) ? ["contextMenu.change"] : []
		case "ts:tabBar":
			return node.events?.handlers.move ? ["tabBar.move"] : []
		case "ts:toggle":
			return prop("indeterminate") ? ["toggle.indeterminate"] : []
		case "ts:attachmentGrid":
			return prop("more") ? ["attachmentGrid.pressMore"] : []
		default:
			return []
	}
}
export function link(profile: Profile, features: readonly Feature[]) {
	for (const feature of features)
		if (profile[feature] !== true) throw new Error("Missing host binding: " + feature)
}

/** A missing or pending probe is never evidence. Host runners supply the observed
 * outcomes from their own assertion engine, keyed by the registered scenario. */
export type Probe = (typeof obligations)[Feature]
export type Observation = { readonly scenario: Probe; readonly outcome: "passed" | "failed" | "pending" }
export function conformanceGaps(
	required: readonly Feature[],
	installed: Profile,
	results: readonly Observation[],
) {
	return required.flatMap((feature) => {
		const scenario = obligations[feature]
		const observations = results.filter((result) => result.scenario === scenario)
		if (!installed[feature]) return [feature + " is not installed"]
		if (!observations.length) return [scenario + " did not run"]
		if (observations.length > 1) return [scenario + " ran more than once"]
		if (observations.some((result) => result.outcome !== "passed")) return [scenario + " did not pass"]
		return []
	})
}

/** Negotiate extension names and events with installed providers before the first
 * mount. Event payloads are still decoded by the declaring Schema on each delivery. */
export function linkExtensions(
	platform: import("../vocabulary/options.ts").Platform,
	definitions: readonly import("../vocabulary/Tessera.ts").AnyExtension[],
	installed: Readonly<Record<string, readonly string[]>>,
) {
	const names = new Set<string>()
	for (const definition of definitions) {
		if (!definition.platforms.includes(platform)) continue
		const { name, events } = definition
		if (names.has(name)) throw new Error("Duplicate extension: " + name)
		names.add(name)
		const provided = installed[name]
		if (!Object.hasOwn(installed, name) || !Array.isArray(provided))
			throw new Error("Missing extension: " + name)
		const seen = new Set<string>()
		for (const event of provided) {
			if (seen.has(event) || !Object.hasOwn(events, event))
				throw new Error("Unexpected extension event: " + name + "." + event)
			seen.add(event)
		}
		for (const event of Object.keys(events))
			if (!seen.has(event)) throw new Error("Missing extension event: " + name + "." + event)
	}
	for (const name of Object.keys(installed))
		if (!names.has(name)) throw new Error("Undeclared extension: " + name)
}
