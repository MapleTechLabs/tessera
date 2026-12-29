/**
 * Main Docs — Introduction (`index.html`).
 * Hero, the 5 core primitives, quickstart and the package's paths.
 */
import { readFileSync } from "node:fs"
import { renderPage, type TocItem } from "../layout.ts"
import { cls, compilerExcerpts, kitStyles } from "../theme-data.ts"
import { apiTable, callout, codeTabs, demoCard, inlineCode, linkCard, section } from "../ui.ts"

const example = (name: string) =>
	readFileSync(new URL(`../../examples/${name}.ts`, import.meta.url), "utf8").trimEnd()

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
		<span>Strict, token-closed design systems</span>
		<span aria-hidden="true">→</span>
	</a>
	<h1 class="hero-title">Build cross-platform Effect UI apps from one TypeScript codebase.</h1>
	<p class="hero-sub">
		Tessera combines <strong>5 universal primitives</strong>, controls that are the system's own on an iPhone, and a token-closed <strong>Tamagui × StyleX</strong> styling engine with 1:1 Web &amp; SwiftUI parity.
	</p>
	<div class="row" style="gap:10px">
		<a data-ts="pressable" class="${cls(kitStyles.button({ variant: "default", size: "default" }))}" href="styling.html">Get Started</a>
		<a data-ts="pressable" class="${cls(kitStyles.button({ variant: "outline", size: "default" }))}" href="kit/index.html">Browse Components</a>
		<a data-ts="pressable" class="${cls(kitStyles.button({ variant: "ghost", size: "default" }))}" href="design-system.html">DesignSystem API →</a>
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
			<div class="hero-metric-lbl">Semantic Tessera Kit colors</div>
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
	<div data-ts="box" class="${cls(kitStyles.card)}">
		<span class="mono-pill" style="align-self:flex-start">01 · Primitives</span>
		<span data-ts="text" class="${cls(kitStyles.text({ role: "title" }))}">5 Core + Open Extensions</span>
		<span data-ts="text" class="${cls(kitStyles.text({ role: "body", tone: "muted" }))}">Start portable with <code class="ic">box</code>, <code class="ic">text</code>, <code class="ic">pressable</code>, <code class="ic">image</code>, and <code class="ic">input</code>. Add native elements anytime via <code class="ic">extendPrimitives</code>.</span>
	</div>
	<div data-ts="box" class="${cls(kitStyles.card)}">
		<span class="mono-pill" style="align-self:flex-start">02 · Native controls</span>
		<span data-ts="text" class="${cls(kitStyles.text({ role: "title" }))}">One Control, Two Views</span>
		<span data-ts="text" class="${cls(kitStyles.text({ role: "body", tone: "muted" }))}">A control has a <code class="ic">view</code> every host can draw, and a <code class="ic">native</code> one of the system's own controls beside it. Pages never ask which platform they are on.</span>
	</div>
	<div data-ts="box" class="${cls(kitStyles.card)}">
		<span class="mono-pill" style="align-self:flex-start">03 · Token-Closed</span>
		<span data-ts="text" class="${cls(kitStyles.text({ role: "title" }))}">Strict DesignSystem Parity</span>
		<span data-ts="text" class="${cls(kitStyles.text({ role: "body", tone: "muted" }))}">Enforce closed tokens, named scales, and layout-only overrides with <code class="ic">createDesignSystem</code> across CSS, Swift 6, JSON v4, and Rune GPU.</span>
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
				[inlineCode("h.pressable"), "`<button>` or `<a>`", "`SwiftUI.Button`", "Accessible label, selected, disabled, press, longPress, hover, 120fps press scale"],
				[inlineCode("h.image"), "`<img>` or CSS mask", "`AsyncImage` or template `Image`", "URL or inline base64 PNG, alt text, template tinting, dimensions"],
				[inlineCode("h.input"), "`<input>` or `<textarea>`", "`TextField`, `SecureField`, `Slider`, `DatePicker`, file importer", "Value or revision-rebased `InputState`, submit, focus, files, ranges"],
			],
		) +
			callout(
				"accent",
				"Interactive live theme controls & ⌘K search",
				`Use the brand swatches, <strong>Dense</strong> toggle, and color scheme toggle in the top bar to switch live compiled <code class="ic">kitTokens</code> across every page — or press <code class="ic">⌘K</code> to jump to any guide or component.`,
			),
	)

	const quickstartPreview = `<div data-ts="box" class="${cls(kitStyles.card)}" style="max-width:440px;width:100%">
	<div class="row" style="justify-content:space-between">
		<div data-ts="box" class="${cls(kitStyles.stack({ gap: 0 }))}">
			<span data-ts="text" class="${cls(kitStyles.text({ role: "title" }))}">Workspace Preferences</span>
			<span data-ts="text" class="${cls(kitStyles.text({ role: "xs", tone: "muted" }))}">Same Effect UI view on Web &amp; SwiftUI</span>
		</div>
		<span data-ts="box" class="${cls(kitStyles.badge({ variant: "info", size: "sm" }))}">Live</span>
	</div>
	<button type="button" data-ts="pressable" data-toggle-row="" aria-pressed="true" class="${cls(kitStyles.switchRow)}" style="width:100%">
		<span data-ts="box" class="${cls(kitStyles.stack({ gap: 0 }))}" style="text-align:left">
			<span data-ts="text" class="${cls(kitStyles.text({ role: "label" }))}">Sync across devices</span>
			<span data-ts="text" class="${cls(kitStyles.text({ role: "xs", tone: "muted" }))}">Click to toggle interactive state</span>
		</span>
		<span data-ts="box" data-toggle-track="" class="${cls(kitStyles.switchTrack({ checked: true }))}"><span data-ts="box" class="${cls(kitStyles.switchThumb())}"></span></span>
	</button>
	<div class="row" style="justify-content:flex-end">
		<button type="button" data-ts="pressable" class="${cls(kitStyles.button({ variant: "outline", size: "sm" }))}">Reset</button>
		<button type="button" data-ts="pressable" class="${cls(kitStyles.button({ variant: "default", size: "sm" }))}">Save changes</button>
	</div>
</div>`

	const quickstartSection = section(
		"quickstart",
		"Define Once, Mount Everywhere",
		"Build strict token-closed screens with <code class=\"ic\">kit.screen(...)</code> (or core <code class=\"ic\">screen(...)</code>) and mount the exact same screen on Web or SwiftUI with zero platform branches.",
		demoCard({
			title: "Cross-Platform Screen + Host Mounting",
			subtitle: "Switch code tabs below to compare the shared screen, WebHost, NativeHost, and SwiftUI registration",
			badge: "Wire",
			centered: true,
			preview: quickstartPreview,
			tabs: [
				{
					label: "Screen (TS)",
					lang: "ts",
					code: example("Preferences"),
				},
				{
					label: "Web Mount",
					lang: "ts",
					code: example("web"),
				},
				{
					label: "iOS / macOS Bridge",
					lang: "ts",
					code: example("native"),
				},
				{
					label: "SwiftUI Host",
					lang: "swift",
					code: `import SwiftUI
import Tessera

let host = TesseraHost(send: sendToJS)

struct PreferencesRoot: View {
  let host: TesseraHost
  var body: some View { TesseraView(host: host) }
}`,
				},
			],
		}),
	)

	const packagesSection = section(
		"packages",
		"Subpath Exports & Packages",
		"One package. <code class=\"ic\">/kit</code> has the controls and <code class=\"ic\">/kit/style</code> their design system.",
		apiTable(
			["Import Subpath", "Purpose", "Key Exports"],
			[
				[inlineCode("@mapletechlabs/tessera"), "Core primitives & composition", "`component`, `screen`, `bindDesignSystem`, `extendPrimitives`, `defineVocabulary`"],
				[inlineCode("@mapletechlabs/tessera/style"), "Tamagui × StyleX & strict DS engine", "`defineTokens`, `createDesignSystem`, `createTheme`, `style`, `variants`, `dynamic`, `createStyles`"],
				[inlineCode("@mapletechlabs/tessera/web/host"), "Web DOM & shared `WebStyleSheet` host", "`WebHost.layer({ designSystem? })` + `/web/primitives` (`extendWebPrimitives`)"],
				[inlineCode("@mapletechlabs/tessera/native/host"), "Wire native bridge for SwiftUI", "`NativeHost`, `NativeTransport`, `nativeCapabilitiesLayer` + Swift `Sources/Tessera`"],
				[inlineCode("@mapletechlabs/tessera/host"), "Hosts for other platforms", "`makeHost`, `makeRemoteHost`, `HostElement`, `HostStyle`"],
				[inlineCode("@mapletechlabs/tessera/{css,swift,json,rune}"), "Static compilers & GPU adapter", "`generateCss`, `generateSwift`, `generateJson`, `readJson`, `bindRune`"],
				[inlineCode("@mapletechlabs/tessera/kit"), "Tessera Kit controls", "`Button`, `Badge`, `Alert`, `Switch`, `Input`, `RadioGroup`, `Dialog`, `Sheet`, `Menu`, `Tabs`, `kitComponent`"],
				[inlineCode("@mapletechlabs/tessera/kit/style"), "The kit's design system", "`kit`, `kitTokens`, `kitThemes`, `kitStyles`, `kitLayouts`"],
			],
		) +
			codeTabs([
				{
					label: "Terminal",
					lang: "sh",
					code: `bun install --frozen-lockfile
bun run check        # types, tests, docs and the packed package
swift test           # SwiftUI host & wire parity checks
bun run docs         # builds static docs site into docs/site/out/`,
				},
			]),
	)

	const exploreSection = section(
		"explore",
		"Next Steps",
		"Dive into complete API references or jump to the components.",
		`<div class="two-col">
	${linkCard("primitives.html", "Primitives & Builders API", "Every prop & event on h.box, h.text, h.pressable, h.image, h.input, InputState & TesseraCommand.", "API Reference")}
	${linkCard("style-reference.html", "Style Properties Reference", "Exhaustive tables for StyleDeclarations, condition blocks, helpers, StyleEngine & errors.", "API Reference")}
	${linkCard("design-system.html", "Strict Design Systems", "Lock down tokens, scales & layout-only overrides with createDesignSystem.", "Docs")}
	${linkCard("hosts-runtime.html", "Runtime Hosts & Wire", "WebHost.layer, extendWebPrimitives, NativeHost, Wire opcodes & NativeTestHarness.", "API Reference")}
	${linkCard("host-mapping.html", "Native Controls", "Draw a control with SwiftUI on an iPhone, and add elements of your own to either host.", "Docs")}
	${linkCard("kit/index.html", "Tessera Kit", "Interactive previews, props tables & live kit.createTheme(...) presets for every control.", "Components")}
</div>`,
	)

	return renderPage({
		path: "index.html",
		title: "Introduction",
		eyebrow: "Docs · Getting Started",
		description:
			"Build cross-platform Effect UI apps from one TypeScript codebase with 5 core primitives, native controls, and a strict token-closed Tamagui × StyleX styling engine.",
		toc,
		content: hero + philosophySection + primitivesSection + quickstartSection + packagesSection + exploreSection,
		notices,
	})
}
