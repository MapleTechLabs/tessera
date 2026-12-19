import assert from "node:assert/strict"
import { Presentation } from "../../src/vocabulary/annotations"
import { shell } from "../app/shell"
import { preferences } from "../ios/annotations"

assert.equal(shell(preferences).mode, "adaptive")
assert.equal(
	shell({ ...preferences, screen: (screen) => screen.annotate(Presentation, "system") }).mode,
	"system",
)
assert.throws(
	() =>
		shell({
			...preferences,
			toggle: (toggle) => toggle.annotate(Presentation, "custom"),
			screen: (screen) => screen.annotate(Presentation, "system"),
		}),
	/custom toggle dark and system screen appearance/,
)
