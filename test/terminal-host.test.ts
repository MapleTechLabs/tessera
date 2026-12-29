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
