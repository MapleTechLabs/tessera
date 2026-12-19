import { buttonBody } from "../Button.ts"
import { control } from "./control.ts"
import { Icon } from "./content.ts"

/** Preserve the fluent button's extra parts around the shared label-only button. */
export const FluentButton = control("button", (h, p, on) => {
	const disabled = !!p.disabled || !!p.loading
	const press = () => on.press?.({})
	if (
		!p.icon &&
		!p.trailingIcon &&
		!p.loading &&
		!p.detail &&
		!p.shortcut &&
		!p.removable &&
		!p.selected &&
		!p.toggle &&
		!p.variant
	)
		return buttonBody(h, p.label ?? "", disabled, press)
	const button = h.pressable
		.disabled(disabled)
		.selected(p.toggle || p.variant === "chip" ? !!p.selected : p.selected)
		.styleRole(p.variant)
		.label(p.label)
		.on("press", press)
		.children(
			h.box
				.axis("horizontal")
				.align("center")
				.gap(6)
				.children(
					p.loading ? h.text("…") : !!p.icon && Icon({ name: p.icon }),
					!p.iconOnly && h.text(p.label),
					!!p.detail && h.text(p.detail),
					!!p.trailingIcon && Icon({ name: p.trailingIcon }),
					!!p.shortcut && h.text.mono().children(p.shortcut),
				),
		)
	return p.removable
		? h.box.axis("horizontal").children(
				button,
				h.pressable
					.label("Remove")
					.disabled(disabled)
					.on("press", () => on.remove?.({}))
					.children(h.text("×")),
			)
		: button
})
