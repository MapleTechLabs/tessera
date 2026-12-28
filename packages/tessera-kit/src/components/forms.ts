/**
 * Tessera UI form, input & selection components:
 * Input, Textarea,
 * InputGroup / InputGroupAddon / InputGroupText / InputGroupInput / InputGroupTextarea,
 * Field / FieldLabel / FieldDescription / FieldError / FieldControl / FieldItem,
 * Fieldset / FieldsetLegend, Form,
 * Checkbox, CheckboxGroup, RadioGroup / Radio / RadioGroupItem,
 * Switch, Slider / SliderValue,
 * NumberField / NumberFieldGroup / NumberFieldDecrement / NumberFieldIncrement / NumberFieldInput,
 * OTPField / OTPFieldSeparator,
 * Calendar, DatePicker.
 */
import { InputChange, InputState, type NoTextContent } from "@mapletechlabs/tessera"
import { Schema } from "effect"
import { kitComponent, type KitNode } from "../component.ts"
import { kitLayouts, kitStyles } from "../style/index.ts"
import { Button, Label } from "./primitives.ts"

export type InputSize = "sm" | "default" | "lg"
export type InputKind = "text" | "email" | "url" | "number" | "password" | "date" | "time" | "dateTime" | "file"

const inputEvents = {
	change: Schema.Struct({ value: Schema.String }),
	submit: Schema.Struct({ value: Schema.String }),
	edit: InputChange,
	commit: InputChange,
	focus: Schema.Void,
	blur: Schema.Void,
	key: Schema.Struct({ chord: Schema.String }),
	files: Schema.Struct({ count: Schema.Int }),
} as const

// ---------------------------------------------------------------------------
// Input & Textarea
// ---------------------------------------------------------------------------

export interface InputProps {
	readonly value?: string | undefined
	readonly state?: typeof InputState.Type | undefined
	readonly placeholder?: string | undefined
	readonly label?: string | undefined
	readonly kind?: InputKind | undefined
	readonly size?: InputSize | undefined
	readonly disabled?: boolean | undefined
	readonly readOnly?: boolean | undefined
	readonly required?: boolean | undefined
	readonly autofocus?: boolean | undefined
	readonly invalid?: boolean | undefined
	readonly unstyled?: boolean | undefined
	readonly mono?: boolean | undefined
	readonly maxLength?: number | undefined
	readonly min?: string | undefined
	readonly max?: string | undefined
	readonly step?: number | undefined
	readonly accept?: string | undefined
	readonly multiple?: boolean | undefined
	readonly submitLabel?: string | undefined
}

export const Input = kitComponent<InputProps, typeof inputEvents>({
	name: "Input",
	events: inputEvents,
	view: (h, p, on) => {
		let el = h.input
			.style(
				kitStyles.input({
					size: p.size ?? "default",
					invalid: Boolean(p.invalid),
					unstyled: Boolean(p.unstyled),
				}),
			)
			.kind(p.kind ?? "text")
			.label(p.label ?? p.placeholder)
			.placeholder(p.placeholder)
			.disabled(Boolean(p.disabled))
			.readOnly(Boolean(p.readOnly))
			.required(Boolean(p.required))
			.autofocus(Boolean(p.autofocus))
			.mono(Boolean(p.mono))
			.maxLength(p.maxLength)
			.min(p.min)
			.max(p.max)
			.step(p.step)
			.accept(p.accept)
			.multiple(Boolean(p.multiple))
			.submitLabel(p.submitLabel)

		if (p.state !== undefined) el = el.state(p.state)
		else if (p.value !== undefined) el = el.value(p.value)

		if (on.change) el = el.on("change", (e) => on.change?.(e))
		if (on.submit) el = el.on("submit", (e) => on.submit?.(e))
		if (on.edit) el = el.on("edit", (e) => on.edit?.(e))
		if (on.commit) el = el.on("commit", (e) => on.commit?.(e))
		if (on.focus) el = el.on("focus", () => on.focus?.())
		if (on.blur) el = el.on("blur", () => on.blur?.())
		if (on.key) el = el.on("key", (e) => on.key?.(e))
		if (on.files) el = el.on("files", (e) => on.files?.(e))
		return el
	},
})

export interface TextareaProps {
	readonly value?: string | undefined
	readonly state?: typeof InputState.Type | undefined
	readonly placeholder?: string | undefined
	readonly label?: string | undefined
	readonly size?: InputSize | undefined
	readonly disabled?: boolean | undefined
	readonly readOnly?: boolean | undefined
	readonly required?: boolean | undefined
	readonly autofocus?: boolean | undefined
	readonly invalid?: boolean | undefined
	readonly unstyled?: boolean | undefined
	readonly mono?: boolean | undefined
	readonly maxLength?: number | undefined
	readonly submitLabel?: string | undefined
}

