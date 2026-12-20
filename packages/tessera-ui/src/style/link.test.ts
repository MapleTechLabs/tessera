import { emitCss, generateCss } from "@mapletechlabs/tessera/css"
import { emitJson } from "@mapletechlabs/tessera/json"
import { hostPresence, link, response, spring, style, time } from "@mapletechlabs/tessera/sheets"
import { compileTheme, linkSheets, StyleProgram } from "@mapletechlabs/tessera/style/index"
import { emitSwift, generateSwift } from "@mapletechlabs/tessera/swift"
import { Effect, Exit } from "effect"
import { expect, it, vi } from "vitest"
import { hazelBuilder, hazelSystem } from "./hazel/index.ts"

it("links a whole product once for runtime, CSS, Swift and motion via StyleProgram", () => {
	const sheets = Effect.runSync(linkSheets(hazelSystem))
	expect(Effect.runSync(linkSheets(sheets))).toBe(sheets)
	const sheet = sheets.sheet(sheets.graph.rootRecipes.get("primitive:sheet")!)
	const top = sheet.bindings.find((b) => b.trigger === "exit" && b.use.when?.placement === "top")!
	expect(top.regular).toBe(sheets.tracks.get("dropOut"))
	expect(top.regular?.frames.map((f) => f.at)).toEqual([0, 1])
	const outputs = Effect.runSync(
		Effect.all({
			css: emitCss(),
			swift: emitSwift(),
			json: emitJson,
		}).pipe(Effect.provide(StyleProgram.layer(sheets))),
	)
	expect(outputs.css).toContain("animation: ts-dropAway")
	expect(outputs.swift).toContain('regular: dropOut, when: ["placement": "top"]')
	expect(outputs.json).toContain('"tessera.styles"')
	expect(Effect.runSync(compileTheme(sheets)).resolve({ target: "sheet", part: "panel" })).toHaveProperty(
		"background",
	)
})

it("keeps the bottom radius under square top corners and emits the margin reset on a tag", () => {
	const swift = Effect.runSync(linkSheets(hazelSystem).pipe(Effect.flatMap((s) => generateSwift(s))))
	const lines = swift.split("\n")
	const banner = lines.find(
		(line) => line.includes('options: ["style": "bar"]') && line.includes(".marginStart(12)"),
	)
	expect(banner).toContain(".radiusBottomStart(8)")
	expect(banner).toContain(".radiusTopStart(0)")
	const remove = lines.find(
		(line) => line.includes('options: ["variant": "tag"]') && line.includes('part: "remove"'),
	)
	expect(remove).toContain(".marginStart(0)")
})

it("emits independent top and bottom radius writes without an implicit reset of the opposite row", () => {
	const b = hazelBuilder
	const row = b.role(
		"row",
		{ radius: "lg" },
		{ hover: { radiusBottom: "sm" }, pressed: { radiusTop: "none" } },
	)
	const swift = Effect.runSync(generateSwift(b.defineSystem({ name: "corners", recipes: [row] })))
	expect(swift).toContain("writes: [.radiusBottomStart(4), .radiusBottomEnd(4)]")
	expect(swift).toContain("writes: [.radiusTopStart(0), .radiusTopEnd(0)]")
})

it("shares host records across equivalent lookups without aliasing roles, options or schemes", () => {
	const b = hazelBuilder
	const sheets = Effect.runSync(
		linkSheets(
			b.defineSystem({
				name: "bindings",
				recipes: [b.role("status", { opacity: 0.6 }, { hover: { opacity: 1 } })],
			}),
		),
	)
	const lower = vi.fn((value: unknown) => ({ value }))
	const bind = Effect.runSync(compileTheme(sheets, { colorMode: "symbolic" })).bind(lower)
	const a = { target: "button", role: "status", options: { a: "1", b: "2" } }
	const first = bind(a)
	expect(bind({ ...a, options: { b: "2", a: "1" } })).toBe(first)
	expect(bind({ ...a, options: { a: "1,b=2" } })).not.toBe(first)
	expect(bind({ target: a.target, options: a.options })).not.toBe(first)
	expect(bind({ ...a, colorScheme: "dark" })).not.toBe(first)
	expect(lower).toHaveBeenCalledTimes(4)
	expect(first.value).toMatchObject({ rest: { opacity: 0.6 }, hover: { set: { opacity: 1 } } })
})

it("rejects malformed motion programs at link time and accumulates multiple validation issues", () => {
	const tokens = {
		...hazelSystem.tokens,
		keyframes: {
			...hazelSystem.tokens.keyframes,
			fade: [
				{ at: 0.5, pose: {} },
				{ at: 0.25, pose: {} },
			],
		},
		motion: {
			...hazelSystem.tokens.motion,
			broken: { keyframes: "missingKf", duration: "missingDur", easing: "missingEase" },
		},
	}
	const exit = Effect.runSyncExit(linkSheets({ ...hazelSystem, tokens }))
	expect(Exit.isFailure(exit)).toBe(true)
	if (Exit.isFailure(exit)) {
		const message = String(exit.cause)
		expect(message).toContain("invalid keyframe offset")
		expect(message).toContain("missingKf")
		expect(message).toContain("missingEase")
	}
	for (const curve of [spring(-1, 42), time(-1), time(20, [2, 0, 1, 1])]) {
		expect(() => link([{ id: "tile", rules: style({ motion: { turn: curve } }) }])).toThrow()
	}
	expect(() =>
		hostPresence({ curve: time(100), pose: { opacity: NaN } }, { curve: response(210) }),
	).toThrow()
	expect(
		hostPresence({ curve: response(210), pose: { scale: 0.96 } }, { curve: time(110) }).exit.curve.ms,
	).toBe(110)
	expect(response(1000).k).toBeCloseTo(4 * Math.PI ** 2)
})
