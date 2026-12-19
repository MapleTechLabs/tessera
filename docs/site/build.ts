/**
 * Builds the style reference: one self-contained HTML page that renders every token and every
 * recipe option, flag and state with the real web renderers and the generated CSS.
 *
 *   bun run docs            # writes docs/site/out/index.html
 */
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import { generateCss } from "../../scripts/css.ts"
import { recipes } from "../../packages/tessera-ui/src/style/recipes/index.ts"
import { tokens } from "../../packages/tessera-ui/src/style/tokens.ts"
import { tablerLicense } from "../../packages/tessera-ui/src/web/tabler.ts"

const here = import.meta.dir
const root = join(here, "../..")
const out = join(here, "out")
mkdirSync(out, { recursive: true })

// Each recipe file's leading doc comment is its description on the page.
const descriptions: Record<string, string> = {}
const recipeDir = join(root, "packages/tessera-ui/src/style/recipes")
for (const file of readdirSync(recipeDir)) {
	if (!file.endsWith(".ts") || file.endsWith(".test.ts") || file === "index.ts") continue
	const source = readFileSync(join(recipeDir, file), "utf8")
	const match = source.match(/\/\*\*([\s\S]*?)\*\/\s*export const (\w+)/)
	if (match === null) continue
	descriptions[match[2]!] = match[1]!
		.split("\n")
		.map((line) => line.replace(/^\s*\*\s?/, ""))
		.join(" ")
		.replace(/\s+/g, " ")
		.trim()
}

const built = await Bun.build({
	entrypoints: [join(here, "main.ts")],
	target: "browser",
	minify: true,
})
if (!built.success) {
	for (const log of built.logs) console.error(log)
	process.exit(1)
}
const script = await built.outputs[0]!.text()

const css = generateCss(tokens, recipes)
const chrome = readFileSync(join(here, "docs.css"), "utf8")
const data = JSON.stringify({ descriptions }).replaceAll("<", "\\u003c")
const escapeScript = (source: string) => source.replaceAll("</script", "<\\/script")
const notices = [readFileSync(join(root, "NOTICE"), "utf8"), tablerLicense]
	.join("\n\n")
	.replaceAll("&", "&amp;")
	.replaceAll("<", "&lt;")

const page = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Tessera · Style reference</title>
<link rel="preconnect" href="https://rsms.me/">
<link rel="stylesheet" href="https://rsms.me/inter/inter.css">
<style>${css}</style>
<style>${chrome}</style>
</head>
<body>
<div id="app"></div>
<script id="docs-data" type="application/json">${data}</script>
<script type="module">${escapeScript(script)}</script>
<pre hidden id="licenses">${notices}</pre>
</body>
</html>
`
writeFileSync(join(out, "index.html"), page)
console.log(`Open ${join(out, "index.html")} (${Math.round(page.length / 1024)} KB)`)
