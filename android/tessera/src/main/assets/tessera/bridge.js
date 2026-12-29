// Makes `globalThis.__tessera` and what a browser would give a script, out of the plain functions of `Script.kt`.
// `src/native/bridge.ts` describes the bridge. Gives back the one function that Kotlin calls.
;(host, settings, exposed) => {
	"use strict"
	const timers = new Map()
	const requests = new Map()
	const promises = new Map()
	const streams = new Map()
	let lastId = 0
	let idle = []
	let handlers
	let early = []

	const time = (repeats) => (callback, milliseconds, ...args) => {
		const id = ++lastId
		const wanted = Number(milliseconds)
		// A repeating timer without a delay would leave no time for anything else.
		const delay = Math.max(Number.isFinite(wanted) ? wanted : 0, repeats ? 4 : 0)
		timers.set(id, { run: () => callback(...args), delay: repeats ? delay : undefined })
		host.schedule(id, delay)
		return id
	}
	const stop = (id) => {
		if (timers.delete(id)) host.unschedule(id)
	}
	const describe = (value) => {
		if (typeof value !== "object" || value === null) return String(value)
		if (typeof value.stack === "string") return value.stack
		try {
			return JSON.stringify(value) ?? String(value)
		} catch {
			return String(value)
		}
	}
	const print = (level) => (...words) => host.log(level, words.map(describe).join(" "))
	const define = (name, value) =>
		Object.defineProperty(globalThis, name, { value, configurable: true, writable: true })

	define("console", {
		log: print(4), info: print(4), warn: print(5), error: print(6), debug: print(3), trace: print(3),
		group: print(4), groupCollapsed: print(4), groupEnd: () => {},
	})
	define("setTimeout", time(false))
	define("setInterval", time(true))
	define("clearTimeout", stop)
	define("clearInterval", stop)
	define("performance", { now: () => host.now(), timeOrigin: Date.now() - host.now() })

	/** Exactly the bytes of a view, and not all of the buffer it looks into. */
	const exact = (bytes) =>
		bytes instanceof ArrayBuffer ? bytes
		: bytes.byteLength === bytes.buffer.byteLength ? bytes.buffer
		: bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength)

	const call = (method, argument) => {
		if (handlers !== undefined) handlers[method](argument)
		else early.push([method, argument])
	}

	const kinds = {
		action: (object, name) => (...args) => host.call(object, name, 0, JSON.stringify(args)),
		function: (object, name) => (...args) =>
			new Promise((resolve, reject) => {
				const id = ++lastId
				promises.set(id, { resolve, reject })
				host.call(object, name, id, JSON.stringify(args))
			}),
		events: (object, name) => (callback) => {
			const id = ++lastId
			streams.set(id, callback)
			host.call(object, name, id, "[]")
			return () => {
				if (streams.delete(id)) host.end(id)
			}
		},
	}
	const app = {}
	for (const [object, functions] of Object.entries(exposed)) {
		app[object] = {}
		for (const [name, kind] of Object.entries(functions)) app[object][name] = kinds[kind](object, name)
	}

	globalThis.__tessera = {
		settings,
		app,
		post: host.post,
		whenIdle: (run) => {
			idle.push(run)
			host.whenIdle()
		},
		connect: (given) => {
			handlers = given
			const waiting = early
			early = []
			for (const [method, argument] of waiting) handlers[method](argument)
		},
		openUrl: host.openUrl,
		request: (method, url, headers, body, done, failed) => {
			const id = ++lastId
			requests.set(id, { done, failed })
			host.request(id, method, url, JSON.stringify(headers), body === null ? null : exact(body))
			return id
		},
		cancel: (id) => {
			if (requests.delete(id)) host.cancel(id)
		},
		encodeUtf8: (text) => new Uint8Array(host.encodeUtf8(text)),
		decodeUtf8: (bytes) => host.decodeUtf8(exact(bytes)),
		randomBytes: host.randomBytes,
		storage: {
			keys: () => JSON.parse(host.storageKeys()),
			get: host.storageGet,
			set: host.storageSet,
			remove: host.storageRemove,
		},
	}

	const take = (from, id) => {
		const found = from.get(id)
		from.delete(id)
		return found
	}
	const comes = {
		timer: (id) => {
			const timer = timers.get(id)
			if (timer === undefined) return
			if (timer.delay === undefined) timers.delete(id)
			else host.schedule(id, timer.delay)
			timer.run()
		},
		idle: () => {
			const runs = idle
			idle = []
			for (const run of runs) run()
		},
		receive: (message) => call("receive", message),
		receiveMany: (messages) => {
			if (handlers?.receiveMany !== undefined) handlers.receiveMany(`[${messages.join(",")}]`)
			else for (const message of messages) call("receive", message)
		},
		open: (href) => call("open", href),
		drew: (milliseconds, changes) => handlers?.drew?.(milliseconds, changes),
		leave: (id) => (handlers?.leave === undefined ? host.left(id) : handlers.leave(() => host.left(id))),
		answered: (id, status, headers, body) => take(requests, id)?.done(status, JSON.parse(headers), body),
		failed: (id, message) => take(requests, id)?.failed(message),
		resolved: (id, value) => take(promises, id)?.resolve(JSON.parse(value)),
		rejected: (id, message) => take(promises, id)?.reject(new Error(message)),
		event: (id, value) => streams.get(id)?.(JSON.parse(value)),
		ended: (id) => streams.delete(id),
	}
	return (what, ...given) => {
		comes[what](...given)
	}
}
