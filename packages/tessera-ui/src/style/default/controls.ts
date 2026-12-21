/**
 * Idiomatic `@effect/ui` host-mapped Tessera UI controls (`HostComponent.Service` + `Component.logic` + `Layer`).
 *
 * - Provide `UiPortableLayer` to render every control with styled 5-primitive views (Web & SwiftUI).
 * - Provide `UiAppleLayer` (with `UiAppleElements.definitions` in `nativeCapabilitiesLayer` and
 *   `host.register(...)` in SwiftUI) to map the exact same screens to real native SwiftUI controls
 *   (`SwiftUI.Toggle`, `.sheet`, `SwiftUI.Menu`, `SwiftUI.DatePicker`).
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
import { uiStyles } from "./index.ts"

// ---------------------------------------------------------------------------
// 1. Host-Agnostic Component Contracts (pure @effect/ui Feature.Service style)
// ---------------------------------------------------------------------------

export const UiMenuEntry = Schema.Struct({
	id: Schema.String,
	label: Schema.String,
	destructive: Schema.optional(Schema.Boolean),
	disabled: Schema.optional(Schema.Boolean),
})

export class UiToggle extends HostComponent.Service<UiToggle>()("UiToggle", {
	props: Schema.Struct({
		label: Schema.String,
		checked: Schema.Boolean,
		disabled: Schema.optional(Schema.Boolean),
		...stylePropsFields,
	}),
	events: UiSchema.TaggedEnum({
		Changed: { checked: Schema.Boolean },
	}),
}) {}

export class UiSheet extends HostComponent.Service<UiSheet>()("UiSheet", {
	props: Schema.Struct({
		open: Schema.Boolean,
		title: Schema.optional(Schema.String),
		persistent: Schema.optional(Schema.Boolean),
		...stylePropsFields,
	}),
	events: UiSchema.TaggedEnum({
		Dismissed: {},
	}),
	slots: ["body", "footer"] as const,
}) {}

export class UiMenu extends HostComponent.Service<UiMenu>()("UiMenu", {
	props: Schema.Struct({
		label: Schema.String,
		entries: Schema.Array(UiMenuEntry),
		disabled: Schema.optional(Schema.Boolean),
		...stylePropsFields,
	}),
	events: UiSchema.TaggedEnum({
		Selected: { id: Schema.String },
	}),
}) {}

export class UiDatePicker extends HostComponent.Service<UiDatePicker>()("UiDatePicker", {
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

// ---------------------------------------------------------------------------
// 2. Shared Host-Independent State Machines (`Component.define(...).logic`)
// ---------------------------------------------------------------------------

const ToggleMsg = UiSchema.TaggedEnum({ Toggled: { checked: Schema.Boolean } })
const ToggleLogic = Component.define({
	name: "UiToggle",
	props: UiToggle.props,
	model: Schema.Struct({}),
	message: ToggleMsg,
	events: UiToggle.events,
}).logic({
	init: () => ({}),
	update: {
		Toggled: ($, { checked }) => $.emit(UiToggle.events.Changed({ checked })),
	},
})

const SheetMsg = UiSchema.TaggedEnum({ Dismiss: {} })
const SheetLogic = Component.define({
	name: "UiSheet",
	props: UiSheet.props,
	model: Schema.Struct({}),
	message: SheetMsg,
	events: UiSheet.events,
	slots: UiSheet.slots,
}).logic({
	init: () => ({}),
	update: {
		Dismiss: ($) => $.emit(UiSheet.events.Dismissed()),
	},
})

const MenuMsg = UiSchema.TaggedEnum({ Pick: { id: Schema.String } })
const MenuLogic = Component.define({
	name: "UiMenu",
	props: UiMenu.props,
	model: Schema.Struct({}),
	message: MenuMsg,
	events: UiMenu.events,
}).logic({
	init: () => ({}),
	update: {
		Pick: ($, { id }) => $.emit(UiMenu.events.Selected({ id })),
	},
})

const DateMsg = UiSchema.TaggedEnum({ Changed: { value: Schema.String } })
const DateLogic = Component.define({
	name: "UiDatePicker",
	props: UiDatePicker.props,
	model: Schema.Struct({}),
	message: DateMsg,
	events: UiDatePicker.events,
}).logic({
	init: () => ({}),
	update: {
		Changed: ($, { value }) => $.emit(UiDatePicker.events.Changed({ value })),
	},
})

// ---------------------------------------------------------------------------
// 3. Portable 5-Primitive Implementations (styled with `uiStyles`)
// ---------------------------------------------------------------------------

const PortableToggle = screen(ToggleLogic).make({
	view: (h) =>
		h.pressable
			.theme(h.props.theme)
			.group(h.props.group)
			.style(uiStyles.toggleRow, h.props.style)
			.disabled(h.props.disabled ?? false)
			.selected(h.props.checked)
			.label(h.props.label)
			.on("press", ToggleMsg.Toggled({ checked: !h.props.checked }))
			.children(
				h.text.style(uiStyles.text({ role: "label" })).children(h.props.label),
				h.box
					.style(uiStyles.toggleTrack({ checked: h.props.checked }))
					.children(h.box.style(uiStyles.toggleThumb)),
			),
})

const PortableSheet = screen(SheetLogic).make({
	view: (h) =>
		h.box
			.modal()
			.hidden(!h.props.open)
			.persistent(h.props.persistent ?? false)
			.theme(h.props.theme)
			.group(h.props.group)
			.style(uiStyles.dialog, h.props.style)
			.on("dismiss", SheetMsg.Dismiss())
			.children(
				!!h.props.title &&
					h.box
						.style(uiStyles.stack({ axis: "horizontal", justify: "between", density: "compact" }))
						.children(
							h.text.style(uiStyles.text({ role: "title" })).children(h.props.title),
							!h.props.persistent &&
								h.pressable
									.label("Close")
									.style(uiStyles.button({ variant: "ghost", size: "xsmall", iconOnly: true }))
									.on("press", SheetMsg.Dismiss())
									.children(h.text("×")),
						),
				h.box.style(uiStyles.stack({ density: "compact" })).children(h.slots.body),
				h.box.children(h.slots.footer),
			),
})

const PortableMenu = screen(MenuLogic).make({
	view: (h) =>
		h.box
			.choices()
			.disclosure(h.props.label)
			.theme(h.props.theme)
			.group(h.props.group)
			.children(
				h.box.style(uiStyles.menuPanel, h.props.style).children(
					h.props.entries.map((entry) =>
						h.pressable
							.key(entry.id)
							.label(entry.label)
							.disabled(Boolean(h.props.disabled || entry.disabled))
							.style(uiStyles.listItem({ destructive: entry.destructive }))
							.on("press", MenuMsg.Pick({ id: entry.id }))
							.children(h.text(entry.label)),
					),
				),
			),
})

const PortableDatePicker = screen(DateLogic).make({
	view: (h) =>
		h.box
			.theme(h.props.theme)
			.group(h.props.group)
			.style(uiStyles.stack({ density: "snug" }))
			.children(
				h.text.style(uiStyles.text({ role: "label" })).children(h.props.label),
				h.input
					.kind("date")
					.label(h.props.label)
					.value(h.props.value)
					.min(h.props.min)
					.max(h.props.max)
					.disabled(h.props.disabled ?? false)
					.style(uiStyles.input, h.props.style)
					.on("change", ({ value }) => DateMsg.Changed({ value })),
			),
})

/** Default portable controls Layer (styled 5-primitive implementations; works on Web & SwiftUI). */
export const UiPortableLayer = HostComponent.layer(
	UiToggle.toLayer(PortableToggle),
	UiSheet.toLayer(PortableSheet),
	UiMenu.toLayer(PortableMenu),
	UiDatePicker.toLayer(PortableDatePicker),
)

