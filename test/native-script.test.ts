/** Runs a bundled app in a context as bare as a phone's. */
import path from "node:path"
import { runInNewContext } from "node:vm"
import { build } from "vite"
import { afterEach, beforeAll, describe, expect, it } from "vitest"
import { type LaunchOptions, launchNative, type NativeLaunch } from "../src/native/testing.ts"

const bundle = async (entry: string): Promise<string> => {
	const built = await build({
		configFile: false,
		logLevel: "silent",
		define: { "process.env.NODE_ENV": '"production"' },
		build: { write: false, minify: false, lib: { entry: path.join(import.meta.dirname, entry), formats: ["iife"], name: "app" } },
	})
	const output = (Array.isArray(built) ? built : [built]).flatMap((one) => ("output" in one ? one.output : []))
	const chunk = output.find((one) => one.type === "chunk")
	if (chunk?.type !== "chunk") throw new Error("nothing was bundled")
	return chunk.code
}

let source = ""
beforeAll(async () => {
	source = await bundle("fixtures/native-app.ts")
}, 60_000)

let app: NativeLaunch | undefined
afterEach(() => app?.stop())
const launch = (options: LaunchOptions = {}) => (app = launchNative(source, { settings: { origin: "https://api.test" }, ...options }))

describe("a bundled script in a bare context", () => {
	it("asks for what it needs, draws it and reacts", async () => {
		const app = launch({
			app: { user: { name: () => Promise.resolve("Ada & co") } },
			respond: ({ url }) => (url.includes("greeting") ? { body: "Hello äöü" } : undefined),
		})
		await expect.poll(app.text).toBe("Hello äöü Pressed 0")
		expect(app.requests[0]).toMatchObject({ method: "GET", url: "https://api.test/greeting?for=Ada%20%26%20co" })
		app.fire(app.shown().find(({ tag }) => tag === "ts:pressable")!, "press")
		await expect.poll(app.text).toBe("Hello äöü Pressed 1")
	})

	it("keeps a link until it is ready, and can send a body and store a value", async () => {
		const app = launch({ respond: () => ({ body: "Hi" }) })
		app.open("/sets?page=2")
		await expect.poll(() => app.storage.get("last")).toBe("/sets")
		await expect.poll(() => app.requests).toContainEqual(
			expect.objectContaining({ method: "POST", url: "https://api.test/visits", body: '{"href":"/sets?page=2"}' }),
		)
		// A body that cannot be sent is an error, and no request without it.
		await expect.poll(() => app.storage.get("refused")).toContain("cannot send a Stream body")
		expect(app.requests.some(({ url }) => url.includes("upload"))).toBe(false)
	})

	it("sends all that changes before it rests as one batch", async () => {
		const app = launch()
		await expect.poll(app.text).toBe("offline Pressed 0")
		const { length } = app.batches
		const button = app.shown().find(({ tag }) => tag === "ts:pressable")!
		for (let press = 0; press < 3; press++) app.fire(button, "press")
		await expect.poll(app.text).toBe("offline Pressed 3")
		expect(app.batches).toHaveLength(length + 1)
	})

	it("takes what happened while it was busy in one turn", async () => {
		const app = launch()
		await expect.poll(app.text).toBe("offline Pressed 0")
		const { length } = app.batches
		const button = app.shown().find(({ tag }) => tag === "ts:pressable")!
		app.fireAll([[button, "press"], [button, "press"], [button, "press"]])
		await expect.poll(app.text).toBe("offline Pressed 3")
		expect(app.batches).toHaveLength(length + 1)
	})

	it("shows something soon, even if it never rests", async () => {
		await expect.poll(launch({ settings: { origin: "https://api.test", busy: true } }).text).toBe("offline Pressed 0")
	})

	it("hears how long the screen was busy, and finishes as the app is left", async () => {
		const app = launch()
		await expect.poll(app.text).toBe("offline Pressed 0")
		app.drew(12.5, 3)
		expect(app.storage.get("drew")).toBe("12.5 3")
		await app.leave()
		expect(app.storage.get("left")).toBe("yes")
	})

	it("starts without a network", async () => {
		await expect.poll(launch().text).toBe("offline Pressed 0")
	})

	it("waits at least 4 ms between the calls of an interval, as a phone does", async () => {
		app = launchNative(`let count = 0
			for (const delay of [undefined, 0, Infinity]) setInterval(() => __tessera.storage.set("count", String(++count)), delay)`)
		await new Promise((done) => setTimeout(done, 100))
		app.stop()
		const count = Number(app.storage.get("count"))
		expect(count).toBeGreaterThan(0)
		expect(count).toBeLessThan(90)
	})

	it("is not idle while a timer is late, and does not wait for one that is not", async () => {
		app = launchNative(`const log = []
			__tessera.whenIdle(() => { log.push("idle"); __tessera.storage.set("log", log.join()) })
			setTimeout(() => log.push("late"), 10)
			setTimeout(() => log.push("later"), 5000)
			setInterval(() => {}, 1000)
			for (const start = performance.now(); performance.now() - start < 30;);`)
		await expect.poll(() => app!.storage.get("log")).toBe("late,idle")
	})

	it("does not wait for the timers of a script that was stopped", async () => {
		app = launchNative(`setTimeout(() => {}, 0)
			Promise.resolve().then(() => Promise.resolve()).then(() => __tessera.whenIdle(() => __tessera.storage.set("idle", "yes")))`)
		app.stop()
		await expect.poll(() => app!.storage.get("idle")).toBe("yes")
	})

	it("is idle also after a timer that the other function stopped", async () => {
		app = launchNative(`clearInterval(setTimeout(() => {}, 0))
			__tessera.whenIdle(() => __tessera.storage.set("idle", "yes"))`)
		await expect.poll(() => app!.storage.get("idle")).toBe("yes")
	})

	it("gives no answer to a request once it is stopped", async () => {
		app = launchNative(`const say = (what) => () => __tessera.storage.set("answer", what)
			__tessera.request("GET", "https://api.test", {}, null, say("done"), say("failed"))`)
		app.stop()
		await new Promise((done) => setTimeout(done, 20))
		expect(app.requests).toHaveLength(1)
		expect(app.storage.get("answer")).toBeUndefined()
	})

	it("says what the context lacks", () => {
		expect(() => runInNewContext(source, { console })).toThrow("No Tessera bridge")
		expect(() => runInNewContext(source, { console, __tessera: { storage: {} } })).toThrow(
			"It lacks setTimeout, clearTimeout, setInterval, clearInterval, performance",
		)
	})
})
