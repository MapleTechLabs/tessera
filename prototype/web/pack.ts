import { execFileSync } from "node:child_process"
import { existsSync, readFileSync, writeFileSync } from "node:fs"
import { dirname, join } from "node:path"
const read = (file: string) => readFileSync(file, "utf8")
// Keep the downloadable page self-contained, including the bundled player's notices.
const metadata = execFileSync(
	"cargo",
	[
		"metadata",
		"--locked",
		"--offline",
		"--format-version",
		"1",
		"--manifest-path",
		"player/Cargo.toml",
		"--filter-platform",
		"wasm32-unknown-unknown",
	],
	{ encoding: "utf8" },
)
type Crate = { name: string; version: string; manifest_path: string; source: string | null }
const notices = [read("../NOTICE"), read("../LICENSE")]
for (const crate of JSON.parse(metadata).packages as Crate[]) {
	if (!crate.source) continue
	const dir = dirname(crate.manifest_path)
	notices.push(crate.name + " " + crate.version, read(join(dir, "LICENSE-MIT")))
	if (existsSync(join(dir, "LICENSE-UNICODE"))) notices.push(read(join(dir, "LICENSE-UNICODE")))
}
const bytes = readFileSync("player/target/wasm32-unknown-unknown/release/tessera_slice.wasm")
const page = read("web/index.html").replace(
	"/*DATA*/",
	() =>
		`const program=${JSON.stringify(read("out/program.json"))},assets=${read("out/assets.json")},wasm="${bytes.toString("base64")}";`,
)
const terms = notices.join("\n\n").replaceAll("&", "&amp;").replaceAll("<", "&lt;")
writeFileSync(
	"out/index.html",
	page.replace("</body>", () => `<pre hidden id="licenses">${terms}</pre></body>`),
)
console.log("Open " + process.cwd() + "/out/index.html")
