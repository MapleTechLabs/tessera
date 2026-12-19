import { box, commandNames, full, rel, style, time, when, type Slot } from "./styles"

export function palette(): Slot[] {
	const slots: Slot[] = [
		{
			id: "overlay",
			decorative: true,
			presence: { enter: time(180), exit: time(120, [0.4, 0, 1, 1]) },
			rules: style({ box: box(0, 0, full, full), fill: "#11112354" }),
			action: "close",
			label: "Close commands",
		},
		{
			id: "sheet",
			parent: "overlay",
			action: "surface",
			decorative: true,
			label: "Command palette",
			rules: style(
				{
					box: box(0, rel(0.18), rel(1, -48, 640), 310),
					fromY: -14,
					center: true,
					radius: 19,
					stroke: "line",
					fill: "card",
				},
				...commandNames.map((_, n) =>
					when("count:" + n, {
						box: box(0, rel(0.18), rel(1, -48, 640), 80 + Math.max(1, n) * 46),
					}),
				),
				...Array.from({ length: commandNames.length + 1 }, (_, n) =>
					when(["narrow", "count:" + n], {
						box: box(0, 14, rel(1, -24), 80 + Math.max(1, n) * 46),
					}),
				),
			),
		},
		{
			id: "query",
			parent: "sheet",
			input: "query",
			label: "Search commands",
			rules: style(
				{
					box: box(22, 7, rel(1, -90), 48),
					text: "$query",
					size: 18,
				},
				when("narrow", { box: box(16, 7, rel(1, -98), 48), size: 17 }),
			),
		},
		{
			id: "escape",
			label: "Close commands",
			parent: "sheet",
			action: "close",
			rules: style(
				{
					box: box(rel(1, -56), 17, 38, 26),
					align: "center",
					radius: 7,
					fill: "wash",
					stroke: "line",
					text: "esc",
					ink: "muted",
				},
				when("narrow", {
					box: box(rel(1, -80), 8, 72, 44),
					text: "Cancel",
					fill: "#00000000",
					stroke: "#00000000",
					ink: "brand",
					size: 16,
				}),
			),
		},
		{ id: "rule", parent: "sheet", rules: style({ box: box(1, 60, rel(1, -2), 1), fill: "line" }) },
		{
			id: "none",
			parent: "sheet",
			rules: style(
				{ box: box(22, 68, rel(1, -44), 44), text: "No matching commands", ink: "muted" },
				when("!count:0", { hidden: true }),
			),
		},
	]
	for (const i of commandNames.keys()) {
		const id = "row:" + i
		slots.push(
			{
				id,
				parent: "sheet",
				action: id,
				rules: style(
					{
						box: box(10, 70 + 46 * i, rel(1, -20), 44),
						radius: 10,
						inset: 14,
						size: 15,
						text: "$" + id,
					},
					when("current:" + i, { fill: "tint", ink: "brand", bold: true }),
					when("!" + id, { hidden: true }),
				),
			},
			{
				id: "run:" + i,
				parent: id,
				action: id,
				label: "Run command",
				rules: style(
					{
						box: box(rel(1, -64), 8, 56, 28),
						radius: 7,
						fill: "card",
						ink: "brand",
						text: "Run",
						align: "center",
					},
					when("!current:" + i, { hidden: true }),
					when("narrow", { hidden: true }),
				),
			},
		)
	}
	return slots
}
