import { hazelStyles } from "../style/hazel/index.ts"
import { control, type Listeners, type Props } from "./control.ts"
import { Icon } from "./content.ts"
import * as Field from "../vocabulary/TextField.ts"
import type { Builders } from "@mapletechlabs/tessera"

export const Link = control("link", (h, p, on) => {
	const link = h.pressable.style(hazelStyles.link({ tone: p.tone ?? "accent" })).href(p.href)
	return (on.press ? link.on("press", on.press) : link).children(
		!!p.icon && Icon({ name: p.icon }),
		h.text(p.label ?? p.href),
	)
})

/** Text edits and submissions carry the same model revision as the fluent field API. */
function field<M>(
	h: Builders<M>,
	p: Props<"textField", M>,
	on: Listeners<"textField", M>,
	multiline = false,
) {
	const state = p.value ?? Field.empty
	const input = h.input
		.style(hazelStyles.input)
		.label(p.label)
		.placeholder(p.placeholder)
		.state(state)
		.autofocus(!!p.autofocus)
		.required(!!p.required)
		.mono(!!p.monospace)
		.submitLabel(p.submitLabel)
		.disabled(!!p.disabled)
		.kind(p.secret ? "password" : multiline ? "multiline" : (p.inputKind ?? "text"))
		.maxLength(p.maxLength)
		.readOnly(!!p.readOnly)
		.on("focus", () => on.focus?.({}))
		.on("blur", () => on.blur?.({}))
		.on("key", ({ chord }) => (chord === "Escape" ? on.escape?.({}) : undefined))
		.on("edit", (event) => on.change?.(event))
		.on("commit", (event) => on.submit?.(event))
	return h.box
		.style(hazelStyles.stack({ density: "snug" }))
		.children(
			!!p.label && h.text.style(hazelStyles.text({ role: "label", strong: true })).children(p.label),
			!!p.description && h.text.style(hazelStyles.text({ role: "caption", tone: "muted" })).children(p.description),
			h.box
				.style(hazelStyles.stack({ axis: "horizontal", align: "center", density: "compact" }))
				.children(
					!!p.prefix && h.text.style(hazelStyles.text({ role: "caption", tone: "muted" })).children(p.prefix),
					input,
					!!p.suffix && h.text.style(hazelStyles.text({ role: "caption", tone: "muted" })).children(p.suffix),
					p.copyable &&
						on.copy &&
						h.pressable
							.style(hazelStyles.button({ variant: "outline", size: "small" }))
							.on("press", on.copy)
							.children(h.text("Copy")),
				),
			!!p.error && h.text.style(hazelStyles.text({ role: "caption", tone: "danger" })).children(p.error),
		)
}
export const TextField = Object.assign(
	control("textField", (h, p, on) => field(h, p, on)),
	Field,
)
export namespace TextField {
	export type State = Field.State
	export type ChangePayload = Field.ChangePayload
}
export const TextArea = control("textArea", (h, p, on) => field(h, p, on, true))
export const Toggle = control("toggle", (h, p, on) =>
	h.pressable
		.style(hazelStyles.toggleRow)
		.label(p.label)
		.disabled(!!p.disabled)
		.selected(!!p.checked)
		.on("press", () => on.change?.({ checked: !p.checked || !!p.indeterminate }))
		.children(
			h.box
				.style(hazelStyles.stack({ density: "none" }))
				.children(
					!!p.label && h.text.style(hazelStyles.text({ role: "label" })).children(p.label),
					!!p.description && h.text.style(hazelStyles.text({ role: "caption", tone: "muted" })).children(p.description),
				),
			h.box
				.style(hazelStyles.toggleTrack({ checked: !!p.checked }))
				.children(h.box.style(hazelStyles.toggleThumb)),
		),
)
export const Select = control("select", (h, p, on) =>
	h.box.style(hazelStyles.stack({ density: "snug" })).children(
		!!p.label && h.text.style(hazelStyles.text({ role: "label", strong: true })).children(p.label),
		p.searchable &&
			h.input
				.style(hazelStyles.input)
				.label(p.label)
				.placeholder(p.placeholder)
				.disabled(!!p.disabled)
				.on("change", ({ value }) => on.query?.({ text: value })),
		h.box
			.disclosure(p.options?.find((item) => item.value === p.value)?.label ?? p.placeholder ?? "Select")
			.children(
				h.box
					.style(hazelStyles.menuPanel)
					.children(
						p.options?.map((item) =>
							h.pressable
								.key(item.value)
								.style(hazelStyles.listItem())
								.selected(item.value === p.value)
								.disabled(!!p.disabled || !!item.disabled)
								.on("press", () => on.change?.({ value: item.value }))
								.children(
									h.text.style(hazelStyles.text({ role: "body" })).children(item.label),
									!!item.description &&
										h.text.style(hazelStyles.text({ role: "caption", tone: "muted" })).children(item.description),
								),
						),
						p.footer,
					),
			),
	),
)
export const SearchField = control("searchField", (h, p, on) => {
	const state = p.value ?? Field.empty
	return h.box
		.style(hazelStyles.stack({ axis: "horizontal", align: "center", density: "compact" }))
		.children(
			p.leading,
			!!p.token &&
				h.pressable
					.style(hazelStyles.button({ variant: "tag", size: "xsmall" }))
					.label("Clear " + p.token)
					.on("press", () => on.clearToken?.({}))
					.children(h.text(p.token + " ×")),
			h.input
				.style(hazelStyles.input)
				.submitLabel(p.submitLabel ?? "search")
				.label(p.label ?? p.placeholder)
				.placeholder(p.placeholder)
				.state(state)
				.on("edit", (event) => on.change?.(event))
				.on("commit", (event) => on.submit?.(event))
				.on("key", ({ chord }) => {
					if (p.keys?.includes(chord)) return on.key?.({ chord })
					if (p.completion && (chord === "Tab" || chord === "ArrowRight")) return on.accept?.({})
					if (p.token && !state.text && chord === "Backspace") return on.clearToken?.({})
				}),
			!!p.completion &&
				h.pressable
					.style(hazelStyles.button({ variant: "ghost", size: "xsmall" }))
					.on("press", () => on.accept?.({}))
					.children(h.text(p.completion)),
			p.trailing,
		)
})
function trigger(before: string) {
	const match = /(?:^|\s)([@#/:])([^\s]*)$/.exec(before)
	const kind = match?.[1]
	if (kind === "@" || kind === "#" || kind === "/" || kind === ":")
		return { kind, query: match![2]! } as const
}
export const Composer = control("composer", (h, p, on) => {
	const state = p.value ?? Field.empty
	const submit = () => on.submit?.({ value: state.text, rev: state.rev, edit: state.edit })
	let active = trigger(state.text)
	const keys = { ArrowUp: "up", ArrowDown: "down", Tab: "tab", Enter: "enter", Escape: "escape" } as const
	return h.box.style(hazelStyles.stack({ density: "snug" })).children(
		p.above,
		!!p.context &&
			h.pressable
				.style(hazelStyles.button({ variant: "tag", size: "xsmall" }))
				.on("press", () => on.cancelContext?.({}))
				.children(h.text(p.context.text + " ×")),
		p.suggestions?.map((item) =>
			h.pressable
				.key(item.id)
				.style(hazelStyles.listItem())
				.selected(p.activeSuggestion === item.id)
				.on("press", () => on.pressSuggestion?.({ id: item.id }))
				.on("hover", ({ active }) => (active ? on.hoverSuggestion?.({ id: item.id }) : undefined))
				.children(
					h.text.style(hazelStyles.text({ role: "body" })).children(item.label),
					!!item.description && h.text.style(hazelStyles.text({ role: "caption", tone: "muted" })).children(item.description),
				),
		),
		p.suggestions?.length === 0 &&
			!!p.emptyText &&
			h.text.style(hazelStyles.text({ role: "caption", tone: "muted" })).children(p.emptyText),
		h.input
			.style(hazelStyles.input)
			.kind("multiline")
			.disabled(!!p.disabled)
			.placeholder(p.placeholder)
			.state(state)
			.on("focus", () => on.focus?.({}))
			.on("blur", () => on.blur?.({}))
			.on("files", (e) => on.files?.(e))
			.on("cursor", ({ before }) => {
				const last = active
				active = trigger(before)
				if (active) return on.trigger?.(active)
				if (last) return on.trigger?.({ kind: last.kind, query: null })
			})
			.on("edit", (event) => on.change?.(event))
			.on("key", ({ chord }) => {
				if (p.suggestions && Object.hasOwn(keys, chord))
					return on.key?.({ key: keys[chord as keyof typeof keys] })
				if (chord === "ArrowUp" && !state.text) return on.editLast?.({})
				if (chord === "Escape") return on.escape?.({})
				if (chord === "shift+Tab") return on.leave?.({})
				if (chord === "Enter" && p.canSend) return submit()
			}),
		p.actions,
		h.pressable
			.style(hazelStyles.button({ variant: "primary", size: "small" }))
			.disabled(!!p.disabled || !p.canSend)
			.on("press", submit)
			.children(h.text("Send")),
	)
})
export const ChoiceGroup = control("choiceGroup", (h, p, on) => {
	const selected = p.selected ?? []
	return h.box.style(hazelStyles.stack({ density: "snug" })).children(
		!p.labelHidden && !!p.label && h.text.style(hazelStyles.text({ role: "label", strong: true })).children(p.label),
		!!p.description && h.text.style(hazelStyles.text({ role: "caption", tone: "muted" })).children(p.description),
		h.box.columns(Number(p.columns) || 1).children(
			p.options?.map((item) => {
				const active = selected.includes(item.value)
				return h.pressable
					.key(item.value)
					.group("option")
					.style(hazelStyles.choiceOption)
					.selected(active)
					.disabled(!!p.disabled || !!item.disabled)
					.on("press", () =>
						on.change?.({
							selected: !p.multiple
								? [item.value]
								: active
									? selected.filter((v) => v !== item.value)
									: [...selected, item.value],
						}),
					)
					.children(
						h.box.style(hazelStyles.choiceMark),
						!!item.image && h.image.src(item.image).alt(item.label),
						!!item.icon && Icon({ name: item.icon }),
						h.box
							.style(hazelStyles.stack({ density: "none" }))
							.children(
								h.text.style(hazelStyles.text({ role: "body" })).children(item.label),
								!!item.description &&
									h.text.style(hazelStyles.text({ role: "caption", tone: "muted" })).children(item.description),
							),
					)
			}),
		),
		!!p.error && h.text.style(hazelStyles.text({ role: "caption", tone: "danger" })).children(p.error),
	)
})
export const Slider = control("slider", (h, p, on) =>
	h.box.style(hazelStyles.stack({ density: "snug" })).children(
		!!p.label && h.text.style(hazelStyles.text({ role: "label" })).children(p.label),
		h.input
			.kind("range")
			.label(p.label)
			.disabled(!!p.disabled)
			.min(String(p.min ?? 0))
			.max(String(p.max ?? 100))
			.step(p.step ?? 1)
			.value(String(p.value ?? p.min ?? 0))
			.on("change", ({ value }) => on.change?.({ value: Number(value) })),
		h.text.style(hazelStyles.text({ role: "caption", tone: "muted", numeric: true })).children(p.valueText ?? String(p.value ?? 0)),
	),
)
export const DatePicker = control("datePicker", (h, p, on) =>
	h.box.style(hazelStyles.stack({ density: "snug" })).children(
		!!p.label && h.text.style(hazelStyles.text({ role: "label", strong: true })).children(p.label),
		!!p.description && h.text.style(hazelStyles.text({ role: "caption", tone: "muted" })).children(p.description),
		h.input
			.style(hazelStyles.input)
			.kind(p.granularity ?? "date")
			.label(p.label)
			.placeholder(p.placeholder)
			.value(p.value)
			.min(p.min)
			.max(p.max)
			.disabled(!!p.disabled)
			.on("change", ({ value }) => on.change?.({ value: value || null })),
		p.clearable &&
			h.pressable
				.style(hazelStyles.button({ variant: "ghost", size: "small" }))
				.disabled(!!p.disabled)
				.on("press", () => on.change?.({ value: null }))
				.children(h.text("Clear")),
		!!p.error && h.text.style(hazelStyles.text({ role: "caption", tone: "danger" })).children(p.error),
	),
)
export const DropZone = control("dropZone", (h, p, on) =>
	h.box.style(hazelStyles.stack({ density: "snug" })).children(
		h.pressable
			.style(hazelStyles.button({ variant: "dashed", size: "large" }))
			.disabled(!!p.disabled || !!p.loading)
			.on("press", () => on.press?.({}))
			.children(!!p.icon && Icon({ name: p.icon }), h.text(p.label ?? "Choose files")),
		!!p.description && h.text.style(hazelStyles.text({ role: "caption", tone: "muted" })).children(p.description),
		on.files &&
			h.input
				.kind("file")
				.disabled(!!p.disabled || !!p.loading)
				.multiple(!!p.multiple)
				.accept(p.accept)
				.label(p.label)
				.on("files", on.files),
	),
)
