/**
 * Host-mapped Tessera UI controls (`HostComponent.Service` + `Component.logic` + `Layer`).
 *
 * Write your screen ONCE using `KitSwitch`, `KitDialog`, `KitSheet`, `KitMenu`,
 * `KitSelect`, `KitDatePicker`, and `KitSlider`:
 * - Provide `KitPortableLayer` to render every control with styled 5-primitive Tessera Kit views (Web & SwiftUI).
 * - Provide `KitAppleLayer` (with `KitAppleElements.definitions` in `NativeHost` and
 *   `host.register(...)` in SwiftUI) to map the exact same screens to native SwiftUI controls
 *   (`SwiftUI.Toggle`, `.sheet`, `SwiftUI.Menu`, `SwiftUI.Picker`, `SwiftUI.DatePicker`, `SwiftUI.Slider`).
 */
import { Component, UiSchema } from "@effect/ui"
import {
	defineElement,
	extendPrimitives,
	flag,
	HostComponent,
	screen,
	text,
	value,
} from "@mapletechlabs/tessera"
import { stylePropsFields } from "@mapletechlabs/tessera/style"
import { Schema } from "effect"
import { kitLayouts, kitStyles } from "./style/index.ts"

// ---------------------------------------------------------------------------
// 1. Host-Agnostic Component Contracts
// ---------------------------------------------------------------------------

export const KitMenuEntrySchema = Schema.Struct({
	id: Schema.String,
	label: Schema.String,
	shortcut: Schema.optional(Schema.String),
	destructive: Schema.optional(Schema.Boolean),
	disabled: Schema.optional(Schema.Boolean),
})

export const KitSelectOptionSchema = Schema.Struct({
	value: Schema.String,
	label: Schema.String,
	disabled: Schema.optional(Schema.Boolean),
})

export class KitSwitch extends HostComponent.Service<KitSwitch>()("KitSwitch", {
	props: Schema.Struct({
		label: Schema.String,
		description: Schema.optional(Schema.String),
		checked: Schema.Boolean,
		disabled: Schema.optional(Schema.Boolean),
		...stylePropsFields,
	}),
	events: UiSchema.TaggedEnum({
		Changed: { checked: Schema.Boolean },
	}),
}) {}

export class KitDialog extends HostComponent.Service<KitDialog>()("KitDialog", {
	props: Schema.Struct({
		open: Schema.Boolean,
		title: Schema.String,
		description: Schema.optional(Schema.String),
		persistent: Schema.optional(Schema.Boolean),
		...stylePropsFields,
	}),
	events: UiSchema.TaggedEnum({
		Dismissed: {},
	}),
	slots: ["body", "footer"] as const,
}) {}

export class KitSheet extends HostComponent.Service<KitSheet>()("KitSheet", {
	props: Schema.Struct({
		open: Schema.Boolean,
		title: Schema.optional(Schema.String),
		side: Schema.optional(Schema.Literals(["right", "left", "top", "bottom"])),
		persistent: Schema.optional(Schema.Boolean),
		...stylePropsFields,
	}),
	events: UiSchema.TaggedEnum({
		Dismissed: {},
	}),
	slots: ["body", "footer"] as const,
}) {}

export class KitMenu extends HostComponent.Service<KitMenu>()("KitMenu", {
	props: Schema.Struct({
		label: Schema.String,
		entries: Schema.Array(KitMenuEntrySchema),
		disabled: Schema.optional(Schema.Boolean),
		...stylePropsFields,
	}),
	events: UiSchema.TaggedEnum({
		Selected: { id: Schema.String },
	}),
}) {}

export class KitSelect extends HostComponent.Service<KitSelect>()("KitSelect", {
	props: Schema.Struct({
		label: Schema.String,
		value: Schema.String,
		options: Schema.Array(KitSelectOptionSchema),
		disabled: Schema.optional(Schema.Boolean),
		...stylePropsFields,
	}),
	events: UiSchema.TaggedEnum({
		Changed: { value: Schema.String },
	}),
}) {}

