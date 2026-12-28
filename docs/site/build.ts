/** Builds the documentation into `docs/site/out`: the guide, and the kit's pages under `kit/`. */
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { dirname, join } from "node:path"
import { fileURLToPath } from "node:url"
import { buildDocsCompilers } from "./pages/docs-compilers.ts"
import { buildDocsDesignSystem } from "./pages/docs-design-system.ts"
import { buildDocsHostMapping } from "./pages/docs-host-mapping.ts"
import { buildDocsHostsRuntime } from "./pages/docs-hosts-runtime.ts"
import { buildDocsOverview } from "./pages/docs-overview.ts"
import { buildDocsPrimitives } from "./pages/docs-primitives.ts"
import { buildDocsStyleReference } from "./pages/docs-style-reference.ts"
import { buildDocsStyling } from "./pages/docs-styling.ts"

const here = dirname(fileURLToPath(import.meta.url))
const root = join(here, "../..")
const out = join(here, "out")

const notices = readFileSync(join(root, "NOTICE"), "utf8")

const pages: ReadonlyArray<readonly [string, string]> = [
	["index.html", buildDocsOverview(notices)],
	["primitives.html", buildDocsPrimitives()],
	["styling.html", buildDocsStyling()],
	["style-reference.html", buildDocsStyleReference()],
	["design-system.html", buildDocsDesignSystem()],
	["host-mapping.html", buildDocsHostMapping()],
	["hosts-runtime.html", buildDocsHostsRuntime()],
	["compilers.html", buildDocsCompilers()],
]

rmSync(out, { recursive: true, force: true })
mkdirSync(out, { recursive: true })

let totalBytes = 0
for (const [relPath, html] of pages) {
	const dest = join(out, relPath)
	mkdirSync(dirname(dest), { recursive: true })
	writeFileSync(dest, html)
	totalBytes += Buffer.byteLength(html, "utf8")
}

await import("./kit/build.ts")

console.log(
	`Built ${pages.length} guide pages in ${out} (${Math.round(totalBytes / 1024)} KB total) — open ${join(out, "index.html")}`,
)
