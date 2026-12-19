import { sections, preferences } from "./shell"
import {
	box,
	destinations,
	fast,
	full,
	press,
	rel,
	styles,
	spring,
	style,
	time,
	when,
	type Slot,
} from "./styles"

const compact = "compact"
const narrow = "narrow"
const small = [narrow, "short"]
const tilt = spring(420, 30)
const glide = time(230, [0.32, 0.72, 0, 1])
const tabs = (id: string, title: string) =>
	styles("tabs", {
		tab: style(
			{ box: box(0, 0, full, full), text: title, inset: 44, radius: 11 },
			when("hover:" + id, { fill: "wash" }),
			when("page:" + id, { bold: true, fill: "#00000000" }),
			when(compact, { text: "" }),
		),
		tile: style(
			{ box: box(8, 6, 28, 28), image: id, motion: { turn: tilt, scale: tilt } },
			when(narrow, { box: box(0, 7, 27, 27), center: true }),
			...["hover:", "page:"].map((prefix) => when([prefix + id, "!reduce"], { turn: -4, scale: 1.06 })),
		),
	})
export function navigation(): Slot[] {
	const slots: Slot[] = [
		{
			id: "nav",
			rules: style(
				{ box: box(0, 0, 204, full), fill: "side" },
				when(compact, { box: box(0, 0, 68, full) }),
				when(narrow, { box: box(0, 0, full, full), fill: "#00000000" }),
			),
		},
		{
			id: "tabBar",
			parent: "nav",
			rules: style(
				{ box: box(0, 0, full, full) },
				when(narrow, { box: box(16, rel(1, -82), rel(1, -32), 72), fill: "side", radius: 23 }),
			),
		},
		{
			id: "brand",
			parent: "nav",
			rules: style(
				{ box: box(22, 30, 32, 32), image: "mark" },
				when(compact, { box: box(18, 30, 32, 32) }),
				when(narrow, { box: box(20, 15, 30, 30) }),
				when(small, { hidden: true }),
			),
		},
		{
			id: "name",
			parent: "nav",
			rules: style(
				{ box: box(63, 30, 120, 32), text: "Tessera", size: 20, bold: true },
				when(compact, { hidden: true }),
				when(narrow, { hidden: false, box: box(58, 14, 120, 32), size: 19 }),
				when(small, { hidden: true }),
			),
		},
	]
	let top = 96
	for (const i of sections.keys()) {
		const height = 40
		slots.push({
			id: "anchor:" + destinations[i],
			parent: "tabBar",
			rules: style(
				{ box: box(12, top, rel(1, -24), height) },
				when(narrow, { box: box(rel(i / 3, 6 - 4 * i), 6, rel(1 / 3, -4), 60) }),
			),
		})
		top += height + 2
	}
	slots.push({
		id: "indicator",
		rules: style(
			{ fill: "card", radius: 11, stroke: "line", motion: { bounds: glide } },
			when(narrow, { radius: 18 }),
			...destinations.slice(0, 3).map((id) => when("page:" + id, { follow: "anchor:" + id })),
		),
	})
	for (const [i, { label: title }] of sections.entries()) {
		const id = destinations[i]
		if (id === undefined) throw Error("Missing destination for " + title)
		const parts = tabs(id, title)
		slots.push(
			{
				id,
				parent: "anchor:" + id,
				action: id,
				label: title,
				selected: "page:" + id,
				rules: parts.tab,
			},
			{ id: "tile:" + id, parent: id, rules: parts.tile },
			{
				id: "tabLabel:" + id,
				parent: id,
				decorative: true,
				rules: style(
					{ box: box(0, 36, full, 19), align: "center", ink: "muted", text: title, size: 12 },
					when("!narrow", { hidden: true }),
					when("page:" + id, { ink: "brand", bold: true }),
				),
			},
		)
	}
	slots.push(
		{
			id: "commands",
			parent: "nav",
			action: "commands",
			label: "Commands",
			rules: style(
				{
					box: box(12, rel(1, -64), rel(1, -24), 40),
					inset: 42,
					text: "Commands",
					radius: 11,
					fill: "wash",
				},
				when(compact, { text: "" }),
				when("hover:commands", { fill: "card" }),
				when(narrow, {
					box: box(rel(1, -152), 8, 132, 44),
					fill: "tint",
					radius: 22,
					inset: 40,
					text: "Commands",
					ink: "brand",
					bold: true,
					size: 14,
				}),
				when(small, { box: box(rel(1, -62), 10, 44, 44), text: "" }),
			),
		},
		{
			id: "key",
			parent: "commands",
			rules: style(
				{ box: box(10, 8, 24, 24), image: "commands" },
				when(narrow, { box: box(12, 12, 20, 20) }),
			),
		},
		{
			id: "hint",
			parent: "commands",
			rules: style(
				{ box: box(rel(1, -39), 0, 38, 40), text: "⌘K", ink: "muted", size: 12 },
				when(compact, { hidden: true }),
			),
		},
	)
	return slots
}