export const Textarea = kitComponent<TextareaProps, typeof inputEvents>({
	name: "Textarea",
	events: inputEvents,
	view: (h, p, on) => {
		let el = h.input
			.kind("multiline")
			.style(
				p.unstyled
					? kitStyles.input({ unstyled: true })
					: kitStyles.textarea({ size: p.size ?? "default", invalid: Boolean(p.invalid) }),
			)
			.label(p.label ?? p.placeholder)
			.placeholder(p.placeholder)
			.disabled(Boolean(p.disabled))
			.readOnly(Boolean(p.readOnly))
			.required(Boolean(p.required))
			.autofocus(Boolean(p.autofocus))
			.mono(Boolean(p.mono))
			.maxLength(p.maxLength)
			.submitLabel(p.submitLabel)

		if (p.state !== undefined) el = el.state(p.state)
		else if (p.value !== undefined) el = el.value(p.value)

		if (on.change) el = el.on("change", (e) => on.change?.(e))
		if (on.submit) el = el.on("submit", (e) => on.submit?.(e))
		if (on.edit) el = el.on("edit", (e) => on.edit?.(e))
		if (on.commit) el = el.on("commit", (e) => on.commit?.(e))
		if (on.focus) el = el.on("focus", () => on.focus?.())
		if (on.blur) el = el.on("blur", () => on.blur?.())
		if (on.key) el = el.on("key", (e) => on.key?.(e))
		return el
	},
})

// ---------------------------------------------------------------------------
// InputGroup
// ---------------------------------------------------------------------------

export interface InputGroupProps {
	readonly invalid?: boolean | undefined
	readonly children?: KitNode<any> | undefined
}

export const InputGroup = kitComponent<InputGroupProps>({
	name: "InputGroup",
	view: (h, p) =>
		h.box.style(kitStyles.inputGroup({ invalid: Boolean(p.invalid) })).children(p.children),
})

export const InputGroupAddon = kitComponent<{ readonly text?: string | undefined; readonly children?: KitNode<any> | undefined }>({
	name: "InputGroupAddon",
	view: (h, p) =>
		h.box
			.style(kitStyles.inputGroupAddon)
			.children(p.text !== undefined && h.text(p.text), p.children),
})

export const InputGroupText = kitComponent<{ readonly text: string }>({
	name: "InputGroupText",
	view: (h, p) => h.text.style(kitStyles.text({ role: "sm", tone: "muted" })).children(p.text),
})

export const InputGroupInput = kitComponent<InputProps, typeof inputEvents>({
	name: "InputGroupInput",
	events: inputEvents,
	view: (_, p, on) => Input({ ...p, unstyled: true, style: kitLayouts.growFill }, on),
})

export const InputGroupTextarea = kitComponent<TextareaProps, typeof inputEvents>({
	name: "InputGroupTextarea",
	events: inputEvents,
	view: (_, p, on) => Textarea({ ...p, unstyled: true, style: kitLayouts.growFill }, on),
})

// ---------------------------------------------------------------------------
// Field, Fieldset, Form
// ---------------------------------------------------------------------------

export interface FieldProps {
	readonly label?: string | undefined
	readonly description?: string | undefined
	readonly error?: string | undefined
	readonly required?: boolean | undefined
	readonly disabled?: boolean | undefined
	readonly children?: KitNode<any> | undefined
}

export const FieldLabel = Label

export const FieldDescription = kitComponent<{ readonly text: string }>({
	name: "FieldDescription",
	view: (h, p) => h.text.style(kitStyles.text({ role: "xs", tone: "muted" })).children(p.text),
})

export const FieldError = kitComponent<{ readonly text?: string | undefined }>({
	name: "FieldError",
	view: (h, p) =>
		h.box
			.hidden(!p.text)
			.children(
				p.text !== undefined && h.text.style(kitStyles.text({ role: "xs", tone: "destructive" })).children(p.text),
			),
})

export const FieldControl = kitComponent<{ readonly children?: KitNode<any> | undefined }>({
	name: "FieldControl",
	view: (h, p) => h.box.style(kitLayouts.fullWidth).children(p.children),
})

export const FieldItem = kitComponent<{ readonly children?: KitNode<any> | undefined }>({
	name: "FieldItem",
	view: (h, p) => h.box.style(kitStyles.fieldItem).children(p.children),
})

export const Field = kitComponent<FieldProps>({
	name: "Field",
	view: (h, p) =>
		h.box
			.style(kitStyles.field)
			.children(
				p.label !== undefined && FieldLabel({ text: p.label, required: p.required, disabled: p.disabled }),
				p.children,
				p.description !== undefined && FieldDescription({ text: p.description }),
				p.error !== undefined && FieldError({ text: p.error }),
			),
})

export interface FieldsetProps {
	readonly legend?: string | undefined
	readonly description?: string | undefined
	readonly children?: KitNode<any> | undefined
}

export const FieldsetLegend = kitComponent<{ readonly text: string }>({
	name: "FieldsetLegend",
	view: (h, p) => h.text.style(kitStyles.text({ role: "title" })).children(p.text),
})

