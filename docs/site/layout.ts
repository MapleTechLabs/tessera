/**
 * shadcn/ui × Tailwind CSS v4 documentation shell:
 * - Monochrome hairline chrome (#ffffff / #09090b) with zero heavy chrome shadows
 * - Flat top navigation (Docs · Components · Themes) + instant ⌘K Command Search
 * - Tailwind-style vertical rail sidebar listing every doc page & every Hazel component
 * - Live ScrollSpy right-hand TOC + persistent Light/Dark, Dense, and Brand Theme controls
 */
import { escapeHtml } from "./highlight.ts"
import { brandPresets, cls, compiledHazelCss, hazelStyles, hazelThemes } from "./theme-data.ts"

export type SiteSection = "docs" | "components" | "themes"

export interface TocItem {
	readonly id: string
	readonly label: string
}

export interface SidebarLinkItem {
	readonly path: string
	readonly label: string
	readonly badge?: string
}

export interface SidebarGroup {
	readonly title: string
	readonly items: readonly SidebarLinkItem[]
}

export interface PageNavEntry {
	readonly path: string
	readonly title: string
	readonly section: SiteSection
}

export interface SearchIndexItem {
	readonly title: string
	readonly group: string
	readonly path: string
	readonly keywords: string
}

export const DOCS_SIDEBAR: readonly SidebarGroup[] = [
	{
		title: "Getting Started",
		items: [
			{ path: "index.html", label: "Introduction" },
			{ path: "primitives.html", label: "Primitives & Builders", badge: "API" },
		],
	},
	{
		title: "Styling & Design Systems",
		items: [
			{ path: "styling.html", label: "Styling Engine" },
			{ path: "style-reference.html", label: "Style Properties", badge: "API" },
			{ path: "design-system.html", label: "Design Systems", badge: "New" },
		],
	},
	{
		title: "Hosts & Compilers",
		items: [
			{ path: "host-mapping.html", label: "Host Mapping" },
			{ path: "hosts-runtime.html", label: "Runtime Hosts & Wire", badge: "API" },
			{ path: "compilers.html", label: "Compilers & Targets" },
		],
	},
]

export const COMPONENTS_SIDEBAR: readonly SidebarGroup[] = [
	{
		title: "Overview",
		items: [
			{ path: "components/index.html", label: "All Components" },
			{ path: "components/tokens.html", label: "Themes & Tokens" },
		],
	},
	{
		title: "Actions & Inputs",
		items: [
			{ path: "components/actions.html#button", label: "Button" },
			{ path: "components/actions.html#textfield", label: "TextField" },
			{ path: "components/actions.html#toggle", label: "Toggle & HazelToggle", badge: "Apple" },
			{ path: "components/actions.html#choicegroup", label: "ChoiceGroup" },
			{ path: "components/actions.html#datepicker", label: "DatePicker", badge: "Apple" },
		],
	},
	{
		title: "Feedback & Display",
		items: [
			{ path: "components/feedback.html#badge", label: "Badge" },
			{ path: "components/feedback.html#banner", label: "Banner" },
			{ path: "components/feedback.html#progress", label: "Progress" },
			{ path: "components/feedback.html#avatar", label: "Avatar" },
			{ path: "components/feedback.html#typography", label: "Typography" },
		],
	},
	{
		title: "Overlays & Navigation",
		items: [
			{ path: "components/overlays.html#menu", label: "Menu & HazelMenu", badge: "Apple" },
			{ path: "components/overlays.html#dialog", label: "Dialog" },
			{ path: "components/overlays.html#sheet", label: "Sheet & HazelSheet", badge: "Apple" },
			{ path: "components/overlays.html#tabbar", label: "TabBar" },
		],
	},
	{
		title: "Layout & Surfaces",
		items: [
			{ path: "components/layout.html#frame", label: "Card & Frame" },
			{ path: "components/layout.html#stack", label: "Stack" },
			{ path: "components/layout.html#divider", label: "Divider" },
			{ path: "components/layout.html#materials", label: "Glass Materials" },
		],
	},
]

export const NAV_ORDER: readonly PageNavEntry[] = [
	{ path: "index.html", title: "Introduction", section: "docs" },
	{ path: "primitives.html", title: "Primitives & Builders", section: "docs" },
	{ path: "styling.html", title: "Styling Engine", section: "docs" },
	{ path: "style-reference.html", title: "Style Properties", section: "docs" },
	{ path: "design-system.html", title: "Design Systems", section: "docs" },
	{ path: "host-mapping.html", title: "Host Mapping", section: "docs" },
	{ path: "hosts-runtime.html", title: "Runtime Hosts & Wire", section: "docs" },
	{ path: "compilers.html", title: "Compilers & Targets", section: "docs" },
	{ path: "components/index.html", title: "All Components", section: "components" },
	{ path: "components/actions.html", title: "Actions & Inputs", section: "components" },
	{ path: "components/feedback.html", title: "Feedback & Display", section: "components" },
	{ path: "components/overlays.html", title: "Overlays & Navigation", section: "components" },
	{ path: "components/layout.html", title: "Layout & Surfaces", section: "components" },
	{ path: "components/tokens.html", title: "Themes & Tokens", section: "components" },
]

