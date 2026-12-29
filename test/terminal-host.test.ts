import { spawnSync } from "node:child_process"
import { Effect } from "effect"
import { expect, it, vi } from "vitest"
import { mountTerminal } from "../docs/examples/terminal.ts"

it("draws a screen in a terminal and presses its controls, as docs/your-own-host.md shows", async () => {
	let shown = ""
	await Effect.gen(function* () {
		const { press } = yield* mountTerminal((text) => (shown = text))
		const shows = (text: string) => Effect.promise(() => vi.waitFor(() => expect(shown).toBe(text)))
		yield* shows("Workspace Preferences\n1.  [x] Sync across devices\n2.  Save changes")
		press(1)
		yield* shows("Workspace Preferences\n1.  [ ] Sync across devices\n2.  Save changes")
		press(2)
		yield* shows("Workspace Preferences\n1.  [ ] Sync across devices\n    Saved")
	}).pipe(Effect.scoped, Effect.runPromise)
})

it("does the same from another language", () => {
	const { stdout, stderr } = spawnSync("python3", ["docs/examples/terminal.py"], { input: "1\n2\n", encoding: "utf8" })
	expect(stderr).toBe("")
	expect(stdout.split("Press a number: ").map((shown) => shown.trim())).toEqual([
		"Workspace Preferences\n1.  [x] Sync across devices\n2.  Save changes",
		"Workspace Preferences\n1.  [ ] Sync across devices\n2.  Save changes",
		"Workspace Preferences\n1.  [ ] Sync across devices\n    Saved",
		"",
	])
})
