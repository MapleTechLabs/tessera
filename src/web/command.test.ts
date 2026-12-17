// @vitest-environment happy-dom
import { Renderer } from "@effect/ui"
import { Effect } from "effect"
import { describe, expect, it } from "vitest"
import { CommandDemo } from "../demo/CommandDemo.ts"
import { Tessera, Spec } from "../vocabulary/index.ts"
import { primitives } from "./defaults.ts"
import { makeWebHost } from "./host.ts"
import { makeRegistry } from "./primitives.ts"

const settle = Effect.sleep("40 millis")
const press = (target: Element | null, key: string, init: KeyboardEventInit = {}) =>
	target?.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true, ...init }))

describe("a command palette from the core vocabulary", () => {
	it("leaves Hazel's product tags out of the core", () => {
		expect(Tessera.coreKeys).not.toContain("commandPalette")
		expect(Tessera.coreKeys).toContain("searchField")
		for (const key of Spec.hazelKeys) expect(Tessera.coreKeys).not.toContain(key)
		expect(Tessera.coreKeys.length + Spec.hazelKeys.length + 3).toBe(Spec.tagKeys.length)
	})

	it("drives a listbox from its field: the row, the completion and the scope are the screen's", async () => {
		const root = document.createElement("main")
		document.body.append(root)
		const host = makeWebHost(makeRegistry(primitives))
		await Effect.gen(function* () {
			yield* Renderer.mount(CommandDemo, {}, root)
			yield* settle
			const sheet = root.querySelector("[data-ts=sheet]")
			expect(sheet?.getAttribute("data-chrome")).toBe("none")
			expect(sheet?.getAttribute("data-placement")).toBe("top")
			expect(sheet?.getAttribute("data-width")).toBe("wide")
			const field = root.querySelector("[data-ts=searchField]")
			expect(field?.getAttribute("data-style")).toBe("bare")
			const input = field?.querySelector("input") ?? null
			const token = field?.querySelector('[data-ts-part="token"]')
			expect(token?.textContent).toBe("Tabs")
			expect(token?.hasAttribute("hidden")).toBe(false)

			// The rows are options with their detail on the title's line; the first is current.
			const rows = () => [...root.querySelectorAll("[data-ts=item]")]
			expect(rows()).toHaveLength(3)
			expect(rows()[0]?.querySelector('[data-ts-part="detail"]')?.textContent).toBe("github.com")
			const controls = () => rows().map((row) => row.querySelector('[data-ts-part="control"]'))
			expect(controls()[0]?.getAttribute("role")).toBe("option")
			expect(controls().map((control) => control?.getAttribute("aria-selected"))).toEqual([
				"true",
				"false",
				"false",
			])

			// The field is the listbox's combobox, naming the current row; the screen's keys move it.
			input?.dispatchEvent(new FocusEvent("focus"))
			expect(input?.getAttribute("role")).toBe("combobox")
			expect(input?.getAttribute("aria-activedescendant")).toBe(controls()[0]?.id)
			press(input, "j", { ctrlKey: true })
			yield* settle
			expect(rows()[1]?.hasAttribute("data-current")).toBe(true)
			expect(input?.getAttribute("aria-activedescendant")).toBe(controls()[1]?.id)
			press(input, "ArrowUp")
			yield* settle
			expect(rows()[0]?.hasAttribute("data-current")).toBe(true)

			// Typing narrows the rows and offers the rest of the first; Tab at the end takes it.
			if (input) input.value = "gi"
			input?.setSelectionRange(2, 2)
			input?.dispatchEvent(new Event("input", { bubbles: true }))
			yield* settle
			expect(rows()).toHaveLength(1)
			const completion = field?.querySelector('[data-ts-part="completion"]')
			expect(completion?.textContent).toBe("tHub")
			input?.setSelectionRange(2, 2)
			press(input, "Tab")
			yield* settle
			expect(input?.value).toBe("gitHub")

			// Backspace on an empty field leaves the scope.
			if (input) input.value = ""
			input?.dispatchEvent(new Event("input", { bubbles: true }))
			yield* settle
			press(input, "Backspace")
			yield* settle
			expect(token?.hasAttribute("hidden")).toBe(true)
		}).pipe(Effect.provide(host.layer()), Effect.scoped, Effect.runPromise)
		root.remove()
	})
})