export const SEARCH_INDEX: readonly SearchIndexItem[] = [
	{ title: "Introduction & Philosophy", group: "Docs", path: "index.html", keywords: "overview primitives quickstart ui subpaths" },
	{ title: "Primitives & Builders API (h.box, h.text, h.pressable, h.image, h.input)", group: "API", path: "primitives.html", keywords: "box text pressable image input modal disclosure scroll href template kind" },
	{ title: "Controlled Text Revisions (InputState / InputChange)", group: "API", path: "primitives.html#input", keywords: "state edit commit rev TextField.apply TextField.set rebase typing" },
	{ title: "component, screen & compose", group: "API", path: "primitives.html#composition", keywords: "StatelessComponent ComponentStyleProps bindDesignSystem strictPrimitives" },
	{ title: "TesseraCommand (focus, blur, select, scrollTo, revealRow, measure)", group: "API", path: "primitives.html#commands", keywords: "Renderer.Ref FocusReceipt SelectionReceipt RowReceipt Rect MissingRefError HostCommandError" },
	{ title: "defineElement & defineVocabulary", group: "API", path: "primitives.html#vocabularies", keywords: "text count flag option value controlled subset slots custom" },
	{ title: "Styling Engine", group: "Docs", path: "styling.html", keywords: "defineTokens extend createTheme style variants dynamic createStyles composeStyles group cascade 12 buckets glass material" },
	{ title: "12-Bucket Deterministic Precedence", group: "Docs", path: "styling.html#cascade", keywords: "layers ts.reset ts.tokens ts.base ts.dynamic ts.hover ts.disabled specificity" },
	{ title: "Style Properties Reference (StyleDeclarations)", group: "API", path: "style-reference.html", keywords: "layout columns gap padding margin overflow pin zIndex background border radius shadow opacity scale rotate translate text fontSize lineClamp transition motion cursor" },
	{ title: "Style Conditions, States & Groups", group: "API", path: "style-reference.html#conditions", keywords: "compact regular light dark reducedMotion groupHover groupSelected groups hover focus focusVisible focusWithin press selected disabled" },
	{ title: "Color, Length & Spring Helpers (alpha, mix, offset, neg, spring)", group: "API", path: "style-reference.html#expressions", keywords: "alpha mix oklab srgb linearGradient offset neg spring" },
	{ title: "StyleEngine, Schemas & Errors", group: "API", path: "style-reference.html#engine-api", keywords: "createEngine resolve resolveInteractive inspect resolveColor resolvePair validateTokens StyleInputSchema stylePropsFields StyleValidationError StyleContractError" },
	{ title: "Strict Design Systems (createDesignSystem)", group: "Docs", path: "design-system.html", keywords: "createDesignSystem bindDesignSystem hazel layout hazelLayouts StyleContractError scales size opacity focusRing WebHost designSystem" },
	{ title: "DesignSystem API Surface", group: "API", path: "design-system.html#ds-api", keywords: "ds.style ds.variants ds.dynamic ds.layout ds.mount ds.component styleSlot ds.validateStyle ds.assertStyle" },
	{ title: "Host Component Mapping", group: "Docs", path: "host-mapping.html", keywords: "HostComponent.Service HostComponent.layer extendPrimitives extendWebPrimitives TesseraHost.register TesseraNodeContext HazelAppleLayer HazelPortableLayer" },
	{ title: "SwiftUI TesseraHost.register(...) & TesseraNodeContext", group: "API", path: "host-mapping.html#swiftui-register", keywords: "swift ios macos TesseraNodeContext styleModifier buttonStyle slot children emit" },
	{ title: "Runtime Hosts & Wire v2 (WebHost, NativeHost)", group: "API", path: "hosts-runtime.html", keywords: "WebHost.layer withWebHost WebPrimitives definePrimitive extendWebPrimitives NativeHost NativeTransport nativeCapabilitiesLayer" },
	{ title: "Wire v2 Protocol Opcodes & Inbound Messages", group: "API", path: "hosts-runtime.html#wire-v2", keywords: "batch seq ops create props events text insert detach remove command fire reply resync" },
	{ title: "NativeTestHarness & Effect Testing", group: "API", path: "hosts-runtime.html#testing", keywords: "NativeHost.testLayer peekBatches takeBatches vitest" },
	{ title: "ThemeRuntime (Reactive Effect Service)", group: "API", path: "hosts-runtime.html#theme-runtime", keywords: "ThemeRuntime.layer ThemeRuntime.subscription SubscriptionRef customization resolved" },
	{ title: "Compilers & Targets (CSS, Swift 6, JSON v4, Rune)", group: "Docs", path: "compilers.html", keywords: "generateCss generateSwift generateJson readJson bindRune DerivedRunePalette" },
	{ title: "All Components", group: "Components", path: "components/index.html", keywords: "hazel catalog gallery controls" },
	{ title: "Button", group: "Component", path: "components/actions.html#button", keywords: "primary secondary outline ghost quiet dashed warning danger chip filter tag iconOnly circle sizes" },
	{ title: "TextField", group: "Component", path: "components/actions.html#textfield", keywords: "input text area InputState revision focus placeholder" },
	{ title: "Toggle & HazelToggle", group: "Component", path: "components/actions.html#toggle", keywords: "switch boolean checked SwiftUI.Toggle HazelAppleLayer" },
	{ title: "ChoiceGroup", group: "Component", path: "components/actions.html#choicegroup", keywords: "radio select group option choiceMark" },
	{ title: "DatePicker & HazelDatePicker", group: "Component", path: "components/actions.html#datepicker", keywords: "date calendar min max SwiftUI.DatePicker" },
	{ title: "Badge", group: "Component", path: "components/feedback.html#badge", keywords: "pill tag status tone solid outline quiet" },
	{ title: "Banner", group: "Component", path: "components/feedback.html#banner", keywords: "alert notice callout info warning danger success" },
	{ title: "Progress", group: "Component", path: "components/feedback.html#progress", keywords: "bar dynamic width percent slider indeterminate" },
	{ title: "Avatar", group: "Component", path: "components/feedback.html#avatar", keywords: "initials user image circle square" },
	{ title: "Typography (Text)", group: "Component", path: "components/feedback.html#typography", keywords: "font display headline title body label caption overline code kbd numeric" },
	{ title: "Menu & HazelMenu", group: "Component", path: "components/overlays.html#menu", keywords: "dropdown actions glass listItem destructive SwiftUI.Menu" },
	{ title: "Dialog", group: "Component", path: "components/overlays.html#dialog", keywords: "modal confirm overlay scrim" },
	{ title: "Sheet & HazelSheet", group: "Component", path: "components/overlays.html#sheet", keywords: "drawer bottom modal slots body footer SwiftUI sheet" },
	{ title: "TabBar", group: "Component", path: "components/overlays.html#tabbar", keywords: "tabs navigation selected panel" },
	{ title: "Card & Frame Surfaces", group: "Component", path: "components/layout.html#frame", keywords: "surface card inset muted overlay danger hint tile row" },
	{ title: "Stack", group: "Component", path: "components/layout.html#stack", keywords: "flex row column reflow density gap align justify" },
	{ title: "Divider", group: "Component", path: "components/layout.html#divider", keywords: "separator hairline line" },
	{ title: "Frosted Glass Materials", group: "Component", path: "components/layout.html#materials", keywords: "material floating elevated backdrop blur glass toast" },
	{ title: "Themes & Design Tokens", group: "Themes", path: "components/tokens.html", keywords: "createHazelTheme violet rose emerald amber sky colors spacing radius shadows motion scales" },
]

export interface RenderPageOptions {
	readonly path: string
	readonly title: string
	readonly eyebrow: string
	readonly description: string
	readonly section: SiteSection
	readonly toc: readonly TocItem[]
	readonly content: string
	readonly notices?: string
}

const hrefTo = (fromPath: string, targetPath: string): string => {
	const depth = fromPath.split("/").length - 1
	const prefix = depth > 0 ? "../".repeat(depth) : ""
	return prefix + targetPath
}

const LOGO_SVG = `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">
	<rect x="2" y="2" width="8.5" height="8.5" rx="2" fill="currentColor"/>
	<rect x="13.5" y="2" width="8.5" height="8.5" rx="2" fill="var(--ts-color-primary)"/>
	<rect x="2" y="13.5" width="8.5" height="8.5" rx="2" fill="currentColor" opacity="0.45"/>
	<rect x="13.5" y="13.5" width="8.5" height="8.5" rx="2" fill="currentColor" opacity="0.82"/>
</svg>`

const MENU_ICON = `<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><line x1="4" y1="7" x2="20" y2="7"/><line x1="4" y1="12" x2="20" y2="12"/><line x1="4" y1="17" x2="20" y2="17"/></svg>`
const SEARCH_ICON = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/></svg>`
const SUN_ICON = `<svg class="icon-sun" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2"/><path d="M12 20v2"/><path d="m4.93 4.93 1.41 1.41"/><path d="m17.66 17.66 1.41 1.41"/><path d="M2 12h2"/><path d="M20 12h2"/><path d="m6.34 17.66-1.41 1.41"/><path d="m19.07 4.93-1.41 1.41"/></svg>`
const MOON_ICON = `<svg class="icon-moon" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"/></svg>`

