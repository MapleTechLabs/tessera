import { chromium } from "playwright"
import { mkdirSync, writeFileSync, readFileSync, statSync } from "node:fs"
import { pathToFileURL } from "node:url"
import { spawnSync } from "node:child_process"

const frames = Array(108).fill("")
const events = {
	5: "hover:keyboard",
	10: "click:keyboard",
	17: "hover:",
	22: "click:appearance",
	33: "click:theme:Tide",
	39: "click:dark",
	51: "press:send",
	55: "click:send",
	61: "click:commands",
	70: "query:m",
	73: "query:me",
	76: "query:mes",
	82: "key:Escape",
	84: "click:commands",
	91: "key:ArrowDown",
	97: "key:Enter",
}
Object.assign(frames, events)
writeFileSync("out/events.json", JSON.stringify(frames))
for (const name of ["web", "swift", "rune", "compose"]) mkdirSync("out/" + name, { recursive: true })

function run(exe, ...args) {
	const child = spawnSync(exe, args, { stdio: "inherit" })
	if (child.status !== 0) throw Error(exe + " capture failed")
}
run("out/Tessera", "--replay")
run(
	"rune/target/debug/slice-rune",
	"--scene",
	"replay",
	"--frames",
	String(frames.length),
	"--fps",
	"30",
	"--scale",
	"1",
	"--out",
	"out/rune",
)
run("bash", "compose/run.sh", "--args=--replay")
const browser = await chromium.launch()
try {
	const page = await browser.newPage({
		viewport: { width: 880, height: 584 },
		reducedMotion: "no-preference",
	})
	await page.addInitScript(() => {
		window.ms = 0
		performance.now = () => window.ms
	})
	await page.goto(pathToFileURL("out/index.html").href)
	await page.addStyleTag({ content: "main{border-radius:0} input{caret-color:transparent}" })
	for (const [i, event] of frames.entries()) {
		await page.evaluate(
			([i, event]) => {
				window.ms = (i * 1000) / 30
				draw(event)
			},
			[i, event],
		)
		await page.screenshot({ path: "out/web/frame_" + String(i).padStart(4, "0") + ".png" })
	}
} finally {
	await browser.close()
}
for (const name of ["web", "swift", "rune", "compose"]) {
	for (const i of frames.keys()) {
		const file = "out/" + name + "/frame_" + String(i).padStart(4, "0") + ".png"
		if (statSync(file).size < 10000) throw Error("Empty capture: " + file)
	}
}
writeFileSync(
	"out/compare.html",
	readFileSync("tests/compare.html", "utf8").replace("/*LENGTH*/", String(frames.length)),
)
console.log("Open " + process.cwd() + "/out/compare.html")
