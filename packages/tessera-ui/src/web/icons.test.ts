// @vitest-environment happy-dom
import { expect, it } from "vitest"
import { iconNames } from "../vocabulary/options.ts"
import { registerIcons } from "./icons.ts"
import { makeRegistry } from "@mapletechlabs/tessera/web/primitives"
import { primitive as button } from "./primitives/controls/button.ts"
import { tablerIcons } from "./tabler.ts"

it("draws every supported icon in a named icon-only button", () => {
	registerIcons(tablerIcons)
	const registry = makeRegistry([button])
	const node = registry.create(document, "ts:button")!
	node.set("iconOnly", true)
	for (const name of iconNames) {
		node.set("label", name)
		node.set("icon", name)
		expect(node.outer.getAttribute("aria-label")).toBe(name)
		expect(node.outer.querySelector("svg > path, svg > circle, svg > rect"), name).not.toBeNull()
	}
})