const DOCS_SITE_CSS = `
:root {
  --doc-header-h: 56px;
  --doc-sidebar-w: 244px;
  --doc-toc-w: 216px;
  --doc-bg: #ffffff;
  --doc-subtle: #fafafa;
  --doc-surface: #ffffff;
  --doc-border: #e4e4e7;
  --doc-border-subtle: #f4f4f5;
  --doc-fg: #09090b;
  --doc-fg-2: #3f3f46;
  --doc-muted: #71717a;
  --doc-code-bg: #fafafa;
  --doc-code-bar: #f4f4f5;
  --doc-grid-line: rgba(9, 9, 11, 0.045);
  --tok-kw: #7c3aed;
  --tok-str: #0d9488;
  --tok-num: #d97706;
  --tok-ty: #0284c7;
  --tok-fn: #6d28d9;
  --tok-prop: #1e40af;
  --tok-attr: #b45309;
  --tok-cm: #71717a;
  --tok-op: #52525b;
}
.dark {
  --doc-bg: #09090b;
  --doc-subtle: #111113;
  --doc-surface: #0f0f12;
  --doc-border: rgba(255, 255, 255, 0.09);
  --doc-border-subtle: rgba(255, 255, 255, 0.05);
  --doc-fg: #fafafa;
  --doc-fg-2: #d4d4d8;
  --doc-muted: #a1a1aa;
  --doc-code-bg: #0e0e11;
  --doc-code-bar: #16161a;
  --doc-grid-line: rgba(255, 255, 255, 0.045);
  --tok-kw: #c4b5fd;
  --tok-str: #5eead4;
  --tok-num: #fbbf24;
  --tok-ty: #7dd3fc;
  --tok-fn: #ddd6fe;
  --tok-prop: #93c5fd;
  --tok-attr: #fcd34d;
  --tok-cm: #71717a;
  --tok-op: #a1a1aa;
}
*, *::before, *::after { box-sizing: border-box; }
[hidden] { display: none !important; }
html {
  scroll-behavior: smooth;
  scroll-padding-top: calc(var(--doc-header-h) + 24px);
}
body {
  margin: 0;
  font-family: var(--ts-font-sans);
  background: var(--doc-bg);
  color: var(--doc-fg);
  line-height: 1.65;
  font-size: 14.5px;
  font-feature-settings: "cv02", "cv03", "cv04", "cv11";
  -webkit-font-smoothing: antialiased;
}
a:not([data-ts]) { color: var(--doc-fg); text-decoration: none; }
a[data-ts] { text-decoration: none; }
img, svg { max-width: 100%; }

/* ── Header (shadcn/ui minimalist top bar) ───────────────────────────── */
.site-header {
  position: sticky;
  top: 0;
  z-index: 40;
  height: var(--doc-header-h);
  background: color-mix(in srgb, var(--doc-bg) 82%, transparent);
  backdrop-filter: blur(12px);
  -webkit-backdrop-filter: blur(12px);
  border-bottom: 1px solid var(--doc-border);
}
.header-inner {
  max-width: 1440px;
  height: 100%;
  margin: 0 auto;
  padding: 0 24px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
}
.header-left {
  display: flex;
  align-items: center;
  gap: 24px;
  min-width: 0;
}
.brand-link {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  color: var(--doc-fg);
  font-weight: 650;
  font-size: 14.5px;
  letter-spacing: -0.02em;
  flex-shrink: 0;
}
.brand-link:hover { opacity: 0.85; }
.top-nav {
  display: flex;
  align-items: center;
  gap: 20px;
}
.top-nav-link {
  font-size: 13.5px;
  font-weight: 450;
  color: var(--doc-muted) !important;
  transition: color 120ms ease;
  white-space: nowrap;
}
.top-nav-link:hover,
.top-nav-link[aria-current="true"] {
  color: var(--doc-fg) !important;
}
.top-nav-link[aria-current="true"] {
  font-weight: 550;
}
.header-right {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-shrink: 0;
}
.search-trigger {
  display: inline-flex;
  align-items: center;
  justify-content: space-between;
  gap: 18px;
  height: 32px;
  padding: 0 8px 0 11px;
  border-radius: 8px;
  border: 1px solid var(--doc-border);
  background: var(--doc-subtle);
  color: var(--doc-muted);
  font-family: inherit;
  font-size: 13px;
  cursor: pointer;
  transition: border-color 120ms ease, color 120ms ease, background-color 120ms ease;
}
.search-trigger:hover {
  border-color: var(--ts-color-border-hover);
  color: var(--doc-fg);
}
.search-trigger-left { display: inline-flex; align-items: center; gap: 7px; }
.kbd-chip {
  font-family: var(--ts-font-mono);
  font-size: 10.5px;
  font-weight: 500;
  padding: 1px 5px;
  border-radius: 5px;
  border: 1px solid var(--doc-border);
  background: var(--doc-bg);
  color: var(--doc-muted);
}
.header-sep {
  width: 1px;
  height: 18px;
  background: var(--doc-border);
  margin: 0 2px;
}
.swatch-bar {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 0 4px;
}
.swatch-dot-btn {
  width: 14px;
  height: 14px;
  border-radius: 9999px;
  border: none;
  padding: 0;
  cursor: pointer;
  background: var(--swatch);
  opacity: 0.72;
  transition: transform 120ms ease, opacity 120ms ease, box-shadow 120ms ease;
}
.swatch-dot-btn:hover { transform: scale(1.15); opacity: 1; }
.swatch-dot-btn[data-selected] {
  opacity: 1;
  box-shadow: 0 0 0 2px var(--doc-bg), 0 0 0 3.5px var(--swatch);
}
.icon-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 5px;
  height: 32px;
  padding: 0 9px;
  border-radius: 8px;
  border: 1px solid transparent;
  background: transparent;
  color: var(--doc-muted);
  font-family: inherit;
  font-size: 12.5px;
  font-weight: 500;
  cursor: pointer;
  transition: background-color 120ms ease, color 120ms ease, border-color 120ms ease;
}
.icon-btn:hover {
  background: var(--doc-subtle);
  color: var(--doc-fg);
}
.icon-btn[data-selected] {
  background: var(--doc-subtle);
  border-color: var(--doc-border);
  color: var(--doc-fg);
}
.icon-btn-sq { width: 32px; padding: 0; }
.mobile-menu-btn { display: none; flex-shrink: 0; }
.dark .icon-moon { display: none; }
html:not(.dark) .icon-sun { display: none; }

/* ── 3-Column Architectural Frame (Tailwind v4 hairlines) ────────────── */
.site-shell {
  max-width: 1440px;
  margin: 0 auto;
  display: grid;
  grid-template-columns: var(--doc-sidebar-w) minmax(0, 1fr) var(--doc-toc-w);
  border-left: 1px solid var(--doc-border-subtle);
  border-right: 1px solid var(--doc-border-subtle);
}

/* ── Left Sidebar (Tailwind v4 left-rail track) ──────────────────────── */
.site-sidebar {
  border-right: 1px solid var(--doc-border);
}
.sidebar-inner {
  position: sticky;
  top: var(--doc-header-h);
  padding: 26px 16px 36px 24px;
}
.sidebar-group { margin-bottom: 24px; }
.sidebar-group-title {
  font-family: var(--ts-font-mono);
  font-size: 11px;
  font-weight: 600;
  text-transform: uppercase;
  letter-spacing: 0.06em;
  color: var(--doc-fg);
  margin-bottom: 8px;
}
.sidebar-list {
  list-style: none;
  margin: 0;
  padding: 0;
  border-left: 1px solid var(--doc-border);
  display: flex;
  flex-direction: column;
}
.sidebar-link {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 5px 10px 5px 14px;
  margin-left: -1px;
  border-left: 1.5px solid transparent;
  font-size: 13.5px;
  color: var(--doc-muted) !important;
  transition: color 120ms ease, border-color 120ms ease;
}
.sidebar-link:hover {
  color: var(--doc-fg) !important;
  border-left-color: var(--doc-muted);
}
.sidebar-link[aria-current="page"] {
  color: var(--doc-fg) !important;
  font-weight: 550;
  border-left-color: var(--ts-color-primary);
}
.sidebar-badge {
  font-family: var(--ts-font-mono);
  font-size: 10px;
  font-weight: 550;
  padding: 1px 5px;
  border-radius: 4px;
  border: 1px solid var(--doc-border);
  background: var(--doc-subtle);
  color: var(--doc-muted);
}
.sidebar-theme-mobile { display: none; margin-bottom: 20px; padding-bottom: 16px; border-bottom: 1px solid var(--doc-border); }

/* ── Main Content ────────────────────────────────────────────────────── */
.site-main {
  min-width: 0;
  padding: 36px 52px 84px;
}
.doc-article {
  max-width: 780px;
  margin: 0 auto;
  min-width: 0;
}
.page-header {
  padding-bottom: 28px;
  margin-bottom: 34px;
  border-bottom: 1px solid var(--doc-border);
}
.page-eyebrow {
  font-family: var(--ts-font-mono);
  font-size: 11.5px;
  font-weight: 550;
  text-transform: uppercase;
  letter-spacing: 0.08em;
  color: var(--ts-color-accent-fg);
  margin-bottom: 10px;
}
.page-title {
  margin: 0 0 12px;
  font-size: clamp(28px, 3.2vw, 36px);
  line-height: 1.15;
  letter-spacing: -0.035em;
  font-weight: 700;
  color: var(--doc-fg);
}
.page-desc {
  margin: 0;
  font-size: 16px;
  line-height: 1.62;
  color: var(--doc-muted);
  max-width: 64ch;
}

/* ── Open Typographic Hero (Tailwind v4 × shadcn) ────────────────────── */
.hero-open {
  padding: 12px 0 36px;
  margin-bottom: 36px;
  border-bottom: 1px solid var(--doc-border);
}
.hero-announcement {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  padding: 4px 12px 4px 8px;
  border-radius: 9999px;
  border: 1px solid var(--doc-border);
  background: var(--doc-subtle);
  font-size: 12.5px;
  font-weight: 500;
  color: var(--doc-fg-2) !important;
  margin-bottom: 20px;
  transition: border-color 120ms ease;
}
.hero-announcement:hover { border-color: var(--ts-color-ring); }
.hero-dot {
  width: 7px;
  height: 7px;
  border-radius: 9999px;
  background: var(--ts-color-primary);
}
.hero-title {
  margin: 0 0 16px;
  font-size: clamp(32px, 4.2vw, 44px);
  line-height: 1.08;
  letter-spacing: -0.04em;
  font-weight: 750;
  color: var(--doc-fg);
}
.hero-sub {
  margin: 0 0 24px;
  font-size: 16.5px;
  line-height: 1.6;
  color: var(--doc-muted);
  max-width: 60ch;
}
.hero-metrics {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  margin-top: 32px;
  border: 1px solid var(--doc-border);
  border-radius: 12px;
  overflow: hidden;
  background: var(--doc-subtle);
}
.hero-metric {
  padding: 14px 16px;
  border-right: 1px solid var(--doc-border);
}
.hero-metric:last-child { border-right: none; }
.hero-metric-val {
  font-family: var(--ts-font-mono);
  font-size: 16px;
  font-weight: 650;
  letter-spacing: -0.02em;
  color: var(--doc-fg);
}
.hero-metric-lbl {
  font-size: 12px;
  color: var(--doc-muted);
  margin-top: 2px;
}

/* ── Sections & Prose ────────────────────────────────────────────────── */
.doc-section {
  margin-bottom: 48px;
  min-width: 0;
}
.doc-h2 {
  position: relative;
  margin: 0 0 10px;
  font-size: 21px;
  line-height: 1.3;
  letter-spacing: -0.025em;
  font-weight: 650;
  color: var(--doc-fg);
  padding-bottom: 10px;
  border-bottom: 1px solid var(--doc-border-subtle);
}
.doc-h2 .anchor {
  position: absolute;
  left: -20px;
  color: var(--doc-muted) !important;
  opacity: 0;
  font-weight: 400;
  transition: opacity 120ms ease;
}
.doc-h2:hover .anchor { opacity: 0.7; }
.doc-h3 {
  margin: 26px 0 10px;
  font-size: 15.5px;
  font-weight: 600;
  letter-spacing: -0.015em;
  color: var(--doc-fg);
}
.doc-lead {
  margin: 0 0 18px;
  color: var(--doc-muted);
  font-size: 14.5px;
  line-height: 1.65;
}
.ic {
  font-family: var(--ts-font-mono);
  font-size: 0.85em;
  padding: 1.5px 5.5px;
  border-radius: 5px;
  background: var(--doc-subtle);
  border: 1px solid var(--doc-border);
  color: var(--doc-fg);
}
.mono-pill {
  font-family: var(--ts-font-mono);
  font-size: 11px;
  font-weight: 500;
  padding: 2px 8px;
  border-radius: 6px;
  border: 1px solid var(--doc-border);
  background: var(--doc-subtle);
  color: var(--doc-muted);
  white-space: nowrap;
}

/* ── Code Blocks (shadcn crisp editor surface + line numbers) ────────── */
.code-shell {
  border-radius: 10px;
  border: 1px solid var(--doc-border);
  background: var(--doc-code-bg);
  overflow: hidden;
  margin: 16px 0;
  min-width: 0;
}
.code-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  min-height: 40px;
  padding: 0 10px 0 14px;
  background: var(--doc-code-bar);
  border-bottom: 1px solid var(--doc-border);
}
.code-filename {
  font-family: var(--ts-font-mono);
  font-size: 12px;
  font-weight: 500;
  color: var(--doc-muted);
}
.code-tabs {
  display: flex;
  align-items: stretch;
  gap: 2px;
  overflow-x: auto;
  align-self: stretch;
}
.code-tab {
  position: relative;
  border: none;
  border-bottom: 2px solid transparent;
  background: transparent;
  color: var(--doc-muted);
  font-family: inherit;
  font-size: 12.5px;
  font-weight: 500;
  padding: 0 10px;
  cursor: pointer;
  white-space: nowrap;
  transition: color 120ms ease, border-color 120ms ease;
}
.code-tab:hover { color: var(--doc-fg); }
.code-tab[data-active] {
  color: var(--doc-fg);
  border-bottom-color: var(--doc-fg);
}
.copy-btn {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  height: 26px;
  padding: 0 8px;
  border-radius: 6px;
  border: 1px solid transparent;
  background: transparent;
  color: var(--doc-muted);
  font-family: inherit;
  font-size: 11.5px;
  font-weight: 500;
  cursor: pointer;
  flex-shrink: 0;
  transition: color 120ms ease, background-color 120ms ease, border-color 120ms ease;
}
.copy-btn:hover {
  color: var(--doc-fg);
  background: var(--doc-bg);
  border-color: var(--doc-border);
}
.copy-btn[data-copied] { color: var(--ts-color-success-subtle-fg); }
.code-pre {
  margin: 0;
  padding: 14px 16px;
  overflow-x: auto;
  font-family: var(--ts-font-mono);
  font-size: 12.5px;
  line-height: 1.65;
  tab-size: 2;
  color: var(--doc-fg);
}
.code-pre.has-lines { padding: 14px 16px 14px 0; }
.cl { display: flex; min-width: max-content; }
.cl-n {
  display: inline-block;
  width: 40px;
  padding-right: 14px;
  text-align: right;
  user-select: none;
  color: var(--doc-muted);
  opacity: 0.45;
  flex-shrink: 0;
  font-size: 11.5px;
}
.cl-t { flex: 1; }
.tok-kw { color: var(--tok-kw); }
.tok-str { color: var(--tok-str); }
.tok-num { color: var(--tok-num); }
.tok-ty { color: var(--tok-ty); }
.tok-fn { color: var(--tok-fn); }
.tok-prop { color: var(--tok-prop); }
.tok-attr { color: var(--tok-attr); }
.tok-cm { color: var(--tok-cm); font-style: italic; }
.tok-op { color: var(--tok-op); }

/* ── Showcase (shadcn live preview + attached code) ──────────────────── */
.showcase {
  border-radius: 12px;
  border: 1px solid var(--doc-border);
  background: var(--doc-surface);
  overflow: hidden;
  margin: 18px 0 24px;
  min-width: 0;
}
.showcase-header {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 12px 16px;
  border-bottom: 1px solid var(--doc-border);
  background: var(--doc-subtle);
}
.showcase-meta { display: flex; flex-direction: column; gap: 1px; }
.showcase-title { font-size: 13.5px; font-weight: 600; color: var(--doc-fg); }
.showcase-sub { font-size: 12.5px; color: var(--doc-muted); }
.showcase-stage {
  padding: 28px 24px;
  background-color: var(--ts-color-bg);
  background-image:
    linear-gradient(to right, var(--doc-grid-line) 1px, transparent 1px),
    linear-gradient(to bottom, var(--doc-grid-line) 1px, transparent 1px);
  background-size: 24px 24px;
  min-width: 0;
}
.showcase-stage.is-centered {
  display: flex;
  align-items: center;
  justify-content: center;
  min-height: 180px;
}
.showcase-stage-plain { background-image: none; }
.showcase-code .code-shell {
  margin: 0;
  border: none;
  border-top: 1px solid var(--doc-border);
  border-radius: 0;
}

/* ── Callouts (clean shadcn left-bordered note) ──────────────────────── */
.doc-callout {
  margin: 18px 0;
  padding: 13px 16px;
  border-radius: 10px;
  border: 1px solid var(--doc-border);
  border-left-width: 3px;
  background: var(--doc-subtle);
}
.doc-callout.tone-accent { border-left-color: var(--ts-color-primary); }
.doc-callout.tone-info { border-left-color: var(--ts-color-info-subtle-fg); }
.doc-callout.tone-success { border-left-color: var(--ts-color-success); }
.doc-callout.tone-warning { border-left-color: var(--ts-color-warning); }
.callout-title { font-size: 13.5px; font-weight: 600; color: var(--doc-fg); margin-bottom: 3px; }
.callout-body { font-size: 13.5px; color: var(--doc-fg-2); line-height: 1.6; }

/* ── Numbered Steps (shadcn guide rhythm) ────────────────────────────── */
.doc-steps {
  list-style: none;
  margin: 20px 0;
  padding: 0 0 0 16px;
  border-left: 1px solid var(--doc-border);
}
.doc-step {
  position: relative;
  padding: 0 0 24px 22px;
}
.doc-step:last-child { padding-bottom: 0; }
.doc-step-num {
  position: absolute;
  left: -29px;
  top: 0;
  width: 24px;
  height: 24px;
  border-radius: 9999px;
  border: 1px solid var(--doc-border);
  background: var(--doc-subtle);
  color: var(--doc-fg);
  font-family: var(--ts-font-mono);
  font-size: 11.5px;
  font-weight: 600;
  display: inline-flex;
  align-items: center;
  justify-content: center;
}
.doc-step-title { margin: 0 0 8px; font-size: 15px; font-weight: 600; color: var(--doc-fg); }

/* ── Allowed vs Rejected Comparison Cards ────────────────────────────── */
.compare-grid { margin: 16px 0 22px; }
.compare-card {
  border-radius: 10px;
  border: 1px solid var(--doc-border);
  background: var(--doc-code-bg);
  overflow: hidden;
  min-width: 0;
}
.compare-bar {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 8px 14px;
  font-size: 12px;
  font-weight: 600;
  border-bottom: 1px solid var(--doc-border);
  background: var(--doc-code-bar);
}
.compare-dot { width: 8px; height: 8px; border-radius: 9999px; flex-shrink: 0; }
.compare-card.is-good .compare-dot { background: var(--ts-color-success); }
.compare-card.is-bad .compare-dot { background: var(--ts-color-danger); }

/* ── Tailwind-Style Minimal Tables ───────────────────────────────────── */
.table-wrap {
  width: 100%;
  overflow-x: auto;
  margin: 16px 0 24px;
  border-top: 1px solid var(--doc-border);
  border-bottom: 1px solid var(--doc-border);
}
.doc-table {
  width: 100%;
  border-collapse: collapse;
  font-size: 13.5px;
  text-align: left;
}
.doc-table th {
  padding: 10px 12px 10px 0;
  font-family: var(--ts-font-mono);
  font-size: 11.5px;
  font-weight: 600;
  text-transform: uppercase;
  letter-spacing: 0.04em;
  color: var(--doc-muted);
  border-bottom: 1px solid var(--doc-border);
  white-space: nowrap;
}
.doc-table td {
  padding: 11px 16px 11px 0;
  border-bottom: 1px solid var(--doc-border-subtle);
  vertical-align: top;
  color: var(--doc-fg-2);
}
.doc-table tr:last-child td { border-bottom: none; }

/* ── Grids, Link Cards & Utilities ───────────────────────────────────── */
.row { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }
.two-col { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 14px; }
.three-col { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 14px; }
.auto-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(220px, 1fr)); gap: 12px; }
.dot { width: 10px; height: 10px; border-radius: 9999px; display: inline-block; flex-shrink: 0; }

.link-card {
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding: 16px;
  border-radius: 10px;
  border: 1px solid var(--doc-border);
  background: var(--doc-bg);
  transition: border-color 120ms ease, background-color 120ms ease;
}
.link-card:hover {
  border-color: var(--ts-color-border-hover);
  background: var(--doc-subtle);
}
.link-card-eyebrow {
  font-family: var(--ts-font-mono);
  font-size: 10.5px;
  font-weight: 550;
  text-transform: uppercase;
  letter-spacing: 0.06em;
  color: var(--ts-color-accent-fg);
}
.link-card-title {
  display: flex;
  align-items: center;
  justify-content: space-between;
  font-size: 14.5px;
  font-weight: 600;
  color: var(--doc-fg);
}
.link-card-arrow { color: var(--doc-muted); transition: transform 120ms ease; }
.link-card:hover .link-card-arrow { transform: translateX(3px); color: var(--doc-fg); }
.link-card-desc { font-size: 13px; line-height: 1.5; color: var(--doc-muted); }

/* ── Glass Stage, Swatches & Native Dialogs ──────────────────────────── */
.glass-stage {
  position: relative;
  padding: 28px 20px;
  border-radius: 10px;
  background:
    radial-gradient(circle at 18% 22%, rgba(105, 56, 239, 0.78), transparent 52%),
    radial-gradient(circle at 82% 28%, rgba(225, 29, 72, 0.65), transparent 48%),
    radial-gradient(circle at 52% 88%, rgba(14, 165, 233, 0.72), transparent 55%),
    linear-gradient(135deg, #18181b 0%, #27272a 100%);
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: center;
  gap: 16px;
  min-height: 210px;
}
.swatch-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(175px, 1fr)); gap: 8px; }
.swatch {
  display: flex;
  align-items: center;
  gap: 9px;
  padding: 7px 9px;
  border: 1px solid var(--doc-border);
  border-radius: 8px;
  background: var(--doc-bg);
}
.chip {
  width: 22px;
  height: 22px;
  border-radius: 5px;
  border: 1px solid var(--doc-border);
  flex-shrink: 0;
}
.swatch code { font-family: var(--ts-font-mono); font-size: 11.5px; word-break: break-all; color: var(--doc-fg); }

dialog.hazel-modal {
  padding: 0;
  border: none;
  background: transparent;
  max-width: min(500px, calc(100vw - 32px));
  width: 100%;
  overflow: visible;
}
dialog.hazel-modal::backdrop,
dialog.hazel-sheet::backdrop,
dialog.cmd-dialog::backdrop {
  background: rgba(0, 0, 0, 0.55);
  backdrop-filter: blur(4px);
}
dialog.hazel-sheet {
  margin: auto auto 0 auto;
  max-width: min(540px, 100vw);
  width: 100%;
  padding: 0;
  border: none;
  background: transparent;
}

/* ── ⌘K Command Search Dialog ────────────────────────────────────────── */
dialog.cmd-dialog {
  margin: 80px auto auto auto;
  padding: 0;
  border: 1px solid var(--doc-border);
  border-radius: 12px;
  background: var(--doc-bg);
  color: var(--doc-fg);
  width: min(560px, calc(100vw - 24px));
  box-shadow: 0 24px 64px rgba(0, 0, 0, 0.35);
  overflow: hidden;
}
.cmd-input-row {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 0 14px;
  height: 46px;
  border-bottom: 1px solid var(--doc-border);
  color: var(--doc-muted);
}
.cmd-input {
  flex: 1;
  border: none;
  outline: none;
  background: transparent;
  color: var(--doc-fg);
  font-family: inherit;
  font-size: 14px;
}
.cmd-results {
  max-height: 340px;
  overflow-y: auto;
  padding: 6px;
}
.cmd-item {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 8px 10px;
  border-radius: 7px;
  font-size: 13.5px;
  color: var(--doc-fg) !important;
  cursor: pointer;
}
.cmd-item:hover,
.cmd-item[data-active] {
  background: var(--doc-subtle);
}
.cmd-item-group {
  font-family: var(--ts-font-mono);
  font-size: 10.5px;
  color: var(--doc-muted);
}
.cmd-empty {
  padding: 28px 16px;
  text-align: center;
  font-size: 13px;
  color: var(--doc-muted);
}

/* ── Prev / Next Pagination ──────────────────────────────────────────── */
.doc-pager {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px;
  margin-top: 52px;
  padding-top: 24px;
  border-top: 1px solid var(--doc-border);
}
.pager-card {
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding: 12px 14px;
  border-radius: 10px;
  border: 1px solid var(--doc-border);
  background: var(--doc-bg);
  transition: border-color 120ms ease, background-color 120ms ease;
}
.pager-card:hover { border-color: var(--ts-color-border-hover); background: var(--doc-subtle); }
.pager-next { text-align: right; }
.pager-kicker { font-size: 11.5px; color: var(--doc-muted); }
.pager-title { font-size: 14px; font-weight: 550; color: var(--doc-fg); }

/* ── Right TOC (with live ScrollSpy) ─────────────────────────────────── */
.site-toc {
  position: sticky;
  top: var(--doc-header-h);
  align-self: start;
  padding: 28px 20px 28px 16px;
}
.toc-title {
  font-family: var(--ts-font-mono);
  font-size: 11px;
  font-weight: 600;
  text-transform: uppercase;
  letter-spacing: 0.06em;
  color: var(--doc-fg);
  margin-bottom: 10px;
}
.toc-list {
  list-style: none;
  margin: 0;
  padding: 0;
  border-left: 1px solid var(--doc-border);
  display: flex;
  flex-direction: column;
}
.toc-link {
  display: block;
  padding: 4px 0 4px 12px;
  margin-left: -1px;
  border-left: 1.5px solid transparent;
  font-size: 12.5px;
  line-height: 1.45;
  color: var(--doc-muted) !important;
  transition: color 120ms ease, border-color 120ms ease;
}
.toc-link:hover { color: var(--doc-fg) !important; }
.toc-link[data-active] {
  color: var(--doc-fg) !important;
  font-weight: 550;
  border-left-color: var(--ts-color-primary);
}

.sidebar-backdrop {
  display: none;
  position: fixed;
  inset: 0;
  z-index: 49;
  background: rgba(0, 0, 0, 0.5);
}
.sidebar-backdrop.open { display: block; }
input[type="range"] { accent-color: var(--ts-color-primary); }

/* ── Responsive Breakpoints ──────────────────────────────────────────── */
@media (max-width: 1220px) {
  .site-shell { grid-template-columns: var(--doc-sidebar-w) minmax(0, 1fr); }
  .site-toc { display: none; }
  .site-main { padding: 30px 36px 68px; }
}
@media (max-width: 920px) {
  .site-shell { grid-template-columns: minmax(0, 1fr); border: none; }
  .mobile-menu-btn { display: inline-flex; }
  .site-sidebar {
    position: fixed;
    top: 0;
    left: 0;
    bottom: 0;
    width: 280px;
    overflow-y: auto;
    z-index: 50;
    background: var(--doc-bg);
    transform: translateX(-105%);
    transition: transform 180ms ease;
    box-shadow: 0 16px 48px rgba(0, 0, 0, 0.3);
  }
  .site-sidebar.open { transform: translateX(0); }
  .sidebar-inner { position: static; padding: 20px 18px 32px; }
  .site-main { padding: 24px 18px 60px; }
  .header-inner { padding: 0 14px; gap: 10px; }
  .two-col, .three-col { grid-template-columns: minmax(0, 1fr); }
  .hero-metrics { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .hero-metric:nth-child(2) { border-right: none; }
  .hero-metric:nth-child(1), .hero-metric:nth-child(2) { border-bottom: 1px solid var(--doc-border); }
}
@media (max-width: 680px) {
  .header-swatch-bar, .header-sep, .search-label-hide, .brand-wordmark, .top-nav-hide-sm { display: none; }
  .sidebar-theme-mobile { display: block; }
  .header-left { gap: 8px; }
  .top-nav { gap: 10px; }
  .top-nav-link { font-size: 13px; }
  .search-trigger { gap: 0; padding: 0 8px; }
  .doc-pager { grid-template-columns: minmax(0, 1fr); }
  .showcase-stage { padding: 18px 14px; }
}
`

