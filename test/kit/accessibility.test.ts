import { View } from "@effect/ui"
import { describe, expect, it } from "vitest"
import { AccordionTrigger, Button, CardTitle, DatePicker, DialogTitle, EmptyTitle, FrameTitle, MenuCheckboxItem, MenuItem, MenuTrigger, PopoverTrigger, Select, SidebarTrigger, Table, TableCell, TableHead, TableHeader, TableRow, Toast } from "@mapletechlabs/tessera/kit"

type Node = ReturnType<typeof View.toNode>
type Element = Extract<Node, { readonly _tag: "Element" }>

const elements = (view: Parameters<typeof View.toNode>[0]): Element[] => {
	const walk = (node: Node): Element[] => (node._tag === "Element" ? [node, ...node.children.flatMap(walk)] : [])
	return walk(View.toNode(view))
}
const pressable = (view: Parameters<typeof View.toNode>[0]) =>
	elements(view).find((element) => element.tag === "ts:pressable")!.props

describe("disclosures", () => {
	it.each([
		["AccordionTrigger", (open: boolean) => AccordionTrigger({ title: "Billing", open })],
		["Select", (open: boolean) => Select({ label: "Plan", open })],
		["DatePicker", (open: boolean) => DatePicker({ label: "Due", open })],
		["MenuTrigger", (open: boolean) => MenuTrigger({ label: "Actions", expanded: open })],
		["PopoverTrigger", (open: boolean) => PopoverTrigger({ label: "Size", expanded: open })],
		["SidebarTrigger", (open: boolean) => SidebarTrigger({ collapsed: !open })],
	] as const)("announces %s as expanded or collapsed, not pressed", (_, trigger) => {
		for (const open of [true, false]) {
			expect(pressable(trigger(open)).expanded).toBe(open)
			expect(pressable(trigger(open)).selected).toBeUndefined()
		}
	})

	it("leaves plain buttons without a disclosure state", () => {
		expect(pressable(Button({ label: "Save" })).expanded).toBeUndefined()
	})
})

describe("haptics", () => {
	it("warns of a destructive press only, unless told otherwise", () => {
		expect(pressable(Button({ label: "Save" })).feedback).toBeUndefined()
		expect(pressable(Button({ label: "Delete", variant: "destructive" })).feedback).toBe("warning")
		expect(pressable(Button({ label: "Delete", variant: "destructive", feedback: "none" })).feedback).toBe("none")
	})
})

describe("menus", () => {
	it("announces a pressed state on checkable items only", () => {
		expect(pressable(MenuItem({ label: "Duplicate" })).selected).toBeUndefined()
		expect(pressable(MenuCheckboxItem({ label: "Show grid" })).selected).toBe(false)
		expect(pressable(MenuCheckboxItem({ label: "Show grid", checked: true })).selected).toBe(true)
	})
})

describe("pickers", () => {
	it("names the chosen value as well as the field", () => {
		const options = [{ value: "pro", label: "Pro" }]
		expect(pressable(Select({ label: "Plan", options, value: "pro" })).label).toBe("Plan, Pro")
		expect(pressable(Select({ placeholder: "Choose a plan", options, value: "pro" })).label).toBe("Pro")
		expect(pressable(Select({ placeholder: "Choose a plan", options })).label).toBe("Choose a plan")
		expect(pressable(DatePicker({ label: "Due", value: "2027-01-02" })).label).toBe("Due, 2027-01-02")
		expect(pressable(DatePicker({ label: "Due" })).label).toBe("Due")
	})
})

describe("Toast", () => {
	it("is a status, so it is announced without taking focus", () => {
		expect(elements(Toast({ title: "Saved" }))[0]!.props.role).toBe("status")
	})
})

describe("titles", () => {
	it("are headings, with dialogs above the cards and frames inside them", () => {
		expect(elements(DialogTitle({ text: "Edit workspace" }))[0]!.props.heading).toBe("2")
		for (const Title of [CardTitle, FrameTitle, EmptyTitle])
			expect(elements(Title({ text: "Usage" }))[0]!.props.heading).toBe("3")
	})
})

describe("Table", () => {
	it("exposes rows, cells and the sorted column", () => {
		const table = elements(
			Table({
				label: "Usage",
				children: [
					TableHeader({
						children: TableRow({
							head: true,
							children: [TableHead({ text: "Seats", sort: "desc" }, { sort: () => undefined }), TableHead({ text: "Plan" })],
						}),
					}),
					TableRow({
						interactive: true,
						children: [TableCell({ text: "12", label: "Ada", selected: true }, { press: () => undefined }), TableCell({ text: "Pro" })],
					}),
				],
			}),
		)
		const roles = table.map((element) => element.props.role).filter(Boolean)
		expect(roles).toEqual(["table", "row", "columnheader", "columnheader", "row", "cell", "cell"])
		const body = table.filter((element) => element.props.role === "row")[1]!
		expect(body.children.map((child) => child._tag === "Element" && child.props.role)).toEqual(["cell", "cell"])
		expect(table.filter((element) => element.props.role === "columnheader").map((element) => element.props.sort)).toEqual([
			"descending",
			undefined,
		])
		expect(table.filter((element) => element.tag === "ts:pressable").map((element) => element.props.label)).toEqual(["Seats", "Ada"])
		expect(table.filter((element) => element.tag === "ts:pressable").map((element) => element.props.selected)).toEqual([undefined, true])
	})
})