export const themes = ["Iris", "Tide", "Ember"]
export function appearance(): Slot[] {
	const slots: Slot[] = [
		{
			id: "looks",
			parent: "content",
			rules: style({ box: box(0, 0, full, full) }, when("!page:appearance", { hidden: true })),
		},
		{
			id: "intro",
			parent: "looks",
			rules: style(
				{
					box: box(0, 42, full, 26),
					text: "Choose your workspace colors.",
					ink: "muted",
					size: 14,
				},
				when(narrow, { size: 16 }),
			),
		},
	]
	for (const [i, name] of themes.entries()) {
		const id = "theme:" + name
		slots.push(
			{
				id,
				parent: "looks",
				region: "themes",
				action: id,
				selected: id,
				label: name,
				rules: style(
					{
						box: box(rel(i / 3, i * 4), 88, rel(1 / 3, -8), 102),
						radius: 14,
						motion: { scale: fast },
					},
					when(narrow, { box: box(rel(i / 3, i * 4), 88, rel(1 / 3, -8), 89) }),
					when("short", { box: box(rel(i / 3, i * 4), 72, rel(1 / 3, -8), 72) }),
					when("embedded", { box: box(rel(i / 3, i * 4), 0, rel(1 / 3, -8), 89) }),
					when("!page:appearance", { hidden: true }),
					when("hover:" + id, { stroke: "muted" }),
					when(id, { stroke: "brand", fill: "brand" }),
					press(id, 0.97),
				),
			},
			{
				id: "art:" + name,
				parent: id,
				rules: style({ box: box(3, 3, rel(1, -6), rel(1, -6)), radius: 11, image: name }),
			},
			{
				id: "caption:" + name,
				decorative: true,
				parent: id,
				action: id,
				label: name,
				rules: style(
					{ box: box(0, rel(1, 5), full, 24), text: name, align: "center", ink: "muted" },
					when(narrow, { size: 14 }),
					when(id, { ink: "brand", bold: true }),
				),
			},
		)
	}
	slots.push(
		{
			id: "options",
			parent: "looks",
			rules: style(
				{ box: box(0, 246, full, 104), radius: 14, stroke: "line", fill: "card" },
				when(narrow, { box: box(0, 234, full, 116), radius: 17 }),
				when("short", { box: box(0, 185, full, 104) }),
			),
		},
		{
			id: "divider",
			parent: "options",
			rules: style({ box: box(16, rel(0.5), rel(1, -32), 1), fill: "line" }),
		},
	)
	for (const [i, { id, label: text }] of preferences.entries()) {
		const y = i / preferences.length
		slots.push(
			{
				id,
				parent: "options",
				action: id,
				selected: id,
				label: text,
				rules: style(
					{
						box: box(0, rel(y), full, rel(0.5)),
						text,
						size: 14,
						inset: 17,
						radius: 13,
					},
					when(narrow, { size: 16 }),
					when("hover:" + id, { fill: "wash" }),
					...(id === "reduce" ? [when("systemReduce", { disabled: true, opacity: 0.6 })] : []),
				),
			},
			{
				id: id + ":track",
				parent: id,
				rules: style(
					{ box: box(rel(1, -56), 14, 40, 24), radius: 12, fill: "track", motion: { fill: fast } },
					when(narrow, { box: box(rel(1, -65), rel(0.5, -15), 50, 30), radius: 15 }),
					when(id, { fill: "brand" }),
				),
			},
			{
				id: id + ":knob",
				parent: id + ":track",
				rules: style(
					{ box: box(3, 3, 18, 18), fill: "#ffffff", radius: 9, motion: { bounds: tilt } },
					when(id, { box: box(19, 3, 18, 18) }),
					when(narrow, { box: box(3, 3, 24, 24), radius: 12 }),
					when([narrow, id], { box: box(23, 3, 24, 24) }),
				),
			},
		)
	}
	return slots
}
