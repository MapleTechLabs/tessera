/**
 * A host for the terminal: Tessera's screens as text, with a number to press each control. Run it with
 * `bun docs/examples/terminal.ts`. docs/your-own-host.md explains it.
 */
import { createInterface } from "node:readline/promises"
import { Renderer } from "@effect/ui"
import { type HostElement, makeHost } from "@mapletechlabs/tessera/host"
import { Effect } from "effect"
import { Preferences } from "./Preferences.ts"

/** Each kind of element as lines of text, and the controls in the order of their numbers. */
export const draw = (root: HostElement) => {
	const controls: HostElement[] = []
	const lines = (element: HostElement): string[] => {
		const { kind, props, style, text } = element
		if (style.hidden) return []
		if (kind === "text") return [text]
		if (kind === "pressable") {
			const label = String(props.label ?? text)
			if (props.disabled) return [`    ${label}`]
			const mark = props.selected === undefined ? "" : props.selected ? "[x] " : "[ ] "
			return [`${controls.push(element)}.  ${mark}${label}`]
		}
		const children = element.children.map(lines).filter((child) => child.length > 0)
		const isRow = style.layout?.endsWith("row") && children.every((child) => child.length === 1)
		return isRow && children.length > 0 ? [children.join("  ")] : children.flat()
	}
	return { text: lines(root).join("\n"), controls }
}

export const mountTerminal = (print: (text: string) => void) =>
	Effect.gen(function* () {
		let controls: HostElement[] = []
		const host = yield* makeHost({
			draw: (root) => {
				const drawn = draw(root)
				controls = drawn.controls
				print(drawn.text)
			},
		})
		yield* Renderer.mount(Preferences, {}, host.container).pipe(Effect.provide(host.services))
		return { press: (number: number) => controls[number - 1]?.fire("press") }
	})

if (import.meta.main) {
	const input = createInterface({ input: process.stdin })
	const app = Effect.gen(function* () {
		const { press } = yield* mountTerminal((text) => console.log(`\n${text}\n\nType a number to press it.`))
		input.on("line", (line) => press(Number(line)))
		yield* Effect.never
	})
	Effect.runFork(Effect.scoped(app))
	input.on("close", () => process.exit())
}
