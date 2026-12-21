/**
 * Components Reference — Actions & Inputs (`components/actions.html`).
 * Covers: Button, TextField, Toggle / HazelToggle, ChoiceGroup, DatePicker / HazelDatePicker.
 */
import { escapeHtml } from "../highlight.ts"
import { renderPage, type TocItem } from "../layout.ts"
import { cls, hazelStyles } from "../theme-data.ts"
import { apiTable, demoCard, inlineCode, section } from "../ui.ts"

const toc: TocItem[] = [
	{ id: "button", label: "Button" },
	{ id: "textfield", label: "TextField" },
	{ id: "toggle", label: "Toggle & HazelToggle" },
	{ id: "choicegroup", label: "ChoiceGroup" },
	{ id: "datepicker", label: "DatePicker & HazelDatePicker" },
]

const buttonVariantNames = [
	"primary",
	"secondary",
	"outline",
	"ghost",
	"quiet",
	"dashed",
	"warning",
	"danger",
	"chip",
	"filter",
	"tag",
] as const

const buttonSizeNames = ["xsmall", "toolbar", "small", "regular", "large"] as const

export const buildComponentsActions = (): string => {
	// Precompute compiled class map for interactive Button playground
	const btnClassMap: Record<string, string> = {}
	for (const v of buttonVariantNames) {
		for (const s of buttonSizeNames) {
			btnClassMap[`${v}:${s}`] = cls(hazelStyles.button({ variant: v, size: s }))
		}
	}

	const buttonVariantsHtml = buttonVariantNames
		.map(
			(v) =>
				`<button type="button" data-ts="pressable" ${v === "chip" || v === "filter" ? 'data-selected=""' : ""} class="${cls(hazelStyles.button({ variant: v }))}">${v}</button>`,
		)
		.join("\n")

	const buttonSizesHtml = buttonSizeNames
		.map(
			(size) =>
				`<button type="button" data-ts="pressable" class="${cls(hazelStyles.button({ variant: "primary", size }))}">${size}</button>`,
		)
		.join("\n")

	const pgVariantChips = buttonVariantNames
		.map(
			(v, i) =>
				`<button type="button" data-ts="pressable" data-pg-variant="${v}" ${i === 0 ? 'data-selected=""' : ""} class="${cls(hazelStyles.button({ variant: "filter", size: "xsmall" }))}">${v}</button>`,
		)
		.join("")

	const pgSizeChips = buttonSizeNames
		.map(
			(s) =>
				`<button type="button" data-ts="pressable" data-pg-size="${s}" ${s === "regular" ? 'data-selected=""' : ""} class="${cls(hazelStyles.button({ variant: "filter", size: "xsmall" }))}">${s}</button>`,
		)
		.join("")

	const buttonPreview = `<div data-ts="box" class="${cls(hazelStyles.stack({ density: "cozy" }))}">
	<div data-ts="box" class="${cls(hazelStyles.frame({ surface: "inset" }))}">
		<div class="row" style="justify-content:space-between;margin-bottom:8px">
			<span data-ts="text" class="${cls(hazelStyles.text({ role: "overline", tone: "muted" }))}">Interactive Playground</span>
			<code class="ic" id="btn-playground-readout">hazelStyles.button({ variant: "primary", size: "regular" })</code>
		</div>
		<div class="row" style="min-height:52px;align-items:center">
			<button type="button" id="btn-playground-target" data-ts="pressable" data-btn-map="${escapeHtml(JSON.stringify(btnClassMap))}" class="${cls(hazelStyles.button({ variant: "primary", size: "regular" }))}">Deploy Release</button>
			<button type="button" id="pg-disabled" data-ts="pressable" class="${cls(hazelStyles.button({ variant: "outline", size: "xsmall" }))}">Disabled: Off</button>
		</div>
		<div class="row" style="gap:6px">${pgVariantChips}</div>
		<div class="row" style="gap:6px">${pgSizeChips}</div>
	</div>
	<div class="row">${buttonVariantsHtml}</div>
	<div data-ts="box" class="${cls(hazelStyles.divider)}"></div>
	<div class="row">
		${buttonSizesHtml}
		<button type="button" data-ts="pressable" disabled class="${cls(hazelStyles.button({ variant: "primary", size: "regular" }))}">disabled</button>
		<button type="button" data-ts="pressable" aria-label="Add" class="${cls(hazelStyles.button({ variant: "outline", size: "regular", iconOnly: true, circle: true }))}">+</button>
	</div>
</div>`

	const buttonSection = section(
		"button",
		"Button",
		"Supports 11 semantic variants, 5 sizes, <code class=\"ic\">iconOnly</code> square/circle compound variants, press-scale animation (<code class=\"ic\">press: { scale: 0.98 }</code>), focus rings, and inert disabled styling.",
		demoCard({
			title: "Button Variants, Sizes & Interactive Playground",
			subtitle: "Click any variant/size chip to inspect live compiled classes on the preview button",
			badge: "11 variants · 5 sizes",
			preview: buttonPreview,
			tabs: [
				{
					label: "Hazel Control",
					lang: "ts",
					code: `import { Button } from "@mapletechlabs/tessera-ui"
import { hazelStyles } from "@mapletechlabs/tessera-ui/hazel"

// Ready-made component (automatically forwards caller style/theme/group)
Button({ label: "Deploy Release", disabled: false }, { press: () => Msg.Deploy() })

// Or compose any variant directly on h.pressable
h.pressable
  .style(hazelStyles.button({ variant: "outline", size: "small" }))
  .on("press", Msg.Inspect())
  .children(h.text("Inspect"))

// Icon-only circular button (compoundVariants auto-set square width)
h.pressable
  .label("Add item")
  .style(hazelStyles.button({ variant: "outline", size: "regular", iconOnly: true, circle: true }))
  .on("press", Msg.Add())
  .children(h.text("+"))`,
				},
			],
		}) +
			apiTable(
				["Variant / Prop", "Values", "Default"],
				[
					[inlineCode("variant"), "`primary | secondary | outline | ghost | quiet | dashed | warning | danger | chip | filter | tag`", inlineCode("primary")],
					[inlineCode("size"), "`xsmall (24) | toolbar (28) | small (32) | regular (36) | large (44)`", inlineCode("regular")],
					[inlineCode("iconOnly"), "`boolean` (compoundVariants lock `width` to match `size`)", inlineCode("false")],
					[inlineCode("circle"), "`boolean` (sets `radius: t.radius.full`)", inlineCode("false")],
				],
			),
	)

	const textFieldPreview = `<div class="two-col">
	<div data-ts="box" class="${cls(hazelStyles.stack({ density: "snug" }))}">
		<span data-ts="text" class="${cls(hazelStyles.text({ role: "label", strong: true }))}">Workspace URL</span>
		<span data-ts="text" class="${cls(hazelStyles.text({ role: "caption", tone: "muted" }))}">Used for team invitations and deep links</span>
		<input data-ts="input" class="${cls(hazelStyles.input)}" value="hazel.mapletech.dev" placeholder="workspace.mapletech.dev" aria-label="Workspace URL">
	</div>
	<div data-ts="box" class="${cls(hazelStyles.stack({ density: "snug" }))}">
		<span data-ts="text" class="${cls(hazelStyles.text({ role: "label", strong: true }))}">API Key (Read-only / Error)</span>
		<span data-ts="text" class="${cls(hazelStyles.text({ role: "caption", tone: "muted" }))}">Focus to see focus-ring &amp; focusWithin border</span>
		<input data-ts="input" class="${cls(hazelStyles.input)}" value="ts_live_9821" aria-label="API Key">
		<span data-ts="text" class="${cls(hazelStyles.text({ role: "caption", tone: "danger" }))}">Rotate key before production deploy.</span>
	</div>
</div>`

	const textFieldSection = section(
		"textfield",
		"TextField",
		"Uses Tessera's revision-rebased <code class=\"ic\">InputState</code> (<code class=\"ic\">{ text, rev, edit }</code>) so local keystrokes never jump or drop while the Effect UI model updates asynchronously.",
		demoCard({
			title: "TextField & Input Styling",
			subtitle: "Includes field hover, focusWithin ring border, focusVisible ring, caretColor, and placeholderColor tokens",
			badge: "h.input",
			preview: textFieldPreview,
			tabs: [
				{
					label: "Hazel Control",
					lang: "ts",
					code: `import { TextField } from "@mapletechlabs/tessera-ui"

// In model: url: TextField.State (initialized with TextField.of("hazel.mapletech.dev"))
TextField(
  {
    label: "Workspace URL",
    description: "Used for team invitations and deep links",
    placeholder: "workspace.mapletech.dev",
    value: model.url,
    error: model.urlError,
  },
  {
    change: (event) => Msg.UrlEdited({ event }),
    submit: (event) => Msg.Save({ event }),
  },
)`,
				},
				{
					label: "Primitive Builder",
					lang: "ts",
					code: `import { hazelStyles } from "@mapletechlabs/tessera-ui/hazel"

h.input
  .style(hazelStyles.input)
  .label("Workspace URL")
  .placeholder("workspace.mapletech.dev")
  .value(model.url)
  .on("change", ({ value }) => Msg.SetUrl({ value }))`,
				},
			],
		}) +
			apiTable(
				["Prop / Event", "Type", "Notes"],
				[
					[inlineCode("value"), "`TextField.State` (`{ text, rev, edit }`)", "Revision-tracked state via `TextField.empty`, `TextField.apply(s, ev)`, `TextField.set(s, next)`."],
					[inlineCode("label / description / error"), "`string`", "Accessible label, muted helper caption, and danger validation message."],
					[inlineCode("placeholder / prefix / suffix"), "`string`", "Inline affordances flanking the input."],
					[inlineCode("inputKind / secret / monospace"), "`\"text\" | \"email\" | \"url\" | \"number\"`, `boolean`", "`secret: true` switches to `kind(\"password\")`."],
					[inlineCode("disabled / readOnly / required / autofocus / maxLength / copyable"), "`boolean` / `number`", "Standard input constraints + optional built-in Copy button."],
					[inlineCode("change / submit / focus / blur / escape / copy"), "Event handlers", "`change` & `submit` receive `InputChange` (`{ value, rev, edit }`)."],
				],
			),
	)

	const togglePreview = `<div data-ts="box" class="${cls(hazelStyles.card)}" style="max-width:480px">
	<button type="button" data-ts="pressable" data-toggle-row="" aria-pressed="true" class="${cls(hazelStyles.toggleRow)}" style="width:100%">
		<span data-ts="box" class="${cls(hazelStyles.stack({ density: "none" }))}" style="text-align:left">
			<span data-ts="text" class="${cls(hazelStyles.text({ role: "label" }))}">Email notifications</span>
			<span data-ts="text" class="${cls(hazelStyles.text({ role: "caption", tone: "muted" }))}">Portable styled switch on Web · SwiftUI.Toggle on iOS</span>
		</span>
		<span data-ts="box" data-toggle-track="" class="${cls(hazelStyles.toggleTrack({ checked: true }))}"><span data-ts="box" class="${cls(hazelStyles.toggleThumb)}"></span></span>
	</button>
	<div data-ts="box" class="${cls(hazelStyles.divider)}"></div>
	<button type="button" data-ts="pressable" data-toggle-row="" aria-pressed="false" class="${cls(hazelStyles.toggleRow)}" style="width:100%">
		<span data-ts="box" class="${cls(hazelStyles.stack({ density: "none" }))}" style="text-align:left">
			<span data-ts="text" class="${cls(hazelStyles.text({ role: "label" }))}">Reduced motion override</span>
			<span data-ts="text" class="${cls(hazelStyles.text({ role: "caption", tone: "muted" }))}">Click anywhere on the row to toggle</span>
		</span>
		<span data-ts="box" data-toggle-track="" class="${cls(hazelStyles.toggleTrack({ checked: false }))}"><span data-ts="box" class="${cls(hazelStyles.toggleThumb)}"></span></span>
	</button>
	<div data-ts="box" class="${cls(hazelStyles.divider)}"></div>
	<button type="button" data-ts="pressable" data-toggle-row="" disabled aria-pressed="true" class="${cls(hazelStyles.toggleRow)}" style="width:100%">
		<span data-ts="box" class="${cls(hazelStyles.stack({ density: "none" }))}" style="text-align:left">
			<span data-ts="text" class="${cls(hazelStyles.text({ role: "label" }))}">Managed by organization (disabled)</span>
			<span data-ts="text" class="${cls(hazelStyles.text({ role: "caption", tone: "muted" }))}">Inert disabled tier suppresses interaction</span>
		</span>
		<span data-ts="box" data-toggle-track="" class="${cls(hazelStyles.toggleTrack({ checked: true }))}"><span data-ts="box" class="${cls(hazelStyles.toggleThumb)}"></span></span>
	</button>
</div>`

	const toggleSection = section(
		"toggle",
		"Toggle & HazelToggle",
		"Use <code class=\"ic\">Toggle</code> for quick inline switches, or <code class=\"ic\">HazelToggle</code> (<code class=\"ic\">HostComponent.Service</code>) when you want Web to render the styled Hazel switch and Apple platforms to render a native <code class=\"ic\">SwiftUI.Toggle</code> via <code class=\"ic\">HazelAppleLayer</code>.",
		demoCard({
			title: "Interactive Toggle & Host-Mapped HazelToggle",
			subtitle: "Click either active row to toggle checked state",
			badge: "HostComponent",
			preview: togglePreview,
			tabs: [
				{
					label: "HazelToggle (HostComponent)",
					lang: "ts",
					code: `import { HazelToggle } from "@mapletechlabs/tessera-ui/hazel"

HazelToggle.render(h, {
  key: "email-notifs",
  props: {
    label: "Email notifications",
    checked: model.emailNotifications,
    disabled: false,
  },
  onEmit: {
    Changed: ({ checked }) => Msg.SetEmail({ checked }),
  },
})`,
				},
				{
					label: "SwiftUI Mapping",
					lang: "swift",
					code: `let host = TesseraHost(send: sendToJS)
  .register("appleToggle") { ctx in
    SwiftUI.Toggle(ctx.string("label"), isOn: Binding(
      get: { ctx.bool("checked") },
      set: { ctx.emit("change", ["checked": $0]) }
    ))
    .disabled(ctx.isDisabled)
    .modifier(ctx.styleModifier)
  }`,
				},
				{
					label: "Toggle Control",
					lang: "ts",
					code: `import { Toggle } from "@mapletechlabs/tessera-ui"

Toggle(
  {
    label: "Email notifications",
    description: "Receive summary digests",
    checked: model.emailNotifications,
  },
  { change: ({ checked }) => Msg.SetEmail({ checked }) },
)`,
				},
			],
		}) +
			apiTable(
				["Prop / Event", "Type", "Notes"],
				[
					[inlineCode("label"), "`string`", "Visible label & accessible name."],
					[inlineCode("checked"), "`boolean`", "Current switch state."],
					[inlineCode("disabled"), "`boolean`", "Activates inert `disabled` state across Web & SwiftUI."],
					[inlineCode("style / theme / group"), "`StyleInput / Theme / string | boolean`", "Universal `stylePropsFields` supported on `HazelToggle`."],
					[inlineCode("onEmit.Changed / change"), "`{ checked: boolean }`", "`HazelToggle` emits tagged `Changed`; `Toggle` calls `change`."],
				],
			),
	)

	const choiceOptions = [
		{ id: "portable", title: "5-Primitive Portable Layer", desc: "Styled box, text, pressable, image & input across Web + SwiftUI." },
		{ id: "apple", title: "Native SwiftUI Host Mapping", desc: "Swap Toggle, Menu, Sheet & DatePicker to real Apple controls via Layer." },
		{ id: "hybrid", title: "Hybrid Screen Composition", desc: "Mix custom host primitives and portable views in one Effect UI tree." },
	]
	const choiceGroupHtml = choiceOptions
		.map(
			(opt, idx) => `<button type="button" data-ts="pressable" data-ts-group="option" data-choice-option="${opt.id}" ${idx === 1 ? 'data-selected=""' : ""} class="${cls(hazelStyles.choiceOption)}" style="width:100%;text-align:left">
		<span data-ts="box" class="${cls(hazelStyles.choiceMark)}"></span>
		<span data-ts="box" class="${cls(hazelStyles.stack({ density: "none" }))}">
			<span data-ts="text" class="${cls(hazelStyles.text({ role: "label", strong: true }))}">${opt.title}</span>
			<span data-ts="text" class="${cls(hazelStyles.text({ role: "caption", tone: "muted" }))}">${opt.desc}</span>
		</span>
	</button>`,
		)
		.join("\n")

	const choiceSection = section(
		"choicegroup",
		"ChoiceGroup",
		"Renders single- or multi-select option lists backed by <code class=\"ic\">.group(\"option\")</code> so parent hover and selected states drive the child indicator mark with zero imperative styling.",
		demoCard({
			title: "Interactive ChoiceGroup",
			subtitle: "Click any option — parent selection propagates to hazelStyles.choiceMark",
			badge: 'group("option")',
			preview: `<div data-ts="box" data-choice-group="" class="${cls(hazelStyles.stack({ density: "compact" }))}" style="max-width:520px">${choiceGroupHtml}</div>`,
			tabs: [
				{
					label: "Hazel Control",
					lang: "ts",
					code: `import { ChoiceGroup } from "@mapletechlabs/tessera-ui"

ChoiceGroup(
  {
    label: "Rendering strategy",
    selected: [model.strategy],
    options: [
      { value: "portable", label: "5-Primitive Portable Layer", description: "Runs everywhere out of the box." },
      { value: "apple", label: "Native SwiftUI Host Mapping", description: "Swap controls to Apple views via Layer." },
      { value: "hybrid", label: "Hybrid Screen Composition", description: "Mix custom primitives in one tree." },
    ],
  },
  { change: ({ selected }) => Msg.SetStrategy({ value: selected[0] ?? "portable" }) },
)`,
				},
			],
		}) +
			apiTable(
				["Prop / Event", "Type", "Notes"],
				[
					[inlineCode("options"), "`Array<{ value, label, description?, icon?, image?, disabled? }>`", "Selectable choices."],
					[inlineCode("selected"), "`readonly string[]`", "Currently selected option values."],
					[inlineCode("multiple / columns / disabled"), "`boolean` / `number`", "Single-select radio by default; set `multiple: true` for multi-select."],
					[inlineCode("label / labelHidden / description / error"), "`string` / `boolean`", "Group heading, helper copy, and validation message."],
					[inlineCode("change"), "`({ selected: readonly string[] }) => Msg`", "Fired when any option is pressed."],
				],
			),
	)

	const datePreview = `<div data-ts="box" class="${cls(hazelStyles.card)}" style="max-width:420px">
	<div data-ts="box" class="${cls(hazelStyles.stack({ density: "snug" }))}">
		<div class="row" style="justify-content:space-between">
			<span data-ts="text" class="${cls(hazelStyles.text({ role: "label", strong: true }))}">Release target date</span>
			<code class="ic" id="dp-readout">2026-12-20</code>
		</div>
		<span data-ts="text" class="${cls(hazelStyles.text({ role: "caption", tone: "muted" }))}">Bounded between 2026-01-01 and 2027-12-31</span>
		<input type="date" data-ts="input" data-date-input="" data-date-out="dp-readout" class="${cls(hazelStyles.input)}" value="2026-12-20" min="2026-01-01" max="2027-12-31" aria-label="Release target date">
	</div>
</div>`

	const dateSection = section(
		"datepicker",
		"DatePicker & HazelDatePicker",
		"Provides bounded ISO date selection on Web via <code class=\"ic\">h.input.kind(\"date\")</code> and maps cleanly to native <code class=\"ic\">SwiftUI.DatePicker</code> when using <code class=\"ic\">HazelDatePicker</code> + <code class=\"ic\">HazelAppleLayer</code>.",
		demoCard({
			title: "Interactive DatePicker",
			subtitle: "Pick a date to see the live emitted ISO string update",
			badge: "HostComponent",
			preview: datePreview,
			tabs: [
				{
					label: "HazelDatePicker (HostComponent)",
					lang: "ts",
					code: `import { HazelDatePicker } from "@mapletechlabs/tessera-ui/hazel"

HazelDatePicker.render(h, {
  key: "release-date",
  props: {
    label: "Release target date",
    value: model.date,
    min: "2026-01-01",
    max: "2027-12-31",
  },
  onEmit: {
    Changed: ({ value }) => Msg.SetDate({ value }),
  },
})`,
				},
				{
					label: "SwiftUI Mapping",
					lang: "swift",
					code: `let host = TesseraHost(send: sendToJS)
  .register("appleDatePicker") { ctx in
    SwiftUI.DatePicker(
      ctx.string("label"),
      selection: isoDateBinding(ctx.string("value")) { next in
        ctx.emit("change", ["value": next])
      },
      displayedComponents: .date
    )
    .disabled(ctx.isDisabled)
    .modifier(ctx.styleModifier)
  }`,
				},
			],
		}) +
			apiTable(
				["Prop / Event", "Type", "Notes"],
				[
					[inlineCode("label / value"), "`string`", "Accessible label and ISO date string (`YYYY-MM-DD`)."],
					[inlineCode("min / max / disabled"), "`string` / `boolean`", "Optional inclusive ISO bounds and disabled flag."],
					[inlineCode("granularity / clearable / error"), "`\"date\" | \"time\" | \"dateTime\"`, `boolean`, `string`", "Available on `DatePicker` control."],
					[inlineCode("onEmit.Changed / change"), "`{ value: string }` (`string | null` on `DatePicker`)", "Emitted on date selection or clear."],
				],
			),
	)

	return renderPage({
		path: "components/actions.html",
		title: "Actions & Inputs",
		eyebrow: "Components Reference · Hazel Controls",
		description:
			"Interactive buttons, text fields, toggles, choice groups, and date pickers styled with hazelStyles and swappable to native SwiftUI controls.",
		section: "components",
		toc,
		content: buttonSection + textFieldSection + toggleSection + choiceSection + dateSection,
	})
}
