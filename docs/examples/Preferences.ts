import { UiSchema } from "@effect/ui"
import { ui, UiToggle, uiStyles } from "@mapletechlabs/tessera/ui/style"
import { Schema } from "effect"

const Msg = UiSchema.TaggedEnum({
  SetSync: { checked: Schema.Boolean },
  Save: {},
})

export const Preferences = ui.screen({
  name: "Preferences",
  props: Schema.Struct({}),
  model: Schema.Struct({ sync: Schema.Boolean, saved: Schema.Boolean }),
  message: Msg,
}).make({
  init: () => ({ sync: true, saved: false }),
  update: {
    SetSync: ($, { checked }) => $.evolve({ sync: checked, saved: false }),
    Save: ($) => $.evolve({ saved: true }),
  },
  view: (h, m) =>
    h.box.style(uiStyles.card).children(
      h.text.style(uiStyles.text({ role: "title" })).children("Workspace Preferences"),
      UiToggle.render(h, {
        key: "sync",
        props: { label: "Sync across devices", checked: m.sync },
        onEmit: { Changed: ({ checked }) => Msg.SetSync({ checked }) },
      }),
      h.pressable
        .style(uiStyles.button({ variant: "primary", size: "small" }))
        .disabled(m.saved)
        .on("press", Msg.Save())
        .children(h.text(m.saved ? "Saved" : "Save changes")),
    ),
})