export const Fieldset = kitComponent<FieldsetProps>({
	name: "Fieldset",
	view: (h, p) =>
		h.box
			.style(kitStyles.fieldset)
			.children(
				(p.legend !== undefined || p.description !== undefined) &&
					h.box
						.style(kitStyles.stack({ gap: 1 }))
						.children(
							p.legend !== undefined && FieldsetLegend({ text: p.legend }),
							p.description !== undefined && FieldDescription({ text: p.description }),
						),
				p.children,
			),
})

export const Form = kitComponent<{ readonly label?: string | undefined; readonly children?: KitNode<any> | undefined }>({
	name: "Form",
	view: (h, p) => h.box.label(p.label).style(kitStyles.form).children(p.children),
})

// ---------------------------------------------------------------------------
// Checkbox & CheckboxGroup
// ---------------------------------------------------------------------------

export interface CheckboxProps {
	readonly checked?: boolean | undefined
	readonly indeterminate?: boolean | undefined
	readonly disabled?: boolean | undefined
	readonly invalid?: boolean | undefined
	readonly label?: string | undefined
	readonly description?: string | undefined
	readonly ariaLabel?: string | undefined
}

export const Checkbox = kitComponent<
	CheckboxProps,
	{ readonly change: Schema.Struct<{ readonly checked: typeof Schema.Boolean }> }
>({
	name: "Checkbox",
	events: { change: Schema.Struct({ checked: Schema.Boolean }) },
	view: (h, p, on) => {
		const isChecked = Boolean(p.checked || p.indeterminate)
		const mark = p.indeterminate ? "−" : p.checked ? "✓" : ""
		let el = h.pressable
			.style(kitStyles.checkboxRow)
			.disabled(Boolean(p.disabled))
			.selected(isChecked)
			.label(p.ariaLabel ?? p.label)
		if (on.change) el = el.on("press", () => on.change?.({ checked: !p.checked }))
		return el.children(
			h.box
				.style(kitStyles.checkboxBox({ checked: isChecked, invalid: Boolean(p.invalid) }))
				.children(mark ? h.text.style(kitStyles.text({ role: "micro", tone: "inherit", weight: "bold" })).children(mark) : false),
			(p.label !== undefined || p.description !== undefined) &&
				h.box
					.style(kitStyles.stack({ gap: 0 }))
					.children(
						p.label !== undefined && h.text.style(kitStyles.text({ role: "label" })).children(p.label),
						p.description !== undefined && h.text.style(kitStyles.text({ role: "xs", tone: "muted" })).children(p.description),
					),
		)
	},
})

export interface CheckboxGroupOption {
	readonly value: string
	readonly label: string
	readonly description?: string | undefined
	readonly disabled?: boolean | undefined
}

export interface CheckboxGroupProps {
	readonly label?: string | undefined
	readonly options?: readonly CheckboxGroupOption[] | undefined
	readonly value?: readonly string[] | undefined
	readonly disabled?: boolean | undefined
	readonly invalid?: boolean | undefined
	readonly orientation?: "vertical" | "horizontal" | undefined
	readonly children?: KitNode<any> | undefined
}

const StringArray = Schema.Array(Schema.String)

/** Whether the system's rows can show a group: they hold options alone, one below the other, and have no look for an invalid one. */
const isPlainGroup = <P extends Pick<CheckboxGroupProps | RadioGroupProps, "options" | "orientation" | "invalid" | "children">>(
	p: P,
): p is P & { readonly options: NonNullable<P["options"]> } =>
	p.options !== undefined && p.children === undefined && !p.invalid && p.orientation !== "horizontal"

export const CheckboxGroup = kitComponent<
	CheckboxGroupProps,
	{ readonly change: Schema.Struct<{ readonly value: typeof StringArray }> }
>({
	name: "CheckboxGroup",
	events: { change: Schema.Struct({ value: StringArray }) },
	native: (h, p, on) => {
		if (!isPlainGroup(p)) return undefined
		const selected = p.value ?? []
		return h.box.style(kitStyles.stack({ gap: 2 })).children(
			p.label !== undefined && Label({ text: p.label, disabled: p.disabled }),
			h.rows.label(p.label).children(
				p.options.map((opt) => {
					const checked = selected.includes(opt.value)
					return h.row
						.key(opt.value)
						.label(opt.label)
						.detail(opt.description)
						.selected(checked)
						.disabled(Boolean(p.disabled || opt.disabled))
						.on("press", () =>
							on.change?.({ value: checked ? selected.filter((v) => v !== opt.value) : [...selected, opt.value] }),
						)
				}),
			),
		)
	},
	view: (h, p, on) => {
		const selected = p.value ?? []
		return h.box
			.label(p.label)
			.style(kitStyles.stack({ gap: 2 }))
			.children(
				p.label !== undefined && Label({ text: p.label, disabled: p.disabled }),
				h.box
					.style(
						kitStyles.stack({
							axis: p.orientation === "horizontal" ? "horizontal" : "vertical",
							gap: 3,
							wrap: p.orientation === "horizontal",
						}),
					)
					.children(
						p.options?.map((opt) => {
							const checked = selected.includes(opt.value)
							return Checkbox(
								{
									key: opt.value,
									label: opt.label,
									description: opt.description,
									checked,
									disabled: Boolean(p.disabled || opt.disabled),
									invalid: p.invalid,
								},
								{
									change: ({ checked: next }) =>
										on.change?.({
											value: next
												? [...selected, opt.value]
												: selected.filter((v) => v !== opt.value),
										}),
								},
							)
						}),
						p.children,
					),
			)
	},
})