export class KitDatePicker extends HostComponent.Service<KitDatePicker>()("KitDatePicker", {
	props: Schema.Struct({
		label: Schema.String,
		value: Schema.String,
		min: Schema.optional(Schema.String),
		max: Schema.optional(Schema.String),
		disabled: Schema.optional(Schema.Boolean),
		...stylePropsFields,
	}),
	events: UiSchema.TaggedEnum({
		Changed: { value: Schema.String },
	}),
}) {}

export class KitSlider extends HostComponent.Service<KitSlider>()("KitSlider", {
	props: Schema.Struct({
		label: Schema.String,
		value: Schema.Finite,
		min: Schema.optional(Schema.Finite),
		max: Schema.optional(Schema.Finite),
		step: Schema.optional(Schema.Finite),
		disabled: Schema.optional(Schema.Boolean),
		...stylePropsFields,
	}),
	events: UiSchema.TaggedEnum({
		Changed: { value: Schema.Finite },
	}),
}) {}

// ---------------------------------------------------------------------------
// 2. Shared Host-Independent State Machines (`Component.define(...).logic`)
// ---------------------------------------------------------------------------

const SwitchMsg = UiSchema.TaggedEnum({ Toggle: { checked: Schema.Boolean } })
const SwitchLogic = Component.define({
	name: "KitSwitch",
	props: KitSwitch.props,
	model: Schema.Struct({}),
	message: SwitchMsg,
	events: KitSwitch.events,
}).logic({
	init: () => ({}),
	update: {
		Toggle: ($, { checked }) => $.emit(KitSwitch.events.Changed({ checked })),
	},
})

const DialogMsg = UiSchema.TaggedEnum({ Dismiss: {} })
const DialogLogic = Component.define({
	name: "KitDialog",
	props: KitDialog.props,
	model: Schema.Struct({}),
	message: DialogMsg,
	events: KitDialog.events,
	slots: KitDialog.slots,
}).logic({
	init: () => ({}),
	update: {
		Dismiss: ($) => $.emit(KitDialog.events.Dismissed()),
	},
})

const SheetMsg = UiSchema.TaggedEnum({ Dismiss: {} })
const SheetLogic = Component.define({
	name: "KitSheet",
	props: KitSheet.props,
	model: Schema.Struct({}),
	message: SheetMsg,
	events: KitSheet.events,
	slots: KitSheet.slots,
}).logic({
	init: () => ({}),
	update: {
		Dismiss: ($) => $.emit(KitSheet.events.Dismissed()),
	},
})

const MenuMsg = UiSchema.TaggedEnum({ Pick: { id: Schema.String } })
const MenuLogic = Component.define({
	name: "KitMenu",
	props: KitMenu.props,
	model: Schema.Struct({}),
	message: MenuMsg,
	events: KitMenu.events,
}).logic({
	init: () => ({}),
	update: {
		Pick: ($, { id }) => $.emit(KitMenu.events.Selected({ id })),
	},
})

const SelectMsg = UiSchema.TaggedEnum({ Pick: { value: Schema.String } })
const SelectLogic = Component.define({
	name: "KitSelect",
	props: KitSelect.props,
	model: Schema.Struct({}),
	message: SelectMsg,
	events: KitSelect.events,
}).logic({
	init: () => ({}),
	update: {
		Pick: ($, { value }) => $.emit(KitSelect.events.Changed({ value })),
	},
})

const DateMsg = UiSchema.TaggedEnum({ Changed: { value: Schema.String } })
const DateLogic = Component.define({
	name: "KitDatePicker",
	props: KitDatePicker.props,
	model: Schema.Struct({}),
	message: DateMsg,
	events: KitDatePicker.events,
}).logic({
	init: () => ({}),
	update: {
		Changed: ($, { value }) => $.emit(KitDatePicker.events.Changed({ value })),
	},
})

const SliderMsg = UiSchema.TaggedEnum({ Changed: { value: Schema.Finite } })
const SliderLogic = Component.define({
	name: "KitSlider",
	props: KitSlider.props,
	model: Schema.Struct({}),
	message: SliderMsg,
	events: KitSlider.events,
}).logic({
	init: () => ({}),
	update: {
		Changed: ($, { value }) => $.emit(KitSlider.events.Changed({ value })),
	},
})

// ---------------------------------------------------------------------------
// 3. Portable 5-Primitive Implementations (Tessera Kit styling; Web & SwiftUI)
// ---------------------------------------------------------------------------

