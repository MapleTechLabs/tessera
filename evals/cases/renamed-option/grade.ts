import { execFileSync } from "node:child_process"
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs"
import { join } from "node:path"
import { expect, it } from "vitest"

const root = join(import.meta.dirname, "../../..")
const files = (path: string): string[] =>
	!existsSync(path) ? [] : statSync(path).isDirectory() ? readdirSync(path).flatMap((name) => files(join(path, name))) : [path]

it.each(["docs/site", "packages/tessera-kit/docs"])("%s still builds with cascade layers", { timeout: 120_000 }, (site) => {
	execFileSync("bun", [join(site, "build.ts")], { cwd: root })
	const pages = files(join(root, site, "out")).filter((path) => path.endsWith("index.html"))
	expect(pages.length).toBeGreaterThan(0)
	expect(readFileSync(pages[0]!, "utf8")).toMatch(/@layer ts\.reset/)
})

it("documents the new name", () => {
	const page = readFileSync(join(root, "docs/site/pages/docs-compilers.ts"), "utf8")
	expect(page).toContain("cascadeLayers")
	expect(page).not.toMatch(/\blayers: true/)
})