// ---------------------------------------------------------------------------
// RadioGroup & Radio
// ---------------------------------------------------------------------------

export interface RadioProps {
	readonly label?: string | undefined
	readonly description?: string | undefined
	readonly checked?: boolean | undefined
	readonly disabled?: boolean | undefined
	readonly invalid?: boolean | undefined
	readonly ariaLabel?: string | undefined
}

export const Radio = kitComponent<RadioProps, { readonly select: typeof Schema.Void }>({
	name: "Radio",
	events: { select: Schema.Void },
	view: (h, p, on) => {
		const checked = Boolean(p.checked)
		let el = h.pressable
			.style(kitStyles.checkboxRow)
			.disabled(Boolean(p.disabled))
			.selected(checked)
			.label(p.ariaLabel ?? p.label)
		if (on.select) el = el.on("press", () => on.select?.())
		return el.children(
			h.box
				.style(kitStyles.radioOuter({ checked, invalid: Boolean(p.invalid) }))
				.children(checked && h.box.style(kitStyles.radioDot)),
			(p.label !== undefined || p.description !== undefined) &&
				h.box
					.style(kitStyles.stack({ gap: 0 }))
					.children(
						p.label !== undefined && h.text.style(kitStyles.text({ role: "label" })).children(p.label),
						p.description !== undefined && h.text.style(kitStyles.text({ role: "xs", tone: "muted" })).children(p.description),
					),
		)
	},
})

export const RadioGroupItem = Radio

export interface RadioGroupOption {
	readonly value: string
	readonly label: string
	readonly description?: string | undefined
	readonly disabled?: boolean | undefined
}

export interface RadioGroupProps {
	readonly label?: string | undefined
	readonly options?: readonly RadioGroupOption[] | undefined
	readonly value?: string | undefined
	readonly disabled?: boolean | undefined
	readonly invalid?: boolean | undefined
	readonly orientation?: "vertical" | "horizontal" | undefined
	readonly children?: KitNode<any> | undefined
}

export const RadioGroup = kitComponent<
	RadioGroupProps,
	{ readonly change: Schema.Struct<{ readonly value: typeof Schema.String }> }
>({
	name: "RadioGroup",
	events: { change: Schema.Struct({ value: Schema.String }) },
	native: (h, p, on) =>
		isPlainGroup(p)
			? h.box.style(kitStyles.stack({ gap: 2 })).children(
					p.label !== undefined && Label({ text: p.label, disabled: p.disabled }),
					h.rows.label(p.label).children(
						p.options.map((opt) =>
							h.row
								.key(opt.value)
								.label(opt.label)
								.detail(opt.description)
								.selected(opt.value === p.value)
								.disabled(Boolean(p.disabled || opt.disabled))
								.on("press", () => on.change?.({ value: opt.value })),
						),
					),
				)
			: undefined,
	view: (h, p, on) =>
		h.box
			.label(p.label)
			.style(kitStyles.stack({ gap: 2 }))
			.children(
				p.label !== undefined && Label({ text: p.label, disabled: p.disabled }),
				h.box
					.style(
						kitStyles.stack({
							axis: p.orientation === "horizontal" ? "horizontal" : "vertical",
							gap: 3,
							wrap: p.orientation === "horizontal",
						}),
					)
					.children(
						p.options?.map((opt) =>
							Radio(
								{
									key: opt.value,
									label: opt.label,
									description: opt.description,
									checked: opt.value === p.value,
									disabled: Boolean(p.disabled || opt.disabled),
									invalid: p.invalid,
								},
								{ select: () => on.change?.({ value: opt.value }) },
							),
						),
						p.children,
					),
			),
})

// ---------------------------------------------------------------------------
// Switch
// ---------------------------------------------------------------------------

export interface SwitchProps {
	readonly checked?: boolean | undefined
	readonly disabled?: boolean | undefined
	readonly size?: "sm" | "default" | undefined
	readonly label?: string | undefined
	readonly description?: string | undefined
	readonly ariaLabel?: string | undefined
}

export const Switch = kitComponent<
	SwitchProps,
	{ readonly change: Schema.Struct<{ readonly checked: typeof Schema.Boolean }> }
