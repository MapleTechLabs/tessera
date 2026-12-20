import { component, type Builders } from "@mapletechlabs/tessera"
import { Schema } from "effect"
import { hazelStyles } from "./style/hazel/index.ts"

export function buttonBody<M>(h: Builders<M>, label: string, disabled: boolean, press: () => M | undefined) {
	return h.pressable
		.style(hazelStyles.button({ variant: "primary" }))
		.disabled(disabled)
		.on("press", press)
		.children(h.text(label))
}

/** The same view runs on every host that supports Tessera's five primitives. */
export const Button = component({
	props: { label: Schema.String, disabled: Schema.optional(Schema.Boolean) },
	events: { press: Schema.Void },
	view: (h, props, emit) => buttonBody(h, props.label, props.disabled ?? false, emit.press),
})
