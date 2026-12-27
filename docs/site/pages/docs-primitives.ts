/**
 * Main Docs — Primitives, Composition, Commands & Vocabularies API Reference (`primitives.html`).
 */
import { readFileSync } from "node:fs"
import { renderPage, type TocItem } from "../layout.ts"
import { apiTable, callout, codeTabs, inlineCode, section } from "../ui.ts"

const toc: TocItem[] = [
	{ id: "box", label: "h.box" },
	{ id: "text", label: "h.text" },
	{ id: "pressable", label: "h.pressable" },
	{ id: "image", label: "h.image" },
	{ id: "input", label: "h.input & InputState" },
	{ id: "composition", label: "component, screen & compose" },
	{ id: "many-rows", label: "Many Rows (h.lazy)" },
	{ id: "commands", label: "TesseraCommand (Ref API)" },
	{ id: "vocabularies", label: "defineElement & defineVocabulary" },
]

export const buildDocsPrimitives = (): string => {
	const universalNote = callout(
		"info",
		"Universal builder chain methods on every element",
		`Every Tessera element builder supports <code class="ic">.key(id)</code>, <code class="ic">.ref(ref)</code>, <code class="ic">.style(...inputs)</code>, <code class="ic">.theme(theme | false | null)</code>, <code class="ic">.group(name | true)</code>, <code class="ic">.on(event, handler)</code>, and <code class="ic">.children(...nodes)</code> (for container/text tags). Under a strict <code class="ic">DesignSystem</code> (<code class="ic">ui.screen</code> / <code class="ic">ui.component</code>), raw pixel props (<code class="ic">box.padding/gap/width/height/columns</code>, <code class="ic">text.size</code>, <code class="ic">image.width/height</code>) are removed at compile time so all styling flows through tokens.`,
	)

	const boxSection = section(
		"box",
		"h.box",
		"Universal layout, scroll, disclosure, and modal container (<code class=\"ic\">content: \"elements\"</code> — accepts Tessera elements only, never raw unboxed strings).",
		apiTable(
			["Method / Event", "Signature", "Default / Behavior"],
			[
				[inlineCode(".axis(v)"), "`\"vertical\" | \"horizontal\"`", "Default `\"vertical\"`. Prefer `.style({ layout: \"row\" | \"column\" })` when using styles."],
				[inlineCode(".align(v)"), "`\"start\" | \"center\" | \"end\" | \"stretch\"`", "Default `\"stretch\"`. Cross-axis alignment."],
				[inlineCode(".scroll(v)"), "`\"vertical\" | \"horizontal\" | \"none\"`", "Default `\"none\"`. Emits `reachStart` / `reachEnd` on vertical scroll."],
				[inlineCode(".modal(flag?)"), "`boolean`", "Renders `<dialog>` on Web and `.sheet` on SwiftUI. Pair with `.hidden(!open)` & `.on(\"dismiss\", ...)`."],
				[inlineCode(".persistent(flag?)"), "`boolean`", "Disables backdrop/swipe dismissal (`interactiveDismissDisabled` on SwiftUI)."],
				[inlineCode(".choices()"), "`boolean`", "Enable arrow keys, Home, End and Escape for web disclosure choices."],
				[inlineCode(".role(v) / .sort(v)"), "Role / sort direction", "Web table, row, columnheader, cell, group and status roles. Set sort direction on the active header."],
				[inlineCode(".disclosure(title)"), "`string`", "Renders `<details><summary>` on Web and `DisclosureGroup` on SwiftUI."],
				[inlineCode(".hidden(flag?)"), "`boolean`", "Hides the subtree (or closes a `.modal()`)."],
				[inlineCode(".grow(flag?)"), "`boolean`", "Expands to fill available main-axis space (`Spacer` when empty on SwiftUI)."],
				[inlineCode(".label(text) / .hint(text)"), "`string`", "Accessible name and hint (`accessibilityLabel` / `accessibilityHint`)."],
				[inlineCode(".gap / .padding / .width / .height / .columns / .fill"), "`number` / `boolean`", "Legacy layout props (stripped on strict `DesignSystem` builders in favor of `.style(...)`)."],
				[inlineCode('.on("dismiss", fn)'), "`() => Msg`", "Fired when a non-persistent `.modal()` is dismissed via Escape, backdrop, or swipe."],
				[inlineCode('.on("reachStart" | "reachEnd", fn)'), "`() => Msg`", "Fired when a vertical `.scroll(\"vertical\")` container reaches its top or bottom sentinel."],
			],
		),
	)

	const textSection = section(
		"text",
		"h.text",
		"Inline text element (<code class=\"ic\">content: \"text\"</code> — call as <code class=\"ic\">h.text(\"Hello\")</code> or chain modifiers before <code class=\"ic\">.children(...)</code>).",
		apiTable(
			["Method", "Signature", "Notes"],
			[
				[inlineCode(".heading(level)"), "String from 1 to 6", "Sets the web heading level and the SwiftUI header trait."],
				[inlineCode(".strong(flag?)"), "`boolean`", "Bold text weight (`.bold()` on SwiftUI)."],
				[inlineCode(".mono(flag?)"), "`boolean`", "Monospace font family (`.monospaced()` on SwiftUI)."],
				[inlineCode(".italic(flag?)"), "`boolean`", "Italic style."],
				[inlineCode(".strike(flag?)"), "`boolean`", "Strikethrough decoration."],
				[inlineCode(".truncate(flag?)"), "`boolean`", "Single-line truncation with ellipsis (`.lineLimit(1)` on SwiftUI)."],
				[inlineCode(".size(px)"), "`number`", "Raw font size in px (removed on strict `DesignSystem` builders; use `.style({ text: t.text.* })`)."],
			],
		),
	)

	const pressableSection = section(
		"pressable",
		"h.pressable",
		"Interactive button or link container (<code class=\"ic\">content: \"elements\"</code>). Renders <code class=\"ic\">&lt;button&gt;</code> (or <code class=\"ic\">&lt;a&gt;</code> when <code class=\"ic\">.href(...)</code> is set) on Web, and <code class=\"ic\">SwiftUI.Button</code> on Apple platforms.",
		apiTable(
			["Method / Event", "Signature", "Notes"],
			[
				[inlineCode(".disabled(flag?)"), "`boolean`", "Disables interaction and activates the inert `disabled` style tier across all hosts."],
				[inlineCode(".expanded(bool) / .mixed(flag?)"), "`boolean`", "Expose disclosure or mixed selection state to assistive technology."],
				[inlineCode(".selected(bool)"), "`boolean`", "Sets `[data-selected]` / `aria-pressed` on Web and `.isSelected` accessibility trait on SwiftUI."],
				[inlineCode(".label(text)"), "`string`", "Accessible name (`aria-label` / `accessibilityLabel`)."],
				[inlineCode(".href(url)"), "`string`", "Switches element to a link (`<a>` on Web, `openURL` fallback on SwiftUI). Change `.key()` if toggling between button and link."],
				[inlineCode(".feedback(kind)"), "`string`", "What a press feels like on an iPhone: `none`, `selection`, `light`, `medium`, `heavy`, `soft`, `rigid`, `success`, `warning` or `error`. Left out, a choice ticks, a button taps and a link is silent."],
				[inlineCode('.on("press", fn)'), "`() => Msg`", "Primary activation event (click / tap / Space / Enter)."],
				[inlineCode('.on("longPress", fn)'), "`() => Msg`", "Long-press gesture (`LongPressGesture` on SwiftUI)."],
				[inlineCode('.on("hover", fn)'), "`({ active: boolean }) => Msg`", "Pointer hover enter/leave notification."],
			],
		),
	)

	const imageSection = section(
		"image",
		"h.image",
		"Leaf image element (<code class=\"ic\">content: \"none\"</code>). Supports remote URLs and inline <code class=\"ic\">data:image/png;base64,...</code> strings.",
		apiTable(
			["Method", "Signature", "Notes"],
			[
				[inlineCode(".src(url)"), "`string`", "HTTP(S) URL or inline base64 PNG data URI."],
				[inlineCode(".alt(text)"), "`string`", "Accessible description. Empty string marks image decorative (`accessibilityHidden(true)`)."],
				[inlineCode(".template(flag?)"), "`boolean`", "Renders as a CSS mask on Web and `.renderingMode(.template)` on SwiftUI so foreground color tints the icon."],
				[inlineCode(".width(px) / .height(px)"), "`number`", "Intrinsic pixel dimensions (use `.style({ width, height })` under strict `DesignSystem`)."],
			],
		),
	)

	const inputSection = section(
		"input",
		"h.input & InputState",
		"Leaf input element supporting 11 input kinds and two synchronization modes: simple <code class=\"ic\">.value(string)</code> + <code class=\"ic\">change</code>/<code class=\"ic\">submit</code>, or revision-rebased <code class=\"ic\">.state(InputState)</code> + <code class=\"ic\">edit</code>/<code class=\"ic\">commit</code> so fast typing never drops keystrokes when the model transforms text.",
		apiTable(
			["Method / Event", "Signature", "Notes"],
			[
				[inlineCode(".kind(k)"), "`\"text\" | \"email\" | \"url\" | \"number\" | \"password\" | \"multiline\" | \"range\" | \"date\" | \"time\" | \"dateTime\" | \"file\"`", "Default `\"text\"`. Change `.key()` if switching between single-line and `multiline` on Web."],
				[inlineCode(".value(str)"), "`string`", "Simple uncontrolled-echo value paired with `change` and `submit` events."],
				[inlineCode(".state(s)"), "`{ text: string, rev: number, edit: number }` (`InputState`)", "Controlled revision state (`controlled` prop). Hosts rebase local keystrokes cleanly against model edits."],
				[inlineCode(".hint(text) / .invalid(flag?)"), "String / boolean", "Describe the field on both hosts and mark invalid input on web."],
				[inlineCode(".placeholder(str) / .label(str)"), "`string`", "Placeholder hint and accessible label."],
				[inlineCode(".disabled() / .readOnly() / .required() / .autofocus() / .mono()"), "`boolean`", "Standard input behavior & monospace flags."],
				[inlineCode(".maxLength(n) / .submitLabel(str)"), "`number` / `string`", "Character cap and mobile keyboard return-key label (e.g. `\"search\"`, `\"send\"`)."],
				[inlineCode(".min(s) / .max(s) / .step(n)"), "`string` / `number`", "Bounds and step for `range`, `date`, `time`, and `dateTime` kinds."],
				[inlineCode(".accept(str) / .multiple(flag?)"), "`string` / `boolean`", "MIME/extension filter and multi-file selection for `kind(\"file\")`."],
				[inlineCode('.on("change" | "submit", fn)'), "`({ value: string }) => Msg`", "Simple value change and Enter/return submission."],
				[inlineCode('.on("edit" | "commit", fn)'), "`({ value, rev, edit, inserting? }) => Msg` (`InputChange`)", "Revision-tracked edits and commits paired with `.state(InputState)`."],
				[inlineCode('.on("focus" | "blur", fn)'), "`() => Msg`", "Focus lifecycle notifications."],
				[inlineCode('.on("cursor", fn)'), "`({ before: string }) => Msg`", "Text before caret (used by mention/command triggers like `@`, `#`, `/`)."],
				[inlineCode('.on("key", fn)'), "`({ chord: string }) => Msg`", "Keyboard chord interception (e.g. `\"Escape\"`, `\"Enter\"`, `\"shift+Tab\"`, `\"ArrowUp\"`)."],
				[inlineCode('.on("files", fn)'), "`({ count: number }) => Msg`", "Fired when files are selected (`kind(\"file\")`)."],
			],
		) +
			codeTabs([
				{
					label: "Revision-Rebased Input (TS)",
					lang: "ts",
					code: `import { UiSchema } from "@effect/ui"
import { InputChange, InputState, screen } from "@mapletechlabs/tessera"
import { TextField } from "@mapletechlabs/tessera/ui"
import { Schema } from "effect"

const Msg = UiSchema.TaggedEnum({
  Edited: { event: InputChange },
  Submitted: { event: InputChange },
})

export const DraftForm = screen({
  name: "DraftForm",
  props: Schema.Struct({}),
  model: Schema.Struct({ draft: InputState }),
  message: Msg,
}).make({
  init: () => ({ draft: TextField.empty }), // { text: "", rev: 0, edit: 0 }
  update: {
    // TextField.apply records the host's rev without overwriting newer local keystrokes
    Edited: ($, { event }) => $.evolve({ draft: TextField.apply($.model.draft, event) }),
    // TextField.set bumps \`edit\` so the host rebases any buffered keystrokes onto the new text
    Submitted: ($) => $.evolve({ draft: TextField.set($.model.draft, "") }),
  },
  view: (h, m) =>
    h.input
      .state(m.draft)
      .placeholder("Type fast — even while the model transforms text")
      .on("edit", (event) => Msg.Edited({ event }))
      .on("commit", (event) => Msg.Submitted({ event })),
})`,
				},
			]),
	)

	const compositionSection = section(
		"composition",
		"component, screen & compose",
		"Three lightweight primitives handle all stateless and stateful view composition in <code class=\"ic\">@mapletechlabs/tessera</code>.",
		apiTable(
			["Function", "Signature", "Purpose"],
			[
				[inlineCode("component(opts)"), "`component({ props, events?, view: (h, props, emit) => NoTextContent })`", "Creates a typed stateless view. Automatically forwards caller `key`, `style`, `theme`, and `group` (`ComponentStyleProps`) onto its root element."],
				[inlineCode("screen(def).make(impl)"), "`screen({ name, props, model, message, events?, slots? }).make({ init, update, view, subscriptions? })`", "Creates a stateful Effect UI component whose `h` view helper exposes the 5 shared primitives."],
				[inlineCode("compose(fn)"), "`compose((h) => view)` / `compose<Msg>()((h) => view)`", "Builds reusable view fragments with the immutable 5 primitive builders outside a `screen` body. The second form names the messages and infers the rest, what the view requires included."],
				[inlineCode("bindDesignSystem(ds)"), "`{ screen, component, compose, mount }`", "Produces strict, nominally-branded equivalents that forbid raw pixel props and enforce `LayoutStyle` component overrides (`styleSlot: \"layout\" | \"full\" | \"none\"`, `children: \"elements\" | \"text\" | \"none\"`)."],
			],
		) +
			codeTabs([
				{
					label: "Stateless Component with Typed Events",
					lang: "ts",
					code: `import { component } from "@mapletechlabs/tessera"
import { uiStyles } from "@mapletechlabs/tessera/ui/style"
import { Schema } from "effect"

export const ActionChip = component({
  props: {
    label: Schema.String,
    selected: Schema.optional(Schema.Boolean),
  },
  events: {
    toggle: Schema.Struct({ label: Schema.String }),
  },
  view: (h, props, emit) =>
    h.pressable
      .selected(props.selected ?? false)
      .style(uiStyles.button({ variant: "chip", size: "small" }))
      .on("press", () => emit.toggle({ label: props.label }))
      .children(h.text(props.label)),
})

// Callers can pass key, style, theme, and group automatically:
ActionChip(
  { key: "rust", label: "SwiftUI", selected: true, theme: uiThemes.dense },
  { toggle: ({ label }) => Msg.ToggleFilter({ label }) },
)`,
				},
			]),
	)

	const manyRowsSection = section(
		"many-rows",
		"Many Rows (h.lazy)",
		"When one row changes, the screen's <code class=\"ic\">view</code> runs again and builds every row. <code class=\"ic\">h.lazy(rowView, row, ...args)</code> gives back the row it built last time while its arguments stay the same. Use it for the rows of a kit <code class=\"ic\">Table</code>, a <code class=\"ic\">List</code> or <code class=\"ic\">h.box.children</code>, on the web and in SwiftUI.",
		apiTable(
			["Rule", "Why"],
			[
				["Declare the row function outside the view", "A function made during a render is new every time, so nothing is reused."],
				["Keep a row's object while the row is unchanged, and pass it first", "Arguments are compared with `===`. The first one tells rows apart."],
				["Read nothing in the row function except its arguments", "Anything else, such as another part of the model, shows old data."],
			],
		) +
			callout(
				"warning",
				"New objects make it slower",
				"If every row is a new object, for example after a refetch, every row is built again and <code class=\"ic\">h.lazy</code> adds its own cost: updates of the kit table were 14 to 45% slower than without it. Keep the old object for each row that did not change, as <code class=\"ic\">keepUnchanged</code> does here.",
			) +
			codeTabs([
				{
					label: "LazyRows.ts",
					lang: "ts",
					code: readFileSync(new URL("../../examples/LazyRows.ts", import.meta.url), "utf8").trimEnd(),
				},
			]),
	)

	const commandsSection = section(
		"commands",
		"TesseraCommand (Imperative Ref API)",
		"Run post-commit imperative operations against a <code class=\"ic\">Renderer.Ref</code> via <code class=\"ic\">TesseraCommand</code>. Every command returns <code class=\"ic\">Result.Result&lt;Receipt, HostCommandError&gt;</code> so screens handle verified receipts and typed failures (such as <code class=\"ic\">MissingRefError</code>) uniformly.",
		apiTable(
			["Command", "Arguments", "Receipt Type (`Result<Receipt, HostCommandError>`)"],
			[
				[inlineCode("TesseraCommand.focus(ref, map)"), "`ref: Renderer.Ref`", "`FocusReceipt` (`{ focused: boolean }`)"],
				[inlineCode("TesseraCommand.blur(ref, map)"), "`ref: Renderer.Ref`", "`FocusReceipt` (`{ focused: boolean }`)"],
				[inlineCode("TesseraCommand.setFocus(ref, focused, map)"), "`ref`, `focused: boolean`", "`FocusReceipt`"],
				[inlineCode("TesseraCommand.select(ref, { start, end }, map)"), "`ref`, `SelectionRange`", "`SelectionReceipt` (`{ start: number, end: number }`)"],
				[inlineCode("TesseraCommand.revealRow(ref, target, map)"), "`ref`, `RowRequest` (`{ key, align? }`)", "`RowReceipt`"],
				[inlineCode("TesseraCommand.scrollTo(ref, target, map)"), "`ref`, `ScrollTarget` (`\"start\" | \"end\" | { key } | { page }`)", "`void`"],
				[inlineCode("TesseraCommand.measure(ref, map)"), "`ref: Renderer.Ref`", "`Rect` (`{ x, y, width, height }`)"],
			],
		) +
			codeTabs([
				{
					label: "Focusing & Measuring via Renderer.Ref",
					lang: "ts",
					code: `import { Renderer, UiSchema } from "@effect/ui"
import { screen, TesseraCommand } from "@mapletechlabs/tessera"
import { Result, Schema } from "effect"

const inputRef = Renderer.Ref.make("search-input")

const Msg = UiSchema.TaggedEnum({
  FocusSearch: {},
  FocusDone: { ok: Schema.Boolean },
})

const SearchBar = screen({
  name: "SearchBar",
  props: Schema.Struct({}),
  model: Schema.Struct({ focused: Schema.Boolean }),
  message: Msg,
}).make({
  init: () => ({ focused: false }),
  update: {
    FocusSearch: ($) =>
      $.command(
        TesseraCommand.focus(inputRef, (res) =>
          Msg.FocusDone({ ok: Result.isSuccess(res) && res.success.focused }),
        ),
      ),
    FocusDone: ($, { ok }) => $.evolve({ focused: ok }),
  },
  view: (h) =>
    h.box.children(
      h.input.ref(inputRef).placeholder("Search..."),
      h.pressable.on("press", Msg.FocusSearch()).children(h.text("Focus")),
    ),
})`,
				},
			]),
	)

	const vocabSection = section(
		"vocabularies",
		"defineElement & defineVocabulary",
		"Build custom closed vocabularies or extend the 5 primitives with <code class=\"ic\">defineElement(...)</code>. Every prop spec drops its default value on the wire so diffs stay minimal.",
		apiTable(
			["Prop Spec Helper", "Wire Default Dropped", "Example"],
			[
				[inlineCode("text"), "`undefined`", "`label: text`"],
				[inlineCode("count"), "`0`", "`columns: count`"],
				[inlineCode("flag"), "`false`", "`disabled: flag`"],
				[inlineCode("option(schema, defaultVal)"), "`defaultVal`", "`axis: option(Schema.Literals([\"vertical\", \"horizontal\"]), \"vertical\")`"],
				[inlineCode("value(schema)"), "`undefined`", "`entries: value(Schema.Array(MenuEntry))`"],
				[inlineCode("controlled(schema)"), "Monotonic revision guard", "`state: controlled(InputState)`"],
			],
		) +
			codeTabs([
				{
					label: "Custom Element + Subset Vocabulary",
					lang: "ts",
					code: `import { defineElement, defineVocabulary, flag, text, value } from "@mapletechlabs/tessera"
import { Schema } from "effect"

const MapElements = defineVocabulary({
  mapView: defineElement({
    content: "elements", // "none" (default) | "text" | "elements"
    slots: ["overlay"],
    props: {
      center: value(Schema.Struct({ lat: Schema.Number, lng: Schema.Number })),
      zoom: value(Schema.Number),
      interactive: flag,
      title: text,
    },
    events: {
      regionChange: Schema.Struct({ lat: Schema.Number, lng: Schema.Number }),
    },
    commands: ["measure"],
  }),
})

// Restrict a screen to a subset of tags:
const ReadOnlyMap = MapElements.subset(["mapView"])`,
				},
			]),
	)

	return renderPage({
		path: "primitives.html",
		title: "Primitives & Builders",
		eyebrow: "Docs · API Reference",
		description:
			"Complete API reference for Tessera's 5 core primitive builders, revision-rebased InputState, component/screen composition, TesseraCommand imperative refs, and custom vocabularies.",
		section: "docs",
		toc,
		content:
			universalNote +
			boxSection +
			textSection +
			pressableSection +
			imageSection +
			inputSection +
			compositionSection +
			manyRowsSection +
			commandsSection +
			vocabSection,
	})
}