>({
	name: "Switch",
	events: { change: Schema.Struct({ checked: Schema.Boolean }) },
	// The system draws a switch with its words, reads those out and has one size, so any other stays the kit's.
	native: (h, p, on) =>
		p.label === undefined || (p.ariaLabel ?? p.label) !== p.label || p.size === "sm"
			? undefined
			: h.toggle
					.label(p.label)
					.detail(p.description)
					.checked(Boolean(p.checked))
					.disabled(Boolean(p.disabled))
					.on("change", ({ checked }) => on.change?.({ checked })),
	view: (h, p, on) => {
		const checked = Boolean(p.checked)
		const size = p.size ?? "default"
		let el = h.pressable
			.style(kitStyles.switchRow)
			.disabled(Boolean(p.disabled))
			.selected(checked)
			.label(p.ariaLabel ?? p.label ?? "Toggle")
		if (on.change) el = el.on("press", () => on.change?.({ checked: !checked }))
		return el.children(
			(p.label !== undefined || p.description !== undefined) &&
				h.box
					.style(kitStyles.stack({ gap: 0 }))
					.children(
						p.label !== undefined && h.text.style(kitStyles.text({ role: "label" })).children(p.label),
						p.description !== undefined && h.text.style(kitStyles.text({ role: "xs", tone: "muted" })).children(p.description),
					),
			h.box
				.style(kitStyles.switchTrack({ size, checked }))
				.children(h.box.style(kitStyles.switchThumb({ size }))),
		)
	},
})

// ---------------------------------------------------------------------------
// Slider
// ---------------------------------------------------------------------------

export const SliderValue = kitComponent<{ readonly text: string }>({
	name: "SliderValue",
	view: (h, p) => h.text.style(kitStyles.text({ role: "xs", tone: "muted", numeric: true })).children(p.text),
})

export interface SliderProps {
	readonly value?: number | undefined
	readonly min?: number | undefined
	readonly max?: number | undefined
	readonly step?: number | undefined
	readonly label?: string | undefined
	readonly valueText?: string | undefined
	readonly showValue?: boolean | undefined
	readonly disabled?: boolean | undefined
}

export const Slider = kitComponent<
	SliderProps,
	{ readonly change: Schema.Struct<{ readonly value: typeof Schema.Finite }> }
>({
	name: "Slider",
	events: { change: Schema.Struct({ value: Schema.Finite }) },
	view: (h, p, on) => {
		const min = p.min ?? 0
		const max = p.max ?? 100
		const val = p.value ?? min
		let el = h.input
			.kind("range")
			.label(p.label ?? "Slider")
			.disabled(Boolean(p.disabled))
			.min(String(min))
			.max(String(max))
			.step(p.step ?? 1)
			.value(String(val))
			.style(kitLayouts.fullWidth)
		if (on.change) el = el.on("change", ({ value }) => on.change?.({ value: Number(value) }))
		return h.box
			.style(kitStyles.progressRoot)
			.children(
				(p.label !== undefined || p.showValue || p.valueText !== undefined) &&
					h.box
						.style(kitStyles.progressHeader)
						.children(
							p.label !== undefined && Label({ text: p.label, disabled: p.disabled }),
							(p.showValue || p.valueText !== undefined) && SliderValue({ text: p.valueText ?? String(val) }),
						),
				el,
			)
	},
})

// ---------------------------------------------------------------------------
// NumberField
// ---------------------------------------------------------------------------

export interface NumberFieldProps {
	readonly value: number
	readonly min?: number | undefined
	readonly max?: number | undefined
	readonly step?: number | undefined
	readonly label?: string | undefined
	readonly size?: InputSize | undefined
	readonly disabled?: boolean | undefined
	readonly invalid?: boolean | undefined
	readonly children?: KitNode<any> | undefined
}

function clampNumber(value: number, min?: number, max?: number): number {
	let v = value
	if (min !== undefined) v = Math.max(min, v)
	if (max !== undefined) v = Math.min(max, v)
	return v
}

function decimals(value: number): number {
	const [digits = "", exponent = "0"] = String(value).split("e")
	return Math.max(0, (digits.split(".")[1]?.length ?? 0) - Number(exponent))
}

/** Rounds away binary drift so three 0.1 steps read 0.3 rather than 0.30000000000000004. */
function stepNumber(value: number, delta: number, min?: number, max?: number): number {
	const digits = Math.min(100, Math.max(decimals(value), decimals(delta)))
	return clampNumber(Number((value + delta).toFixed(digits)), min, max)
}

export const NumberFieldGroup = kitComponent<{ readonly invalid?: boolean | undefined; readonly children?: KitNode<any> | undefined }>({
	name: "NumberFieldGroup",
	view: (h, p) => h.box.style(kitStyles.inputGroup({ invalid: Boolean(p.invalid) })).children(p.children),
})

export const NumberFieldDecrement = kitComponent<
	{ readonly disabled?: boolean | undefined; readonly size?: InputSize | undefined },
	{ readonly press: typeof Schema.Void }
>({
	name: "NumberFieldDecrement",
	events: { press: Schema.Void },
	view: (_, p, on) =>
		Button(
			{
				variant: "ghost",
				size: p.size === "sm" ? "icon-sm" : p.size === "lg" ? "icon-lg" : "icon",
				label: "−",
				ariaLabel: "Decrement",
				disabled: p.disabled,
			},
			on,
		),
})