const buildSidebar = (currentPath: string, currentSection: SiteSection, brandDotsHtml: string): string => {
	const groups = currentSection === "docs" ? DOCS_SIDEBAR : COMPONENTS_SIDEBAR
	const groupHtml = groups
		.map((g) => {
			const items = g.items
				.map((item) => {
					const baseTarget = item.path.split("#")[0] ?? item.path
					const isCurrent = item.path === currentPath || (baseTarget === currentPath && !item.path.includes("#"))
					return `<li><a class="sidebar-link" href="${hrefTo(currentPath, item.path)}" ${isCurrent ? 'aria-current="page"' : ""}><span>${escapeHtml(item.label)}</span>${item.badge ? `<span class="sidebar-badge">${escapeHtml(item.badge)}</span>` : ""}</a></li>`
				})
				.join("")
			return `<div class="sidebar-group">
			<div class="sidebar-group-title">${escapeHtml(g.title)}</div>
			<ul class="sidebar-list">${items}</ul>
		</div>`
		})
		.join("")

	return `<aside class="site-sidebar" id="site-sidebar" aria-label="Section navigation">
	<div class="sidebar-inner">
		<div class="sidebar-theme-mobile">
			<div class="sidebar-group-title">Brand Theme</div>
			<div class="swatch-bar" role="group" aria-label="Brand theme presets">${brandDotsHtml}</div>
		</div>
		${groupHtml}
	</div>
</aside>`
}