const PortableSwitch = screen(SwitchLogic).make({
	view: (h) =>
		h.pressable
			.theme(h.props.theme)
			.group(h.props.group)
			.style(kitStyles.switchRow, h.props.style)
			.disabled(h.props.disabled ?? false)
			.selected(h.props.checked)
			.label(h.props.label)
			.on("press", SwitchMsg.Toggle({ checked: !h.props.checked }))
			.children(
				h.box
					.style(kitStyles.stack({ gap: 0 }))
					.children(
						h.text.style(kitStyles.text({ role: "label" })).children(h.props.label),
						!!h.props.description &&
							h.text.style(kitStyles.text({ role: "xs", tone: "muted" })).children(h.props.description),
					),
				h.box
					.style(kitStyles.switchTrack({ checked: h.props.checked }))
					.children(h.box.style(kitStyles.switchThumb())),
			),
})

const PortableDialog = screen(DialogLogic).make({
	view: (h) =>
		h.box
			.modal()
			.hidden(!h.props.open)
			.persistent(h.props.persistent ?? false)
			.label(h.props.title)
			.theme(h.props.theme)
			.group(h.props.group)
			.style(kitStyles.dialogPopup, h.props.style)
			.on("dismiss", DialogMsg.Dismiss())
			.children(
				h.box
					.style(kitStyles.dialogHeader)
					.children(
						h.box
							.style(kitStyles.stack({ axis: "horizontal", justify: "between", align: "center", gap: 2 }))
							.children(
								h.text.heading("2").style(kitStyles.text({ role: "heading" })).children(h.props.title),
								!h.props.persistent &&
									h.pressable
										.label("Close")
										.style(kitStyles.button({ variant: "ghost", size: "icon-xs" }))
										.on("press", DialogMsg.Dismiss())
										.children(h.text("×")),
							),
						!!h.props.description &&
							h.text.style(kitStyles.text({ role: "sm", tone: "muted" })).children(h.props.description),
					),
				h.box.style(kitStyles.dialogPanel).children(h.slots.body),
				h.box.style(kitStyles.dialogFooter()).children(h.slots.footer),
			),
})

const PortableSheet = screen(SheetLogic).make({
	view: (h) =>
		h.box
			.modal()
			.hidden(!h.props.open)
			.persistent(h.props.persistent ?? false)
			.label(h.props.title ?? "Sheet")
			.theme(h.props.theme)
			.group(h.props.group)
			.style(kitStyles.sheetPopup({ side: h.props.side ?? "right" }), h.props.style)
			.on("dismiss", SheetMsg.Dismiss())
			.children(
				!!h.props.title &&
					h.box
						.style(kitStyles.dialogHeader)
						.children(
							h.box
								.style(kitStyles.stack({ axis: "horizontal", justify: "between", align: "center", gap: 2 }))
								.children(
									h.text.heading("2").style(kitStyles.text({ role: "heading" })).children(h.props.title),
									!h.props.persistent &&
										h.pressable
											.label("Close")
											.style(kitStyles.button({ variant: "ghost", size: "icon-xs" }))
											.on("press", SheetMsg.Dismiss())
											.children(h.text("×")),
								),
						),
				h.box.style(kitStyles.dialogPanel).children(h.slots.body),
				h.box.style(kitStyles.dialogFooter()).children(h.slots.footer),
			),
})

const PortableMenu = screen(MenuLogic).make({
	view: (h) =>
		h.box
			.disclosure(h.props.label)
			.theme(h.props.theme)
			.group(h.props.group)
			.children(
				h.box.style(kitStyles.menuPopup, h.props.style).children(
					h.props.entries.map((entry) =>
						h.pressable
							.key(entry.id)
							.label(entry.label)
							.disabled(Boolean(h.props.disabled || entry.disabled))
							.style(kitStyles.menuItem({ variant: entry.destructive ? "destructive" : "default" }))
							.on("press", MenuMsg.Pick({ id: entry.id }))
							.children(
								h.text(entry.label),
								!!entry.shortcut && h.box.style(kitStyles.kbd).children(h.text(entry.shortcut)),
							),
					),
				),
			),
})

