import { readFileSync } from "node:fs"
import { expect, it } from "vitest"
import * as Revisions from "../src/native/revisions.ts"

const fixtures: Array<{ initial: string; typed: string; replacements: string[]; expected: string[] }> =
	JSON.parse(readFileSync(new URL("../Tests/TesseraTests/Fixtures/edits.json", import.meta.url), "utf8"))

it.each(fixtures)("rebases repeated replacements over '$typed' like Swift", ({ initial, typed, replacements, expected }) => {
	const start = Revisions.receive(Revisions.initial, { text: initial, rev: 0, edit: 0 })
	let field = Revisions.edit(start.field, typed).field
	for (const [i, text] of replacements.entries()) {
		const step = Revisions.receive(field, { text, rev: 0, edit: i + 1 })
		expect(step.change).toEqual({ value: expected[i], rev: i + 2, edit: i + 1 })
		field = step.field
		expect(Revisions.receive(field, { text, rev: 0, edit: i + 1 }).field).toBe(field)
	}
})