export const NumberFieldIncrement = kitComponent<
	{ readonly disabled?: boolean | undefined; readonly size?: InputSize | undefined },
	{ readonly press: typeof Schema.Void }
>({
	name: "NumberFieldIncrement",
	events: { press: Schema.Void },
	view: (_, p, on) =>
		Button(
			{
				variant: "ghost",
				size: p.size === "sm" ? "icon-sm" : p.size === "lg" ? "icon-lg" : "icon",
				label: "+",
				ariaLabel: "Increment",
				disabled: p.disabled,
			},
			on,
		),
})

export const NumberFieldInput = kitComponent<
	{
		readonly value: number
		readonly min?: number | undefined
		readonly max?: number | undefined
		readonly step?: number | undefined
		readonly label?: string | undefined
		readonly disabled?: boolean | undefined
	},
	{ readonly change: Schema.Struct<{ readonly value: typeof Schema.Finite }> }
>({
	name: "NumberFieldInput",
	events: { change: Schema.Struct({ value: Schema.Finite }) },
	view: (_, p, on) =>
		Input(
			{
				kind: "number",
				unstyled: true,
				label: p.label ?? "Number",
				value: String(p.value),
				min: p.min !== undefined ? String(p.min) : undefined,
				max: p.max !== undefined ? String(p.max) : undefined,
				step: p.step,
				disabled: p.disabled,
				style: kitLayouts.growFill,
			},
			{
				// A blank or below-minimum draft may still be mid-edit ("1" on the way to "15").
				change: ({ value }) => {
					const parsed = Number(value)
					if (value.trim() === "" || !Number.isFinite(parsed) || (p.min !== undefined && parsed < p.min)) {
						return undefined
					}
					return on.change?.({ value: clampNumber(parsed, p.min, p.max) })
				},
			},
		),
})

export const NumberField = kitComponent<
	NumberFieldProps,
	{ readonly change: Schema.Struct<{ readonly value: typeof Schema.Finite }> }
>({
	name: "NumberField",
	events: { change: Schema.Struct({ value: Schema.Finite }) },
	view: (h, p, on) => {
		const step = p.step ?? 1
		const canDec = !p.disabled && (p.min === undefined || p.value > p.min)
		const canInc = !p.disabled && (p.max === undefined || p.value < p.max)
		return h.box
			.style(kitStyles.field)
			.children(
				p.label !== undefined && Label({ text: p.label, disabled: p.disabled }),
				p.children ??
					NumberFieldGroup({
						invalid: p.invalid,
						children: [
							NumberFieldDecrement(
								{ disabled: !canDec, size: p.size },
								{ press: () => on.change?.({ value: stepNumber(p.value, -step, p.min, p.max) }) },
							),
							NumberFieldInput(
								{
									value: p.value,
									min: p.min,
									max: p.max,
									step,
									label: p.label,
									disabled: p.disabled,
								},
								{ change: (e) => on.change?.(e) },
							),
							NumberFieldIncrement(
								{ disabled: !canInc, size: p.size },
								{ press: () => on.change?.({ value: stepNumber(p.value, step, p.min, p.max) }) },
							),
						],
					}),
			)
	},
})

// ---------------------------------------------------------------------------
// OTPField
// ---------------------------------------------------------------------------

export const OTPFieldSeparator = kitComponent<{ readonly symbol?: string | undefined }>({
	name: "OTPFieldSeparator",
	view: (h, p) => h.text.style(kitStyles.text({ role: "body", tone: "muted" })).children(p.symbol ?? "–"),
})

export interface OTPFieldProps {
	readonly value: string
	readonly length?: number | undefined
	readonly groupSize?: number | undefined
	readonly label?: string | undefined
	readonly disabled?: boolean | undefined
	readonly invalid?: boolean | undefined
}

export const OTPField = kitComponent<
	OTPFieldProps,
	{
		readonly change: Schema.Struct<{ readonly value: typeof Schema.String }>
		readonly complete: Schema.Struct<{ readonly value: typeof Schema.String }>
	}
>({
	name: "OTPField",
	events: {
		change: Schema.Struct({ value: Schema.String }),
		complete: Schema.Struct({ value: Schema.String }),
	},
	view: (h, p, on) => {
		const length = Math.max(1, Math.min(12, p.length ?? 6))
		const chars = p.value.slice(0, length)
		const activeIdx = Math.min(chars.length, length - 1)
		const slots: NoTextContent<any>[] = []
		for (let i = 0; i < length; i++) {
			if (p.groupSize && i > 0 && i % p.groupSize === 0) {
				slots.push(OTPFieldSeparator({ key: `sep-${i}` }))
			}
			const ch = chars[i] ?? ""
			slots.push(
				h.box
					.key(`slot-${i}`)
					.style(kitStyles.otpSlot({ active: !p.disabled && i === activeIdx, invalid: Boolean(p.invalid) }))
					.children(h.text(ch || "·")),
			)
		}
		return h.box
			.style(kitStyles.field)
			.children(
				p.label !== undefined && Label({ text: p.label, disabled: p.disabled }),
				h.box.style(kitStyles.stack({ axis: "horizontal", gap: 2, align: "center" })).children(slots),
				Input(
					{
						label: p.label ?? "Verification code",
						placeholder: `Enter ${length}-digit code`,
						value: chars,
						maxLength: length,
						disabled: p.disabled,
						invalid: p.invalid,
						mono: true,
						size: "sm",
					},
					{
						change: ({ value }) => {
							const cleaned = value.slice(0, length)
							if (cleaned.length === length && on.complete) return on.complete({ value: cleaned })
							return on.change?.({ value: cleaned })
						},
					},
				),
			)
	},
})

