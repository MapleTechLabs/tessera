/**
 * Runs a bundled script as a phone does: in a context with JavaScript's own globals and the bridge, and
 * nothing else. Node or Bun have the web APIs a phone lacks, so a run there proves little.
 */
import { randomBytes } from "node:crypto"
import { createContext, runInContext } from "node:vm"
import { Result } from "effect"
import type { NativeBridge, ScriptHandlers } from "./bridge.ts"
import { Tree } from "./tree.ts"
import type { Batch, Json } from "./wire.ts"

export interface NativeRequest {
	readonly method: string
	readonly url: string
	readonly headers: Readonly<Record<string, string>>
	readonly body: string | null
}

export interface NativeAnswer {
	readonly status?: number
	readonly headers?: Readonly<Record<string, string>>
	/** Text as it is, everything else as JSON. */
	readonly body?: unknown
}

export interface LaunchOptions {
	readonly settings?: Readonly<Record<string, Json>>
	/** What `TesseraScript.expose` gives the script in the app. */
	readonly app?: Readonly<Record<string, unknown>>
	/** What is in the storage at the start. */
	readonly storage?: Readonly<Record<string, string>>
	/** Answers each request. Without it, or where it gives nothing back, the network is down. */
	readonly respond?: (request: NativeRequest) => NativeAnswer | undefined
}

/** One element on the screen. */
export interface ShownNode {
	readonly id: number
	readonly tag: string
	readonly props: Readonly<Record<string, Json>>
	readonly text: string
	readonly events: ReadonlyArray<string>
}

