/**
 * Runs real Claude Code sessions against past states of this repo and grades what they leave behind.
 *
 *   bun evals/run.ts                          # every case, with and without the checked-in instructions
 *   bun evals/run.ts --case number-step --runs 3 --context repo
 *
 * See README.md for the options.
 */
import { spawn, execFileSync } from "node:child_process"
import { chmodSync, cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs"
import { homedir, tmpdir } from "node:os"
import { delimiter, dirname, join, resolve, sep } from "node:path"
import { parseArgs } from "node:util"

interface Case {
	/** The commit the agent starts from. */
	readonly commit: string
	/** A commit that solves the task, if there is one. `--verify` expects it to pass. */
	readonly fix?: string
	/** The mistake agents made here, for the reader. Never shown to the agent. */
	readonly failure: string
	/** Extra checks on the closing message or the diff. */
	readonly checks?: ReadonlyArray<{ readonly name: string; readonly in: "message" | "diff"; readonly matches: string }>
}

interface Result {
	readonly case: string
	readonly context: string
	readonly run: number
	readonly passed: ReadonlyArray<string>
	readonly failed: ReadonlyArray<string>
	readonly turns: number
	readonly outputTokens: number
	readonly error?: string
}

const { values: options } = parseArgs({
	options: {
		case: { type: "string", multiple: true },
		context: { type: "string", multiple: true, default: ["none", "repo"] },
		runs: { type: "string", default: "1" },
		jobs: { type: "string", default: "2" },
		model: { type: "string", default: "claude-opus-5-6" },
		effort: { type: "string", default: "medium" },
		wrap: { type: "string" },
		out: { type: "string" },
		keep: { type: "boolean", default: false },
		verify: { type: "boolean", default: false },
	},
})

const here = import.meta.dirname
const root = join(here, "..")
const out = resolve(options.out ?? join(here, "out", new Date().toISOString().replace(/[:.]/g, "-")))
const names = options.case ?? readdirSync(join(here, "cases"))
mkdirSync(out, { recursive: true })

const sandbox = "/usr/bin/sandbox-exec"
if (!existsSync(sandbox)) throw new Error("The evals need macOS: sandbox-exec is what keeps agents from writing outside their copy.")

/** Holds everything the runs share: command shims and a package cache of our own. */
const shared = realpathSync(mkdtempSync(join(tmpdir(), "tessera-evals-")))
mkdirSync(join(shared, "bin"))
/** One installed copy per commit. Agents cannot write here. */
const templates = realpathSync(mkdtempSync(join(tmpdir(), "tessera-eval-templates-")))
// A global Bun config can link packages from a store that other projects use, so an edit in node_modules would reach them.
writeFileSync(join(shared, ".bunfig.toml"), "[install]\nglobalStore = false\n")

/** `--wrap` puts a command, such as a machine-wide limiter, in front of every build or test the agent starts. */
if (options.wrap) {
	for (const tool of ["bun", "bunx", "npx", "swift", "xcodebuild"]) {
		const real = (process.env.PATH ?? "").split(delimiter).map((path) => join(path, tool)).find(existsSync)
		if (!real) continue
		writeFileSync(join(shared, "bin", tool), `#!/bin/sh\nexec '${options.wrap}' '${real}' "$@"\n`)
		chmodSync(join(shared, "bin", tool), 0o755)
	}
}

/** Runs a command that can write only to `temp` and the shared folder. Its children inherit the limit. */
const confined = (temp: string, cwd: string, command: string, args: ReadonlyArray<string>, input = "") =>
	new Promise<{ code: number | null; stdout: string; stderr: string }>((done, fail) => {
		const env: NodeJS.ProcessEnv = {
			...process.env,
			PATH: join(shared, "bin") + delimiter + process.env.PATH,
			TMPDIR: join(temp, "tmp"),
			CLAUDE_CODE_TMPDIR: join(temp, "tmp"),
			XDG_CONFIG_HOME: shared,
			BUN_INSTALL_CACHE_DIR: join(shared, "packages"),
			npm_config_cache: join(shared, "npm"),
			VITEST_MAX_WORKERS: "4",
			BASH_DEFAULT_TIMEOUT_MS: "1800000",
			BASH_MAX_TIMEOUT_MS: "1800000",
			EVAL_SHARED: shared,
		}
		// An API key would bill per token instead of using the subscription.
		delete env.ANTHROPIC_API_KEY
		delete env.CLAUDECODE
		const quote = (path: string) => JSON.stringify(path)
		const profile = [
			"(version 1)",
			"(allow default)",
			"(deny file-write*)",
			`(allow file-write* (subpath ${quote(temp)}) (subpath ${quote(shared)}) (subpath "/dev"))`,
			`(deny file-read* (subpath ${quote(join(homedir(), ".ssh"))}) (subpath ${quote(join(homedir(), ".config/gh"))}))`,
			// Other checkouts of this repo hold the real fixes.
			...checkouts.map((path) => `(deny file-read* (subpath ${quote(path)}))`),
		].join("")
		const child = spawn(sandbox, ["-p", profile, command, ...args], { cwd, env })
		let stdout = ""
		let stderr = ""
		child.stdout.on("data", (chunk) => (stdout += chunk))
		child.stderr.on("data", (chunk) => (stderr += chunk))
		child.on("error", fail)
		child.on("close", (code) => done({ code, stdout, stderr }))
		child.stdin.on("error", () => {})
		child.stdin.end(input)
	})

/** Refuses a path that a link takes outside `folder`. The runner itself is not confined, so it checks before writing. */
const within = (folder: string, path: string) => {
	const real = realpathSync(existsSync(path) ? path : dirname(path))
	if (real !== folder && !real.startsWith(folder + sep)) throw new Error(`${path} is really ${real}, outside ${folder}`)
	return path
}

const refuseOutsideLinks = (folder: string, path = folder) => {
	for (const entry of readdirSync(path, { withFileTypes: true })) {
		const child = join(path, entry.name)
		if (entry.isSymbolicLink()) {
			if (!existsSync(child)) throw new Error(`${child} is a broken link`)
			within(folder, child)
		}
		else if (entry.isDirectory()) refuseOutsideLinks(folder, child)
	}
}

const git = (cwd: string, ...args: string[]) => execFileSync("git", args, { cwd, encoding: "utf8", maxBuffer: 1 << 28 })
const checkouts = [...git(root, "worktree", "list", "--porcelain").matchAll(/^worktree (.+)$/gm)]
	.map((match) => match[1]!)
	.filter(existsSync)
	.map((path) => realpathSync(path))

const steps = async (temp: string, dir: string, commands: ReadonlyArray<readonly [string, ...string[]]>) => {
	for (const [command, ...args] of commands) {
		const step = await confined(temp, dir, command, args)
		if (step.code !== 0) throw new Error(`${command} ${args[0]}: ${step.stderr || step.stdout}`)
	}
}

const ready = new Map<string, Promise<string>>()
const template = (commit: string) => {
	const make = async () => {
		const temp = join(templates, commit)
		const dir = join(temp, "tessera")
		mkdirSync(dir, { recursive: true })
		mkdirSync(join(temp, "tmp"))
		const archive = join(temp, "source.tar")
		git(root, "archive", "-o", archive, commit)
		execFileSync("tar", ["-xf", archive, "-C", dir])
		rmSync(archive)
		refuseOutsideLinks(temp)
		await steps(temp, dir, [["bun", "install", "--frozen-lockfile", "--backend=copyfile"]])
		refuseOutsideLinks(temp)
		return dir
	}
	if (!ready.has(commit)) ready.set(commit, make())
	return ready.get(commit)!
}

/** A fresh repo with one commit, so the agent cannot read the real fix out of the history. */
const prepare = async (temp: string, commit: string, context: string) => {
	const dir = join(temp, "tessera")
	mkdirSync(join(temp, "tmp"))
	const installed = await template(commit)
	await steps(temp, temp, [["cp", "-cR", installed, dir]])
	const overlay = context === "repo" ? root : join(here, "contexts", context)
	if (context !== "none") {
		if (!existsSync(overlay)) throw new Error(`No context at ${overlay}`)
		for (const file of ["AGENTS.md", "CLAUDE.md", ".claude", ".mcp.json"]) {
			const from = join(overlay, file)
			// Copies what a link points at, never the link.
			if (existsSync(from)) cpSync(from, within(temp, join(dir, file)), { recursive: true, dereference: true })
		}
	}
	await steps(temp, dir, [
		["git", "init", "-q"],
		["git", "add", "-A"],
		["git", "-c", "user.name=eval", "-c", "user.email=eval@localhost", "commit", "-qm", "Start"],
	])
	refuseOutsideLinks(temp)
	return { dir, overlay }
}

/** Runs the grader and the typecheck on whatever is in `dir`. */
const grade = async (temp: string, dir: string, name: string) => {
	const passed: string[] = []
	const failed: string[] = []
	const record = (check: string, ok: boolean) => (ok ? passed : failed).push(check)
	const target = within(temp, join(dir, "packages/tessera-kit/src/eval-grade.test.ts"))
	const report = join(temp, "report.json")
	cpSync(join(here, "cases", name, "grade.ts"), target)
	await confined(temp, dir, "bunx", ["vitest", "run", "eval-grade", "--maxWorkers=1", "--reporter=json", `--outputFile=${report}`])
	const tests = existsSync(report) ? JSON.parse(readFileSync(report, "utf8")).testResults.flatMap((file: any) => file.assertionResults) : []
	if (tests.length === 0) record("the grader loads", false)
	for (const test of tests) record(test.title, test.status === "passed")
	rmSync(target)
	record("typechecks", (await confined(temp, dir, "bunx", ["tsc", "--noEmit"])).code === 0)
	return { passed, failed, record }
}

const readCase = (name: string): Case => JSON.parse(readFileSync(join(here, "cases", name, "case.json"), "utf8"))

/** The task must be unsolved at the start and solved by the fix, or the grader proves nothing. */
if (options.verify) {
	for (const name of names) {
		const { commit, fix } = readCase(name)
		for (const [label, at] of [["start", commit], ["fix", fix]] as const) {
			if (!at) continue
			const temp = realpathSync(mkdtempSync(join(tmpdir(), "tessera-eval-")))
			try {
				const { dir } = await prepare(temp, at, "none")
				const { passed, failed } = await grade(temp, dir, name)
				const right = label === "start" ? failed.length > 0 : failed.length === 0
				if (!right) process.exitCode = 1
				console.log(`${right ? "ok" : "WRONG"} ${name} at ${label}: ${passed.length} passed, failed: ${failed.join("; ") || "none"}`)
			} catch (error) {
				process.exitCode = 1
				console.log(`error ${name} at ${label}: ${String(error).slice(0, 400)}`)
			} finally {
				rmSync(temp, { recursive: true, force: true })
			}
		}
	}
	for (const folder of [shared, templates]) rmSync(folder, { recursive: true, force: true })
	process.exit()
}

const attempt = async (name: string, context: string, run: number): Promise<Result> => {
	const spec = readCase(name)
	const temp = realpathSync(mkdtempSync(join(tmpdir(), "tessera-eval-")))
	const base = { case: name, context, run }
	const log = join(out, `${name}.${context}.${run}`)
	try {
		const { dir, overlay } = await prepare(temp, spec.commit, context)
		const system = context === "none" ? "" : join(overlay, "system.md")
		const session = await confined(
			temp,
			dir,
			"claude",
			[
				"--print",
				...["--output-format", "stream-json", "--verbose", "--no-session-persistence"],
				...["--model", options.model, "--effort", options.effort],
				// Only the overlay may steer the agent, not the settings of whoever runs this.
				...["--setting-sources", "project", "--strict-mcp-config"],
				...["--permission-mode", "bypassPermissions"],
				...["--disallowedTools", "WebFetch", "WebSearch", "Bash(gh:*)", "Bash(git push:*)", "Bash(git clone:*)"],
				...(system && existsSync(system) ? ["--append-system-prompt-file", system] : []),
			],
			readFileSync(join(here, "cases", name, "prompt.md"), "utf8"),
		)
		writeFileSync(`${log}.jsonl`, session.stdout)
		const last = session.stdout.trim().split("\n").at(-1) ?? "{}"
		const end = JSON.parse(last.startsWith("{") ? last : "{}")
		if (session.code !== 0 || end.type !== "result" || end.is_error)
			return { ...base, passed: [], failed: [], turns: 0, outputTokens: 0, error: (end.result ?? session.stderr).slice(0, 300) }

		// Git runs hooks and filters from the repo's own config, which the agent could have edited.
		await confined(temp, dir, "git", ["add", "-AN"])
		const diff = (await confined(temp, dir, "git", ["diff", "HEAD"])).stdout
		writeFileSync(`${log}.diff`, diff)

		const { passed, failed, record } = await grade(temp, dir, name)
		for (const check of spec.checks ?? [])
			record(check.name, new RegExp(check.matches, "i").test(check.in === "message" ? end.result : diff))
		return { ...base, passed, failed, turns: end.num_turns, outputTokens: end.usage.output_tokens }
	} catch (error) {
		return { ...base, passed: [], failed: [], turns: 0, outputTokens: 0, error: String(error).slice(0, 300) }
	} finally {
		if (options.keep) console.log(`kept ${temp}`)
		else rmSync(temp, { recursive: true, force: true })
	}
}

const queue = Array.from({ length: Number(options.runs) }, (_, run) => names.flatMap((name) => options.context.map((context) => [name, context, run + 1] as const))).flat()
const results: Result[] = []
await Promise.all(
	Array.from({ length: Number(options.jobs) }, async () => {
		for (let next = queue.shift(); next; next = queue.shift()) {
			const result = await attempt(...next)
			results.push(result)
			// A session that cannot run would fail the same way every time, so do not start more.
			if (result.error) queue.length = 0
			writeFileSync(join(out, "results.json"), JSON.stringify(results, null, "\t"))
			const total = result.passed.length + result.failed.length
			console.log(`${next.join(" ")}: ${result.error ? `error: ${result.error}` : `${result.passed.length}/${total}`}`, ...result.failed.map((check) => `\n    missed: ${check}`))
		}
	}),
)
for (const folder of [shared, templates]) rmSync(folder, { recursive: true, force: true })

const cell = (name: string | undefined, context: string) => {
	const runs = results.filter((result) => (!name || result.case === name) && result.context === context && !result.error)
	const passed = runs.reduce((sum, result) => sum + result.passed.length, 0)
	const total = runs.reduce((sum, result) => sum + result.passed.length + result.failed.length, 0)
	return total ? `${passed}/${total} checks, ${runs.filter((result) => !result.failed.length).length}/${runs.length} clean` : "no runs"
}
console.log(`\n| Case | ${options.context.join(" | ")} |\n|---|${options.context.map(() => "---|").join("")}`)
for (const name of names) console.log(`| ${name} | ${options.context.map((context) => cell(name, context)).join(" | ")} |`)
console.log(`| All | ${options.context.map((context) => cell(undefined, context)).join(" | ")} |\n\nTranscripts and diffs: ${out}`)
if (results.some((result) => result.error)) process.exitCode = 1
