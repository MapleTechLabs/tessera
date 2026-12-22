/**
 * Zero-dependency dev server for the `@mapletechlabs/tessera-kit` documentation site.
 *
 *   bun run dev:kit            # serves at http://localhost:4173 with auto-rebuild on save
 *   PORT=3000 bun run dev:kit
 */
import { spawn } from "node:child_process"
import { readFileSync, watch } from "node:fs"
import { createServer } from "node:http"
import { join } from "node:path"

const here = import.meta.dirname
const pkgRoot = join(here, "..")
const repoRoot = join(pkgRoot, "../..")
const buildScript = join(here, "build.ts")
const outFile = join(here, "out", "index.html")
const pages: Record<string, string> = {
	"/": outFile,
	"/index.html": outFile,
	"/showcase.html": join(here, "out", "showcase.html"),
}
const port = Number(process.env.PORT ?? 4173)

function rebuild(): Promise<boolean> {
	return new Promise((resolve) => {
		const proc = spawn("bun", [buildScript], { cwd: repoRoot, stdio: ["ignore", "pipe", "pipe"] })
		let stderr = ""
		proc.stderr.on("data", (chunk: Buffer) => {
			stderr += chunk.toString()
		})
		proc.on("close", (code) => {
			if (code !== 0) {
				console.error("[dev:kit] rebuild failed:\n" + stderr)
				resolve(false)
			} else {
				resolve(true)
			}
		})
	})
}

await rebuild()

let pending: ReturnType<typeof setTimeout> | undefined
const scheduleRebuild = () => {
	clearTimeout(pending)
	pending = setTimeout(() => {
		void rebuild().then((ok) => {
			if (ok) console.log(`[dev:kit] rebuilt ${outFile}`)
		})
	}, 80)
}

for (const dir of [join(pkgRoot, "src"), here]) {
	watch(dir, { recursive: true }, (_event, filename) => {
		if (!filename || filename.startsWith("out/") || filename === "out") return
		scheduleRebuild()
	})
}

const server = createServer((req, res) => {
	const url = new URL(req.url ?? "/", `http://localhost:${port}`)
	const page = pages[url.pathname]
	if (page) {
		try {
			const html = readFileSync(page, "utf8")
			res.writeHead(200, {
				"content-type": "text/html; charset=utf-8",
				"cache-control": "no-store",
			})
			res.end(html)
		} catch (err) {
			res.writeHead(500, { "content-type": "text/plain; charset=utf-8" })
			res.end(String(err))
		}
		return
	}
	res.writeHead(404, { "content-type": "text/plain; charset=utf-8" })
	res.end("Not Found")
})

server.listen(port, "127.0.0.1", () => {
	console.log(`Tessera Kit docs dev server running at http://localhost:${port}`)
})
