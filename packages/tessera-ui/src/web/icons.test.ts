// @vitest-environment happy-dom
import { Renderer } from "@effect/ui"
import { WebHost } from "@mapletechlabs/tessera/web/host"
import { makeRegistry, webPrimitivesLayer } from "@mapletechlabs/tessera/web/primitives"
import { Context, Effect, Layer } from "effect"
import { Window } from "happy-dom"
import { expect, it } from "vitest"
import { iconNames } from "../vocabulary/options.ts"
import { svg, webIconsLayer } from "./icons.ts"
import { primitive as icon } from "./primitives/content/icon.ts"
import { primitive as button } from "./primitives/controls/button.ts"
import { tablerIcons } from "./tabler.ts"

it("draws every supported icon in a named icon-only button and cleans up after scope close", async () => {
	await Effect.gen(function* () {
		const registry = yield* makeRegistry([button])
		const node = registry.create(document, "ts:button")!
		node.set("iconOnly", true)
		for (const name of iconNames) {
			node.set("label", name)
			node.set("icon", name)
			expect(node.outer.getAttribute("aria-label")).toBe(name)
			expect(node.outer.querySelector("svg > path, svg > circle, svg > rect"), name).not.toBeNull()
		}
	}).pipe(Effect.provide(webIconsLayer(tablerIcons)), Effect.scoped, Effect.runPromise)

	// Once the scope closes, icons are no longer leaked globally.
	expect(svg("check")).toBe('<svg viewBox="0 0 18 18" aria-hidden="true"></svg>')
})

it("binds WebIcons to each WebHost document automatically without repeating { document }", async () => {
	const winB = new Window()
	const docA = document
	const docB = winB.document as unknown as Document

	const svgA = '<svg viewBox="0 0 18 18"><path data-host="A" d="M0 0"/></svg>'
	const svgB = '<svg viewBox="0 0 18 18"><path data-host="B" d="M1 1"/></svg>'

	const hostA = WebHost.layer({ document: docA }).pipe(
		Layer.provide(webPrimitivesLayer([button, icon])),
		Layer.provide(webIconsLayer({ check: svgA })),
	)
	const hostB = WebHost.layer({ document: docB }).pipe(
		Layer.provide(webPrimitivesLayer([button, icon])),
		Layer.provide(webIconsLayer({ check: svgB })),
	)

	await Effect.gen(function* () {
		const ctxA = yield* Layer.build(hostA)
		const ctxB = yield* Layer.build(hostB)

		const rendererA = Context.get(ctxA, Renderer.Renderer)
		const rendererB = Context.get(ctxB, Renderer.Renderer)

		const nodeA = rendererA.host.createElement("ts:icon", {}) as HTMLElement
		rendererA.host.setProp(nodeA, "name", "check")
		const nodeB = rendererB.host.createElement("ts:icon", {}) as HTMLElement
		rendererB.host.setProp(nodeB, "name", "check")

		expect(nodeA.querySelector('[data-host="A"]')).not.toBeNull()
		expect(nodeB.querySelector('[data-host="B"]')).not.toBeNull()
	}).pipe(Effect.scoped, Effect.runPromise)

	expect(svg("check", docA)).toBe('<svg viewBox="0 0 18 18" aria-hidden="true"></svg>')
	expect(svg("check", docB)).toBe('<svg viewBox="0 0 18 18" aria-hidden="true"></svg>')
	await winB.happyDOM.close()
})
