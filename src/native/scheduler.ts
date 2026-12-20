/**
 * The native runtime's Effect `Scheduler` (`docs/hazel-ui.md`): fiber tasks drain on microtasks in JS,
 * so a yield never crosses into Swift. A burst that runs past its budget gives the JS thread's run loop
 * one turn (`yieldToHost`, a `setTimeout(0)` by default), so presses and timers get in.
 */
import { Context, Effect, Layer, Metric, Scheduler } from "effect"
import type * as Fiber from "effect/Fiber"

export const schedulerMicrotaskDrains = Metric.counter("tessera_scheduler_microtask_drains", {
	description: "Number of microtask drain cycles started by the native scheduler",
})
export const schedulerHostYields = Metric.counter("tessera_scheduler_host_yields", {
	description: "Number of times the native scheduler yielded back to the host run loop",
})
export const schedulerTasks = Metric.counter("tessera_scheduler_tasks", {
	description: "Total fiber tasks executed by the native scheduler",
})

export interface NativeSchedulerOptions {
	/** How long one burst of fiber tasks runs before the host gets a turn: 8 ms by default. */
	readonly budgetMs?: number
	readonly now?: () => number
	readonly yieldToHost?: (resume: () => void) => void
	readonly onTaskError?: (error: unknown) => void
}

export interface NativeSchedulerStats {
	/** Drains on a microtask: yields that stayed in JS. */
	readonly microtaskDrains: number
	/** Drains after a host turn: yields that crossed into the host. */
	readonly hostYields: number
	readonly tasks: number
}

export interface NativeSchedulerShape extends Scheduler.Scheduler {
	readonly stats: Effect.Effect<NativeSchedulerStats>
	readonly statsSync: () => NativeSchedulerStats
}

interface Bucket {
	readonly priority: number
	tasks: Array<() => void>
}

const defaultNow = (): number => (typeof performance === "object" ? performance.now() : Date.now())

export class NativeScheduler extends Context.Service<NativeScheduler, NativeSchedulerShape>()(
	"@mapletechlabs/tessera/NativeScheduler",
) {
	static make = (options: NativeSchedulerOptions = {}): NativeSchedulerShape => {
		const budget = options.budgetMs ?? 8
		const now = options.now ?? defaultNow
		const yieldToHost = options.yieldToHost ?? ((resume) => setTimeout(resume, 0))
		const onTaskError =
			options.onTaskError ??
			((error: unknown) => {
				Effect.runSync(Effect.logError("[scheduler] task threw", error))
			})
		let queue: Array<Bucket> = []
		let posted = false
		let burstStart: number | undefined
		let microtaskDrains = 0
		let hostYields = 0
		let tasks = 0

		const drain = () => {
			posted = true
			burstStart ??= now()
			while (queue.length > 0) {
				const bucket = queue[0]
				if (bucket === undefined) break
				const task = bucket.tasks.shift()
				if (bucket.tasks.length === 0) queue.shift()
				if (task === undefined) continue
				tasks++
				try {
					task()
				} catch (error) {
					onTaskError(error)
				}
				if (queue.length > 0 && now() - burstStart >= budget) {
					burstStart = undefined
					hostYields++
					yieldToHost(drain)
					return
				}
			}
			burstStart = undefined
			posted = false
		}

		const dispatcher: Scheduler.SchedulerDispatcher = {
			scheduleTask: (task, priority) => {
				let index = queue.length
				while (index > 0 && (queue[index - 1]?.priority ?? priority) > priority) index--
				const found = queue[index - 1]
				if (found !== undefined && found.priority === priority) found.tasks.push(task)
				else queue.splice(index, 0, { priority, tasks: [task] })
				if (posted) return
				posted = true
				microtaskDrains++
				queueMicrotask(drain)
			},
			flush: () => {
				while (queue.length > 0) {
					const batch = queue
					queue = []
					for (const bucket of batch) for (const task of bucket.tasks) task()
				}
			},
		}

		const statsSync = (): NativeSchedulerStats => ({ microtaskDrains, hostYields, tasks })

		let reportedDrains = 0
		let reportedYields = 0
		let reportedTasks = 0

		const stats = Effect.gen(function* () {
			const current = statsSync()
			if (current.microtaskDrains > reportedDrains) {
				yield* Metric.update(schedulerMicrotaskDrains, current.microtaskDrains - reportedDrains)
				reportedDrains = current.microtaskDrains
			}
			if (current.hostYields > reportedYields) {
				yield* Metric.update(schedulerHostYields, current.hostYields - reportedYields)
				reportedYields = current.hostYields
			}
			if (current.tasks > reportedTasks) {
				yield* Metric.update(schedulerTasks, current.tasks - reportedTasks)
				reportedTasks = current.tasks
			}
			return current
		})

		return {
			executionMode: "async",
			shouldYield: (fiber: Fiber.Fiber<unknown, unknown>) =>
				fiber.currentOpCount >= fiber.cache.maxOpsBeforeYield,
			makeDispatcher: () => dispatcher,
			statsSync,
			stats,
		}
	}

	/** Provides both Effect's `Scheduler.Scheduler` and `NativeScheduler` in one Layer. */
	static layer = (options: NativeSchedulerOptions = {}): Layer.Layer<NativeScheduler> =>
		Layer.effectContext(
			Effect.sync(() => {
				const scheduler = NativeScheduler.make(options)
				return Context.empty().pipe(
					Context.add(NativeScheduler, scheduler),
					Context.add(Scheduler.Scheduler, scheduler),
				)
			}),
		)
}
