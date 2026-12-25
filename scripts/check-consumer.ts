/** Install the actual tarballs outside the workspace so local paths cannot mask missing exports. */
import { execFileSync } from "node:child_process"
import { copyFileSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"

const root = join(import.meta.dirname, "..")
const dir = mkdtempSync(join(tmpdir(), "tessera-consumer-"))
const run = (cwd: string, ...args: string[]) => execFileSync("bun", args, { cwd, stdio: "inherit" })
const manifest = (cwd: string) => JSON.parse(readFileSync(join(cwd, "package.json"), "utf8"))

try {
	const { devDependencies } = manifest(root)
	const dependencies = Object.fromEntries(
		["@effect/ui", "effect", "vitest", "typescript", "happy-dom", "@types/node"].map((key) => [key, devDependencies[key]]),
	)
	for (const cwd of [root, join(root, "packages/tessera-ui"), join(root, "packages/tessera-kit")]) {
		const { name, version } = manifest(cwd)
		run(cwd, "pm", "pack", "--quiet", "--destination", dir)
		dependencies[name] = "./" + name.slice(1).replace("/", "-") + "-" + version + ".tgz"
	}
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

	// One component must not bring the others along. Icon images are the largest thing a bundler could fail to drop.
	writeFileSync(join(dir, "button.ts"), 'import { Button } from "@mapletechlabs/tessera/ui"\nconsole.log(Button)\n')
	run(dir, "build", "button.ts", "--minify", "--outfile", "button.js")
	const bundle = readFileSync(join(dir, "button.js"), "utf8")
	if (bundle.includes("iVBORw0KGgo")) throw new Error("A bundle with only Button contains the icon images")
} finally {
	rmSync(dir, { recursive: true, force: true })
}
