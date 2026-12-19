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
