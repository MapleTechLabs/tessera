/**
 * The web APIs a script needs that JavaScriptCore lacks. Import this first, before `effect`, which looks some
 * of them up as it loads.
 *
 * What is only half there says so when it is used: a request that quietly does nothing is hard to find.
 */
import "core-js/web/queue-microtask"
import "core-js/web/url"
import "core-js/web/url-search-params"
import { bridge, missingGlobals } from "./bridge.ts"

const native = bridge()

type AbortListener = ((event: { readonly type: "abort" }) => void) | { handleEvent: (event: unknown) => void }

class NativeAbortSignal {
	aborted = false
	reason: unknown = undefined
	onabort: ((event: unknown) => void) | null = null
	private readonly listeners = new Set<AbortListener>()

	static abort(reason?: unknown): NativeAbortSignal {
		const signal = new NativeAbortSignal()
		signal.fire(reason)
		return signal
	}
	static timeout(milliseconds: number): NativeAbortSignal {
		const signal = new NativeAbortSignal()
		setTimeout(() => signal.fire(abortError("TimeoutError", "The operation timed out")), milliseconds)
		return signal
	}
	static any(signals: Iterable<NativeAbortSignal>): NativeAbortSignal {
		const any = new NativeAbortSignal()
		for (const signal of signals) {
			if (signal.aborted) any.fire(signal.reason)
			else signal.addEventListener("abort", () => any.fire(signal.reason))
		}
		return any
	}
	addEventListener(type: string, listener: AbortListener): void {
		if (type === "abort") this.listeners.add(listener)
	}
	removeEventListener(_type: string, listener: AbortListener): void {
		this.listeners.delete(listener)
	}
	throwIfAborted(): void {
		if (this.aborted) throw this.reason
	}
	/** @internal */
	fire(reason: unknown = abortError("AbortError", "The operation was aborted")): void {
		if (this.aborted) return
		this.aborted = true
		this.reason = reason
		const event = { type: "abort", target: this } as const
		this.onabort?.(event)
		// Each is told once, so none has to be kept.
		const listeners = [...this.listeners]
		this.listeners.clear()
		for (const listener of listeners)
			if (typeof listener === "function") listener(event)
			else listener.handleEvent(event)
	}
}

const abortError = (name: string, message: string) => Object.assign(new Error(message), { name })

class NativeAbortController {
	readonly signal = new NativeAbortSignal()
	abort(reason?: unknown): void {
		this.signal.fire(reason)
	}
}

class NativeTextEncoder {
	readonly encoding = "utf-8"
	encode(text = ""): Uint8Array {
		return native.encodeUtf8(text)
	}
}

class NativeTextDecoder {
	readonly encoding = "utf-8"
	constructor(encoding = "utf-8") {
		if (!/^utf-?8$/iu.test(encoding)) throw new RangeError(`TextDecoder reads UTF-8 only here, not ${encoding}`)
	}
	decode(bytes?: ArrayBuffer | ArrayBufferView): string {
		return bytes === undefined ? "" : native.decodeUtf8(bytes)
	}
}

/** Effect asks whether a body is one before it sends any, so the class has to be there. */
class NativeFormData {
	constructor() {
		throw new Error("FormData is not supported in a native script. Send JSON or bytes.")
	}
}

const { storage } = native

const localStorage = {
	get length() {
		return storage.keys().length
	},
	key: (index: number) => storage.keys()[index] ?? null,
	getItem: (key: string) => storage.get(String(key)),
	setItem: (key: string, value: string) => storage.set(String(key), String(value)),
	removeItem: (key: string) => storage.remove(String(key)),
	clear: () => {
		for (const key of storage.keys()) storage.remove(key)
	},
}

const crypto = {
	getRandomValues: <A extends ArrayBufferView>(into: A): A => {
		new Uint8Array(into.buffer, into.byteOffset, into.byteLength).set(
			new Uint8Array(native.randomBytes(into.byteLength)),
		)
		return into
	},
	randomUUID: (): string => {
		const bytes = new Uint8Array(native.randomBytes(16))
		bytes[6] = (bytes[6]! & 0x0f) | 0x40
		bytes[8] = (bytes[8]! & 0x3f) | 0x80
		const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("")
		return [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20)].join("-")
	},
}

const fetch = () =>
	Promise.reject(new Error("fetch is not supported in a native script. Use Effect's HttpClient with layerNativeHttp."))

const made = {
	AbortController: NativeAbortController,
	AbortSignal: NativeAbortSignal,
	FormData: NativeFormData,
	TextEncoder: NativeTextEncoder,
	TextDecoder: NativeTextDecoder,
	crypto,
	fetch,
	localStorage,
}

for (const [name, value] of Object.entries(made))
	if (!(name in globalThis))
		Object.defineProperty(globalThis, name, { value, configurable: true, writable: true })

const missing = missingGlobals()
if (missing.length > 0) throw new Error(`This context cannot run a Tessera script. It lacks ${missing.join(", ")}.`)
