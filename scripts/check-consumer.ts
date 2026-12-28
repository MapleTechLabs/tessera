/** Installs the packed tarball elsewhere, so local paths cannot hide a missing export. */
import { execFileSync } from "node:child_process"
import { copyFileSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"

const root = join(import.meta.dirname, "..")
const dir = mkdtempSync(join(tmpdir(), "tessera-consumer-"))
const run = (cwd: string, ...args: string[]) => execFileSync("bun", args, { cwd, stdio: "inherit" })

try {
	const { name, version, devDependencies } = JSON.parse(readFileSync(join(root, "package.json"), "utf8"))
	const dependencies = Object.fromEntries(
		["@effect/ui", "effect", "vitest", "typescript", "happy-dom", "@types/node"].map((key) => [key, devDependencies[key]]),
	)
	run(root, "pm", "pack", "--quiet", "--destination", dir)
	dependencies[name] = "./" + name.slice(1).replace("/", "-") + "-" + version + ".tgz"
	writeFileSync(join(dir, "package.json"), JSON.stringify({ private: true, type: "module", dependencies }))
	run(dir, "install", "--ignore-scripts")
	const examples = join(dir, "node_modules/@mapletechlabs/tessera/docs/examples")
	for (const file of ["LazyRows.ts", "Preferences.ts", "web.ts", "native.ts"]) {
		copyFileSync(join(examples, file), join(dir, file))
	}
	copyFileSync(join(root, "docs/examples/consumer.ts"), join(dir, "consumer.test.ts"))
	run(dir, "run", "tsc", "--noEmit", "--strict", "--skipLibCheck", "--target", "esnext",
		"--module", "preserve", "--allowImportingTsExtensions", "consumer.test.ts")
	run(dir, "run", "vitest", "run")
} finally {
	rmSync(dir, { recursive: true, force: true })
}
