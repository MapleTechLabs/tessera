/**
 * Main Docs — Host Component Mapping Guide (`host-mapping.html`).
 */
import { renderPage, type TocItem } from "../layout.ts"
import { cls, uiStyles } from "../theme-data.ts"
import { apiTable, callout, codeTabs, demoCard, inlineCode, section } from "../ui.ts"

const toc: TocItem[] = [
	{ id: "contract", label: "HostComponent.Service" },
	{ id: "shared-logic", label: "Shared State Machines & Layer Kits" },
	{ id: "extend-primitives", label: "extendPrimitives & Web Extensions" },
	{ id: "swiftui-register", label: "SwiftUI TesseraHost.register(...)" },
	{ id: "node-context", label: "TesseraElement Reference" },
	{ id: "ui-apple", label: "UiPortableLayer vs UiAppleLayer" },
]

export const buildDocsHostMapping = (): string => {
	const contractSection = section(
		"contract",
		"HostComponent.Service",
		"Built directly on <code class=\"ic\">@effect/ui</code>'s <code class=\"ic\">Feature.Service</code> and Effect <code class=\"ic\">Layer</code> DI, <code class=\"ic\">HostComponent.Service</code> lets you declare a cross-platform component contract once — with Effect Schema <code class=\"ic\">props</code>, typed <code class=\"ic\">events</code>, optional typed <code class=\"ic\">slots</code>, and universal <code class=\"ic\">stylePropsFields</code>.",
		codeTabs([
			{
				label: "Contract (TypeScript)",
				lang: "ts",
				code: `import { UiSchema } from "@effect/ui"
import { HostComponent } from "@mapletechlabs/tessera"
import { stylePropsFields } from "@mapletechlabs/tessera/style"
import { Schema } from "effect"

export class UiToggle extends HostComponent.Service<UiToggle>()("UiToggle", {
  props: Schema.Struct({
    label: Schema.String,
    checked: Schema.Boolean,
    disabled: Schema.optional(Schema.Boolean),
    ...stylePropsFields, // adds optional style, theme, and group props!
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
  slots: ["body", "footer"] as const, // typed NoTextInput slots (optional at call site)
}) {}`,
			},
		]) +
			callout(
				"success",
				"Compile-time guardrails built in",
				`<code class="ic">HostComponent.Service.render(h, ...)</code> rejects raw unboxed text in slots (<code class="ic">NoTextInput</code>), forbids dead <code class="ic">onEmit</code> handlers when <code class="ic">events</code> is omitted, and automatically defaults <code class="ic">fallback</code> to <code class="ic">null</code> when provided synchronously via <code class="ic">Layer</code>.`,
			),
	)

	const sharedLogicSection = section(
		"shared-logic",
		"Shared State Machines & Layer Kits",
		"Share update logic across hosts with <code class=\"ic\">@effect/ui</code>'s <code class=\"ic\">Component.define(...).logic(...)</code>, then bind either a portable 5-primitive view or a native extended-primitive view via <code class=\"ic\">toLayer(...)</code> and compose entire host kits with <code class=\"ic\">HostComponent.layer(...)</code>.",
		codeTabs([
			{
				label: "Shared Logic + Portable Layer",
				lang: "ts",
				code: `import { Component, UiSchema } from "@effect/ui"
import { HostComponent, screen } from "@mapletechlabs/tessera"
import { uiStyles } from "@mapletechlabs/tessera/ui/style"
import { Schema } from "effect"

// 1. Write the state machine once (host-independent)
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

// 2. Portable 5-primitive implementation (works on Web & SwiftUI out of the box)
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

// 3. Compose a complete host kit Layer
export const PortableKit = HostComponent.layer(
  UiToggle.toLayer(PortableToggle),
  UiSheet.toLayer(PortableSheet),
)`,
			},
		]),
	)

	const extendSection = section(
		"extend-primitives",
		"extendPrimitives & extendWebPrimitives",
		"Keep all 5 core primitives intact while adding custom native or DOM tags using <code class=\"ic\">extendPrimitives(...)</code>. On Web, pair them with <code class=\"ic\">extendWebPrimitives([...])</code> so custom renderers compose cleanly without mutating any globals.",
		codeTabs([
			{
				label: "Extended Vocabulary (TS)",
				lang: "ts",
				code: `import { defineElement, extendPrimitives, flag, text, value } from "@mapletechlabs/tessera"
import { Schema } from "effect"

// Adds appleToggle, appleSheet, appleMenu & appleDatePicker alongside box/text/pressable/image/input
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
  appleDatePicker: defineElement({
    props: { label: text, value: text, min: text, max: text, disabled: flag },
    events: { change: Schema.Struct({ value: Schema.String }) },
  }),
})

// Attach the exact same shared ToggleLogic to the native tag!
const AppleToggle = UiAppleElements.component(ToggleLogic).make({
  view: (h) =>
    h.appleToggle
      .theme(h.props.theme)
      .style(h.props.style)
      .label(h.props.label)
      .checked(h.props.checked)
      .disabled(h.props.disabled ?? false)
      .on("change", ({ checked }) => ToggleMsg.Toggled({ checked })),
})`,
			},
			{
				label: "Custom Web Primitive",
				lang: "ts",
				code: `import { WebHost } from "@mapletechlabs/tessera/web/host"
import { definePrimitive, extendWebPrimitives, send } from "@mapletechlabs/tessera/web/primitives"
import { Layer } from "effect"

const webNativeToggle = definePrimitive("nativeToggle", ({ outer, self }) => {
  const wrap = outer("label")
  const input = document.createElement("input")
  input.type = "checkbox"
  input.setAttribute("role", "switch")
  const span = document.createElement("span")
  wrap.append(input, span)

  const prim = self(wrap, (key, val) => {
    if (key === "label") span.textContent = String(val ?? "")
    if (key === "checked") input.checked = Boolean(val)
  })
  input.addEventListener("change", () => send(prim, "change", { checked: input.checked }))
  return prim
})

// Layer-scoped: overrides or extends the 5 built-in Web primitives with zero globals
const webLayer = WebHost.layer().pipe(
  Layer.provide(extendWebPrimitives([webNativeToggle])),
)`,
			},
		]),
	)

	const swiftSection = section(
		"swiftui-register",
		"SwiftUI TesseraHost.register(...)",
		"On iOS 18+ and macOS 15+, chain <code class=\"ic\">host.register(\"tag\") { ctx in ... }</code> on your <code class=\"ic\">TesseraHost</code> to render any custom or built-in tag with genuine SwiftUI controls while preserving Tessera's scoped themes, styles, slots, and wire v2 events.",
		codeTabs([
			{
				label: "SwiftUI Registration",
				lang: "swift",
				code: `import SwiftUI
import Tessera

let host = TesseraHost(send: sendToJS)
  .register("appleToggle") { ctx in
    SwiftUI.Toggle(ctx.string("label"), isOn: Binding(
      get: { ctx.bool("checked") },
      set: { ctx.emit("change", ["checked": $0]) }
    ))
    .disabled(ctx.isDisabled)
    .modifier(ctx.surface)
  }
  .register("appleSheet") { ctx in
    Color.clear.frame(width: 0, height: 0)
      .sheet(isPresented: Binding(
        get: { ctx.bool("open") },
        set: { if !$0 && !ctx.bool("persistent") { ctx.emit("dismiss") } }
      )) {
        VStack(alignment: .leading, spacing: ctx.space("3") ?? 12) {
          if !ctx.string("title").isEmpty {
            Text(ctx.string("title")).font(.headline)
          }
          ctx.children
          if ctx.hasSlot("footer") {
            Divider()
            ctx.slot("footer")
          }
        }
        .padding(ctx.space("4") ?? 16)
        .interactiveDismissDisabled(ctx.bool("persistent"))
        .modifier(ctx.surface)
      }
  }
  .register("appleDatePicker") { ctx in
    SwiftUI.DatePicker(
      ctx.string("label"),
      selection: dateBinding(ctx.string("value")) { iso in
        ctx.emit("change", ["value": iso])
      },
      displayedComponents: .date
    )
    .disabled(ctx.isDisabled)
    .modifier(ctx.surface)
  }`,
			},
		]),
	)

	const contextSection = section(
		"node-context",
		"TesseraElement Reference",
		"Every <code class=\"ic\">host.register(...)</code> closure receives a <code class=\"ic\">@MainActor TesseraElement</code> with typed accessors for props, active scoped theme tokens, child/slot views, wire events, and Tessera's style modifiers.",
		apiTable(
			["Member", "Type", "Purpose"],
			[
				[inlineCode("ctx.string(key) / bool(key) / number(key) / int(key)"), "Typed accessors", "Read decoded wire v2 props from `node.props` safely."],
				[inlineCode("ctx.isDisabled / ctx.isSelected / ctx.states"), "States", "What is happening to the element: selected, disabled, hover, press and focus."],
				[inlineCode("ctx.style / ctx.textStyle"), inlineCode("TesseraStyle / TesseraTextStyle"), "The resolved style, with tokens looked up and conditions decided, and the type inherited from the elements around it."],
				[inlineCode("ctx.node"), inlineCode("TesseraNode"), "The element's observable node: its props, events, children and parent. A view is drawn again only when something it reads changes."],
				[inlineCode("ctx.color(name) / space(name) / radius(name) / duration(name)"), "Scoped theme lookups", "Resolve active scoped theme tokens (including nested `.theme(...)` overrides)."],
				[inlineCode("ctx.children"), inlineCode("some View"), "Renders all direct non-slot children inside your SwiftUI container."],
				[inlineCode("ctx.slot(name) / ctx.hasSlot(name)"), "Named slots", "Conditionally check and render named `ts:slot` children (`body`, `footer`, etc.)."],
				[inlineCode("ctx.emit(event, payload)"), inlineCode("Void"), "Fires a wire v2 event back to `native.receive` when the script listens to it."],
				[inlineCode("ctx.surface"), inlineCode("some ViewModifier"), "Applies any Tessera `.style(...)` attached to the element onto a native SwiftUI view."],
			],
		),
	)

	const livePreview = `<div data-ts="box" class="${cls(uiStyles.card)}" style="max-width:480px">
	<div class="row" style="justify-content:space-between">
		<span data-ts="text" class="${cls(uiStyles.text({ role: "headline" }))}">Tessera UI Settings</span>
		<span data-ts="box" class="${cls(uiStyles.badge({ tone: "accent", pill: true, size: "small" }))}">Layer Swappable</span>
	</div>
	<div data-ts="box" class="${cls(uiStyles.divider)}"></div>
	<button type="button" data-ts="pressable" data-toggle-row="" data-toggle-status="hm-toggle-state" aria-pressed="true" class="${cls(uiStyles.toggleRow)}" style="width:100%">
		<span data-ts="text" class="${cls(uiStyles.text({ role: "label" }))}">Native SwiftUI Toggle on iOS (<span id="hm-toggle-state">On</span>)</span>
		<span data-ts="box" data-toggle-track="" class="${cls(uiStyles.toggleTrack({ checked: true }))}"><span data-ts="box" class="${cls(uiStyles.toggleThumb)}"></span></span>
	</button>
	<div data-ts="box" class="${cls(uiStyles.stack({ density: "snug" }))}">
		<span data-ts="text" class="${cls(uiStyles.text({ role: "label" }))}">Reminder date (<span id="hm-date-out">2026-12-20</span>)</span>
		<input type="date" data-ts="input" data-date-input="" data-date-out="hm-date-out" class="${cls(uiStyles.input)}" value="2026-12-20">
	</div>
	<div class="row">
		<button type="button" data-ts="pressable" data-open-modal="hm-sheet-demo" class="${cls(uiStyles.button({ variant: "outline", size: "small" }))}">Open UiSheet</button>
	</div>
</div>
<dialog id="hm-sheet-demo" class="ui-sheet">
	<div data-ts="box" class="${cls(uiStyles.dialog)}" style="max-width:100%;border-bottom-left-radius:0;border-bottom-right-radius:0">
		<div class="row" style="justify-content:space-between">
			<span data-ts="text" class="${cls(uiStyles.text({ role: "title" }))}">About UiSheet</span>
			<button type="button" data-ts="pressable" data-close-modal="" class="${cls(uiStyles.button({ variant: "ghost", size: "xsmall", iconOnly: true }))}" aria-label="Close">×</button>
		</div>
		<span data-ts="text" class="${cls(uiStyles.text({ role: "body", tone: "muted" }))}">On Web this renders via the portable 5-primitive UiPortableLayer; on iOS it maps directly to SwiftUI .sheet via UiAppleLayer.</span>
		<div class="row" style="justify-content:flex-end">
			<button type="button" data-ts="pressable" data-close-modal="" class="${cls(uiStyles.button({ variant: "primary", size: "small" }))}">Done</button>
		</div>
	</div>
</dialog>`

	const uiAppleSection = section(
		"ui-apple",
		"UiPortableLayer vs UiAppleLayer",
		"Tessera UI ships four ready-made <code class=\"ic\">HostComponent.Service</code> controls (<code class=\"ic\">UiToggle</code>, <code class=\"ic\">UiSheet</code>, <code class=\"ic\">UiMenu</code>, <code class=\"ic\">UiDatePicker</code>) with both layers included out of the box.",
		demoCard({
			title: "One Screen, Two Host Layers",
			subtitle: "Interact with the portable controls below, then inspect how a single Layer swap targets native SwiftUI",
			badge: "UiAppleLayer",
			preview: livePreview,
			tabs: [
				{
					label: "Same Screen",
					lang: "ts",
					code: `import {
  UiAppleElements,
  UiAppleLayer,
  UiDatePicker,
  UiPortableLayer,
  UiSheet,
  UiToggle,
} from "@mapletechlabs/tessera/ui/style"

// Inside your screen view — zero platform imports or conditionals:
UiToggle.render(h, {
  key: "dark",
  props: { label: "Dark appearance", checked: m.dark },
  onEmit: { Changed: ({ checked }) => Msg.SetDark({ checked }) },
})
UiDatePicker.render(h, {
  key: "reminder",
  props: { label: "Reminder date", value: m.date },
  onEmit: { Changed: ({ value }) => Msg.SetDate({ value }) },
})
UiSheet.render(h, {
  key: "about",
  props: { open: m.sheetOpen, title: "About Tessera UI" },
  slots: { body: h.text("Powered by Tessera.") },
  onEmit: { Dismissed: () => Msg.CloseSheet() },
})

// Web:     Effect.provide(WebHost.layer()), Effect.provide(UiPortableLayer)
// SwiftUI: Effect.provide(NativeHost.layer.pipe(Layer.provide(nativeCapabilitiesLayer({
//            definitions: UiAppleElements.definitions
//          })))), Effect.provide(UiAppleLayer)`,
				},
			],
		}),
	)

	return renderPage({
		path: "host-mapping.html",
		title: "Host Component Mapping",
		eyebrow: "Main Docs · Core Guides",
		description:
			"Declare cross-platform component contracts with HostComponent.Service, share Effect UI state machines, extend the 5 core primitives, and map controls to real native SwiftUI or Web DOM via Layer DI.",
		section: "docs",
		toc,
		content:
			contractSection +
			sharedLogicSection +
			extendSection +
			swiftSection +
			contextSection +
			uiAppleSection,
	})
}
