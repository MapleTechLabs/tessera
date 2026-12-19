import { component } from "@mapletechlabs/tessera"
import { Schema } from "effect"

/** The same view runs on every host that supports Tessera's five primitives. */
export const Button = component({
	props: { label: Schema.String, disabled: Schema.optional(Schema.Boolean) },
	events: { press: Schema.Void },
	view: (h, props, emit) =>
		h.pressable
			.disabled(props.disabled ?? false)
			.on("press", emit.press)
			.children(h.text(props.label)),
})