const PortableSelect = screen(SelectLogic).make({
	view: (h) => {
		const active = h.props.options.find((opt) => opt.value === h.props.value)
		return h.box
			.disclosure(active?.label ?? h.props.label)
			.theme(h.props.theme)
			.group(h.props.group)
			.children(
				h.box.style(kitStyles.menuPopup, h.props.style).children(
					h.props.options.map((opt) =>
						h.pressable
							.key(opt.value)
							.label(opt.label)
							.disabled(Boolean(h.props.disabled || opt.disabled))
							.selected(opt.value === h.props.value)
							.style(kitStyles.menuItem())
							.on("press", SelectMsg.Pick({ value: opt.value }))
							.children(
								h.text(opt.label),
								opt.value === h.props.value && h.text("✓"),
							),
					),
				),
			)
	},
})

const PortableDatePicker = screen(DateLogic).make({
	view: (h) =>
		h.box
			.theme(h.props.theme)
			.group(h.props.group)
			.style(kitStyles.field)
			.children(
				h.text.style(kitStyles.text({ role: "label" })).children(h.props.label),
				h.input
					.kind("date")
					.label(h.props.label)
					.value(h.props.value)
					.min(h.props.min)
					.max(h.props.max)
					.disabled(h.props.disabled ?? false)
					.style(kitStyles.input(), h.props.style)
					.on("change", ({ value }) => DateMsg.Changed({ value })),
			),
})

const PortableSlider = screen(SliderLogic).make({
	view: (h) =>
		h.box
			.theme(h.props.theme)
			.group(h.props.group)
			.style(kitStyles.progressRoot, h.props.style)
			.children(
				h.box
					.style(kitStyles.progressHeader)
					.children(
						h.text.style(kitStyles.text({ role: "label" })).children(h.props.label),
						h.text.style(kitStyles.text({ role: "xs", tone: "muted", numeric: true })).children(String(h.props.value)),
					),
				h.input
					.kind("range")
					.label(h.props.label)
					.min(String(h.props.min ?? 0))
					.max(String(h.props.max ?? 100))
					.step(h.props.step ?? 1)
					.value(String(h.props.value))
					.disabled(h.props.disabled ?? false)
					.style(kitLayouts.fullWidth)
					.on("change", ({ value }) => SliderMsg.Changed({ value: Number(value) })),
			),
})

/** Default portable Tessera Kit host controls Layer (styled 5-primitive views; works on Web & SwiftUI). */
export const KitPortableLayer = HostComponent.layer(
	KitSwitch.toLayer(PortableSwitch),
	KitDialog.toLayer(PortableDialog),
	KitSheet.toLayer(PortableSheet),
	KitMenu.toLayer(PortableMenu),
	KitSelect.toLayer(PortableSelect),
	KitDatePicker.toLayer(PortableDatePicker),
	KitSlider.toLayer(PortableSlider),
)

// ---------------------------------------------------------------------------
// 4. Apple / SwiftUI Native Vocabulary & Layer (`host.register(...)` in Swift)
// ---------------------------------------------------------------------------

export const KitAppleElements = extendPrimitives({
	kitAppleSwitch: defineElement({
		props: { label: text, description: text, checked: flag, disabled: flag },
		events: { change: Schema.Struct({ checked: Schema.Boolean }) },
	}),
	kitAppleDialog: defineElement({
		content: "elements",
		slots: ["footer"],
		props: { open: flag, title: text, description: text, persistent: flag },
		events: { dismiss: Schema.Struct({}) },
	}),
	kitAppleSheet: defineElement({
		content: "elements",
		slots: ["footer"],
		props: { open: flag, title: text, side: text, persistent: flag },
		events: { dismiss: Schema.Struct({}) },
	}),
	kitAppleMenu: defineElement({
		props: { label: text, entries: value(Schema.Array(KitMenuEntrySchema)), disabled: flag },
		events: { select: Schema.Struct({ id: Schema.String }) },
	}),
	kitAppleSelect: defineElement({
		props: { label: text, value: text, options: value(Schema.Array(KitSelectOptionSchema)), disabled: flag },
		events: { change: Schema.Struct({ value: Schema.String }) },
	}),
	kitAppleDatePicker: defineElement({
		props: { label: text, value: text, min: text, max: text, disabled: flag },
		events: { change: Schema.Struct({ value: Schema.String }) },
	}),
	kitAppleSlider: defineElement({
		props: {
			label: text,
			value: value(Schema.Finite),
			min: value(Schema.Finite),
			max: value(Schema.Finite),
			step: value(Schema.Finite),
			disabled: flag,
		},
		events: { change: Schema.Struct({ value: Schema.Finite }) },
	}),
})

