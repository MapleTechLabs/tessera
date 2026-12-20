import { buttonBody } from "../Button.ts"
import { hazelStyles } from "../style/hazel/index.ts"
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
		!p.variant &&
		!p.size &&
		!p.iconOnly &&
		!p.circle
	)
		return buttonBody(h, p.label ?? "", disabled, press)
	const button = h.pressable
		.style(
			hazelStyles.button({
				variant: p.variant ?? "primary",
				size: p.size ?? "regular",
				...(p.iconOnly ? { iconOnly: true } : {}),
				...(p.circle ? { circle: true } : {}),
			}),
		)
		.disabled(disabled)
		.selected(p.toggle || p.variant === "chip" ? !!p.selected : p.selected)
		.label(p.label)
		.on("press", press)
		.children(
			p.loading ? h.text("…") : !!p.icon && Icon({ name: p.icon }),
			!p.iconOnly && h.text(p.label),
			!!p.detail && h.text.style(hazelStyles.text({ role: "caption", tone: "muted" })).children(p.detail),
			!!p.trailingIcon && Icon({ name: p.trailingIcon }),
			!!p.shortcut && h.text.style(hazelStyles.text({ role: "kbd", tone: "muted" })).children(p.shortcut),
		)
	return p.removable
		? h.box.style(hazelStyles.stack({ axis: "horizontal", density: "tight", align: "center" })).children(
				button,
				h.pressable
					.style(hazelStyles.button({ variant: "quiet", size: "xsmall", iconOnly: true, circle: true }))
					.label("Remove")
					.disabled(disabled)
					.on("press", () => on.remove?.({}))
					.children(h.text("×")),
			)
		: button
})