const buildPager = (currentPath: string, currentSection: SiteSection): string => {
	const list = NAV_ORDER.filter((p) => (currentSection === "docs" ? p.section === "docs" : p.section !== "docs"))
	const idx = list.findIndex((p) => p.path === currentPath)
	if (idx === -1) return ""
	const prev = list[idx - 1]
	const next = list[idx + 1]
	return `<nav class="doc-pager" aria-label="Pagination">
	${
		prev
			? `<a class="pager-card" href="${hrefTo(currentPath, prev.path)}"><span class="pager-kicker">← Previous</span><span class="pager-title">${escapeHtml(prev.title)}</span></a>`
			: "<div></div>"
	}
	${
		next
			? `<a class="pager-card pager-next" href="${hrefTo(currentPath, next.path)}"><span class="pager-kicker">Next →</span><span class="pager-title">${escapeHtml(next.title)}</span></a>`
			: "<div></div>"
	}
</nav>`
}

const trackOffCls = cls(hazelStyles.toggleTrack({ checked: false }))
const trackOnCls = cls(hazelStyles.toggleTrack({ checked: true }))

const buildClientScript = (fromPath: string): string => {
	const prefix = fromPath.includes("/") ? "../" : ""
	const searchDataJson = JSON.stringify(
		SEARCH_INDEX.map((item) => ({ ...item, href: prefix + item.path })),
	)

	return `(() => {
  const STORAGE_KEY = 'tessera-docs-prefs-v2';
  const DENSE_ID = '${hazelThemes.dense.id}';
  const TRACK_ON = '${trackOnCls}';
  const TRACK_OFF = '${trackOffCls}';
  const SEARCH_ITEMS = ${searchDataJson};

  const readPrefs = () => {
    try { return JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}') || {}; }
    catch { return {}; }
  };
  const writePrefs = (next) => {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(next)); }
    catch {}
  };

  const state = Object.assign({ scheme: null, dense: false, brand: '' }, readPrefs());
  const root = document.documentElement;
  const densityScope = document.getElementById('density-scope');
  const schemeBtn = document.getElementById('scheme-btn');
  const denseBtn = document.getElementById('dense-btn');

  const isDarkNow = () => {
    if (state.scheme === 'dark') return true;
    if (state.scheme === 'light') return false;
    return window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
  };

  const syncUi = () => {
    const dark = isDarkNow();
    root.classList.toggle('dark', dark);
    if (schemeBtn) schemeBtn.setAttribute('aria-pressed', String(dark));
    if (state.brand) root.setAttribute('data-ts-theme', state.brand);
    else root.removeAttribute('data-ts-theme');

    if (densityScope) {
      if (state.dense) densityScope.setAttribute('data-ts-theme', DENSE_ID);
      else densityScope.removeAttribute('data-ts-theme');
    }
    if (denseBtn) {
      denseBtn.toggleAttribute('data-selected', Boolean(state.dense));
      denseBtn.setAttribute('aria-pressed', String(Boolean(state.dense)));
    }
    document.querySelectorAll('[data-brand-btn]').forEach((btn) => {
      const id = btn.getAttribute('data-brand-btn') || '';
      btn.toggleAttribute('data-selected', id === (state.brand || ''));
    });
  };
  syncUi();

  if (schemeBtn) {
    schemeBtn.addEventListener('click', () => {
      state.scheme = isDarkNow() ? 'light' : 'dark';
      writePrefs(state);
      syncUi();
    });
  }
  if (denseBtn) {
    denseBtn.addEventListener('click', () => {
      state.dense = !state.dense;
      writePrefs(state);
      syncUi();
    });
  }
  document.querySelectorAll('[data-brand-btn]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.brand = btn.getAttribute('data-brand-btn') || '';
      writePrefs(state);
      syncUi();
    });
  });

  // Mobile sidebar drawer
  const sidebar = document.getElementById('site-sidebar');
  const backdrop = document.getElementById('sidebar-backdrop');
  const menuBtn = document.getElementById('mobile-menu-btn');
  const setDrawer = (open) => {
    if (!sidebar || !backdrop) return;
    sidebar.classList.toggle('open', open);
    backdrop.classList.toggle('open', open);
    if (menuBtn) menuBtn.setAttribute('aria-expanded', String(open));
  };
  if (menuBtn) menuBtn.addEventListener('click', () => setDrawer(!sidebar.classList.contains('open')));
  if (backdrop) backdrop.addEventListener('click', () => setDrawer(false));

  // ⌘K Command Search Palette
  const cmdDialog = document.getElementById('cmd-search-dialog');
  const cmdInput = document.getElementById('cmd-search-input');
  const cmdResults = document.getElementById('cmd-search-results');
  const searchTrigger = document.getElementById('search-trigger');
  let activeCmdIdx = 0;

  const renderCmdList = (query) => {
    if (!cmdResults) return;
    const q = (query || '').trim().toLowerCase();
    const matches = SEARCH_ITEMS.filter((it) => {
      if (!q) return true;
      return (it.title + ' ' + it.group + ' ' + it.keywords).toLowerCase().includes(q);
    }).slice(0, 12);
    activeCmdIdx = 0;
    if (matches.length === 0) {
      cmdResults.innerHTML = '<div class="cmd-empty">No matching docs or components.</div>';
      return;
    }
    cmdResults.innerHTML = matches.map((m, i) =>
      '<a class="cmd-item" href="' + m.href + '" data-cmd-idx="' + i + '"' + (i === 0 ? ' data-active=""' : '') + '>' +
      '<span>' + m.title + '</span><span class="cmd-item-group">' + m.group + '</span></a>'
    ).join('');
  };

  const openCmd = () => {
    if (!cmdDialog || typeof cmdDialog.showModal !== 'function') return;
    renderCmdList('');
    if (cmdInput) cmdInput.value = '';
    cmdDialog.showModal();
    if (cmdInput) cmdInput.focus();
  };

  if (searchTrigger) searchTrigger.addEventListener('click', openCmd);
  if (cmdDialog) {
    cmdDialog.addEventListener('click', (e) => { if (e.target === cmdDialog) cmdDialog.close(); });
  }
  if (cmdInput) {
    cmdInput.addEventListener('input', () => renderCmdList(cmdInput.value));
    cmdInput.addEventListener('keydown', (e) => {
      const items = cmdResults ? [...cmdResults.querySelectorAll('.cmd-item')] : [];
      if (!items.length) return;
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        activeCmdIdx = (activeCmdIdx + 1) % items.length;
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        activeCmdIdx = (activeCmdIdx - 1 + items.length) % items.length;
      } else if (e.key === 'Enter') {
        e.preventDefault();
        const target = items[activeCmdIdx];
        if (target) { cmdDialog.close(); window.location.href = target.getAttribute('href'); }
        return;
      } else return;
      items.forEach((el, i) => el.toggleAttribute('data-active', i === activeCmdIdx));
      items[activeCmdIdx].scrollIntoView({ block: 'nearest' });
    });
  }
  document.addEventListener('keydown', (e) => {
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
      e.preventDefault();
      if (cmdDialog && cmdDialog.open) cmdDialog.close();
      else openCmd();
    } else if (e.key === 'Escape') {
      setDrawer(false);
    }
  });

  // ScrollSpy for right-hand TOC
  const tocLinks = [...document.querySelectorAll('.toc-link')];
  const sections = tocLinks.map((a) => document.getElementById((a.getAttribute('href') || '').slice(1))).filter(Boolean);
  if (tocLinks.length && sections.length && 'IntersectionObserver' in window) {
    tocLinks[0].setAttribute('data-active', '');
    const obs = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        if (entry.isIntersecting) {
          const id = entry.target.id;
          tocLinks.forEach((a) => a.toggleAttribute('data-active', a.getAttribute('href') === '#' + id));
        }
      }
    }, { rootMargin: '-72px 0px -70% 0px', threshold: 0 });
    sections.forEach((s) => obs.observe(s));
  }

  // Code tabs
  document.querySelectorAll('[data-tab-group]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const group = btn.getAttribute('data-tab-group');
      const idx = btn.getAttribute('data-tab-idx');
      const b64 = btn.getAttribute('data-tab-b64') || '';
      document.querySelectorAll('[data-tab-group="' + group + '"]').forEach((b) => {
        b.toggleAttribute('data-active', b.getAttribute('data-tab-idx') === idx);
      });
      document.querySelectorAll('[data-panel-group="' + group + '"]').forEach((p) => {
        p.hidden = p.getAttribute('data-panel-idx') !== idx;
      });
      const copyBtn = document.querySelector('[data-copy-for="' + group + '"]');
      if (copyBtn) copyBtn.setAttribute('data-copy-b64', b64);
    });
  });

  // Copy buttons
  document.querySelectorAll('[data-copy-b64]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const b64 = btn.getAttribute('data-copy-b64') || '';
      const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
      const text = new TextDecoder().decode(bytes);
      try {
        await navigator.clipboard.writeText(text);
      } catch {
        const ta = document.createElement('textarea');
        ta.value = text;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        ta.remove();
      }
      const label = btn.querySelector('span');
      const orig = label ? label.textContent : 'Copy';
      btn.setAttribute('data-copied', '');
      if (label) label.textContent = 'Copied';
      setTimeout(() => {
        btn.removeAttribute('data-copied');
        if (label) label.textContent = orig;
      }, 1500);
    });
  });

  // Interactive Toggle rows
  document.querySelectorAll('[data-toggle-row]').forEach((row) => {
    row.addEventListener('click', () => {
      if (row.hasAttribute('disabled')) return;
      const next = row.getAttribute('aria-pressed') !== 'true';
      row.setAttribute('aria-pressed', String(next));
      const track = row.querySelector('[data-toggle-track]');
      if (track) track.className = next ? TRACK_ON : TRACK_OFF;
      const statusId = row.getAttribute('data-toggle-status');
      if (statusId) {
        const el = document.getElementById(statusId);
        if (el) el.textContent = next ? 'On' : 'Off';
      }
    });
  });

  // Interactive ChoiceGroup
  document.querySelectorAll('[data-choice-group]').forEach((group) => {
    const multi = group.getAttribute('data-choice-multi') === 'true';
    group.querySelectorAll('[data-choice-option]').forEach((opt) => {
      opt.addEventListener('click', () => {
        if (multi) opt.toggleAttribute('data-selected');
        else {
          group.querySelectorAll('[data-choice-option]').forEach((o) => o.removeAttribute('data-selected'));
          opt.setAttribute('data-selected', '');
        }
      });
    });
  });

  // Interactive TabBar
  document.querySelectorAll('[data-tabbar]').forEach((bar) => {
    bar.querySelectorAll('[data-tab-item]').forEach((tab) => {
      tab.addEventListener('click', () => {
        const key = tab.getAttribute('data-tab-item');
        bar.querySelectorAll('[data-tab-item]').forEach((t) => t.toggleAttribute('data-selected', t === tab));
        const target = bar.getAttribute('data-tabbar-panels');
        if (target) {
          document.querySelectorAll('[data-tabbar-panel="' + target + '"]').forEach((panel) => {
            panel.hidden = panel.getAttribute('data-tab-key') !== key;
          });
        }
      });
    });
  });

  // Interactive Progress sliders
  document.querySelectorAll('[data-progress-slider]').forEach((slider) => {
    const fillId = slider.getAttribute('data-progress-fill');
    const labelId = slider.getAttribute('data-progress-label');
    slider.addEventListener('input', () => {
      const fill = fillId && document.getElementById(fillId);
      const lbl = labelId && document.getElementById(labelId);
      if (fill) fill.style.setProperty('--ts-dyn-w', slider.value + '%');
      if (lbl) lbl.textContent = slider.value + '%';
    });
  });

  // Interactive Menu selection
  document.querySelectorAll('[data-menu-item]').forEach((item) => {
    item.addEventListener('click', () => {
      const outId = item.getAttribute('data-menu-output');
      const container = item.closest('[data-menu-list]');
      if (container) {
        container.querySelectorAll('[data-menu-item]').forEach((el) => el.removeAttribute('data-selected'));
        item.setAttribute('data-selected', '');
      }
      if (outId) {
        const out = document.getElementById(outId);
        if (out) out.textContent = item.getAttribute('data-menu-item') || '';
      }
    });
  });

  // Interactive Dialogs & Sheets
  document.querySelectorAll('[data-open-modal]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const dlg = document.getElementById(btn.getAttribute('data-open-modal') || '');
      if (dlg && typeof dlg.showModal === 'function') dlg.showModal();
    });
  });
  document.querySelectorAll('[data-close-modal]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const dlg = btn.closest('dialog');
      if (dlg && typeof dlg.close === 'function') dlg.close();
    });
  });
  document.querySelectorAll('dialog.hazel-modal, dialog.hazel-sheet').forEach((dlg) => {
    dlg.addEventListener('click', (e) => { if (e.target === dlg) dlg.close(); });
  });

  // Interactive DatePicker readout
  document.querySelectorAll('[data-date-input]').forEach((input) => {
    const outId = input.getAttribute('data-date-out');
    input.addEventListener('change', () => {
      const out = outId && document.getElementById(outId);
      if (out) out.textContent = input.value || '(cleared)';
    });
  });

  // Interactive Button Playground
  const btnPreview = document.getElementById('btn-playground-target');
  const btnReadout = document.getElementById('btn-playground-readout');
  if (btnPreview) {
    const stateMap = { variant: 'primary', size: 'regular', disabled: false };
    const mapAttr = btnPreview.getAttribute('data-btn-map');
    const classMap = mapAttr ? JSON.parse(mapAttr) : {};
    const updateBtn = () => {
      const key = stateMap.variant + ':' + stateMap.size;
      if (classMap[key]) btnPreview.className = classMap[key];
      btnPreview.disabled = stateMap.disabled;
      btnPreview.toggleAttribute('data-selected', stateMap.variant === 'chip' || stateMap.variant === 'filter');
      if (btnReadout) {
        btnReadout.textContent = 'hazelStyles.button({ variant: "' + stateMap.variant + '", size: "' + stateMap.size + '" })' + (stateMap.disabled ? ' · disabled' : '');
      }
    };
    document.querySelectorAll('[data-pg-variant]').forEach((b) => {
      b.addEventListener('click', () => {
        stateMap.variant = b.getAttribute('data-pg-variant') || 'primary';
        document.querySelectorAll('[data-pg-variant]').forEach((x) => x.toggleAttribute('data-selected', x === b));
        updateBtn();
      });
    });
    document.querySelectorAll('[data-pg-size]').forEach((b) => {
      b.addEventListener('click', () => {
        stateMap.size = b.getAttribute('data-pg-size') || 'regular';
        document.querySelectorAll('[data-pg-size]').forEach((x) => x.toggleAttribute('data-selected', x === b));
        updateBtn();
      });
    });
    const pgDis = document.getElementById('pg-disabled');
    if (pgDis) {
      pgDis.addEventListener('click', () => {
        stateMap.disabled = !stateMap.disabled;
        pgDis.toggleAttribute('data-selected', stateMap.disabled);
        pgDis.textContent = stateMap.disabled ? 'Disabled: On' : 'Disabled: Off';
        updateBtn();
      });
    }
  }

  // Interactive Token Search
  const tokenSearch = document.getElementById('token-search');
  if (tokenSearch) {
    const countEl = document.getElementById('token-match-count');
    tokenSearch.addEventListener('input', () => {
      const q = tokenSearch.value.trim().toLowerCase();
      let shown = 0;
      document.querySelectorAll('[data-token-name]').forEach((el) => {
        const name = (el.getAttribute('data-token-name') || '').toLowerCase();
        const match = !q || name.includes(q);
        el.style.display = match ? '' : 'none';
        if (match) shown++;
      });
      if (countEl) countEl.textContent = shown + ' tokens';
    });
  }
})();`
}

