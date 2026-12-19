import { control } from "./control.ts"
import { Avatar, Badge, Image, Progress, RichText } from "./content.ts"

export const CallTile = control("callTile", (h, p, on) => {
	const tile = h.box
		.gap(4)
		.children(
			p.media,
			p.children,
			p.marks,
			h.text.strong(!!p.speaking).children(p.label),
			!!p.detail && h.text(p.detail),
		)
	return h.box.children(on.press ? h.pressable.on("press", on.press).children(tile) : tile, p.actions)
})
export const ReactionBar = control("reactionBar", (h, p, on) =>
	h.box
		.axis("horizontal")
		.gap(4)
		.children(
			p.reactions?.map((r) =>
				h.pressable
					.key(r.emoji)
					.selected(r.mine)
					.on("press", () => on.pressReaction?.({ emoji: r.emoji }))
					.children(h.text(r.emoji + " " + r.count)),
			),
			p.addable &&
				h.pressable
					.label("Add reaction")
					.on("press", () => on.add?.({}))
					.children(h.text("+")),
		),
)
export const AttachmentGrid = control("attachmentGrid", (h, p, on) =>
	h.box
		.columns(p.layout === "list" ? 1 : 2)
		.gap(8)
		.children(
			p.attachments?.map((a) =>
				h.box
					.key(a.id)
					.children(
						h.pressable
							.on("press", () =>
								a.failed ? on.retry?.({ id: a.id }) : on.press?.({ id: a.id }),
							)
							.children(
								a.kind === "image" &&
									!!a.url &&
									Image({ src: a.url, alt: a.name, width: a.width, height: a.height }),
								h.text(
									[a.name, a.size, a.duration, a.meta, a.failed ? "Retry" : ""]
										.filter(Boolean)
										.join(" · "),
								),
							),
						a.progress !== undefined && Progress({ value: a.progress }),
						p.removable &&
							h.pressable
								.on("press", () => on.remove?.({ id: a.id }))
								.children(h.text("Remove")),
						on.download &&
							h.pressable
								.on("press", () => on.download?.({ id: a.id }))
								.children(h.text("Download")),
					),
			),
			!!p.more && h.pressable.on("press", () => on.pressMore?.({})).children(h.text("+" + p.more)),
		),
)
export const Embed = control("embed", (h, p, on) =>
	h.pressable
		.href(p.embed?.url)
		.on("press", () => on.press?.({}))
		.children(
			!!p.embed?.image && h.image.src(p.embed.image).alt(p.embed.title),
			h.text.strong().children(p.embed?.title ?? p.embed?.url),
			!!p.embed?.description && h.text(p.embed.description),
		),
)
export const TypingIndicator = control("typingIndicator", (h, p) => {
	const names = p.names ?? []
	return h.text(
		names.length ? names.join(", ") + (names.length === 1 ? " is" : " are") + " typing…" : "Typing…",
	)
})
export const Message = control("message", (h, p, on) => {
	const r = p.row
	if (!r) return h.box.hidden()
	return h.box.gap(4).children(
		!!r.reply &&
			h.pressable
				.on("press", () => on.pressReply?.({}))
				.children(h.text(r.reply.author + ": " + r.reply.text)),
		!p.grouped &&
			h.box
				.axis("horizontal")
				.gap(6)
				.children(
					!!r.author &&
						h.pressable
							.on("press", () => on.pressAuthor?.({}))
							.children(
								Avatar({ name: r.author, initials: r.initials, src: r.avatar }),
								h.text.strong().children(r.author),
							),
					r.badges?.map((b) => Badge(b)),
					h.text(
						[
							r.status,
							r.time,
							r.edited ? "Edited" : "",
							p.pinned ? "Pinned" : "",
							p.pending ? "Sending…" : "",
						]
							.filter(Boolean)
							.join(" · "),
					),
				),
		RichText(
			{ blocks: r.body },
			{ pressLink: on.pressLink, pressMention: on.pressMention, copyCode: on.copyCode },
		),
		!!r.files?.length && AttachmentGrid({ attachments: r.files }, { press: on.pressAttachment }),
		r.embeds?.map((embed) => Embed({ embed }, { press: () => on.pressLink?.({ url: embed.url }) })),
		!!r.call &&
			h.pressable
				.disabled(!r.call.button)
				.on("press", () => on.pressCall?.({}))
				.children(h.text(r.call.live ? "Join call" : "Call ended")),
		!!r.thread &&
			h.pressable
				.on("press", () => on.pressThread?.({}))
				.children(h.text(r.thread.count + " replies · " + r.thread.preview)),
		ReactionBar(
			{ reactions: r.reactions, addable: !!on.addReaction },
			{ pressReaction: on.pressReaction, add: on.addReaction },
		),
		h.box.axis("horizontal").children(
			r.quick?.map((emoji) =>
				h.pressable.on("press", () => on.pressReaction?.({ emoji })).children(h.text(emoji)),
			),
			r.actions?.map((action) =>
				h.pressable.on("press", () => on.action?.({ action })).children(h.text(action)),
			),
			(on.press || on.longPress) &&
				h.pressable
					.on("press", () => on.press?.({}))
					.on("longPress", () => on.longPress?.({}))
					.children(h.text("Open message")),
			p.failed && h.pressable.on("press", () => on.retry?.({})).children(h.text("Retry")),
		),
	)
})
