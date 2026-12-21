/**
 * Main Docs — Introduction (`index.html`).
 * Open shadcn/ui × Tailwind v4 hero, 5 core primitives, quickstart, and updated PR #16/#17 package map.
 */
import { renderPage, type TocItem } from "../layout.ts"
import { cls, compilerExcerpts, hazelStyles } from "../theme-data.ts"
import { apiTable, callout, codeTabs, demoCard, inlineCode, linkCard, section } from "../ui.ts"

const toc: TocItem[] = [
	{ id: "philosophy", label: "Core Philosophy" },
	{ id: "primitives", label: "5 Core Primitives + Open Extensions" },
	{ id: "quickstart", label: "Define Once, Mount Everywhere" },
	{ id: "packages", label: "Subpath Exports & Packages" },
	{ id: "explore", label: "Next Steps" },
]

export const buildDocsOverview = (notices: string): string => {
	const hero = `<section class="hero-open">
	<a class="hero-announcement" href="design-system.html">
		<span class="hero-dot" aria-hidden="true"></span>
		<span>New · Strict token-closed DesignSystem API &amp; /ui exports</span>
		<span aria-hidden="true">→</span>
	</a>
	<h1 class="hero-title">Build cross-platform Effect UI apps from one TypeScript codebase.</h1>
	<p class="hero-sub">
		Tessera combines <strong>5 universal primitives</strong>, Effect <code class="ic">Layer</code> host-component DI (<code class="ic">HostComponent.Service</code> + SwiftUI <code class="ic">host.register</code>), and a token-closed <strong>Tamagui × StyleX</strong> styling engine with 1:1 Web &amp; SwiftUI parity.
	</p>
	<div class="row" style="gap:10px">
		<a data-ts="pressable" class="${cls(hazelStyles.button({ variant: "primary", size: "regular" }))}" href="styling.html">Get Started</a>
		<a data-ts="pressable" class="${cls(hazelStyles.button({ variant: "outline", size: "regular" }))}" href="components/index.html">Browse Components</a>
		<a data-ts="pressable" class="${cls(hazelStyles.button({ variant: "ghost", size: "regular" }))}" href="design-system.html">DesignSystem API →</a>
	</div>
	<div class="hero-metrics">
		<div class="hero-metric">
			<div class="hero-metric-val">5 + ∞</div>
			<div class="hero-metric-lbl">Core primitives + extensions</div>
		</div>
		<div class="hero-metric">
			<div class="hero-metric-val">12 buckets</div>
			<div class="hero-metric-lbl">Deterministic CSS &amp; SwiftUI</div>
		</div>
		<div class="hero-metric">
			<div class="hero-metric-val">${compilerExcerpts.colorCount} tokens</div>
			<div class="hero-metric-lbl">Semantic Hazel colors</div>
		</div>
		<div class="hero-metric">
			<div class="hero-metric-val">Zero plugin</div>
			<div class="hero-metric-lbl">Runtime or static compilers</div>
		</div>
	</div>
</section>`

	const philosophySection = section(
		"philosophy",
		"Core Philosophy",
		"Separate <strong>what a screen means</strong> from <strong>how each host renders it</strong> — keeping full native ergonomics on Apple platforms and zero-runtime atomic CSS on the Web.",
		`<div class="three-col">
	<div data-ts="box" class="${cls(hazelStyles.card)}">
		<span class="mono-pill" style="align-self:flex-start">01 · Primitives</span>
		<span data-ts="text" class="${cls(hazelStyles.text({ role: "title" }))}">5 Core + Open Extensions</span>
		<span data-ts="text" class="${cls(hazelStyles.text({ role: "body", tone: "muted" }))}">Start portable with <code class="ic">box</code>, <code class="ic">text</code>, <code class="ic">pressable</code>, <code class="ic">image</code>, and <code class="ic">input</code>. Add native elements anytime via <code class="ic">extendPrimitives</code>.</span>
	</div>
	<div data-ts="box" class="${cls(hazelStyles.card)}">
		<span class="mono-pill" style="align-self:flex-start">02 · Layer DI</span>
		<span data-ts="text" class="${cls(hazelStyles.text({ role: "title" }))}">Swap Hosts via Effect Layer</span>
		<span data-ts="text" class="${cls(hazelStyles.text({ role: "body", tone: "muted" }))}">Screens render abstract <code class="ic">HostComponent.Service</code> contracts. Provide <code class="ic">HazelPortableLayer</code> on Web or <code class="ic">HazelAppleLayer</code> on SwiftUI.</span>
	</div>
	<div data-ts="box" class="${cls(hazelStyles.card)}">
		<span class="mono-pill" style="align-self:flex-start">03 · Token-Closed</span>
		<span data-ts="text" class="${cls(hazelStyles.text({ role: "title" }))}">Strict DesignSystem Parity</span>
		<span data-ts="text" class="${cls(hazelStyles.text({ role: "body", tone: "muted" }))}">Enforce closed tokens, named scales, and layout-only overrides with <code class="ic">createDesignSystem</code> across CSS, Swift 6, JSON v4, and Rune GPU.</span>
	</div>
</div>`,
	)

	const primitivesSection = section(
		"primitives",
		"5 Core Primitives + Open Extensions",
		"Every host implements five foundational builders. Need a native platform control like <code class=\"ic\">SwiftUI.DatePicker</code>? Extend the vocabulary with <code class=\"ic\">extendPrimitives(...)</code> and register its renderer on the host.",
		apiTable(
			["Builder", "Web Host", "SwiftUI Host", "Shared Capabilities"],
			[
				[inlineCode("h.box"), "Flex, grid, `<details>`, `<dialog>`", "`VStack`, `HStack`, `LazyVGrid`, `DisclosureGroup`, `.sheet`", "Layout, scrolling, modal/dismiss, scoped `.theme()` & `.group()`"],
				[inlineCode("h.text"), "`<span>`", "`SwiftUI.Text`", "Typography roles, weight, monospace, italic, strikethrough, truncation"],
				[inlineCode("h.pressable"), "`<button>` or `<a>`", "`SwiftUI.Button` + `TesseraButtonStyle`", "Accessible label, selected, disabled, press, longPress, hover, 120fps press scale"],
				[inlineCode("h.image"), "`<img>` or CSS mask", "`AsyncImage` or template `Image`", "URL or inline base64 PNG, alt text, template tinting, dimensions"],
				[inlineCode("h.input"), "`<input>` or `<textarea>`", "`TextField`, `SecureField`, `Slider`, `DatePicker`, file importer", "Value or revision-rebased `InputState`, submit, focus, files, ranges"],
			],
		) +
			callout(
				"accent",
				"Interactive live theme controls & ⌘K search",
				`Use the brand swatches, <strong>Dense</strong> toggle, and color scheme toggle in the top bar to switch live compiled <code class="ic">hazelTokens</code> across every page — or press <code class="ic">⌘K</code> to jump to any guide or component.`,
			),
	)

	const quickstartPreview = `<div data-ts="box" class="${cls(hazelStyles.card)}" style="max-width:440px;width:100%">
	<div class="row" style="justify-content:space-between">
		<div data-ts="box" class="${cls(hazelStyles.stack({ density: "none" }))}">
			<span data-ts="text" class="${cls(hazelStyles.text({ role: "title" }))}">Workspace Preferences</span>
			<span data-ts="text" class="${cls(hazelStyles.text({ role: "caption", tone: "muted" }))}">Same Effect UI view on Web &amp; SwiftUI</span>
		</div>
		<span data-ts="box" class="${cls(hazelStyles.badge({ tone: "accent", pill: true, size: "small" }))}">Live</span>
	</div>
	<button type="button" data-ts="pressable" data-toggle-row="" aria-pressed="true" class="${cls(hazelStyles.toggleRow)}" style="width:100%">
		<span data-ts="box" class="${cls(hazelStyles.stack({ density: "none" }))}" style="text-align:left">
			<span data-ts="text" class="${cls(hazelStyles.text({ role: "label" }))}">Sync across devices</span>
			<span data-ts="text" class="${cls(hazelStyles.text({ role: "caption", tone: "muted" }))}">Click to toggle interactive state</span>
		</span>
		<span data-ts="box" data-toggle-track="" class="${cls(hazelStyles.toggleTrack({ checked: true }))}"><span data-ts="box" class="${cls(hazelStyles.toggleThumb)}"></span></span>
	</button>
	<div class="row" style="justify-content:flex-end">
		<button type="button" data-ts="pressable" class="${cls(hazelStyles.button({ variant: "outline", size: "small" }))}">Reset</button>
		<button type="button" data-ts="pressable" class="${cls(hazelStyles.button({ variant: "primary", size: "small" }))}">Save changes</button>
	</div>
</div>`

	const quickstartSection = section(
		"quickstart",
		"Define Once, Mount Everywhere",
		"Build strict token-closed screens with <code class=\"ic\">hazel.screen(...)</code> (or core <code class=\"ic\">screen(...)</code>) and mount the exact same screen on Web or SwiftUI with zero platform branches.",
		demoCard({
			title: "Cross-Platform Screen + Host Mounting",
			subtitle: "Switch code tabs below to compare the shared screen, WebHost, NativeHost, and SwiftUI registration",
			badge: "Wire v2",
			centered: true,
			preview: quickstartPreview,
			tabs: [
				{
					label: "Screen (TS)",
					lang: "ts",
					code: `import { UiSchema } from "@effect/ui"
import { hazel, HazelToggle, hazelStyles } from "@mapletechlabs/tessera/ui/hazel"
import { Schema } from "effect"

const Msg = UiSchema.TaggedEnum({
  SetSync: { checked: Schema.Boolean },
  Save: {},
})

export const Preferences = hazel.screen({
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
    h.box.style(hazelStyles.card).children(
      h.text.style(hazelStyles.text({ role: "title" })).children("Workspace Preferences"),
      HazelToggle.render(h, {
        key: "sync",
        props: { label: "Sync across devices", checked: m.sync },
        onEmit: { Changed: ({ checked }) => Msg.SetSync({ checked }) },
      }),
      h.pressable
        .style(hazelStyles.button({ variant: "primary", size: "small" }))
        .disabled(m.saved)
        .on("press", Msg.Save())
        .children(h.text(m.saved ? "Saved" : "Save changes")),
    ),
})`,
				},
				{
					label: "Web Mount",
					lang: "ts",
					code: `import { Renderer } from "@effect/ui"
import { WebHost } from "@mapletechlabs/tessera/web/host"
import { hazel, HazelPortableLayer } from "@mapletechlabs/tessera/ui/hazel"
import { Effect } from "effect"
import { Preferences } from "./Preferences.ts"

// Shares one Document-scoped WebStyleSheet automatically; optional designSystem auditing.
const program = Renderer.mount(Preferences, {}, document.body).pipe(
  Effect.provide(WebHost.layer({ designSystem: hazel })),
  Effect.provide(HazelPortableLayer),
  Effect.scoped,
)`,
				},
				{
					label: "iOS / macOS Bridge",
					lang: "ts",
					code: `import { Renderer } from "@effect/ui"
import { NativeHost, NativeTransport, nativeCapabilitiesLayer } from "@mapletechlabs/tessera/native/host"
import { HazelAppleElements, HazelAppleLayer } from "@mapletechlabs/tessera/ui/hazel"
import { Effect, Layer } from "effect"
import { Preferences } from "./Preferences.ts"

const mountNative = (sendToSwift: (json: string) => void) =>
  Effect.gen(function* () {
    const native = yield* NativeHost
    yield* Renderer.mount(Preferences, {}, native.container)
    return native.receive
  }).pipe(
    Effect.provide(
      NativeHost.layer.pipe(
        Layer.provide(nativeCapabilitiesLayer({ definitions: HazelAppleElements.definitions })),
        Layer.provide(NativeTransport.make((batch) => Effect.sync(() => sendToSwift(JSON.stringify(batch))))),
      ),
    ),
    Effect.provide(HazelAppleLayer),
  )`,
				},
				{
					label: "SwiftUI Host",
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
    .modifier(ctx.styleModifier)
  }

struct PreferencesRoot: View {
  @ObservedObject var host: TesseraHost
  var body: some View { TesseraView(host: host) }
}`,
				},
			],
		}),
	)

	const packagesSection = section(
		"packages",
		"Subpath Exports & Packages",
		"Import everything cleanly from <code class=\"ic\">@mapletechlabs/tessera</code> — including the unified <code class=\"ic\">/ui</code> and <code class=\"ic\">/ui/hazel</code> subpaths — or consume <code class=\"ic\">@mapletechlabs/tessera-ui</code> directly.",
		apiTable(
			["Import Subpath", "Purpose", "Key Exports"],
			[
				[inlineCode("@mapletechlabs/tessera"), "Core primitives, composition & DI", "`component`, `screen`, `bindDesignSystem`, `extendPrimitives`, `HostComponent`"],
				[inlineCode("@mapletechlabs/tessera/style"), "Tamagui × StyleX & strict DS engine", "`defineTokens`, `createDesignSystem`, `createTheme`, `style`, `variants`, `dynamic`, `createStyles`"],
				[inlineCode("@mapletechlabs/tessera/web/host"), "Web DOM & shared `WebStyleSheet` host", "`WebHost.layer({ designSystem? })` + `/web/primitives` (`extendWebPrimitives`)"],
				[inlineCode("@mapletechlabs/tessera/native/host"), "Wire v2 native bridge for SwiftUI", "`NativeHost`, `NativeTransport`, `nativeCapabilitiesLayer` + Swift `Sources/Tessera`"],
				[inlineCode("@mapletechlabs/tessera/{css,swift,json,rune}"), "Static compilers & GPU adapter", "`generateCss`, `generateSwift`, `generateJson`, `readJson`, `bindRune`"],
				[inlineCode("@mapletechlabs/tessera/ui"), "Hazel controls & fluent UI builders", "`Button`, `Badge`, `Banner`, `Toggle`, `TextField`, `ChoiceGroup`, `Dialog`, `Sheet`, `Menu`, `TabBar`"],
				[inlineCode("@mapletechlabs/tessera/ui/hazel"), "Strict Hazel DesignSystem & Apple kits", "`hazel`, `hazelTokens`, `hazelThemes`, `hazelStyles`, `hazelLayouts`, `createHazelTheme`, `HazelAppleLayer`"],
			],
		) +
			codeTabs([
				{
					label: "Terminal",
					lang: "sh",
					code: `bun install --frozen-lockfile
bun run check        # icons + strict TypeScript + Vitest suite
swift test           # SwiftUI host & wire v2 parity checks
bun run docs         # builds static docs site into docs/site/out/`,
				},
			]),
	)

	const exploreSection = section(
		"explore",
		"Next Steps",
		"Dive into complete API references or jump directly into the interactive Hazel Components Reference.",
		`<div class="two-col">
	${linkCard("primitives.html", "Primitives & Builders API", "Every prop & event on h.box, h.text, h.pressable, h.image, h.input, InputState & TesseraCommand.", "API Reference")}
	${linkCard("style-reference.html", "Style Properties Reference", "Exhaustive tables for StyleDeclarations, condition blocks, helpers, StyleEngine & errors.", "API Reference")}
	${linkCard("design-system.html", "Strict Design Systems", "Lock down tokens, scales & layout-only overrides with createDesignSystem.", "New · PR #16")}
	${linkCard("hosts-runtime.html", "Runtime Hosts & Wire v2", "WebHost.layer, extendWebPrimitives, NativeHost, Wire v2 opcodes, testing & ThemeRuntime.", "API Reference")}
	${linkCard("host-mapping.html", "Host Component Mapping", "Swap portable 5-primitive controls to native SwiftUI or Web DOM via Effect Layer.", "Docs")}
	${linkCard("components/index.html", "Hazel Components Reference", "Interactive previews, props tables & live createHazelTheme presets for every control.", "Components")}
</div>`,
	)

	return renderPage({
		path: "index.html",
		title: "Introduction",
		eyebrow: "Docs · Getting Started",
		description:
			"Build cross-platform Effect UI apps from one TypeScript codebase with 5 core primitives, Effect Layer host-component DI, and a strict token-closed Tamagui × StyleX styling engine.",
		section: "docs",
		toc,
		content: hero + philosophySection + primitivesSection + quickstartSection + packagesSection + exploreSection,
		notices,
	})
}
