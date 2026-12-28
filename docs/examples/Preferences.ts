import { UiSchema } from "@effect/ui"
import { Button, Card, CardPanel, CardTitle, kit, Switch } from "@mapletechlabs/tessera/kit"
import { Schema } from "effect"

const Msg = UiSchema.TaggedEnum({
	SetSync: { checked: Schema.Boolean },
	Save: {},
})

export const Preferences = kit
	.screen({
		name: "Preferences",
		props: Schema.Struct({}),
		model: Schema.Struct({ sync: Schema.Boolean, saved: Schema.Boolean }),
		message: Msg,
	})
	.make({
		init: () => ({ sync: true, saved: false }),
		update: {
			SetSync: ($, { checked }) => $.evolve({ sync: checked, saved: false }),
			Save: ($) => $.evolve({ saved: true }),
		},
		view: (_, m) =>
			Card({
				children: CardPanel({
					children: [
						CardTitle({ text: "Workspace Preferences" }),
						Switch(
							{ label: "Sync across devices", checked: m.sync },
							{ change: ({ checked }) => Msg.SetSync({ checked }) },
						),
						Button(
							{ label: m.saved ? "Saved" : "Save changes", size: "sm", disabled: m.saved },
							{ press: () => Msg.Save() },
						),
					],
				}),
			}),
	})