// ---------------------------------------------------------------------------
// 4. Apple / SwiftUI Native Vocabulary & Layer (`host.register(...)` in Swift)
// ---------------------------------------------------------------------------

export const UiAppleElements = extendPrimitives({
	appleToggle: defineElement({
		props: { label: text, checked: flag, disabled: flag },
		events: { change: Schema.Struct({ checked: Schema.Boolean }) },
	}),
	appleSheet: defineElement({
		content: "elements",
		slots: ["footer"],
		props: { open: flag, title: text, persistent: flag },
		events: { dismiss: Schema.Struct({}) },
	}),
	appleMenu: defineElement({
		props: { label: text, entries: value(Schema.Array(UiMenuEntry)), disabled: flag },
		events: { select: Schema.Struct({ id: Schema.String }) },
	}),
	appleDatePicker: defineElement({
		props: { label: text, value: text, min: text, max: text, disabled: flag },
		events: { change: Schema.Struct({ value: Schema.String }) },
	}),
})

const AppleToggle = UiAppleElements.component(ToggleLogic).make({
	view: (h) =>
		h.appleToggle
			.theme(h.props.theme)
			.group(h.props.group)
			.style(h.props.style)
			.label(h.props.label)
			.checked(h.props.checked)
			.disabled(h.props.disabled ?? false)
			.on("change", ({ checked }) => ToggleMsg.Toggled({ checked })),
})

const AppleSheet = UiAppleElements.component(SheetLogic).make({
	view: (h) =>
		h.appleSheet
			.theme(h.props.theme)
			.group(h.props.group)
			.style(h.props.style)
			.open(h.props.open)
			.title(h.props.title)
			.persistent(h.props.persistent ?? false)
			.on("dismiss", SheetMsg.Dismiss())
			.footer(h.slots.footer)
			.children(h.slots.body),
})

const AppleMenu = UiAppleElements.component(MenuLogic).make({
	view: (h) =>
		h.appleMenu
			.theme(h.props.theme)
			.group(h.props.group)
			.style(h.props.style)
			.label(h.props.label)
			.entries(h.props.entries)
			.disabled(h.props.disabled ?? false)
			.on("select", ({ id }) => MenuMsg.Pick({ id })),
})

const AppleDatePicker = UiAppleElements.component(DateLogic).make({
	view: (h) =>
		h.appleDatePicker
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

/** Native SwiftUI controls Layer (pair with `UiAppleElements.definitions` & Swift `host.register(...)`). */
export const UiAppleLayer = HostComponent.layer(
	UiToggle.toLayer(AppleToggle),
	UiSheet.toLayer(AppleSheet),
	UiMenu.toLayer(AppleMenu),
	UiDatePicker.toLayer(AppleDatePicker),
)
