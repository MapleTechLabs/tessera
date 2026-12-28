/** Serves the documentation at http://localhost:4173, or at `PORT`, and builds it again when a source changes. */
import { spawn } from "node:child_process"
import { readFileSync, watch } from "node:fs"
import { createServer } from "node:http"
import { join, normalize } from "node:path"

const root = join(import.meta.dirname, "../..")
const out = join(import.meta.dirname, "out")
const port = Number(process.env.PORT ?? 4173)

const rebuild = () =>
	new Promise<void>((done) => {
		spawn("bun", [join(import.meta.dirname, "build.ts")], { cwd: root, stdio: "inherit" }).on("close", () => done())
	})
await rebuild()

let pending: ReturnType<typeof setTimeout> | undefined
for (const dir of ["src", "scripts", "docs"])
	watch(join(root, dir), { recursive: true }, (_event, file) => {
		if (!file || file.startsWith("site/out")) return
		clearTimeout(pending)
		pending = setTimeout(rebuild, 80)
	})

createServer((request, response) => {
	const { pathname } = new URL(request.url ?? "/", "http://localhost")
	const file = normalize(pathname.endsWith("/") ? pathname + "index.html" : pathname)
	try {
		const page = readFileSync(join(out, file))
		response.writeHead(200, { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" }).end(page)
	} catch {
		response.writeHead(404).end("Not found")
	}
}).listen(port, "127.0.0.1", () => console.log(`Tessera's documentation is at http://localhost:${port}`))
