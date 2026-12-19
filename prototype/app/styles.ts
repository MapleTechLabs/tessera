import { link as linkSlots, time, when, type Slot, type Rule } from "../../src/sheets.ts"
export * from "../../src/sheets.ts"

type Parts = {
	tabs: "tab" | "tile"
	composer: "card" | "input" | "send"
}
export function styles<K extends keyof Parts>(contract: K, parts: Record<Parts[K], Rule[]>) {
	return parts
}

export const fast = time(150)
export const press = (id: string, amount: number) =>
	when(["press:" + id, "!reduce"], { scale: amount, motion: { scale: time(0) } })

export const commandNames = [
	"Appearance",
	"Messages",
	"Keyboard shortcuts",
	"Toggle dark mode",
	"Reduce motion",
]
export const destinations = ["appearance", "messages", "keyboard", "dark", "reduce"]

export function link(slots: Slot[], assets: Record<string, string>) {
	return { ...linkSlots(slots, assets), commands: commandNames.map((name, i) => ({ name, action: destinations[i] })) }
}
