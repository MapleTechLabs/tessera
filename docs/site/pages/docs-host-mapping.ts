/**
 * Main Docs: native controls and elements of your own (`host-mapping.html`).
 */
import { renderPage, type TocItem } from "../layout.ts"
import { apiTable, codeTabs, inlineCode, section } from "../ui.ts"

const toc: TocItem[] = [
	{ id: "native-view", label: "A native view beside the shared one" },
	{ id: "extend-primitives", label: "Elements of your own" },
	{ id: "swiftui-register", label: "SwiftUI TesseraHost.register(...)" },
	{ id: "node-context", label: "TesseraElement Reference" },
]

export const buildDocsHostMapping = (): string => {
	const nativeSection = section(
		"native-view",
		"A native view beside the shared one",
		"Tessera brings the system's own <code class=\"ic\">button</code>, <code class=\"ic\">picker</code>, <code class=\"ic\">search</code>, <code class=\"ic\">rows</code>, <code class=\"ic\">toggle</code>, <code class=\"ic\">stepper</code> and <code class=\"ic\">confirm</code>. A control of the kit names the one it becomes on an iPhone. Its props and events stay the same, so no page has to know.",
		codeTabs([
			{
				label: "Switch",
				lang: "ts",
				code: `import { kitComponent } from "@mapletechlabs/tessera/kit"

export const Switch = kitComponent<SwitchProps, typeof events>({
  name: "Switch",
  events,
  // Every host can draw this one.
  view: (h, p, on) =>
    h.pressable
      .selected(p.checked)
      .label(p.label)
      .on("press", () => on.change?.({ checked: !p.checked }))
      .children(/* a track and a thumb */),
  // An app of TesseraScript draws this one. Where it gives undefined, it draws the view.
  native: (h, p, on) =>
    h.toggle
      .label(p.label)
      .checked(p.checked)
      .on("change", ({ checked }) => on.change?.({ checked })),
})`,
			},
		]),
	)

	const extendSection = section(
		"extend-primitives",
		"Elements of your own",
		"Where neither will do, such as for a map, add an element with <code class=\"ic\">extendPrimitives(...)</code> and draw it once for each host. On the web that is <code class=\"ic\">WebPrimitives.layerExtend([...])</code>, and in SwiftUI <code class=\"ic\">host.register(...)</code>.",
		codeTabs([
			{
				label: "Vocabulary",
				lang: "ts",
				code: `import { defineElement, extendPrimitives, text, value } from "@mapletechlabs/tessera"
import { Schema } from "effect"

const Point = Schema.Struct({ lat: Schema.Number, lng: Schema.Number })

export const AppElements = extendPrimitives({
  map: defineElement({
    props: { label: text, center: value(Point) },
    events: { pick: Point },
  }),
})

// Screens made here have h.map beside h.box, h.text, h.pressable, h.image and h.input.
export const { screen } = AppElements`,
			},
			{
				label: "Web",
				lang: "ts",
				code: `import { WebHost } from "@mapletechlabs/tessera/web/host"
import { definePrimitive, WebPrimitives, send } from "@mapletechlabs/tessera/web/primitives"
import { Layer } from "effect"

const map = definePrimitive("map", ({ outer, self }) => {
  const node = outer("div")
  const view = createMap(node)
  const primitive = self(node, (key, value) => {
    if (key === "center") view.moveTo(value)
  })
  view.onClick((point) => send(primitive, "pick", point))
  return primitive
})

const webLayer = WebHost.layer().pipe(Layer.provide(WebPrimitives.layerExtend([map])))`,
			},
		]),
	)

	const swiftSection = section(
		"swiftui-register",
		"SwiftUI TesseraHost.register(...)",
		"On iOS 18+ and macOS 15+, chain <code class=\"ic\">host.register(\"tag\") { ctx in ... }</code> on your <code class=\"ic\">TesseraHost</code> to render any custom or built-in tag with genuine SwiftUI controls while preserving Tessera's scoped themes, styles, slots, and wire events.",
		codeTabs([
			{
				label: "SwiftUI Registration",
				lang: "swift",
				code: `import MapKit
import SwiftUI
import Tessera

let host = TesseraHost(send: sendToJS)
  .register("map") { ctx in
    PlaceMap(label: ctx.string("label"), center: ctx.node.props["center"]) { point in
      ctx.emit("pick", ["lat": point.latitude, "lng": point.longitude])
    }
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
				[inlineCode("ctx.string(key) / bool(key) / number(key) / int(key)"), "Typed accessors", "Read decoded wire props from `node.props` safely."],
				[inlineCode("ctx.isDisabled / ctx.isSelected / ctx.states"), "States", "What is happening to the element: selected, disabled, hover, press and focus."],
				[inlineCode("ctx.style / ctx.textStyle"), inlineCode("TesseraStyle / TesseraTextStyle"), "The resolved style, with tokens looked up and conditions decided, and the type inherited from the elements around it."],
				[inlineCode("ctx.node"), inlineCode("TesseraNode"), "The element's observable node: its props, events, children and parent. A view is drawn again only when something it reads changes."],
				[inlineCode("ctx.color(name) / space(name) / radius(name) / duration(name)"), "Scoped theme lookups", "Resolve active scoped theme tokens (including nested `.theme(...)` overrides)."],
				[inlineCode("ctx.children"), inlineCode("some View"), "Renders all direct non-slot children inside your SwiftUI container."],
				[inlineCode("ctx.slot(name) / ctx.hasSlot(name)"), "Named slots", "Conditionally check and render named `ts:slot` children (`body`, `footer`, etc.)."],
				[inlineCode("ctx.emit(event, payload)"), inlineCode("Void"), "Fires a wire event back to `native.receive` when the script listens to it."],
				[inlineCode("ctx.surface"), inlineCode("some ViewModifier"), "Applies any Tessera `.style(...)` attached to the element onto a native SwiftUI view."],
			],
		),
	)

	return renderPage({
		path: "host-mapping.html",
		title: "Native Controls",
		eyebrow: "Main Docs · Core Guides",
		description:
			"Draw a control with the system's own on an iPhone, and add elements of your own to the web and SwiftUI hosts.",
		toc,
		content: nativeSection + extendSection + swiftSection + contextSection,
	})
}
