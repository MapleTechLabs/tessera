// @vitest-environment happy-dom
import {
	annotation,
	ANNOTATIONS_PROP,
	TesseraBuilder,
	InvalidAnnotationNameError,
	InvalidAnnotationTargetError,
	InvalidAnnotationValueError,
	type H,
} from "@mapletechlabs/tessera"
import { NativeHost } from "@mapletechlabs/tessera/native/host"
import { WebHost } from "@mapletechlabs/tessera/web/host"
import { Effect, Result, Schema } from "effect"
import { expect, it } from "vitest"
import { type definitions, nativeHostTestLayer } from "./native/app.ts"

const title = annotation("probe.title", ["screen"], Schema.Literals(["large", "inline"]))

function contracts(h: H<typeof definitions, never>) {
	h.screen.annotate(title, "large").title("Title")
	// @ts-expect-error It is for screens only.
	h.button.annotate(title, "inline")
	// @ts-expect-error The value follows from the annotation.
	h.screen.annotate(title, "unknown")
	// @ts-expect-error A name alone is not an annotation.
	h.screen.annotate("probe.title", "large")
}
void contracts

it("refuses a bad name, and values JSON would change", () => {
	expect(() => annotation(".title", ["screen"], Schema.String)).toThrow(InvalidAnnotationNameError)
	const stops = annotation("probe.stops", ["screen"], Schema.Array(Schema.Number))
	for (const value of [Infinity, NaN]) expect(Result.isFailure(stops.encodeForResult("screen", [1, value]))).toBe(true)
})

it("adds to a copy of the element and checks the value and the element", () => {
	const base = new TesseraBuilder<never, never, "screen">("ts:screen")
	const first = base.annotate(title, "large")
	expect(base.elementProps).toEqual({})
	expect(first.elementProps.annotations).toEqual({ "probe.title": "large" })
	expect(first.annotate(title, "inline").elementProps.annotations).toEqual({ "probe.title": "inline" })
	expect(() => first.annotate(title, "huge" as never)).toThrow(InvalidAnnotationValueError)
	expect(() => title.encodeFor("button" as never, "inline")).toThrow(InvalidAnnotationTargetError)
})

it("goes to a native host and stays out of the page on the web", async () => {
	const hints = { "probe.title": "large" }
	await Effect.gen(function* () {
		const { host } = yield* NativeHost
		const node = host.createElement("ts:screen", {})
		host.setProp(node, ANNOTATIONS_PROP, hints)
		expect(node.sent.get(ANNOTATIONS_PROP)?.value).toEqual(hints)
		host.setProp(node, ANNOTATIONS_PROP, undefined)
		expect(node.sent.get(ANNOTATIONS_PROP)?.value ?? null).toBeNull()
	}).pipe(Effect.provide(nativeHostTestLayer({ applyToTree: false })), Effect.scoped, Effect.runPromise)
	await Effect.gen(function* () {
		const { host } = yield* WebHost
		const node = host.createElement("ts:box", {})
		host.setProp(node, ANNOTATIONS_PROP, hints)
		expect((node as Element).outerHTML).not.toMatch(/annotations|probe/)
	}).pipe(Effect.provide(WebHost.layer()), Effect.scoped, Effect.runPromise)
})
