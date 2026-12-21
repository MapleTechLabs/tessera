/**
 * Main Docs — Compilers & Targets (`compilers.html`).
 */
import { renderPage, type TocItem } from "../layout.ts"
import { cls, compilerExcerpts, hazelStyles } from "../theme-data.ts"
import { apiTable, callout, codeTabs, demoCard, inlineCode, section } from "../ui.ts"

const toc: TocItem[] = [
	{ id: "overview", label: "Target Matrix" },
	{ id: "css", label: "@mapletechlabs/tessera/css" },
	{ id: "swift", label: "@mapletechlabs/tessera/swift" },
	{ id: "json", label: "@mapletechlabs/tessera/json" },
	{ id: "rune", label: "@mapletechlabs/tessera/rune" },
	{ id: "runtime", label: "Zero-Config Runtime Hosts" },
]

export const buildDocsCompilers = (): string => {
	const overviewSection = section(
		"overview",
		"Target Matrix",
		"Write tokens, themes, and styles once in TypeScript. Consume them at runtime with zero build step, or emit static artifacts for CSS, Swift 6, JSON v4, and Rune GPU — every target shares the exact same validation and canonical resolution rules.",
		apiTable(
			["Target / Entrypoint", "Primary API", "Output & Guarantees"],
			[
				[
					inlineCode("@mapletechlabs/tessera/css"),
					inlineCode("generateCss / compileCssResult"),
					"12-bucket atomic CSS with deterministic FNV-1a32 class names, byte-identical to `WebHost.layer()`.",
				],
				[
					inlineCode("@mapletechlabs/tessera/swift"),
					inlineCode("generateSwift / compileSwiftResult"),
					"Self-contained Swift 6 `ShapeStyle`, `Color.Resolved`, `ThemeID`, `MaterialSpec`, and `TextRole` (macOS 14+ / iOS 17+).",
				],
				[
					inlineCode("@mapletechlabs/tessera/json"),
					inlineCode("generateJson / readJson"),
					"Host-neutral JSON v4 (`kind: \"tessera.style\", version: 4`) with strict `effect/Schema` decoding.",
				],
				[
					inlineCode("@mapletechlabs/tessera/rune"),
					inlineCode("createEngine(..., { colorMode: \"symbolic\" }) + bindRune"),
					"GPU renderer attributes with persistent `DerivedRunePalette` for O(1) live theme dragging.",
				],
				[
					inlineCode("WebHost.layer() / NativeHost"),
					"Zero-config runtime hosts",
					"Scope-managed `<style data-ts-bucket>` injection on Web; lazy `$themes` wire v2 registration & `resync()` replay on SwiftUI.",
				],
			],
		),
	)

	const cssPreview = `<div class="row" style="justify-content:space-between;gap:12px">
	<button type="button" data-ts="pressable" class="${cls(hazelStyles.button({ variant: "primary" }))}">Primary Button</button>
	<code class="ic" style="font-size:11.5px;overflow-x:auto;max-width:100%">class="${compilerExcerpts.primaryButtonClasses}"</code>
</div>`

	const cssSection = section(
		"css",
		"@mapletechlabs/tessera/css",
		"Static CSS generation emits the exact same FNV-1a32 atomic classes and CSS custom properties as runtime <code class=\"ic\">WebHost.layer()</code>, optionally wrapped in CSS <code class=\"ic\">@layer ts.reset, ..., ts.disabled</code>.",
		demoCard({
			title: "Real Compiled CSS Output",
			subtitle: `Compiled live during docs build from hazelTokens + hazelThemes.dense + hazelStyles (${compilerExcerpts.totalCssKb} KB full Hazel sheet)`,
			badge: "@layer ts.*",
			preview: cssPreview,
			tabs: [
				{
					label: "Compiler Usage",
					lang: "ts",
					code: `import { generateCss } from "@mapletechlabs/tessera/css"
import { hazelStyles, hazelThemes, hazelTokens } from "@mapletechlabs/tessera-ui/hazel"
import { Effect } from "effect"

const css = Effect.runSync(
  generateCss({
    tokens: hazelTokens,
    themes: [hazelThemes.dense, hazelThemes.dark, hazelThemes.light],
    styles: [hazelStyles],
    layers: true, // wraps all 12 buckets in @layer ts.reset .. ts.disabled
  }),
)`,
				},
				{
					label: "Actual Generated CSS",
					lang: "css",
					code: compilerExcerpts.css,
				},
			],
		}),
	)

	const swiftSection = section(
		"swift",
		"@mapletechlabs/tessera/swift",
		"Generate a zero-dependency Swift 6 enum with <code class=\"ic\">ShapeStyle</code>-conforming <code class=\"ic\">ThemedColor</code>, <code class=\"ic\">ThemeID</code> scoped lookups, <code class=\"ic\">MaterialSpec</code>, and compact/regular <code class=\"ic\">TextRole</code> metrics.",
		codeTabs([
			{
				label: "Compiler Usage (TS)",
				lang: "ts",
				code: `import { generateSwift } from "@mapletechlabs/tessera/swift"
import { hazelThemes, hazelTokens } from "@mapletechlabs/tessera-ui/hazel"
import { Effect } from "effect"

const swiftSource = Effect.runSync(
  generateSwift({
    tokens: hazelTokens,
    themes: [hazelThemes.dense, hazelThemes.dark],
    namespace: "HazelTokens",
  }),
)`,
			},
			{
				label: "Actual Generated Swift 6",
				lang: "swift",
				code: compilerExcerpts.swift,
			},
		]),
	)

	const jsonSection = section(
		"json",
		"@mapletechlabs/tessera/json",
		"Serialize resolved root tokens, sparse delta themes, and canonicalized styles into a strict schema-validated JSON v4 artifact (<code class=\"ic\">onExcessProperty: \"error\"</code>) for external toolchains, Figma sync, or custom renderers.",
		codeTabs([
			{
				label: "Generate & Decode (TS)",
				lang: "ts",
				code: `import { generateJson, readJson } from "@mapletechlabs/tessera/json"
import { hazelStyles, hazelThemes, hazelTokens } from "@mapletechlabs/tessera-ui/hazel"
import { Effect } from "effect"

const json = Effect.runSync(
  generateJson({
    tokens: hazelTokens,
    themes: [hazelThemes.dense],
    styles: { primaryButton: hazelStyles.button({ variant: "primary" }) },
    pretty: true,
  }),
)

// Strict effect/Schema validation — rejects unknown fields or invalid versions
const artifact = Effect.runSync(readJson(json))`,
			},
			{
				label: "Actual Generated JSON v4",
				lang: "json",
				code: compilerExcerpts.json,
			},
		]),
	)

	const runeSection = section(
		"rune",
		"@mapletechlabs/tessera/rune",
		"For GPU-accelerated renderers, create a symbolic style engine (<code class=\"ic\">colorMode: \"symbolic\"</code>) and bind it with <code class=\"ic\">bindRune(engine)</code>. Complex Oklab/nested color expressions are interned once in a persistent <code class=\"ic\">DerivedRunePalette</code> so live theme sliders update in O(derived_count) without re-resolving the whole tree.",
		codeTabs([
			{
				label: "Rune Adapter (TS)",
				lang: "ts",
				code: `import { bindRune } from "@mapletechlabs/tessera/rune"
import { createEngine } from "@mapletechlabs/tessera/style"
import { hazelStyles, hazelThemes, hazelTokens } from "@mapletechlabs/tessera-ui/hazel"

// Strictly typed & runtime-checked for colorMode: "symbolic"
const engine = createEngine(hazelTokens, { colorMode: "symbolic" })
const rune = bindRune(engine, { glass: true, reduceTransparency: false })

// Full resolved attribute snapshot for the active state & scoped theme
const panelAttrs = rune.current(hazelStyles.menuPanel, {
  theme: hazelThemes.dense,
  scheme: "dark",
  sizeClass: "regular",
})

// Re-evaluate only interned derived colors when dragging live hostColor sliders
const livePalette = rune.palette.evaluateAll({ primary: "#E11D48" }, "dark")`,
			},
		]),
	)

	const runtimeSection = section(
		"runtime",
		"Zero-Config Runtime Hosts",
		"You never need a bundler plugin to use Tessera styles. Both Web and Native hosts handle style delivery automatically as part of Effect resource management.",
		`<div class="two-col">
	<div data-ts="box" class="${cls(hazelStyles.card)}">
		<span class="mono-pill" style="align-self:flex-start">Web Runtime</span>
		<span data-ts="text" class="${cls(hazelStyles.text({ role: "title" }))}">WebHost.layer()</span>
		<span data-ts="text" class="${cls(hazelStyles.text({ role: "body", tone: "muted" }))}">Shares one reference-counted <code class="ic">WebStyleSheet</code> per <code class="ic">Document</code> across concurrent mounts (12 fixed <code class="ic">&lt;style data-ts-bucket="0..11"&gt;</code> tags), deduplicates FNV-1a32 atoms lazily, optionally enforces <code class="ic">{ designSystem }</code>, and cleans up automatically when the last <code class="ic">Scope</code> closes.</span>
	</div>
	<div data-ts="box" class="${cls(hazelStyles.card)}">
		<span class="mono-pill" style="align-self:flex-start">SwiftUI Runtime</span>
		<span data-ts="text" class="${cls(hazelStyles.text({ role: "title" }))}">NativeHost + TesseraHost</span>
		<span data-ts="text" class="${cls(hazelStyles.text({ role: "body", tone: "muted" }))}">Lazily registers pre-resolved <code class="ic">WireTheme</code> tables on <code class="ic">#root</code> (replayed automatically on <code class="ic">resync()</code>) and sends canonical <code class="ic">style</code>, <code class="ic">theme</code>, and <code class="ic">group</code> props rendered by <code class="ic">TesseraStyleModifier</code> &amp; <code class="ic">TesseraButtonStyle</code>.</span>
	</div>
</div>` +
			callout(
				"info",
				"Live Apple Parity Audit",
				`Run <code class="ic">bun scripts/style-audit.ts --apple</code> on macOS to verify compiled CSS, Swift 6 codegen, and live WebKit + SwiftUI rendering parity end-to-end.`,
			),
	)

	return renderPage({
		path: "compilers.html",
		title: "Compilers & Targets",
		eyebrow: "Main Docs · Core Guides",
		description:
			"Compile Tessera tokens, themes, and styles to static CSS, Swift 6, JSON v4, and Rune GPU attributes — or run zero-config with WebHost.layer() and NativeHost.",
		section: "docs",
		toc,
		content: overviewSection + cssSection + swiftSection + jsonSection + runeSection + runtimeSection,
	})
}
