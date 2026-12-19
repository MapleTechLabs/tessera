import assert from "node:assert/strict"
import { Presentation } from "../../packages/tessera-ui/src/vocabulary/annotations"
import { shell } from "../app/shell"
import { link, style, type Keyframes } from "../app/styles"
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

function linkAnimation(ms: number, stops: Keyframes["stops"]) {
	const animation: Keyframes = { property: "opacity", ms, stops, repeat: "once" }
	return link([{ id: "pop", rules: style({ animation }) }], {})
}
assert.throws(
	() =>
		linkAnimation(0, [
			[0, 0],
			[1, 1],
		]),
	/Invalid keyframes for pop/,
)
assert.throws(
	() =>
		linkAnimation(100, [
			[0, 0],
			[0, 1],
			[1, 1],
		]),
	/Invalid keyframes/,
)
assert.throws(
	() =>
		linkAnimation(100, [
			[0, 0],
			[1, NaN],
		]),
	/Invalid keyframes/,
)
assert.throws(
	() =>
		linkAnimation(100, [
			[0, 0],
			[0.5, 1],
		]),
	/Invalid keyframes/,
)
