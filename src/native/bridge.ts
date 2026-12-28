/** What Swift puts on `globalThis` for the script it runs. `Sources/Tessera/Script.swift` is the other side. */
import type { Json } from "./wire.ts"

/** The ways in that the script gives to Swift. */
export interface ScriptHandlers {
	/** One message from the Tessera host: an event, a reply or a request to resync. */
	readonly receive: (message: string) => void
	/** Several messages at once, as a JSON array: all that came while the script was busy. */
	readonly receiveMany?: (messages: string) => void
	/** Follows a link that was pressed, or one the system opened the app with. */
	readonly open: (href: string) => void
	/** The screen was busy this long with the batches before. */
	readonly drew?: (milliseconds: number, changes: number) => void
	/** The app went to the background, and may stop once `done` is called. */
	readonly leave?: (done: () => void) => void
}

export interface NativeBridge {
	/** What the app passed to `TesseraScript(settings:)`. */
	readonly settings: Readonly<Record<string, Json>>
	/** What the app exposed, by name. `nativeObject` reads it. */
	readonly app: Readonly<Record<string, unknown>>
	/** One encoded batch for the screen. */
	readonly post: (batch: string) => void
	/** Runs something once the script has nothing left to compute, and would wait for a timer or for Swift. */
	readonly whenIdle: (run: () => void) => void
	/** Links that were opened before this are handed over now. */
	readonly connect: (handlers: ScriptHandlers) => void
	/** Opens an address outside of the app. */
	readonly openUrl: (href: string) => void
	/** Sends a request and answers one of the two callbacks, unless it is cancelled first. */
	readonly request: (
		method: string,
		url: string,
		headers: Readonly<Record<string, string>>,
		body: Uint8Array | null,
		done: (status: number, headers: Readonly<Record<string, string>>, body: ArrayBuffer) => void,
		failed: (message: string) => void,
	) => number
	readonly cancel: (request: number) => void
	readonly encodeUtf8: (text: string) => Uint8Array
	readonly decodeUtf8: (bytes: ArrayBuffer | ArrayBufferView) => string
	readonly randomBytes: (count: number) => ArrayBuffer
	readonly storage: {
		readonly keys: () => ReadonlyArray<string>
		readonly get: (key: string) => string | null
		readonly set: (key: string, value: string) => void
		readonly remove: (key: string) => void
	}
}

/** The bridge. Throws where the script runs in anything but a `TesseraScript`. */
export const bridge = (): NativeBridge => {
	const found = (globalThis as { __tessera?: NativeBridge }).__tessera
	if (found === undefined)
		throw new Error("No Tessera bridge: this script has to run in TesseraScript, or in launchNative in tests")
	return found
}

/** What a script and Effect need of the web. A JavaScriptCore context has none of them but the last. */
export const REQUIRED_GLOBALS = [
	"setTimeout",
	"clearTimeout",
	"setInterval",
	"clearInterval",
	"console",
	"performance",
	"queueMicrotask",
	"URL",
	"URLSearchParams",
	"TextEncoder",
	"TextDecoder",
	"AbortController",
	"AbortSignal",
	"FormData",
	"crypto",
	"localStorage",
	"fetch",
	"Intl",
] as const

export const missingGlobals = (): ReadonlyArray<string> =>
	REQUIRED_GLOBALS.filter((name) => !(name in globalThis))
