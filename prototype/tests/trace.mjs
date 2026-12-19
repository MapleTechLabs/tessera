import { readFileSync } from "node:fs"
import assert from "node:assert/strict"

// The byte budget and all four visual replays use identical inputs and timestamps.
export const frames = Array(108).fill("")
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

export function checkTraffic() {
	const binary = readFileSync("player/target/wasm32-unknown-unknown/release/tessera_slice.wasm")
	const { memory, inbox, slice_step } = new WebAssembly.Instance(new WebAssembly.Module(binary)).exports
	function step(t, command) {
		const bytes = Buffer.from(command + "\0")
		const ptr = inbox(bytes.length)
		new Uint8Array(memory.buffer).set(bytes, ptr)
		const start = slice_step(t, 880, 584, ptr)
		const output = Buffer.from(memory.buffer)
		return output.subarray(start, output.indexOf(0, start))
	}

	const initial = step(0, "load:" + readFileSync("out/program.json", "utf8"))
	const loadBytes = initial.length
	const { reset, palette, put } = JSON.parse(initial)
	assert.ok(reset && palette.revision === 1 && put.length > 0)
	const indicator = put.find((n) => n.id === "indicator").slot
	let traffic = 0
	const publications = []
	for (const [i, command] of frames.entries()) {
		const response = step((i * 1000) / 30, command)
		traffic += response.length
		const patch = JSON.parse(response)
		assert.equal(patch.reset, false)
		if (patch.palette) publications.push(i)
		if (i === 1) assert.deepEqual([patch.put, patch.sample, patch.remove], [[], [], []])
		if (i === 12) {
			assert.deepEqual(patch.put, [])
			assert.ok(patch.sample.some((pose) => pose.slot === indicator))
		}
		if (i === frames.length - 1)
			assert.deepEqual([patch.cancels, patch.releases, patch.hold], [1, 1, null])
	}
	assert.deepEqual(publications, [33, 39])
	// 5d05a6b sent 1,721,679 bytes after the initial load for this same trace.
	assert.ok(traffic < 200_000, "Settings trace exceeded the patch budget")
	console.log(`Wasm: ${loadBytes} bytes on load, ${traffic} bytes across ${frames.length} steps`)
}