// ---------------------------------------------------------------------------
// Calendar & DatePicker (pure ISO YYYY-MM-DD, zero external deps, Web + SwiftUI)
// ---------------------------------------------------------------------------

const MONTH_NAMES = [
	"January",
	"February",
	"March",
	"April",
	"May",
	"June",
	"July",
	"August",
	"September",
	"October",
	"November",
	"December",
] as const

const WEEKDAYS = ["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"] as const

function pad2(n: number): string {
	return n < 10 ? `0${n}` : String(n)
}

export function formatIsoDate(year: number, month: number, day: number): string {
	return `${year}-${pad2(month)}-${pad2(day)}`
}

export function parseIsoDate(iso?: string | null): { year: number; month: number; day: number } | null {
	if (!iso) return null
	const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso.trim())
	if (!m) return null
	const year = Number(m[1])
	const month = Number(m[2])
	const day = Number(m[3])
	if (month < 1 || month > 12 || day < 1 || day > 31) return null
	return { year, month, day }
}

function shiftMonth(year: number, month: number, delta: number): { year: number; month: number } {
	const idx = year * 12 + (month - 1) + delta
	const nextYear = Math.floor(idx / 12)
	const nextMonth = ((idx % 12) + 12) % 12 + 1
	return { year: nextYear, month: nextMonth }
}

function daysInMonth(year: number, month: number): number {
	return new Date(Date.UTC(year, month, 0)).getUTCDate()
}

export interface CalendarProps {
	/** Displayed month as `YYYY-MM` (defaults to the month of `value`, then `today`, then the current date). */
	readonly month?: string | undefined
	/** Selected ISO date `YYYY-MM-DD`. */
	readonly value?: string | null | undefined
	/** Optional range end ISO date `YYYY-MM-DD`. */
	readonly rangeEnd?: string | null | undefined
	/** Today ISO date `YYYY-MM-DD` for subtle highlight. */
	readonly today?: string | undefined
	readonly min?: string | undefined
	readonly max?: string | undefined
	readonly disabled?: boolean | undefined
}

export const Calendar = kitComponent<
	CalendarProps,
	{
		readonly select: Schema.Struct<{ readonly date: typeof Schema.String }>
		readonly monthChange: Schema.Struct<{ readonly month: typeof Schema.String }>
	}
