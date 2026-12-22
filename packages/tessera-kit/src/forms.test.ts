// @vitest-environment happy-dom
import { View } from "@effect/ui"
import { afterEach, describe, expect, it, vi } from "vitest"
import { Calendar } from "./index.ts"

const label = (view: Parameters<typeof View.toNode>[0]) => {
	const node = View.toNode(view)
	return node._tag === "Element" ? node.props.label : undefined
}

describe("Calendar", () => {
	afterEach(() => void vi.useRealTimers())

	it("opens on the value, then today, then the current month", () => {
		vi.useFakeTimers({ now: new Date(2027, 2, 9) })
		expect(label(Calendar({ month: "2025-05", value: "2026-01-02" }))).toBe("May 2025")
		expect(label(Calendar({ value: "2026-01-02", today: "2027-03-09" }))).toBe("January 2026")
		expect(label(Calendar({ today: "2027-02-28" }))).toBe("February 2027")
		expect(label(Calendar())).toBe("March 2027")
	})
})