/** Starts a bundled script. Its source has to be one classic script, such as an `iife` bundle. */
export const launchNative = (source: string, options: LaunchOptions = {}) => {
	const tree = new Tree()
	const batches: Array<Batch> = []
	const requests: Array<NativeRequest> = []
	const opened: Array<string> = []
	const early: Array<string> = []
	const storage = new Map(Object.entries(options.storage ?? {}))
	const timers = new Set<ReturnType<typeof setTimeout>>()
	/** When the script's own timers run. While one of them should have, the script still computes. */
	const due = new Map<ReturnType<typeof setTimeout>, number>()
	const cancelled = new Set<number>()
	let handlers: ScriptHandlers | undefined

	const bridge: NativeBridge = {
		settings: options.settings ?? {},
		app: options.app ?? {},
		post: (json) => {
			const batch = JSON.parse(json) as Batch
			const applied = tree.applyResult(batch)
			if (Result.isFailure(applied)) throw applied.failure
			batches.push(batch)
		},
		whenIdle: (run) => {
			const look = () => {
				const now = performance.now()
				return [...due.values()].some((at) => at <= now) ? soon() : run()
			}
			const soon = () => {
				const timer = setTimeout(() => {
					timers.delete(timer)
					look()
				}, 0)
				timers.add(timer)
			}
			soon()
		},
		connect: (given) => {
			handlers = given
			for (const href of early.splice(0)) given.open(href)
		},
		openUrl: (href) => void opened.push(href),
		request: (method, url, headers, body, done, failed) => {
			const request = { method, url, headers, body: body === null ? null : new TextDecoder().decode(body) }
			const id = requests.push(request)
			const answer = options.respond?.(request)
			const timer = setTimeout(() => {
				timers.delete(timer)
				if (cancelled.has(id)) return
				if (answer === undefined) return failed("The network is down")
				const { status = 200, headers: fields = {}, body: content = "" } = answer
				const isText = typeof content === "string"
				const bytes = new TextEncoder().encode(isText ? content : JSON.stringify(content))
				done(status, isText ? fields : { "content-type": "application/json", ...fields }, copy(bytes))
			}, 0)
			timers.add(timer)
			return id
		},
		cancel: (id) => void cancelled.add(id),
		encodeUtf8: (text) => new (inside("Uint8Array") as typeof Uint8Array)(copy(new TextEncoder().encode(text))),
		decodeUtf8: (bytes) => new TextDecoder().decode(bytes),
		randomBytes: (count) => copy(randomBytes(count)),
		storage: {
			keys: () => [...storage.keys()],
			get: (key) => storage.get(key) ?? null,
			set: (key, value) => void storage.set(key, value),
			remove: (key) => void storage.delete(key),
		},
	}
	/** `least` is the shortest delay a phone gives, in milliseconds. */
	const kept = (make: typeof setTimeout | typeof setInterval, least: number) => (run: () => void, delay?: number) => {
		const wait = Math.max(Number.isFinite(delay) ? Number(delay) : 0, least)
		const timer = make(() => {
			if (make === setInterval) due.set(timer, performance.now() + wait)
			else due.delete(timer)
			run()
		}, wait)
		timers.add(timer)
		due.set(timer, performance.now() + wait)
		return timer
	}
	/** Either of the two stops a timer of any kind. */
	const stop = (timer: ReturnType<typeof setTimeout>) => {
		due.delete(timer)
		clearTimeout(timer)
	}
	const context = createContext({
		setTimeout: kept(setTimeout, 0),
		clearTimeout: stop,
		setInterval: kept(setInterval, 4),
		clearInterval: stop,
		console,
		performance: { now: () => performance.now(), timeOrigin: performance.timeOrigin },
		__tessera: bridge,
	})
	const inside = (name: string): unknown => runInContext(name, context)
	/** Bytes as the context's own `ArrayBuffer`: `instanceof` tells them from those out here. */
	const copy = (bytes: Uint8Array): ArrayBuffer => {
		const buffer = new (inside("ArrayBuffer") as typeof ArrayBuffer)(bytes.byteLength)
		new Uint8Array(buffer).set(bytes)
		return buffer
	}
	runInContext(source, context)

	const shown = (): ReadonlyArray<ShownNode> => tree.shown()
	const receive = (message: unknown) => {
		if (handlers === undefined) throw new Error("The script is not connected yet: call connectScript in it")
		handlers.receive(JSON.stringify(message))
	}
	return {
		/** The screen, one element a line. */
		outline: (): string => tree.outline().join("\n"),
		/** Every element on the screen, in reading order. */
		shown,
		/** All the words on the screen. */
		text: (): string => shown().map(({ text }) => text).filter(Boolean).join(" "),
		batches: batches as ReadonlyArray<Batch>,
		requests: requests as ReadonlyArray<NativeRequest>,
		/** Addresses the script opened outside of the app. */
		opened: opened as ReadonlyArray<string>,
		storage: storage as ReadonlyMap<string, string>,
		/** Follows a link, as a press or the system does. */
		open: (href: string): void => {
			if (handlers === undefined) early.push(href)
			else handlers.open(href)
		},
		/** Something someone does on the screen. */
		fire: (node: ShownNode | number, event: string, payload: Readonly<Record<string, Json>> = {}): void =>
			receive(["fire", typeof node === "number" ? node : node.id, event, payload, tree.lastSeq]),
		/** Several things at once, as a phone sends what someone did while the script was busy. */
		fireAll: (
			events: ReadonlyArray<readonly [node: ShownNode | number, event: string, payload?: Readonly<Record<string, Json>>]>,
		): void => {
			if (handlers?.receiveMany === undefined) throw new Error("The script takes no messages: call connectScript in it")
			handlers.receiveMany(
				JSON.stringify(
					events.map(([node, event, payload = {}]) => [
						"fire",
						typeof node === "number" ? node : node.id,
						event,
						payload,
						tree.lastSeq,
					]),
				),
			)
		},
		/** Says the screen was busy this long with the batches before. */
		drew: (milliseconds: number, changes = 1): void => handlers?.drew?.(milliseconds, changes),
		/** Sends the app to the background, and waits for what the script still does there. */
		leave: (): Promise<void> =>
			new Promise((done) => (handlers?.leave === undefined ? done() : handlers.leave(done))),
		/** Stops the script's timers and requests. Call it after each test. */
		stop: (): void => {
			for (const timer of timers) stop(timer)
		},
	}
}

export type NativeLaunch = ReturnType<typeof launchNative>
