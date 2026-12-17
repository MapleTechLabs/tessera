import { definePrimitive, option } from "../define.ts"

export const primitive = definePrimitive("slot", ({ outer, self }) => {
	const node = outer("span")
	return self(node, (name, value) => {
		if (name !== "name") return
		option(node, "name", value)
		// What the owner's recipe targets (`[data-ts-slot=leading]`).
		option(node, "ts-slot", value)
	})
})