const AppleSwitch = KitAppleElements.component(SwitchLogic).make({
	view: (h) =>
		h.kitAppleSwitch
			.theme(h.props.theme)
			.group(h.props.group)
			.style(h.props.style)
			.label(h.props.label)
			.description(h.props.description)
			.checked(h.props.checked)
			.disabled(h.props.disabled ?? false)
			.on("change", ({ checked }) => SwitchMsg.Toggle({ checked })),
})

const AppleDialog = KitAppleElements.component(DialogLogic).make({
	view: (h) =>
		h.kitAppleDialog
			.theme(h.props.theme)
			.group(h.props.group)
			.style(h.props.style)
			.open(h.props.open)
			.title(h.props.title)
			.description(h.props.description)
			.persistent(h.props.persistent ?? false)
			.on("dismiss", DialogMsg.Dismiss())
			.footer(h.slots.footer)
			.children(h.slots.body),
})

const AppleSheet = KitAppleElements.component(SheetLogic).make({
	view: (h) =>
		h.kitAppleSheet
			.theme(h.props.theme)
			.group(h.props.group)
			.style(h.props.style)
			.open(h.props.open)
			.title(h.props.title)
			.side(h.props.side)
			.persistent(h.props.persistent ?? false)
			.on("dismiss", SheetMsg.Dismiss())
			.footer(h.slots.footer)
			.children(h.slots.body),
})

const AppleMenu = KitAppleElements.component(MenuLogic).make({
	view: (h) =>
		h.kitAppleMenu
			.theme(h.props.theme)
			.group(h.props.group)
			.style(h.props.style)
			.label(h.props.label)
			.entries(h.props.entries)
			.disabled(h.props.disabled ?? false)
			.on("select", ({ id }) => MenuMsg.Pick({ id })),
})

const AppleSelect = KitAppleElements.component(SelectLogic).make({
	view: (h) =>
		h.kitAppleSelect
			.theme(h.props.theme)
			.group(h.props.group)
			.style(h.props.style)
			.label(h.props.label)
			.value(h.props.value)
			.options(h.props.options)
			.disabled(h.props.disabled ?? false)
			.on("change", ({ value }) => SelectMsg.Pick({ value })),
})

const AppleDatePicker = KitAppleElements.component(DateLogic).make({
	view: (h) =>
		h.kitAppleDatePicker
			.theme(h.props.theme)
			.group(h.props.group)
			.style(h.props.style)
			.label(h.props.label)
			.value(h.props.value)
			.min(h.props.min)
			.max(h.props.max)
			.disabled(h.props.disabled ?? false)
			.on("change", ({ value }) => DateMsg.Changed({ value })),
})

const AppleSlider = KitAppleElements.component(SliderLogic).make({
	view: (h) =>
		h.kitAppleSlider
			.theme(h.props.theme)
			.group(h.props.group)
			.style(h.props.style)
			.label(h.props.label)
			.value(h.props.value)
			.min(h.props.min ?? 0)
			.max(h.props.max ?? 100)
			.step(h.props.step ?? 1)
			.disabled(h.props.disabled ?? false)
			.on("change", ({ value }) => SliderMsg.Changed({ value })),
})

/** Native SwiftUI controls Layer (pair with `KitAppleElements.definitions` & Swift `host.register(...)`). */
export const KitAppleLayer = HostComponent.layer(
	KitSwitch.toLayer(AppleSwitch),
	KitDialog.toLayer(AppleDialog),
	KitSheet.toLayer(AppleSheet),
	KitMenu.toLayer(AppleMenu),
	KitSelect.toLayer(AppleSelect),
	KitDatePicker.toLayer(AppleDatePicker),
	KitSlider.toLayer(AppleSlider),
)
