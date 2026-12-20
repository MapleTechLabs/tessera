import { hazelStyles } from "../style/hazel/index.ts"
import { control } from "./control.ts"
import { masks } from "./masks.ts"

export const Text = control("text", (h, p) =>
	h.text
		.style(
			hazelStyles.text({
				role: p.role ?? "body",
				tone: p.tone ?? "default",
				...(p.strong ? { strong: true } : {}),
				...(p.truncate ? { truncate: true } : {}),
			}),
		)
		.children(p.dot ? "• " : "", p.children),
)
export const Heading = control("heading", (h, p) =>
	h.text
		.style(
			hazelStyles.text({
				role: p.level === "3" ? "title" : p.level === "2" ? "headline" : "display",
				strong: true,
			}),
		)
		.children(p.children),
)
export const Icon = control("icon", (h, p) =>
	p.dot
		? h.text("●")
		: h.image
				.template()
				.src(p.name && masks[p.name])
				.alt("")
				.width(18)
				.height(18),
)
export const Image = control("image", (h, p, on) => {
	const image = h.image.src(p.src).alt(p.alt).width(p.width).height(p.height)
	return on.press ? h.pressable.label(p.alt).on("press", on.press).children(image) : image
})
const sizes = {
	xxsmall: 16,
	xsmall: 20,
	small: 24,
	regular: 32,
	medium: 40,
	large: 48,
	xlarge: 64,
	inline: 16,
	row: 32,
}
export const Avatar = control("avatar", (h, p, on) => {
	const size = sizes[p.size ?? "regular"]
	const initials =
		p.initials ??
		p.name
			?.trim()
			.split(/\s+/)
			.slice(0, 2)
			.map((word) => word[0])
			.join("")
			.toUpperCase()
	const face = h.box
		.style(hazelStyles.avatar({ size: p.size ?? "regular", corners: p.corners ?? "auto" }))
		.label(p.name)
		.children(
			p.src
				? h.image.src(p.src).alt(p.name).width(size).height(size)
				: h.text(initials || "?"),
			!!p.presence && p.presence !== "none" && h.text.style(hazelStyles.text({ role: "micro" })).children(p.presence),
			!!p.mark && p.mark !== "none" && h.text.style(hazelStyles.text({ role: "micro" })).children(p.mark),
		)
	return on.press ? h.pressable.label(p.name).on("press", on.press).children(face) : face
})
export const AvatarStack = control("avatarStack", (h, p) =>
	h.box.axis("horizontal").children(p.children, !!p.overflow && h.text("+" + p.overflow)),
)
export const IconTile = control("iconTile", (h, p, on) => {
	const tile = h.box
		.label(p.label)
		.padding(6)
		.children(p.image ? h.image.src(p.image).alt(p.label).width(28).height(28) : Icon({ name: p.name }))
	return on.press ? h.pressable.label(p.label).on("press", on.press).children(tile) : tile
})
export const ChannelIcon = control("channelIcon", (h, p) =>
	h.box.axis("horizontal").children(
		p.customer
			? Avatar(p.customer)
			: p.emoji
				? h.text(p.emoji)
				: Icon({ name: p.private ? "lock" : "hashtag" }),
		p.partners?.map((logo) => Avatar(logo)),
		!!p.sync && p.sync !== "none" && h.text(p.sync),
	),
)
export const PeopleStrip = control("peopleStrip", (h, p, on) =>
	h.box
		.axis("horizontal")
		.scroll("horizontal")
		.gap(8)
		.children(
			p.people?.map((person) =>
				h.pressable
					.key(person.id)
					.label(person.name)
					.href(person.href)
					.on("press", () => on.press?.({ id: person.id }))
					.children(
						Avatar({
							name: person.name,
							initials: person.initials,
							src: person.src,
							presence: person.presence,
						}),
						h.text.strong(!!person.emphasized).children(person.label),
					),
			),
		),
)
export const Badge = control("badge", (h, p) =>
	h.box
		.style(
			hazelStyles.badge({
				tone: p.tone ?? "neutral",
				appearance: p.appearance ?? "solid",
				size: p.size ?? "regular",
				...(p.pill ? { pill: true } : {}),
			}),
		)
		.hint(p.title)
		.children(
			!!p.image && h.image.src(p.image).width(16).height(16),
			!!p.icon && Icon({ name: p.icon }),
			h.text.style(hazelStyles.text({ role: "caption", ...(p.truncate ? { truncate: true } : {}) })).children(p.label),
			!!p.detail && h.text.style(hazelStyles.text({ role: "caption", tone: "muted" })).children(p.detail),
		),
)
export const Progress = control("progress", (h, p) => {
	const value = Math.min(1, Math.max(0, p.value ?? 0))
	const pct = Math.round(value * 100)
	return h.box
		.style(hazelStyles.stack({ density: "snug" }))
		.label(p.label)
		.children(
			!!p.label &&
				h.box
					.style(hazelStyles.stack({ axis: "horizontal", justify: "between", density: "compact" }))
					.children(
						h.text.style(hazelStyles.text({ role: "label" })).children(p.label),
						!p.indeterminate &&
							h.text.style(hazelStyles.text({ role: "caption", tone: "muted", numeric: true })).children(`${pct}%`),
					),
			h.box
				.style(hazelStyles.progressTrack)
				.children(h.box.style(hazelStyles.progressFill(p.indeterminate ? 35 : pct))),
		)
})
export const EmptyState = control("emptyState", (h, p) =>
	h.box
		.style(hazelStyles.emptyState)
		.children(
			!!p.icon && Icon({ name: p.icon }),
			h.text.style(hazelStyles.text({ role: "title" })).children(p.title),
			!!p.description && h.text.style(hazelStyles.text({ role: "body", tone: "muted" })).children(p.description),
			p.action,
		),
)
export const CodeBlock = control("codeBlock", (h, p, on) =>
	h.box
		.style(hazelStyles.codeBlock)
		.children(
			(!!p.title || !!p.language || !!p.copyable) &&
				h.box
					.style(hazelStyles.stack({ axis: "horizontal", justify: "between", align: "center", density: "compact" }))
					.children(
						h.box
							.style(hazelStyles.stack({ axis: "horizontal", align: "center", density: "compact" }))
							.children(
								!!p.title && h.text.style(hazelStyles.text({ role: "label", strong: true })).children(p.title),
								!!p.language && h.text.style(hazelStyles.text({ role: "caption", tone: "muted" })).children(p.language),
							),
						!!p.copyable &&
							h.pressable
								.style(hazelStyles.button({ variant: "ghost", size: "xsmall" }))
								.on("press", () => on.copy?.({}))
								.children(h.text("Copy")),
					),
			h.box
				.scroll(p.wrap ? "none" : "horizontal")
				.children(h.text.style(hazelStyles.text({ role: "code" })).children(p.code)),
		),
)
export const RichText = control("richText", (h, p, on) => {
	let index = 0
	return h.box.gap(4).children(
		p.blocks?.map((block, at) => {
			if (block[0] === 1)
				return CodeBlock(
					{ code: block[1], language: block[2], copyable: !!on.copyCode },
					{ copy: () => on.copyCode?.({ block: at }) },
				)
			return h.box.axis("horizontal").children(
				block[0] === 2 ? h.text(block[2] + " ") : block[0] === 3 ? h.text("│ ") : false,
				block[1].map((run) => {
					const n = index++
					if (typeof run === "string") return h.text(run)
					if (run[0] === 1)
						return h.pressable
							.on("press", () => on.pressMention?.({ userId: run[2], run: n }))
							.children(h.text(run[1]))
					if (run[0] === 2)
						return h.pressable
							.href(run[2])
							.on("press", () => on.pressLink?.({ url: run[2] }))
							.children(h.text(run[1]))
					return h.text
						.strong(run[0] === 4)
						.mono(run[0] === 3)
						.italic(run[0] === 5)
						.strike(run[0] === 6)
						.children(run[1])
				}),
			)
		}),
	)
})
export const Banner = control("banner", (h, p, on) =>
	h.box
		.style(hazelStyles.banner({ tone: p.tone ?? "neutral" }))
		.children(
			!!p.icon && Icon({ name: p.icon }),
			h.box
				.style(hazelStyles.stack({ density: "tight" }))
				.grow()
				.children(
					!!p.title && h.text.style(hazelStyles.text({ role: "label", strong: true })).children(p.title),
					!!p.description && h.text.style(hazelStyles.text({ role: "body" })).children(p.description),
					p.children,
				),
			p.actions,
			!!p.dismissible &&
				h.pressable
					.style(hazelStyles.button({ variant: "quiet", size: "xsmall" }))
					.on("press", () => on.dismiss?.({}))
					.children(h.text("Dismiss")),
		),
)
export const StatTile = control("statTile", (h, p, on) => {
	const title = h.box
		.style(hazelStyles.stack({ density: "tight" }))
		.hint(p.definition)
		.children(
			h.text.style(hazelStyles.text({ role: "caption", tone: "muted" })).children(p.label),
			h.text.style(hazelStyles.text({ role: "stat", numeric: true })).children(p.loading ? "…" : p.value),
		)
	return h.box
		.style(hazelStyles.card)
		.children(
			on.press || p.href
				? h.pressable
						.href(p.href)
						.on("press", () => on.press?.({}))
						.children(title)
				: title,
			!!p.detail && h.text.style(hazelStyles.text({ role: "caption", tone: "muted" })).children(p.detail),
			!!p.delta &&
				h.text
					.style(hazelStyles.text({ role: "caption", tone: p.deltaTone === "success" ? "success" : p.deltaTone === "danger" ? "danger" : "muted" }))
					.children([p.delta, p.comparison].filter(Boolean).join(" ")),
			p.chart,
			p.action,
		)
})
export const Chart = control("chart", (h, p, on) => {
	const series = p.series ?? []
	const max = series.reduce(
		(m, s) => s.values.reduce<number>((n, v) => Math.max(n, Math.abs(v ?? 0)), m),
		1,
	)
	const length = series.reduce((n, s) => Math.max(n, s.values.length), 0)
	const height = p.size === "small" ? 44 : p.size === "large" ? 160 : 96
	return h.box
		.label(p.label)
		.gap(6)
		.children(
			!!p.label && h.text.strong().children(p.label),
			p.loading
				? h.text("Loading…")
				: h.box
						.axis("horizontal")
						.align("end")
						.scroll("horizontal")
						.gap(4)
						.children(
							Array.from({ length }, (_, index) => {
								const label = p.labels?.[index] ?? String(index + 1)
								const values = series.map((s) => s.values[index])
								const description = [
									p.headings?.[index] ?? label,
									...series.map((s, i) => s.label + " " + (values[i] ?? "—")),
								].join(", ")
								return h.pressable
									.label(description)
									.on("press", () => on.press?.({ index }))
									.on("hover", ({ active }) => on.hover?.({ index: active ? index : null }))
									.children(
										h.box
											.axis(p.kind === "stackedBar" ? "vertical" : "horizontal")
											.align("end")
											.children(
												values.map((v) =>
													v == null
														? null
														: h.box
																.width(12)
																.height(
																	Math.max(1, (height * Math.abs(v)) / max),
																)
																.fill()
																.children(),
												),
											),
										h.text.size(11).children(label),
									)
							}),
						),
			!!p.legend && h.text(series.map((s) => s.label).join(" · ")),
		)
})
export const Heatmap = control("heatmap", (h, p, on) =>
	h.box
		.label(p.label)
		.columns(7)
		.gap(2)
		.children(
			p.days?.map((day) =>
				h.pressable
					.key(day.date)
					.selected(day.date === p.selected)
					.label(day.label)
					.on("press", () => on.select?.({ date: day.date }))
					.children(h.text(["·", "░", "▒", "▓", "█"][day.level])),
			),
		),
)
