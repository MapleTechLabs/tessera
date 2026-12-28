// @vitest-environment happy-dom
import { Button, kit } from "@mapletechlabs/tessera/kit"
import { Badge } from "@mapletechlabs/tessera/kit/components"
import { kit as styles } from "@mapletechlabs/tessera/kit/style"
import { type Batch } from "@mapletechlabs/tessera/native/wire"
import { WebHost } from "@mapletechlabs/tessera/web/host"
import { Renderer, View } from "@effect/ui"
import { Effect } from "effect"
import { expect, it, vi } from "vitest"
import { ServiceTable } from "./LazyRows.ts"
import { mountNative } from "./native.ts"

it("ships one kit under each of its paths", () => {
	expect(styles).toBe(kit)
	for (const control of [Button({ label: "Save" }), Badge({ label: "New" })]) {
		const node = View.toNode(control)
		expect(node._tag === "Element" && kit.isStyle(node.props.style)).toBe(true)
	}
})

it("runs the documented web app until explicitly unmounted", async () => {
	const { unmount } = await import("./web.ts")
	try {
		await vi.waitFor(() => expect(document.body.textContent).toContain("Save changes"))
		document.querySelector<HTMLButtonElement>('[aria-label="Sync across devices"]')!.click()
		await vi.waitFor(() =>
			expect(document.querySelector('[aria-label="Sync across devices"]')?.getAttribute("aria-pressed")).toBe("false"),
		)
		expect(document.querySelectorAll("style[data-ts-bucket]")).toHaveLength(12)
	} finally {
		await unmount()
	}
	expect(document.body.textContent).toBe("")
	expect(document.querySelectorAll("style[data-ts-bucket]")).toHaveLength(0)
})

it("mounts the same documented screen on the native host", async () => {
	const batches: Batch[] = []
	await Effect.gen(function* () {
		const receive = yield* mountNative((json) => batches.push(JSON.parse(json)))
		yield* Effect.promise(() => vi.waitFor(() => expect(batches.length).toBeGreaterThan(0)))
		const initial = batches[0]!
		const toggle = initial.ops.find((op) => op[0] === "props" && op[2].label === "Sync across devices")
		expect(toggle).toBeDefined()
		yield* receive(JSON.stringify(["fire", toggle![1], "press", {}, initial.seq]))
		yield* Effect.promise(() => vi.waitFor(() =>
			expect(batches.slice(1).flatMap((b) => b.ops)).toContainEqual(["props", toggle![1], { selected: false }]),
		))
	}).pipe(Effect.scoped, Effect.runPromise)
})

it("selects a row in the documented table", async () => {
	const root = document.createElement("main")
	document.body.append(root)
	const services = [{ id: "a", name: "API", latency: 4 }, { id: "b", name: "Web", latency: 8 }]
	try {
		await Effect.gen(function* () {
			yield* Renderer.mount(ServiceTable, { services }, root)
			yield* Effect.promise(() => vi.waitFor(() => expect(root.querySelectorAll("button")).toHaveLength(2)))
			root.querySelectorAll("button")[1]!.click()
			yield* Effect.promise(() => vi.waitFor(() =>
				expect(root.querySelectorAll("button")[1]!.getAttribute("aria-pressed")).toBe("true"),
			))
		}).pipe(Effect.provide(WebHost.layer({ designSystem: kit })), Effect.scoped, Effect.runPromise)
	} finally {
		root.remove()
	}
})
