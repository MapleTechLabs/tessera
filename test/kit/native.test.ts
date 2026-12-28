import { View } from "@effect/ui"
import { Schema } from "effect"
import { afterEach, beforeEach, describe, expect, it } from "vitest"
import { CheckboxGroup, kit, kitComponent, Label, RadioGroup, Select, Switch as KitSwitch } from "@mapletechlabs/tessera/kit"

const events = { change: Schema.Struct({ checked: Schema.Boolean }) }
const Switch = kitComponent<{ readonly label: string; readonly on: boolean }, typeof events>({
	name: "Switch",
	events,
	view: (h, p, on) => h.pressable.label(p.label).on("press", () => on.change?.({ checked: !p.on })),
	native: (h, p, on) =>
		h.toggle
			.label(p.label)
			.checked(p.on)
			.on("change", ({ checked }) => on.change?.({ checked })),
})

const tagOf = (view: Parameters<typeof View.toNode>[0]) => {
	const node = View.toNode(view)
	return node._tag === "Element" ? node : undefined
}
const make = () => Switch({ key: "sound", label: "Sound", on: true, style: kit.layout({ width: "full" }) }, { change: ({ checked }) => checked })

describe("a control with a native view", () => {
	afterEach(() => void Reflect.deleteProperty(globalThis, "__tessera"))

	it("is made of the shared elements in a browser", () => {
		expect(tagOf(make())).toMatchObject({ tag: "ts:pressable", elementKey: "sound", props: { label: "Sound" } })
	})

	it("is the system's own in an app, with the same key, style and handlers", () => {
		Reflect.set(globalThis, "__tessera", {})
		const drawn = tagOf(make())
		expect(drawn).toMatchObject({ tag: "ts:toggle", elementKey: "sound", props: { label: "Sound", checked: true } })
		expect(drawn?.props.style).toBeDefined()
	})

	it("is the shared one where the system has none for it", () => {
		Reflect.set(globalThis, "__tessera", {})
		const Text = kitComponent({ name: "Text", view: (h) => h.text("Same"), native: () => undefined })
		expect(tagOf(Text())).toMatchObject({ tag: "ts:text" })
	})

	it("may still be built of the kit's own elements", () => {
		Reflect.set(globalThis, "__tessera", {})
		const Group = kitComponent({ name: "Group", view: (h) => h.box, native: (h) => h.box.children(h.rows.label("One")) })
		expect(tagOf(Group())).toMatchObject({ tag: "ts:box", children: [{ tag: "ts:rows" }] })
	})
})

describe("the kit's controls in an app", () => {
	beforeEach(() => void Reflect.set(globalThis, "__tessera", {}))
	afterEach(() => void Reflect.deleteProperty(globalThis, "__tessera"))
	const options = [
		{ value: "a", label: "One" },
		{ value: "b", label: "Two" },
	]

	it("are the system's", () => {
		expect(tagOf(KitSwitch({ label: "Sound", checked: true }))).toMatchObject({ tag: "ts:toggle", props: { checked: true } })
		expect(tagOf(Select({ label: "Plan", value: "b", options }))).toMatchObject({
			tag: "ts:picker",
			children: [{ props: { label: "One" } }, { props: { label: "Two", selected: true } }],
		})
		expect(tagOf(RadioGroup({ value: "a", options }))).toMatchObject({
			children: [{ tag: "ts:rows", children: [{ props: { selected: true } }, { props: { label: "Two" } }] }],
		})
		expect(tagOf(CheckboxGroup({ label: "Sizes", value: ["a"], options }))).toMatchObject({
			children: [{}, { tag: "ts:rows", props: { label: "Sizes" }, children: [{ props: { selected: true } }, { props: { label: "Two" } }] }],
		})
	})

	it("report every checked option of a group", () => {
		const press = (value: ReadonlyArray<string>, at: number) => {
			const said: Array<ReadonlyArray<string>> = []
			const group = tagOf(CheckboxGroup({ value, options }, { change: ({ value }) => void said.push(value) }))
			const [rows] = group?.children ?? []
			const row = rows?._tag === "Element" ? rows.children[at] : undefined
			if (row?._tag === "Element") Reflect.apply(row.handlers.press as () => void, undefined, [])
			return said
		}
		expect(press(["a"], 1)).toEqual([["a", "b"]])
		expect(press(["a", "b"], 0)).toEqual([["b"]])
	})

	it("are the kit's for what the system cannot show", () => {
		expect(tagOf(KitSwitch({ ariaLabel: "Sound" }))).toMatchObject({ tag: "ts:pressable" })
		expect(tagOf(KitSwitch({ label: "On", ariaLabel: "Sound" }))).toMatchObject({ tag: "ts:pressable", props: { label: "Sound" } })
		expect(tagOf(KitSwitch({ label: "Sound", size: "sm" }))).toMatchObject({ tag: "ts:pressable" })
		expect(tagOf(Select({ placeholder: "Pick one", options }))).toMatchObject({ tag: "ts:box" })
		expect(tagOf(Select({ value: "a", options, size: "sm" }))).toMatchObject({ tag: "ts:box" })
		expect(tagOf(Select({ value: "a", options, size: "default" }))).toMatchObject({ tag: "ts:picker" })
		const described = options.map((option) => ({ ...option, description: "More about it" }))
		expect(tagOf(Select({ value: "a", options: described }))).toMatchObject({ tag: "ts:box" })
		for (const group of [
			RadioGroup({ value: "a", options, invalid: true }),
			RadioGroup({ value: "a", options, orientation: "horizontal" }),
			CheckboxGroup({ value: ["a"], options, invalid: true }),
			CheckboxGroup({ value: ["a"], options, orientation: "horizontal" }),
			CheckboxGroup({ value: ["a"], children: Label({ text: "Own" }) }),
		])
			expect(JSON.stringify(tagOf(group))).not.toContain("ts:rows")
	})
})
