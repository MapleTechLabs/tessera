/** Runs every step of `bun run check` in three lanes and prints each step's output once it ends. */
import { spawn } from "node:child_process"

// The generated sites, icons and packed tarballs share files on disk, so they stay in order.
const lanes = [["typecheck"], ["test"], ["icons --check", "docs", "docs:kit", "check:consumer"]]

const run = (step: string) =>
	new Promise<boolean>((done) => {
		const started = performance.now()
		const child = spawn("bun", ["run", ...step.split(" ")], { stdio: ["ignore", "pipe", "pipe"] })
		const output: Buffer[] = []
		child.stdout.on("data", (chunk) => output.push(chunk))
		child.stderr.on("data", (chunk) => output.push(chunk))
		child.on("close", (code) => {
			const seconds = ((performance.now() - started) / 1000).toFixed(1)
			process.stdout.write(Buffer.concat(output))
			console.log(`${code === 0 ? "passed" : "FAILED"}: ${step} (${seconds}s)\n`)
			done(code === 0)
		})
	})

const failed: string[] = []
await Promise.all(
	lanes.map(async (steps) => {
		for (const step of steps) if (!(await run(step))) failed.push(step)
	}),
)
if (failed.length) {
	console.error(`check failed: ${failed.join(", ")}`)
	process.exitCode = 1
}
