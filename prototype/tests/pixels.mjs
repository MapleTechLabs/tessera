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

// A correct title and indicator can still conceal a stale content subtree.
// Probe the Tide artwork on mount, removal, remount, and the final Messages route.
for (const name of ["web", "swift", "rune", "compose"]) {
	function pixel(frame, x, y) {
		const { data, width } = PNG.sync.read(
			readFileSync("out/" + name + "/frame_" + String(frame).padStart(4, "0") + ".png"),
		)
		return data.readUInt32BE(4 * (width * y + x))
	}
	const tile = pixel(0, 505, 182)
	assert.notEqual(tile, 0xffffffff, name + " missing theme art")
	assert.equal(pixel(14, 505, 182), 0xffffffff, name + " did not remove the theme picker")
	assert.equal(pixel(25, 505, 182), tile, name + " did not restore the theme picker")
	assert.equal(pixel(107, 549, 245), 0x269fa5ff, name + " did not paint the selected chat theme")
}
