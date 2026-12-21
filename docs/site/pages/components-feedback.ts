/**
 * Components Reference — Feedback & Display (`components/feedback.html`).
 * Covers: Badge, Banner, Progress, Avatar, Typography (Text).
 */
import { renderPage, type TocItem } from "../layout.ts"
import { cls, dynAttrs, hazelStyles } from "../theme-data.ts"
import { apiTable, demoCard, inlineCode, section } from "../ui.ts"

const toc: TocItem[] = [
	{ id: "badge", label: "Badge" },
	{ id: "banner", label: "Banner" },
	{ id: "progress", label: "Progress" },
	{ id: "avatar", label: "Avatar" },
	{ id: "typography", label: "Typography (Text)" },
]

const tones = ["neutral", "accent", "success", "warning", "danger", "info"] as const

export const buildComponentsFeedback = (): string => {
	const badgesSolid = tones
		.map((tone) => `<span data-ts="box" class="${cls(hazelStyles.badge({ tone, pill: true }))}">${tone}</span>`)
		.join("\n")
	const badgesOutline = tones
		.map(
			(tone) =>
				`<span data-ts="box" class="${cls(hazelStyles.badge({ tone, appearance: "outline" }))}">${tone}</span>`,
		)
		.join("\n")
	const badgesQuiet = tones
		.map(
			(tone) =>
				`<span data-ts="box" class="${cls(hazelStyles.badge({ tone, appearance: "quietOutline" }))}">${tone}</span>`,
		)
		.join("\n")

	const badgePreview = `<div data-ts="box" class="${cls(hazelStyles.stack({ density: "compact" }))}">
	<div class="row">${badgesSolid}</div>
	<div class="row">${badgesOutline}</div>
	<div class="row">${badgesQuiet}</div>
	<div class="row">
		<span data-ts="box" class="${cls(hazelStyles.badge({ tone: "accent", size: "small" }))}">small</span>
		<span data-ts="box" class="${cls(hazelStyles.badge({ tone: "accent", size: "regular" }))}">regular</span>
		<span data-ts="box" class="${cls(hazelStyles.badge({ tone: "accent", size: "large" }))}">large</span>
		<span data-ts="box" class="${cls(hazelStyles.badge({ tone: "success", appearance: "plain" }))}">plain</span>
	</div>
</div>`

	const badgeSection = section(
		"badge",
		"Badge",
		"Compact status indicators with 6 semantic tones, 5 appearances (<code class=\"ic\">solid</code>, <code class=\"ic\">outline</code>, <code class=\"ic\">quiet</code>, <code class=\"ic\">quietOutline</code>, <code class=\"ic\">plain</code>), 3 sizes, and optional pill corners.",
		demoCard({
			title: "Badge Tones, Appearances & Sizes",
			subtitle: "Every subtle fill and ink pair automatically adapts across Light, Dark, and custom brand themes",
			badge: "6 tones · 5 appearances",
			preview: badgePreview,
			tabs: [
				{
					label: "Hazel Control",
					lang: "ts",
					code: `import { Badge } from "@mapletechlabs/tessera-ui"

Badge({ label: "Shipped", tone: "success", pill: true })
Badge({ label: "Beta", tone: "accent", appearance: "outline", size: "small" })
Badge({ label: "Needs review", tone: "warning", appearance: "quietOutline" })`,
				},
				{
					label: "Style Variant",
					lang: "ts",
					code: `import { hazelStyles } from "@mapletechlabs/tessera/ui/hazel"

h.box
  .style(hazelStyles.badge({ tone: "accent", appearance: "solid", size: "regular", pill: true }))
  .children(h.text("Active"))`,
				},
			],
		}) +
			apiTable(
				["Prop / Variant", "Type", "Default"],
				[
					[inlineCode("label / detail / title"), "`string`", "Primary text, optional muted detail, and hover hint (`title`)."],
					[inlineCode("tone"), "`\"neutral\" | \"accent\" | \"success\" | \"warning\" | \"danger\" | \"info\"`", inlineCode("neutral")],
					[inlineCode("appearance"), "`\"solid\" | \"outline\" | \"quiet\" | \"quietOutline\" | \"plain\"`", inlineCode("solid")],
					[inlineCode("size"), "`\"small\" | \"regular\" | \"large\"`", inlineCode("regular")],
					[inlineCode("pill / icon / image / truncate"), "`boolean` / `IconName` / `string`", "`false`"],
				],
			),
	)

	const bannersHtml = (["neutral", "accent", "success", "warning", "danger", "info"] as const)
		.map((tone) => {
			const [title, desc] = {
				neutral: ["Neutral announcement", "Standard informational surface using muted background and border tokens."],
				accent: ["Scoped themes active", "Every token swaps cleanly across Web CSS variables and SwiftUI Environment."],
				success: ["All 139 TS + 7 SwiftUI checks passed", "Zero-specificity atomic CSS and native SwiftUI stay in lockstep."],
				warning: ["Dense mode preview", "Nesting a dense sub-theme scales spacing and motion without touching global state."],
				danger: ["Destructive action required", "Danger ink and subtle washes automatically adapt in light and dark schemes."],
				info: ["Wire protocol v2", "Theme registries attach lazily to #root and replay automatically on resync()."],
			}[tone]
			return `<div data-ts="box" class="${cls(hazelStyles.banner({ tone }))}">
		<div data-ts="box" class="${cls(hazelStyles.stack({ density: "none" }))}" style="flex:1">
			<span data-ts="text" class="${cls(hazelStyles.text({ role: "label", strong: true }))}">${title}</span>
			<span data-ts="text" class="${cls(hazelStyles.text({ role: "caption" }))}" style="opacity:0.86">${desc}</span>
		</div>
	</div>`
		})
		.join("\n")

	const bannerSection = section(
		"banner",
		"Banner",
		"Inline callouts and alert strips across all 6 semantic tones, with optional icon, actions slot, and dismiss handler.",
		demoCard({
			title: "Semantic Banner Tones",
			subtitle: "Built on hazelStyles.banner({ tone })",
			badge: "6 tones",
			preview: `<div data-ts="box" class="${cls(hazelStyles.stack({ density: "compact" }))}">${bannersHtml}</div>`,
			tabs: [
				{
					label: "Hazel Control",
					lang: "ts",
					code: `import { Banner, Button } from "@mapletechlabs/tessera/ui"

Banner(
  {
    tone: "accent",
    title: "Scoped themes active",
    description: "Every token swaps cleanly across Web CSS variables and SwiftUI Environment.",
    actions: Button({ label: "Inspect" }, { press: () => Msg.Inspect() }),
  },
  { dismiss: () => Msg.DismissBanner() },
)`,
				},
			],
		}) +
			apiTable(
				["Prop / Event", "Type", "Notes"],
				[
					[inlineCode("tone"), "`\"neutral\" | \"accent\" | \"success\" | \"warning\" | \"danger\" | \"info\"`", "Default `\"neutral\"`."],
					[inlineCode("title / description / icon"), "`string` / `IconName`", "Structured banner copy and optional leading icon."],
					[inlineCode("actions / children"), "`NoTextInput`", "Trailing action buttons and extra body elements."],
					[inlineCode("dismiss"), "`() => Msg`", "Renders a dismiss control when handler is supplied."],
				],
			),
	)

	const progressPreview = `<div data-ts="box" class="${cls(hazelStyles.card)}" style="max-width:500px">
	<div data-ts="box" class="${cls(hazelStyles.stack({ density: "snug" }))}">
		<div class="row" style="justify-content:space-between">
			<span data-ts="text" class="${cls(hazelStyles.text({ role: "label", strong: true }))}">Bundle compilation (<span id="fb-prog-lbl">68%</span>)</span>
			<input type="range" min="0" max="100" value="68" data-progress-slider="" data-progress-fill="fb-prog-fill" data-progress-label="fb-prog-lbl" aria-label="Bundle compilation percentage">
		</div>
		<div data-ts="box" class="${cls(hazelStyles.progressTrack)}">
			<div id="fb-prog-fill" data-ts="box" ${dynAttrs(hazelStyles.progressFill(68))}></div>
		</div>
	</div>
	<div data-ts="box" class="${cls(hazelStyles.stack({ density: "snug" }))}">
		<div class="row" style="justify-content:space-between">
			<span data-ts="text" class="${cls(hazelStyles.text({ role: "label" }))}">Syncing native bridge</span>
			<span data-ts="text" class="${cls(hazelStyles.text({ role: "caption", tone: "muted" }))}">Indeterminate</span>
		</div>
		<div data-ts="box" class="${cls(hazelStyles.progressTrack)}">
			<div data-ts="box" ${dynAttrs(hazelStyles.progressFill(35))}></div>
		</div>
	</div>
</div>`

	const progressSection = section(
		"progress",
		"Progress",
		"Powered by <code class=\"ic\">hazelStyles.progressFill(percent)</code> — a <code class=\"ic\">dynamic(...)</code> style that sets <code class=\"ic\">--ts-dyn-w</code> inline on Web (never generating unbounded CSS rules) and applies fractional width directly on SwiftUI.",
		demoCard({
			title: "Dynamic Progress Bar",
			subtitle: "Drag the slider to drive --ts-dyn-w directly in real time",
			badge: "dynamic(pct)",
			preview: progressPreview,
			tabs: [
				{
					label: "Hazel Control",
					lang: "ts",
					code: `import { Progress } from "@mapletechlabs/tessera-ui"

// Value in [0, 1]
Progress({ label: "Bundle compilation", value: 0.68 })
Progress({ label: "Syncing native bridge", indeterminate: true })`,
				},
				{
					label: "Dynamic Style",
					lang: "ts",
					code: `import { hazelStyles } from "@mapletechlabs/tessera/ui/hazel"

h.box.style(hazelStyles.progressTrack).children(
  h.box.style(hazelStyles.progressFill(68)),
)`,
				},
			],
		}) +
			apiTable(
				["Prop", "Type", "Notes"],
				[
					[inlineCode("value"), "`number` (`0..1`)", "Clamped to `[0, 1]` and converted to `0..100%` for `hazelStyles.progressFill(pct)`."],
					[inlineCode("label"), "`string`", "Renders label + tabular numeric percentage readout above the track."],
					[inlineCode("indeterminate"), "`boolean`", "Hides percentage text and displays indeterminate fill width."],
				],
			),
	)

	const avatarSizes = ["xxsmall", "xsmall", "small", "regular", "medium", "large", "xlarge"] as const
	const avatarPreview = `<div data-ts="box" class="${cls(hazelStyles.stack({ density: "cozy" }))}">
	<div class="row" style="gap:12px;align-items:center">
		${avatarSizes
			.map(
				(size) => `<div data-ts="box" class="${cls(hazelStyles.stack({ density: "tight", align: "center" }))}">
			<span data-ts="box" class="${cls(hazelStyles.avatar({ size }))}">HZ</span>
			<code class="ic" style="font-size:10.5px">${size}</code>
		</div>`,
			)
			.join("")}
	</div>
	<div class="row" style="gap:12px">
		<span data-ts="box" class="${cls(hazelStyles.avatar({ size: "medium", corners: "round" }))}">MK</span>
		<span data-ts="box" class="${cls(hazelStyles.avatar({ size: "medium", corners: "square" }))}">TS</span>
		<span data-ts="box" class="${cls(hazelStyles.avatar({ size: "large", corners: "square" }))}">UI</span>
	</div>
</div>`

	const avatarSection = section(
		"avatar",
		"Avatar",
		"Renders circular or rounded-square user/workspace identities with automatic initial extraction and 9 size steps (<code class=\"ic\">xxsmall</code> through <code class=\"ic\">xlarge</code>, plus <code class=\"ic\">inline</code> and <code class=\"ic\">row</code> aliases).",
		demoCard({
			title: "Avatar Sizes & Corner Shapes",
			subtitle: "Uses hazelStyles.avatar({ size, corners })",
			badge: "9 sizes",
			preview: avatarPreview,
			tabs: [
				{
					label: "Hazel Control",
					lang: "ts",
					code: `import { Avatar } from "@mapletechlabs/tessera/ui"

Avatar({ name: "Maki Suo", size: "regular" })
Avatar({ name: "Tessera Studio", initials: "TS", size: "medium", corners: "square" })`,
				},
			],
		}) +
			apiTable(
				["Prop / Event", "Type", "Notes"],
				[
					[inlineCode("name / initials / src"), "`string`", "Falls back from `src` image → `initials` → auto-extracted initials from `name`."],
					[inlineCode("size"), "`\"xxsmall\" | \"xsmall\" | \"small\" | \"inline\" | \"regular\" | \"row\" | \"medium\" | \"large\" | \"xlarge\"`", "Default `\"regular\"` (`32px`)."],
					[inlineCode("corners"), "`\"auto\" | \"round\" | \"square\"`", "Default `\"auto\"` (full circle)."],
					[inlineCode("presence / mark / press"), "`string` / `() => Msg`", "Optional status indicator and clickable press wrapper."],
				],
			),
	)

	const textRoles = [
		["display", "Display · 24px / 32px"],
		["stat", "12,480 · Tabular Numeric Stat"],
		["headline", "Headline · 18px / 28px"],
		["title", "Title · 16px / 24px"],
		["body", "Body · 16px compact / 14px regular responsive"],
		["label", "Label · 14px / 20px"],
		["caption", "Caption · 12px / 16px"],
		["overline", "Overline · 12px Uppercase Tracked"],
		["code", "const style = hazelStyles.text({ role: \"code\" })"],
		["kbd", "⌘K"],
	] as const

	const typoPreview = `<div data-ts="box" class="${cls(hazelStyles.stack({ density: "compact" }))}">
	${textRoles
		.map(
			([role, sample]) => `<div class="row" style="justify-content:space-between;padding:4px 0;border-bottom:1px solid var(--ts-color-separator)">
		<span data-ts="text" class="${cls(hazelStyles.text({ role }))}">${sample}</span>
		<code class="ic">${role}</code>
	</div>`,
		)
		.join("")}
</div>`

	const typoSection = section(
		"typography",
		"Typography (Text)",
		"Semantic text roles scale cleanly across <code class=\"ic\">compact</code> and <code class=\"ic\">regular</code> size classes (768px breakpoint on Web, <code class=\"ic\">horizontalSizeClass</code> on SwiftUI).",
		demoCard({
			title: "Hazel Text Roles",
			subtitle: "Supports role, tone, strong, numeric (tabular-nums), and truncate variants",
			badge: "12 roles · 8 tones",
			preview: typoPreview,
			tabs: [
				{
					label: "Hazel Text & Style",
					lang: "ts",
					code: `import { Text } from "@mapletechlabs/tessera-ui"
import { hazelStyles } from "@mapletechlabs/tessera-ui/hazel"

Text({ role: "headline", strong: true, children: "Release Summary" })
Text({ role: "caption", tone: "muted", children: "Compiled in 14ms" })

// Direct primitive style
h.text.style(hazelStyles.text({ role: "stat", numeric: true })).children("12,480")`,
				},
			],
		}) +
			apiTable(
				["Variant", "Values"],
				[
					[inlineCode("role"), "`display | stat | headline | title | body | label | caption | overline | code | kbd | tiny | micro`"],
					[inlineCode("tone"), "`default | muted | subtle | accent | success | warning | danger | info`"],
					[inlineCode("flags"), "`strong`, `numeric` (tabular numerals), `truncate` (single-line ellipsis)"],
				],
			),
	)

	return renderPage({
		path: "components/feedback.html",
		title: "Feedback & Display",
		eyebrow: "Components Reference · Hazel Controls",
		description:
			"Status badges, semantic banners, dynamic progress bars, avatars, and responsive typography roles.",
		section: "components",
		toc,
		content: badgeSection + bannerSection + progressSection + avatarSection + typoSection,
	})
}