>({
	name: "Calendar",
	events: {
		select: Schema.Struct({ date: Schema.String }),
		monthChange: Schema.Struct({ month: Schema.String }),
	},
	view: (h, p, on) => {
		const parsedMonth = p.month ? parseIsoDate(`${p.month}-01`) : null
		const now = new Date()
		const { year, month } = parsedMonth ??
			parseIsoDate(p.value) ??
			parseIsoDate(p.today) ?? { year: now.getFullYear(), month: now.getMonth() + 1 }
		const firstDow = new Date(Date.UTC(year, month - 1, 1)).getUTCDay()
		const totalDays = daysInMonth(year, month)
		const prev = shiftMonth(year, month, -1)
		const next = shiftMonth(year, month, 1)
		const prevDays = daysInMonth(prev.year, prev.month)

		const cells: { iso: string; day: number; outside: boolean }[] = []
		for (let i = firstDow - 1; i >= 0; i--) {
			const day = prevDays - i
			cells.push({ iso: formatIsoDate(prev.year, prev.month, day), day, outside: true })
		}
		for (let d = 1; d <= totalDays; d++) {
			cells.push({ iso: formatIsoDate(year, month, d), day: d, outside: false })
		}
		let nextDay = 1
		while (cells.length % 7 !== 0) {
			cells.push({ iso: formatIsoDate(next.year, next.month, nextDay), day: nextDay, outside: true })
			nextDay++
		}

		const rangeStart = p.value && p.rangeEnd ? (p.value <= p.rangeEnd ? p.value : p.rangeEnd) : null
		const rangeStop = p.value && p.rangeEnd ? (p.value <= p.rangeEnd ? p.rangeEnd : p.value) : null

		return h.box
			.label(`${MONTH_NAMES[month - 1]} ${year}`)
			.style(kitStyles.calendar)
			.children(
				h.box
					.style(kitStyles.stack({ axis: "horizontal", justify: "between", align: "center", gap: 2 }))
					.children(
						Button(
							{
								variant: "outline",
								size: "icon-sm",
								label: "‹",
								ariaLabel: "Previous month",
								disabled: p.disabled,
							},
							{
								press: () => on.monthChange?.({ month: `${prev.year}-${pad2(prev.month)}` }),
							},
						),
						h.text
							.style(kitStyles.text({ role: "label", weight: "semibold" }))
							.children(`${MONTH_NAMES[month - 1]} ${year}`),
						Button(
							{
								variant: "outline",
								size: "icon-sm",
								label: "›",
								ariaLabel: "Next month",
								disabled: p.disabled,
							},
							{
								press: () => on.monthChange?.({ month: `${next.year}-${pad2(next.month)}` }),
							},
						),
					),
				h.box
					.style(kitStyles.calendarGrid)
					.children(
						WEEKDAYS.map((wd) =>
							h.box
								.key(`wd-${wd}`)
								.style(kitStyles.stack({ align: "center", justify: "center" }))
								.children(h.text.style(kitStyles.text({ role: "xs", tone: "muted", align: "center" })).children(wd)),
						),
					),
				h.box
					.style(kitStyles.calendarGrid)
					.children(
						cells.map((cell) => {
							const outOfBounds =
								Boolean(p.disabled) ||
								(p.min !== undefined && cell.iso < p.min) ||
								(p.max !== undefined && cell.iso > p.max)
							const isSelected = cell.iso === p.value || cell.iso === p.rangeEnd
							const inRange =
								!isSelected && rangeStart !== null && rangeStop !== null && cell.iso > rangeStart && cell.iso < rangeStop
							const state = isSelected
								? "selected"
								: inRange
									? "inRange"
									: cell.outside
										? "outside"
										: cell.iso === p.today
											? "today"
											: "default"
							let btn = h.pressable
								.key(cell.iso)
								.label(cell.iso)
								.disabled(outOfBounds)
								.selected(isSelected)
								.style(kitStyles.calendarDay({ state }))
							if (on.select) btn = btn.on("press", () => on.select?.({ date: cell.iso }))
							return btn.children(h.text(String(cell.day)))
						}),
					),
			)
	},
})

export interface DatePickerProps {
	readonly value?: string | null | undefined
	readonly month?: string | undefined
	readonly open?: boolean | undefined
	readonly label?: string | undefined
	readonly placeholder?: string | undefined
	readonly min?: string | undefined
	readonly max?: string | undefined
	readonly today?: string | undefined
	readonly clearable?: boolean | undefined
	readonly disabled?: boolean | undefined
	readonly invalid?: boolean | undefined
	readonly size?: InputSize | undefined
}

export const DatePicker = kitComponent<
	DatePickerProps,
	{
		readonly openChange: Schema.Struct<{ readonly open: typeof Schema.Boolean }>
		readonly change: Schema.Struct<{ readonly value: Schema.NullOr<typeof Schema.String> }>
		readonly monthChange: Schema.Struct<{ readonly month: typeof Schema.String }>
	}
>({
	name: "DatePicker",
	events: {
		openChange: Schema.Struct({ open: Schema.Boolean }),
		change: Schema.Struct({ value: Schema.NullOr(Schema.String) }),
		monthChange: Schema.Struct({ month: Schema.String }),
	},
	view: (h, p, on) => {
		const isOpen = Boolean(p.open)
		return h.box
			.style(kitStyles.field)
			.on("dismiss", () => (isOpen ? on.openChange?.({ open: false }) : undefined))
			.children(
				p.label !== undefined && Label({ text: p.label, disabled: p.disabled }),
				h.box
					.style(kitStyles.stack({ axis: "horizontal", gap: 2, align: "center" }))
					.children(
						h.pressable
							.label([p.label, p.value].filter(Boolean).join(", ") || (p.placeholder ?? "Pick a date"))
							.disabled(Boolean(p.disabled))
							.expanded(isOpen)
							.style(
								kitStyles.selectTrigger({ size: p.size ?? "default", invalid: Boolean(p.invalid) }),
								kitLayouts.growFill,
							)
							.on("press", () => on.openChange?.({ open: !isOpen }))
							.children(
								h.text
									.style(kitStyles.text({ role: "sm", tone: p.value ? "default" : "muted" }))
									.children(p.value ?? p.placeholder ?? "Pick a date"),
								h.text.style(kitStyles.text({ role: "xs", tone: "muted" })).children(isOpen ? "▴" : "▾"),
							),
						p.clearable &&
							Boolean(p.value) &&
							Button(
								{ variant: "ghost", size: "sm", label: "Clear", disabled: p.disabled },
								{ press: () => on.change?.({ value: null }) },
							),
					),
				isOpen &&
					Calendar(
						{
							month: p.month,
							value: p.value,
							today: p.today,
							min: p.min,
							max: p.max,
							disabled: p.disabled,
						},
						{
							select: ({ date }) => on.change?.({ value: date }),
							monthChange: (e) => on.monthChange?.(e),
						},
					),
			)
	},
})
