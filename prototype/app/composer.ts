import { box, fast, full, press, rel, styles, style, when, type Slot } from "./styles"

const composer = styles("composer", {
	card: style(
		{ box: box(0, 407, full, 116), radius: 16, fill: "card", stroke: "line" },
		when(["narrow", "!short"], { box: box(0, 420, full, 128) }),
		when("short", { box: box(0, 328, full, 116) }),
		when("focus:draft", { stroke: "brand" }),
		when("page:messages", { box: box(0, rel(1, -140), full, 116) }),
		when("embedded", { box: box(0, 0, full, 128) }),
		when("page:keyboard", { hidden: true }),
	),
	input: style(
		{ box: box(16, 8, rel(1, -32), 42), text: "$draft", size: 15 },
		when("narrow", { size: 17, box: box(16, 7, rel(1, -32), 46) }),
		when("busy", { disabled: true }),
	),
	send: style(
		{
			box: box(rel(1, -97), 65, 83, 36),
			radius: 10,
			text: "Send",
			bold: true,
			align: "center",
			fill: "brand",
			ink: "#ffffff",
			motion: { fill: fast, scale: fast },
		},
		when("narrow", { box: box(rel(1, -101), rel(1, -56), 88, 44), radius: 14, size: 16 }),
		when("hover:send", { fill: "hot" }),
		press("send", 0.96),
		when("empty", { disabled: true, opacity: 0.44 }),
		when("busy", { disabled: true, text: "" }),
	),
})
export const messages: Slot[] = [
	{
		id: "chat",
		parent: "content",
		rules: style({ box: box(0, 0, full, full) }, when("page:keyboard", { hidden: true })),
	},
	{
		id: "preview",
		parent: "chat",
		rules: style(
			{ box: box(0, 366, full, 32), text: "Message preview", bold: true, size: 15 },
			when("narrow", { box: box(0, 377, full, 32), size: 17 }),
			when("short", { box: box(0, 292, full, 32) }),
			when("page:messages", {
				box: box(0, 44, full, 26),
				text: "Local preview",
				ink: "muted",
				bold: false,
				size: 14,
			}),
		),
	},
	{
		id: "received",
		region: "thread",
		parent: "chat",
		rules: style(
			{
				box: box(0, 106, rel(1, -16, 310), 50),
				radius: 16,
				fill: "side",
				inset: 16,
				text: "How does the new theme look?",
				size: 14,
			},
			when("embedded", { box: box(0, 0, rel(1, -16, 310), 50) }),
			when("!page:messages", { hidden: true }),
		),
	},
	{
		id: "sent",
		region: "thread",
		parent: "chat",
		rules: style(
			{
				box: box(32, 174, rel(1, -32), 50),
				radius: 16,
				fill: "brand",
				ink: "#ffffff",
				text: "$last",
				size: 14,
				inset: 16,
			},
			when("embedded", { box: box(32, 68, rel(1, -32), 50) }),
			when("!sent", { hidden: true }),
			when("!page:messages", { hidden: true }),
		),
	},
	{ id: "card", parent: "chat", region: "composer", rules: composer.card },
	{ id: "draft", parent: "card", input: "draft", label: "Write a message", rules: composer.input },
	{
		id: "status",
		parent: "card",
		rules: style(
			{ box: box(17, 65, rel(1, -120), 36), size: 12, ink: "muted", text: "Only visible to you" },
			when("narrow", { box: box(16, rel(1, -52), rel(1, -122), 36), size: 13 }),
			when("sent", { text: "Sent locally", ink: "brand" }),
			when("busy", { text: "Sending…" }),
		),
	},
	{ id: "send", parent: "card", action: "send", label: "Send", rules: composer.send },
	{
		id: "spinner",
		parent: "send",
		rules: style(
			{
				box: box(rel(0.5, -9), rel(0.5, -9), 18, 18),
				image: "spinner",
				animation: {
					property: "turn",
					ms: 850,
					repeat: "loop",
					stops: [
						[0, 0],
						[1, 360],
					],
				},
			},
			when("!busy", { hidden: true }),
		),
	},
]