const NO_FLASH_SCRIPT = `(() => {
  try {
    const p = JSON.parse(localStorage.getItem('tessera-docs-prefs-v2') || '{}') || {};
    const dark = p.scheme === 'dark' || (p.scheme !== 'light' && window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches);
    if (dark) document.documentElement.classList.add('dark');
    if (p.brand) document.documentElement.setAttribute('data-ts-theme', p.brand);
  } catch {
    if (window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches) {
      document.documentElement.classList.add('dark');
    }
  }
})();`

export const renderPage = (opts: RenderPageOptions): string => {
	const brandDots = brandPresets
		.map(
			(p, i) =>
				`<button type="button" class="swatch-dot-btn" style="--swatch:${p.swatch}" data-brand-btn="${p.theme ? p.theme.id : ""}" ${i === 0 ? 'data-selected=""' : ""} title="${p.label} (${p.radiusLabel} radius)" aria-label="${p.label} brand theme"></button>`,
		)
		.join("")

	const tocHtml =
		opts.toc.length > 0
			? `<aside class="site-toc" aria-label="On this page">
	<div class="toc-title">On This Page</div>
	<ul class="toc-list">
		${opts.toc.map((t) => `<li><a class="toc-link" href="#${escapeHtml(t.id)}">${escapeHtml(t.label)}</a></li>`).join("")}
	</ul>
</aside>`
			: `<aside class="site-toc"></aside>`

	const isThemes = opts.path === "components/tokens.html"

	return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(opts.title)} — Tessera</title>
