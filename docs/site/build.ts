/**
 * Builds Tessera's static documentation site into `docs/site/out/`:
 *
 * Main Docs (8 pages):
 *   - docs/site/out/index.html           (Introduction)
 *   - docs/site/out/primitives.html      (Primitives, Composition, Commands & Vocabularies API)
 *   - docs/site/out/styling.html         (Styling Engine Guide)
 *   - docs/site/out/style-reference.html (Exhaustive Style Properties & Engine API Reference)
 *   - docs/site/out/design-system.html   (Strict Design Systems API)
 *   - docs/site/out/host-mapping.html    (Host Component Mapping Guide & API)
 *   - docs/site/out/hosts-runtime.html   (WebHost, NativeHost, Wire v2, Testing & ThemeRuntime API)
 *   - docs/site/out/compilers.html       (Compilers & Targets)
 *
 * Components Reference (6 pages):
 *   - docs/site/out/components/index.html    (All Components Directory)
 *   - docs/site/out/components/actions.html  (Actions & Inputs)
 *   - docs/site/out/components/feedback.html (Feedback & Display)
 *   - docs/site/out/components/overlays.html (Overlays & Navigation)
 *   - docs/site/out/components/layout.html   (Layout & Surfaces)
 *   - docs/site/out/components/tokens.html   (Themes & Design Tokens)
 *
 * Run via:
 *   bun run docs
 */
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { dirname, join } from "node:path"
import { fileURLToPath } from "node:url"
import { buildComponentsActions } from "./pages/components-actions.ts"
import { buildComponentsFeedback } from "./pages/components-feedback.ts"
import { buildComponentsIndex } from "./pages/components-index.ts"
import { buildComponentsLayout } from "./pages/components-layout.ts"
import { buildComponentsOverlays } from "./pages/components-overlays.ts"
import { buildComponentsTokens } from "./pages/components-tokens.ts"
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
	// Main Docs
	["index.html", buildDocsOverview(notices)],
	["primitives.html", buildDocsPrimitives()],
	["styling.html", buildDocsStyling()],
	["style-reference.html", buildDocsStyleReference()],
	["design-system.html", buildDocsDesignSystem()],
	["host-mapping.html", buildDocsHostMapping()],
	["hosts-runtime.html", buildDocsHostsRuntime()],
	["compilers.html", buildDocsCompilers()],
	// Components Reference
	["components/index.html", buildComponentsIndex()],
	["components/actions.html", buildComponentsActions()],
	["components/feedback.html", buildComponentsFeedback()],
	["components/overlays.html", buildComponentsOverlays()],
	["components/layout.html", buildComponentsLayout()],
	["components/tokens.html", buildComponentsTokens()],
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

console.log(
	`Built ${pages.length} docs pages in ${out} (${Math.round(totalBytes / 1024)} KB total) — open ${join(out, "index.html")}`,
)
