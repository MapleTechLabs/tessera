import { PNG } from "pngjs"
import { readFileSync } from "node:fs"
import assert from "node:assert/strict"

// Look inside the indicator, away from antialiased corners, glyphs and outlines.
for (let frame = 10; frame <= 17; frame++) {
	const edges = ["web", "swift", "rune", "compose"].map((name) => {
		const { data, width } = PNG.sync.read(
			readFileSync("out/" + name + "/frame_" + String(frame).padStart(4, "0") + ".png"),
		)
		for (let y = 90; y < 230; y++) {
			const px = 4 * (width * y + 163)
			if (data[px] > 252 && data[px + 1] > 252) return y
		}
		throw Error("No white indicator at frame " + frame + " in " + name)
	})
	console.log(frame, ...edges)
	if (frame === 10) assert.equal(edges[0], 97)
	if (frame === 17) assert.equal(edges[0], 181)
	assert.ok(Math.max(...edges) - Math.min(...edges) <= 1, "indicator frames differ")
}