<meta name="description" content="${escapeHtml(opts.description)}">
<script>${NO_FLASH_SCRIPT}</script>
<style>${compiledHazelCss}</style>
<style>${DOCS_SITE_CSS}</style>
</head>
<body>
<div id="density-scope">
	<header class="site-header">
		<div class="header-inner">
			<div class="header-left">
				<button type="button" class="icon-btn icon-btn-sq mobile-menu-btn" id="mobile-menu-btn" aria-label="Open navigation" aria-expanded="false">${MENU_ICON}</button>
				<a class="brand-link" href="${hrefTo(opts.path, "index.html")}">
					${LOGO_SVG}
					<span class="brand-wordmark">tessera</span>
				</a>
				<nav class="top-nav" aria-label="Primary navigation">
					<a class="top-nav-link" href="${hrefTo(opts.path, "index.html")}" ${opts.section === "docs" ? 'aria-current="true"' : ""}>Docs</a>
					<a class="top-nav-link" href="${hrefTo(opts.path, "components/index.html")}" ${opts.section === "components" && !isThemes ? 'aria-current="true"' : ""}>Components</a>
					<a class="top-nav-link top-nav-hide-sm" href="${hrefTo(opts.path, "components/tokens.html")}" ${isThemes ? 'aria-current="true"' : ""}>Themes</a>
				</nav>
			</div>
			<div class="header-right">
				<button type="button" class="search-trigger" id="search-trigger" aria-label="Search documentation">
					<span class="search-trigger-left">${SEARCH_ICON}<span class="search-label-hide">Search documentation...</span></span>
					<span class="kbd-chip search-label-hide">⌘K</span>
				</button>
				<span class="header-sep" aria-hidden="true"></span>
				<div class="swatch-bar header-swatch-bar" role="group" aria-label="Brand theme presets">${brandDots}</div>
				<button type="button" class="icon-btn" id="dense-btn" aria-pressed="false" title="Toggle Hazel dense theme">Dense</button>
				<button type="button" class="icon-btn icon-btn-sq" id="scheme-btn" aria-pressed="false" title="Toggle Light / Dark mode" aria-label="Toggle color scheme">${SUN_ICON}${MOON_ICON}</button>
			</div>
		</div>
	</header>

	<dialog id="cmd-search-dialog" class="cmd-dialog" aria-label="Search documentation">
		<div class="cmd-input-row">
			${SEARCH_ICON}
			<input id="cmd-search-input" class="cmd-input" type="search" placeholder="Search docs, components, APIs..." autocomplete="off">
			<span class="kbd-chip">ESC</span>
		</div>
		<div id="cmd-search-results" class="cmd-results"></div>
	</dialog>

	<div class="sidebar-backdrop" id="sidebar-backdrop"></div>

	<div class="site-shell">
		${buildSidebar(opts.path, opts.section, brandDots)}
		<main class="site-main">
			<article class="doc-article">
				${
					opts.path === "index.html"
						? opts.content
						: `<header class="page-header">
					<div class="page-eyebrow">${escapeHtml(opts.eyebrow)}</div>
					<h1 class="page-title">${escapeHtml(opts.title)}</h1>
					<p class="page-desc">${escapeHtml(opts.description)}</p>
				</header>
				${opts.content}`
				}
				${buildPager(opts.path, opts.section)}
			</article>
		</main>
		${tocHtml}
	</div>
	${opts.notices ? `<pre hidden>${escapeHtml(opts.notices)}</pre>` : ""}
</div>
<script>${buildClientScript(opts.path)}</script>
</body>
</html>`
}
