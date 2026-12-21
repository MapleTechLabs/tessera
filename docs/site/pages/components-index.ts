/**
 * Components Reference — All Components Directory (`components/index.html`).
 * shadcn/ui-style clean component directory + live ui.createTheme switcher.
 */
import { readFileSync } from "node:fs"
import * as controls from "../../../packages/tessera-ui/src/components/index.ts"
import { renderPage, type TocItem } from "../layout.ts"
import { brandPresets, cls, dynAttrs, uiStyles } from "../theme-data.ts"
import { apiTable, linkCard, section } from "../ui.ts"

const support = readFileSync(new URL("../../host-support.md", import.meta.url), "utf8")
	.split("\n")
	.filter((line) => line.startsWith("| "))
	.slice(2)
	.map((line) => line.split("|").slice(1, -1).map((cell) => cell.trim()))
if (support.some((row) => row.length !== 4) ||
	support.map(([name]) => name).sort().join() !== Object.keys(controls).sort().join()) {
	throw new Error("Update docs/host-support.md for each exported Tessera UI component")
}

const toc: TocItem[] = [
	{ id: "directory", label: "Component Directory" },
	{ id: "theme-bar", label: "Live Brand Themes" },
	{ id: "quick-gallery", label: "Interactive Preview" },
	{ id: "host-mapped", label: "Apple Host-Mapped Controls" },
	{ id: "support", label: "Host support" },
]

