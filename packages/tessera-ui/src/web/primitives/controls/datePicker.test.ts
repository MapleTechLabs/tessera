// @vitest-environment happy-dom
import { makeRegistry } from "@mapletechlabs/tessera/web/primitives"
import { Effect } from "effect"
import { afterEach, describe, expect, it } from "vitest"
import type { Plain } from "../define.ts"
import { primitive as datePicker } from "./datePicker.ts"

afterEach(() => document.body.replaceChildren())

const pressFocused = (key: string) =>
	document.activeElement!.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }))

/** A mounted field: `type` presses keys on one segment, and `sent` holds every `change` value. */
const field = (granularity: "date" | "time" | "dateTime", value: string | null) => {
	const sent: Array<unknown> = []
	const node = Effect.runSync(makeRegistry([datePicker])).create(document, "ts:datePicker")!
	node.set("granularity", granularity)
	node.set("value", value)
	node.events = {
		handlers: { change: () => {} },
		dispatch: (_name: string, _handler: unknown, payload: Plain) => {
			sent.push((payload as { readonly value: unknown }).value)
			return true
		},
	} as never
	document.body.append(node.outer)
	const segment = (type: string) => node.outer.querySelector<HTMLElement>(`[data-type=${type}]`)!
	return {
		sent,
		text: (type: string) => segment(type).textContent,
		focused: () => (document.activeElement as HTMLElement).dataset.type,
		leave: () => (document.activeElement as HTMLElement).blur(),
		type: (type: string, keys: string) => {
			segment(type).focus()
			for (const key of keys) pressFocused(key)
		},
	}
}

describe("typing a leading 0", () => {
	it.each([
		["date", "2026-03-15", "day", "05", "2026-03-05"],
		["date", "2026-03-15", "month", "07", "2026-07-15"],
		["date", "2026-03-15", "year", "0999", "0999-03-15"],
		["dateTime", "2026-03-15T14:30", "day", "05", "2026-03-05T14:30"],
		["time", "14:30", "hour", "09", "21:30"],
	] as const)("%s %s: %s %s only sends dates that were typed", (granularity, value, type, keys, last) => {
		const { sent, type: press } = field(granularity, value)
		press(type, keys.slice(0, 1))
		expect(sent).toEqual([])
		// Still in the segment, so the 0 counts as its first digit.
		for (const key of keys.slice(1)) pressFocused(key)
		expect(sent.at(-1)).toBe(last)
	})

	it.each([
		["date", "2026-03-15", "day", "0"],
		["date", "2026-03-15", "day", "00"],
		["date", "2026-03-15", "month", "00"],
		["date", "2026-03-15", "year", "0000"],
		["time", "14:30", "hour", "00"],
	] as const)("%s %s: leaving %s after only %s keeps the value", (granularity, value, type, keys) => {
		const { sent, type: press, leave, text, focused } = field(granularity, value)
		const before = text(type)
		press(type, keys)
		expect(focused()).toBe(type)
		leave()
		expect(sent).toEqual([])
		expect(text(type)).toBe(before)
	})

	it("leaves an empty segment empty", () => {
		const { sent, type, text } = field("date", null)
		type("month", "3")
		type("day", "0")
		expect(text("day")).toBe("dd")
		type("year", "2026")
		expect(sent).toEqual([])
	})

	it("still takes 0 minutes", () => {
		const { sent, type } = field("time", "14:30")
		type("minute", "05")
		expect(sent).toEqual(["14:00", "14:05"])
	})
})
