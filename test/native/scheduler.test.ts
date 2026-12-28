import { Renderer } from "@effect/ui"
import { NativeScheduler } from "@mapletechlabs/tessera/native/scheduler"
import { Effect, Layer, Scheduler } from "effect"
import { describe, expect, it } from "vitest"
import { NativeHost, NativeTestHarness } from "@mapletechlabs/tessera/native/host"
import { nativeHostTestLayer } from "./app.ts"
import { ChannelList } from "./ChannelList.ts"

describe("NativeScheduler", () => {
	it("runs yields on microtasks, never on the host", async () => {
		const yields: Array<() => void> = []
		const schedulerLayer = NativeScheduler.layer({ yieldToHost: (resume) => yields.push(resume) })
		const result = await Effect.gen(function* () {
			const scheduler = yield* NativeScheduler
			for (let i = 0; i < 50; i++) yield* Effect.yieldNow
			const stats = yield* scheduler.stats
			return { done: "done", stats }
		}).pipe(Effect.provide(schedulerLayer), Effect.runPromise)
		expect(result.done).toBe("done")
		expect(yields).toHaveLength(0)
		expect(result.stats.tasks).toBeGreaterThanOrEqual(50)
	})

	it("gives the host a turn once a burst runs past its budget", async () => {
		let clock = 0
		const yields: Array<() => void> = []
		const scheduler = NativeScheduler.make({
			budgetMs: 8,
			now: () => clock,
			yieldToHost: (resume) => yields.push(resume),
		})
		const dispatcher = scheduler.makeDispatcher()
		const ran: Array<number> = []
		for (let i = 0; i < 5; i++)
			dispatcher.scheduleTask(() => {
				ran.push(i)
				clock += 5
			}, 0)
		await Promise.resolve()
		expect(ran).toEqual([0, 1])
		expect(yields).toHaveLength(1)
		yields.shift()!()
		expect(ran).toEqual([0, 1, 2, 3])
		yields.shift()!()
		expect(ran).toEqual([0, 1, 2, 3, 4])
		expect(scheduler.statsSync().hostYields).toBe(2)
	})

	it("runs lower priorities first", async () => {
		const scheduler = NativeScheduler.make()
		const dispatcher = scheduler.makeDispatcher()
		const ran: Array<string> = []
		dispatcher.scheduleTask(() => ran.push("background"), 1)
		dispatcher.scheduleTask(() => ran.push("blocking"), -1)
		dispatcher.scheduleTask(() => ran.push("visible"), 0)
		await Promise.resolve()
		expect(ran).toEqual(["blocking", "visible", "background"])
	})

	it("mounts the channel list without a host timer", async () => {
		const realSetTimeout = globalThis.setTimeout
		let hostTimers = 0
		const scheduler = NativeScheduler.make({
			yieldToHost: (resume) => {
				hostTimers++
				realSetTimeout(resume, 0)
			},
		})
		const layer = nativeHostTestLayer({ applyToTree: false }).pipe(
			Layer.merge(Layer.succeed(NativeScheduler, scheduler)),
		)
		const batches = await Effect.gen(function* () {
			const native = yield* NativeHost
			const harness = yield* NativeTestHarness
			yield* Renderer.mount(ChannelList, { sections: [], tickMs: 2 }, native.container)
			yield* Effect.promise(() => new Promise((resolve) => realSetTimeout(resolve, 30)))
			return yield* harness.peekBatches
		}).pipe(
			Effect.provide(layer),
			Effect.scoped,
			Effect.provideService(Scheduler.Scheduler, scheduler),
			Effect.runPromise,
		)
		expect(batches.length).toBeGreaterThan(0)
		expect(hostTimers).toBe(0)
		expect(scheduler.statsSync().tasks).toBeGreaterThan(0)
	})
})
