import { mkdirSync, writeFileSync } from "node:fs"
import { shell, bindings } from "./shell"
import { preferences } from "../ios/annotations"
import { art } from "./art"
import { appearance, navigation, themes } from "./settings"
import { palette } from "./palette"
import { messages } from "./composer"
import { box, full, link, rel, style, when, type Color, type Slot } from "./styles"

const shortcuts: Slot[] = [
	{
		id: "keys",
		parent: "content",
		rules: style(
			{ box: box(0, 76, full, 248), stroke: "line", radius: 14, fill: "card" },
			when("!page:keyboard", { hidden: true }),
		),
	},
	...bindings.flatMap(([text, key], i) => [
		{
			id: "key:" + i,
			parent: "keys",
			rules: style({ box: box(16, i * 48 + 4, rel(1, -92), 48), size: 14, text }),
		},
		{
			id: "cap:" + i,
			parent: "keys",
			rules: style({
				box: box(rel(1, -72), i * 48 + 14, 56, 28),
				radius: 7,
				fill: "wash",
				stroke: "line",
				text: key,
				align: "center",
				size: 12,
				bold: true,
			}),
		},
	]),
]
// First fitting layout wins. Hosts that can scroll also receive the preferred minimum height.
const layouts = [
	{ maxWidth: 520, minHeight: 550, shortBelow: 720, flags: ["compact", "narrow"] },
	{ maxWidth: 700, minHeight: 468, shortBelow: 560, flags: ["compact"] },
	{ minHeight: 468, shortBelow: 560, flags: [] },
]
const program = link(
	[
		{ id: "window", rules: style({ box: box(0, 0, full, full), fill: "panel" }) },
		...navigation(),
		{
			id: "main",
			rules: style(
				{ box: box(204, 0, rel(1, -204), full) },
				when("compact", { box: box(68, 0, rel(1, -68), full) }),
				when("narrow", { box: box(0, 0, full, rel(1, -82)) }),
			),
		},
		{
			id: "content",
			parent: "main",
			rules: style(
				{ box: box(0, 30, rel(1, -84, 610), rel(1, -30)), center: true },
				when("compact", { box: box(0, 22, rel(1, -36), rel(1, -22)) }),
				when("narrow", { box: box(0, 80, rel(1, -40), rel(1, -80)) }),
				when("short", { box: box(0, 12, rel(1, -36, 610), rel(1, -12)) }),
			),
		},
		{
			id: "heading",
			parent: "content",
			rules: style(
				{ box: box(0, 0, full, 40), size: 28, bold: true, text: "$title" },
				when("narrow", { size: 32 }),
				when(["narrow", "short"], { size: 27, box: box(0, 0, rel(1, -52), 40) }),
				when(["narrow", "page:keyboard"], { text: "Keyboard" }),
			),
		},
		...appearance(),
		...messages,
		...shortcuts,
		...palette(),
	],
	art,
)

type Palette = Record<Exclude<Color, `#${string}`>, string>
const palettes: Record<string, Palette> = {}
for (const [i, name] of themes.entries()) {
	const colors = (
		[
			["#6841df", "#5126c9", "#f0eef9", "#252337", "#997aff"],
			["#007b86", "#006371", "#e7f4f3", "#162e35", "#269fa5"],
			["#cb4931", "#b73922", "#fcf0ea", "#352324", "#ed7358"],
		] as const
	)[i]
	if (!colors) throw Error("Missing palette for " + name)
	const [brand, hot, side, night, bright] = colors
	palettes[name] = {
		brand,
		hot,
		side,
		tint: side,
		text: "#23232d",
		muted: "#6b6b7b",
		track: "#c5c6cf",
		panel: "#fafafc",
		line: "#e1e1ea",
		card: "#ffffff",
		wash: "#1d163510",
	}
	palettes[name + ":dark"] = {
		brand: bright,
		hot: brand,
		side: night,
		tint: night,
		text: "#f6f5fb",
		muted: "#b4b1c2",
		track: "#53515d",
		panel: "#18181e",
		line: "#393941",
		card: "#24242b",
		wash: "#ffffff12",
	}
}
mkdirSync("out", { recursive: true })
writeFileSync(
	"out/program.json",
	JSON.stringify({ ...program, layouts, palettes, shell: shell(preferences) }),
)
writeFileSync("out/assets.json", JSON.stringify(art))
