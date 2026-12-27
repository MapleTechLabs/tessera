/**
 * Lays out random boxes in a browser with Tessera's own CSS, and keeps where each one ended up. The Swift
 * tests lay out the same boxes and compare: `Tests/TesseraTests/LayoutTests.swift`.
 *
 *     bun scripts/layout-cases.ts <path of Chrome or chrome-headless-shell>
 */
import { execFileSync } from "node:child_process"
import { mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { style, type StyleDef } from "../src/style/style.ts"
import { BASE_RESET_CSS, compareAtoms, compileStyleAtoms, type CompiledAtom } from "../src/style/webCompiler.ts"

const browser = process.argv[2]
if (!browser) throw new Error("Name the browser to run")
const output = new URL("../Tests/TesseraTests/Fixtures/layouts.json", import.meta.url)

let state = 7
const random = () => (state = (state * 48271) % 2147483647) / 2147483647
const pick = <T>(values: readonly T[]): T => values[Math.floor(random() * values.length)]!
const chance = (share: number) => random() < share

interface Box {
	readonly id: number
	readonly def: StyleDef
	readonly children: readonly Box[]
}

let next = 1
/** `isDefinite`: whether the parent has a height of its own, without which the web ignores percentages. */
const box = (depth: number, isDefinite: boolean): Box => {
	const id = next++
	const count = depth === 0 ? 0 : 1 + Math.floor(random() * 4)
	const def: Record<string, unknown> = {}
	if (count === 0) {
		// Something to fill a box with, which has a size of its own.
		def.width = pick([10, 24, 40, 70, 120, 180])
		def.height = pick([10, 20, 35])
	} else {
		if (chance(0.25)) def.width = pick([60, 140, "50%", "full", 220])
		if (chance(0.2)) def.height = pick(isDefinite ? [40, 90, "50%", "full"] : [40, 90])
	}
	if (chance(0.15)) def.minWidth = pick([20, 60, "40%"])
	if (chance(0.15)) def.maxWidth = pick([50, 100, "80%"])
	if (chance(0.1)) def.minHeight = pick([10, 50])
	if (chance(0.1)) def.maxHeight = pick([15, 60])
	if (chance(0.25)) def.grow = pick([1, 1, 2])
	if (chance(0.2)) def.shrink = pick([0, 0, 2])
	if (chance(0.2)) def.alignSelf = pick(["start", "center", "end", "stretch"])
	if (chance(0.2)) def[pick(["marginTop", "marginStart", "marginEnd", "marginBottom"])] = pick([4, 9, -3])
	if (chance(0.12)) {
		// SwiftUI has no use for aligning what is pinned, so Tessera's host leaves it out.
		delete def.alignSelf
		def.pin = pick([
			"fill",
			{ top: 3, start: 5 },
			{ bottom: 2, end: 4 },
			{ start: 0, end: 0, bottom: 0 },
			{ anchor: "center" },
			{ anchor: "topEnd", offsetX: 3, offsetY: -2 },
			{ anchor: "bottom", offsetY: 4 },
		])
	}
	if (count > 0) {
		def.layout = pick(["row", "row", "column", "column", "grid"])
		if (def.layout === "grid") def.columns = pick([1, 2, 3, { minWidth: 50 }, { minWidth: 40, mode: "fit" }])
		if (def.layout === "row" && chance(0.35)) def.wrap = true
		if (chance(0.5)) def.align = pick(["start", "center", "end", "stretch"])
		if (chance(0.5)) def.justify = pick(["start", "center", "end", "between", "around", "evenly"])
		if (def.layout === "grid") delete def.justify
		if (chance(0.5)) def.gap = pick([4, 10])
		if (chance(0.35)) def.padding = pick([3, 12])
		if (chance(0.15)) Object.assign(def, { borderWidth: 2, borderColor: null })
		if (chance(0.15)) def.overflow = "clip"
	}
	const children: Box[] = []
	for (let index = 0; index < count; index++) {
		children.push(box(chance(0.5) ? 0 : depth - 1, def.height !== undefined))
	}
	return { id, def: def as StyleDef, children }
}

const cases = Array.from({ length: 250 }, (_, index) => {
	next = 1
	const width = pick([300, 200, 90])
	const height = chance(0.4) ? 160 : null
	const root = box(1 + (index % 3), height !== null)
	return { width, height, root: { ...root, def: { ...root.def, pin: undefined } as StyleDef } }
})

const atoms = new Map<string, CompiledAtom>()
const html = (one: Box): string => {
	const compiled = compileStyleAtoms(style(one.def))
	for (const atom of compiled) atoms.set(atom.className, atom)
	// What is pinned stands in its parent here, as it does in SwiftUI.
	return `<div data-ts="box" data-id="${one.id}" style="position:${one.def.pin ? "" : "relative"}" class="${compiled.map((atom) => atom.className).join(" ")}">${one.children.map(html).join("")}</div>`
}
const body = cases
	.map(({ width, height, root }) => `<section style="position:relative;display:flex;flex-direction:column;width:${width}px;${height ? `height:${height}px` : ""}">${html(root)}</section>`)
	.join("")
const css = [...atoms.values()].sort((a, b) => a.bucket - b.bucket || compareAtoms(a, b)).map((atom) => atom.css)
const page = `<!doctype html><meta charset="utf-8"><style>${BASE_RESET_CSS}\n${css.join("\n")}</style><body>${body}<script>
const round = (n) => Math.round(n * 100) / 100
const found = [...document.querySelectorAll("section")].map((section) => {
	const from = section.getBoundingClientRect()
	return Object.fromEntries([...section.querySelectorAll("[data-id]")].map((node) => {
		const at = node.getBoundingClientRect()
		return [node.dataset.id, [at.x - from.x, at.y - from.y, at.width, at.height].map(round)]
	}))
})
document.body.textContent = "FOUND" + JSON.stringify(found) + "END"
</script>`

const folder = mkdtempSync(join(tmpdir(), "tessera-layouts-"))
try {
	const file = join(folder, "page.html")
	writeFileSync(file, page)
	const dom = execFileSync(browser, ["--headless", "--disable-gpu", "--dump-dom", `file://${file}`], {
		encoding: "utf8",
		maxBuffer: 1 << 28,
		stdio: ["ignore", "pipe", "ignore"],
	})
	const frames = JSON.parse(dom.slice(dom.indexOf("<body>FOUND") + 11, dom.lastIndexOf("END"))) as Record<string, number[]>[]
	const node = (one: Box, found: Record<string, number[]>): unknown => ({
		style: style(one.def).entries[0]?.declarations ?? {},
		frame: found[one.id],
		children: one.children.map((child) => node(child, found)),
	})
	const lines = cases.map(({ width, height, root }, index) => JSON.stringify({ width, height, root: node(root, frames[index]!) }))
	writeFileSync(output, `[\n${lines.join(",\n")}\n]\n`)
	console.log(`Wrote ${lines.length} layouts to ${output.pathname}`)
} finally {
	rmSync(folder, { recursive: true, force: true })
}