export const buildComponentsIndex = (): string => {
	const directorySection = section(
		"directory",
		"Component Directory",
		"Every Tessera UI control is built on strict token-closed <code class=\"ic\">uiStyles</code> (<code class=\"ic\">@mapletechlabs/tessera/ui/style</code>) and runs on both Web and SwiftUI.",
		`<div class="three-col">
	${linkCard("actions.html#button", "Button", "11 variants, 5 sizes, iconOnly, circle & press scale.", "Actions")}
	${linkCard("actions.html#textfield", "TextField", "Revision-rebased InputState with focus ring & errors.", "Inputs")}
	${linkCard("actions.html#toggle", "Toggle / UiToggle", "Styled switch or native SwiftUI.Toggle via Layer.", "Apple Mapped")}
	${linkCard("actions.html#choicegroup", "ChoiceGroup", "Single & multi-select cards using group(\"option\").", "Inputs")}
	${linkCard("actions.html#datepicker", "DatePicker", "Bounded ISO dates or native SwiftUI.DatePicker.", "Apple Mapped")}
	${linkCard("feedback.html#badge", "Badge", "6 tones, 5 appearances, 3 sizes & pill corners.", "Feedback")}
	${linkCard("feedback.html#banner", "Banner", "Inline semantic alerts with actions & dismiss.", "Feedback")}
	${linkCard("feedback.html#progress", "Progress", "Geometry-only dynamic(pct) width bar.", "Feedback")}
	${linkCard("feedback.html#avatar", "Avatar", "9 sizes, auto initials & round/square corners.", "Display")}
	${linkCard("feedback.html#typography", "Typography", "12 responsive compact/regular roles & 8 tones.", "Display")}
	${linkCard("overlays.html#menu", "Menu / UiMenu", "Frosted glass menu or native SwiftUI.Menu.", "Apple Mapped")}
	${linkCard("overlays.html#dialog", "Dialog", "Native modal overlay with scrim & dismiss.", "Overlays")}
	${linkCard("overlays.html#sheet", "Sheet / UiSheet", "Typed body & footer slots or SwiftUI .sheet.", "Apple Mapped")}
	${linkCard("overlays.html#tabbar", "TabBar", "Accessible tab strip with selected elevation.", "Navigation")}
	${linkCard("layout.html#frame", "Card & Frame", "10 semantic surface presets (card, inset, overlay…).", "Layout")}
	${linkCard("layout.html#stack", "Stack", "Vertical, horizontal & responsive reflow flex.", "Layout")}
	${linkCard("layout.html#divider", "Divider", "Hairline & labeled section separators.", "Layout")}
	${linkCard("tokens.html", "Themes & Tokens", "ui.createTheme, semantic colors, scales & motion.", "Foundations")}
</div>`,
	)

	const brandButtons = brandPresets
		.map(
			(p, i) => `<button type="button" data-ts="pressable" data-brand-btn="${p.theme ? p.theme.id : ""}" ${i === 0 ? 'data-selected=""' : ""} class="${cls(uiStyles.button({ variant: "chip", size: "small" }))}">
			<span class="dot" style="background:${p.swatch}"></span>
			<span>${p.label}</span>
			<span style="opacity:0.65;font-size:11px">${p.radiusLabel}</span>
		</button>`,
		)
		.join("\n")

	const themeBarSection = section(
		"theme-bar",
		"Live Brand Themes",
		"Pick a <code class=\"ic\">ui.createTheme(...)</code> preset below, toggle <strong>Dense</strong>, or switch Light / Dark in the header — every live preview across the reference updates instantly.",
		`<div class="row">${brandButtons}</div>`,
	)

	const quickGallerySection = section(
		"quick-gallery",
		"Interactive Preview",
		"A live strip compiled from real <code class=\"ic\">uiStyles</code> atoms.",
		`<div class="two-col">
	<div data-ts="box" class="${cls(uiStyles.card)}">
		<div class="row" style="justify-content:space-between">
			<span data-ts="text" class="${cls(uiStyles.text({ role: "label", strong: true }))}">Buttons &amp; Badges</span>
			<a href="actions.html#button" style="font-size:12.5px;color:var(--ts-color-accent-fg)">Inspect →</a>
		</div>
		<div class="row">
			<button type="button" data-ts="pressable" class="${cls(uiStyles.button({ variant: "primary", size: "small" }))}">Primary</button>
			<button type="button" data-ts="pressable" class="${cls(uiStyles.button({ variant: "secondary", size: "small" }))}">Secondary</button>
			<button type="button" data-ts="pressable" class="${cls(uiStyles.button({ variant: "outline", size: "small" }))}">Outline</button>
			<button type="button" data-ts="pressable" class="${cls(uiStyles.button({ variant: "danger", size: "small" }))}">Danger</button>
		</div>
		<div class="row">
			<span data-ts="box" class="${cls(uiStyles.badge({ tone: "accent", pill: true }))}">accent</span>
			<span data-ts="box" class="${cls(uiStyles.badge({ tone: "success", pill: true }))}">success</span>
			<span data-ts="box" class="${cls(uiStyles.badge({ tone: "warning", pill: true }))}">warning</span>
			<span data-ts="box" class="${cls(uiStyles.badge({ tone: "danger", pill: true }))}">danger</span>
		</div>
	</div>
	<div data-ts="box" class="${cls(uiStyles.card)}">
		<div class="row" style="justify-content:space-between">
			<span data-ts="text" class="${cls(uiStyles.text({ role: "label", strong: true }))}">Toggle &amp; Dynamic Progress</span>
			<a href="feedback.html#progress" style="font-size:12.5px;color:var(--ts-color-accent-fg)">Inspect →</a>
		</div>
		<button type="button" data-ts="pressable" data-toggle-row="" aria-pressed="true" class="${cls(uiStyles.toggleRow)}" style="width:100%">
			<span data-ts="text" class="${cls(uiStyles.text({ role: "label" }))}">Enable live sync</span>
			<span data-ts="box" data-toggle-track="" class="${cls(uiStyles.toggleTrack({ checked: true }))}"><span data-ts="box" class="${cls(uiStyles.toggleThumb)}"></span></span>
		</button>
		<div data-ts="box" class="${cls(uiStyles.stack({ density: "snug" }))}">
			<div class="row" style="justify-content:space-between">
				<span data-ts="text" class="${cls(uiStyles.text({ role: "caption", tone: "muted" }))}">Upload (<span id="ov-prog-lbl">72%</span>)</span>
				<input type="range" min="0" max="100" value="72" data-progress-slider="" data-progress-fill="ov-prog-fill" data-progress-label="ov-prog-lbl" aria-label="Upload progress">
			</div>
			<div data-ts="box" class="${cls(uiStyles.progressTrack)}">
				<div id="ov-prog-fill" data-ts="box" ${dynAttrs(uiStyles.progressFill(72))}></div>
			</div>
		</div>
	</div>
</div>`,
	)

	const hostMappedSection = section(
		"host-mapped",
		"Apple Host-Mapped Controls",
		"Provide <code class=\"ic\">UiPortableLayer</code> on Web or swap to <code class=\"ic\">UiAppleLayer</code> on iOS/macOS to render real native SwiftUI controls with zero screen changes.",
		`<div class="two-col">
	${linkCard("actions.html#toggle", "UiToggle", "Portable Tessera UI switch ↔ native SwiftUI.Toggle.", "HostComponent")}
	${linkCard("actions.html#datepicker", "UiDatePicker", "Portable date input ↔ native SwiftUI.DatePicker.", "HostComponent")}
	${linkCard("overlays.html#menu", "UiMenu", "Frosted glass menu ↔ native SwiftUI.Menu.", "HostComponent")}
	${linkCard("overlays.html#sheet", "UiSheet", "Slotted modal sheet ↔ native SwiftUI .sheet.", "HostComponent")}
</div>`,
	)

	const supportSection = section(
		"support",
		"Host support",
		"Compare default controls and their interaction limits. Verify keyboard and screen-reader behavior in your own screens.",
		apiTable(["Component", "Web", "SwiftUI", "Interaction and accessibility"], support),
	)

	return renderPage({
		path: "components/index.html",
		title: "Components",
		eyebrow: "Components Reference · Tessera UI",
		description:
			"Token-closed cross-platform controls built on @mapletechlabs/tessera/ui and @mapletechlabs/tessera/ui/style.",
		section: "components",
		toc,
		content: directorySection + themeBarSection + quickGallerySection + hostMappedSection + supportSection,
	})
}
