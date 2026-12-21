/**
 * Components Reference — Overlays & Navigation (`components/overlays.html`).
 * Covers: Menu / UiMenu, Dialog, Sheet / UiSheet, TabBar.
 */
import { renderPage, type TocItem } from "../layout.ts"
import { cls, uiStyles } from "../theme-data.ts"
import { apiTable, demoCard, inlineCode, section } from "../ui.ts"

const toc: TocItem[] = [
	{ id: "menu", label: "Menu & UiMenu" },
	{ id: "dialog", label: "Dialog" },
	{ id: "sheet", label: "Sheet & UiSheet" },
	{ id: "tabbar", label: "TabBar" },
]

export const buildComponentsOverlays = (): string => {
	const menuPreview = `<div data-ts="box" class="${cls(uiStyles.stack({ density: "compact" }))}">
	<div class="row" style="justify-content:space-between">
		<span data-ts="text" class="${cls(uiStyles.text({ role: "caption", tone: "muted" }))}">Click any menu item to fire a selection event</span>
		<span data-ts="box" class="${cls(uiStyles.badge({ tone: "info", size: "small" }))}">Last selected: <span id="menu-last-out">mark-unread</span></span>
	</div>
	<div class="glass-stage" style="min-height:210px">
		<div data-ts="box" data-menu-list="" class="${cls(uiStyles.menuPanel)}" style="width:270px">
			<span data-ts="text" class="${cls(uiStyles.text({ role: "overline", tone: "muted" }))}" style="padding:4px 10px">Channel Actions</span>
			<button type="button" data-ts="pressable" data-menu-item="pin" data-menu-output="menu-last-out" class="${cls(uiStyles.listItem({ dense: true }))}">
				<span>Pin to sidebar</span><span data-ts="text" class="${cls(uiStyles.text({ role: "kbd", tone: "muted" }))}">⌘P</span>
			</button>
			<button type="button" data-ts="pressable" data-menu-item="mark-unread" data-menu-output="menu-last-out" data-selected="" class="${cls(uiStyles.listItem({ dense: true }))}">
				<span>Mark as unread</span><span data-ts="text" class="${cls(uiStyles.text({ role: "kbd", tone: "muted" }))}">⌘U</span>
			</button>
			<button type="button" data-ts="pressable" data-menu-item="export-json" data-menu-output="menu-last-out" class="${cls(uiStyles.listItem({ dense: true }))}">
				<span>Export JSON v4</span><span data-ts="text" class="${cls(uiStyles.text({ role: "kbd", tone: "muted" }))}">⌘E</span>
			</button>
			<div data-ts="box" class="${cls(uiStyles.divider)}"></div>
			<button type="button" data-ts="pressable" data-menu-item="archive" data-menu-output="menu-last-out" class="${cls(uiStyles.listItem({ dense: true, destructive: true }))}">
				<span>Archive channel</span><span data-ts="text" class="${cls(uiStyles.text({ role: "kbd", tone: "danger" }))}">⌫</span>
			</button>
		</div>
	</div>
</div>`

	const menuSection = section(
		"menu",
		"Menu & UiMenu",
		"Uses frosted glass <code class=\"ic\">uiStyles.menuPanel</code> + <code class=\"ic\">uiStyles.listItem</code> (including <code class=\"ic\">destructive: true</code>). Use <code class=\"ic\">UiMenu</code> when you want Apple platforms to swap to a native <code class=\"ic\">SwiftUI.Menu</code> via <code class=\"ic\">UiAppleLayer</code>.",
		demoCard({
			title: "Frosted Glass Menu Panel",
			subtitle: "Click items to test hover, selected, and destructive states",
			badge: "HostComponent",
			preview: menuPreview,
			stageClass: "showcase-stage-plain",
			tabs: [
				{
					label: "UiMenu (HostComponent)",
					lang: "ts",
					code: `import { UiMenu } from "@mapletechlabs/tessera/ui/style"

UiMenu.render(h, {
  key: "channel-actions",
  props: {
    label: "Channel Actions",
    entries: [
      { id: "pin", label: "Pin to sidebar" },
      { id: "export", label: "Export JSON v4" },
      { id: "archive", label: "Archive channel", destructive: true },
    ],
  },
  onEmit: {
    Selected: ({ id }) => Msg.PickedAction({ id }),
  },
})`,
				},
				{
					label: "SwiftUI Mapping",
					lang: "swift",
					code: `let host = TesseraHost(send: sendToJS)
  .register("appleMenu") { ctx in
    SwiftUI.Menu(ctx.string("label")) {
      if case .array(let items) = ctx.value("entries") {
        ForEach(Array(items.enumerated()), id: \\.offset) { _, item in
          if case .object(let obj) = item,
             case .string(let id) = obj["id"],
             case .string(let label) = obj["label"] {
            let destructive = obj["destructive"] == .bool(true)
            SwiftUI.Button(label, role: destructive ? .destructive : nil) {
              ctx.emit("select", ["id": id])
            }
          }
        }
      }
    }
    .disabled(ctx.isDisabled)
    .modifier(ctx.styleModifier)
  }`,
				},
			],
		}) +
			apiTable(
				["Prop / Event", "Type", "Notes"],
				[
					[inlineCode("label"), "`string`", "Trigger button / disclosure label."],
					[inlineCode("entries"), "`Array<{ id, label, destructive?, disabled? }>` (`UiMenuEntry`)", "Flat array on `UiMenu`; grouped `MenuGroups` on `Menu`."],
					[inlineCode("disabled / style / theme / group"), "`boolean` / `stylePropsFields`", "Inert disabled & style forwarding."],
					[inlineCode("onEmit.Selected / select"), "`{ id: string }`", "Fired with the chosen entry's `id`."],
				],
			),
	)

	const dialogPreview = `<div data-ts="box" class="${cls(uiStyles.stack({ density: "cozy" }))}">
	<div class="row">
		<button type="button" data-ts="pressable" data-open-modal="demo-modal-dialog" class="${cls(uiStyles.button({ variant: "primary", size: "regular" }))}">Open Live Dialog</button>
		<span data-ts="text" class="${cls(uiStyles.text({ role: "caption", tone: "muted" }))}">Opens a native HTML &lt;dialog&gt; styled with uiStyles.dialog + scrim backdrop</span>
	</div>
	<div data-ts="box" class="${cls(uiStyles.dialog)}" style="max-width:460px">
		<div data-ts="box" class="${cls(uiStyles.stack({ density: "tight" }))}">
			<span data-ts="text" class="${cls(uiStyles.text({ role: "headline" }))}">Publish token update?</span>
			<span data-ts="text" class="${cls(uiStyles.text({ role: "body", tone: "muted" }))}">Regenerates static CSS, Swift 6 enums, and JSON v4 artifacts for all active themes.</span>
		</div>
		<div class="row" style="justify-content:flex-end">
			<button type="button" data-ts="pressable" class="${cls(uiStyles.button({ variant: "outline", size: "small" }))}">Cancel</button>
			<button type="button" data-ts="pressable" class="${cls(uiStyles.button({ variant: "primary", size: "small" }))}">Publish</button>
		</div>
	</div>
</div>
<dialog id="demo-modal-dialog" class="ui-modal">
	<div data-ts="box" class="${cls(uiStyles.dialog)}">
		<div class="row" style="justify-content:space-between">
			<span data-ts="text" class="${cls(uiStyles.text({ role: "headline" }))}">Publish token update?</span>
			<button type="button" data-ts="pressable" data-close-modal="" class="${cls(uiStyles.button({ variant: "ghost", size: "xsmall", iconOnly: true }))}" aria-label="Close">×</button>
		</div>
		<span data-ts="text" class="${cls(uiStyles.text({ role: "body", tone: "muted" }))}">Press Escape, click the scrim backdrop, or click Cancel to dismiss this live modal dialog.</span>
		<div class="row" style="justify-content:flex-end">
			<button type="button" data-ts="pressable" data-close-modal="" class="${cls(uiStyles.button({ variant: "outline", size: "small" }))}">Cancel</button>
			<button type="button" data-ts="pressable" data-close-modal="" class="${cls(uiStyles.button({ variant: "primary", size: "small" }))}">Confirm Publish</button>
		</div>
	</div>
</dialog>`

	const dialogSection = section(
		"dialog",
		"Dialog",
		"Renders a modal container backed by <code class=\"ic\">h.box.modal()</code> (<code class=\"ic\">&lt;dialog&gt;</code> on Web, <code class=\"ic\">.sheet</code> on SwiftUI) with overlay surface tokens, <code class=\"ic\">shadow.lg</code>, and automatic dismiss events.",
		demoCard({
			title: "Dialog Surface & Interactive Modal",
			subtitle: "Both an inline preview and a live modal trigger",
			badge: "h.box.modal()",
			preview: dialogPreview,
			tabs: [
				{
					label: "Tessera UI Control",
					lang: "ts",
					code: `import { Button, Dialog } from "@mapletechlabs/tessera-ui"

Dialog(
  {
    open: model.confirmOpen,
    title: "Publish token update?",
    description: "Regenerates static CSS, Swift 6 enums, and JSON v4 artifacts.",
    actions: Button({ label: "Publish" }, { press: () => Msg.ConfirmPublish() }),
  },
  { dismiss: () => Msg.CloseConfirm() },
)`,
				},
			],
		}) +
			apiTable(
				["Prop / Event", "Type", "Notes"],
				[
					[inlineCode("open"), "`boolean`", "Controls `<dialog>` / SwiftUI `.sheet` visibility."],
					[inlineCode("title / description / icon"), "`string` / `IconName`", "Header text, muted body copy, and optional leading icon."],
					[inlineCode("children / actions / secondaryActions"), "`NoTextInput`", "Body elements and footer action buttons."],
					[inlineCode("dismiss"), "`() => Msg`", "Fired on Escape, backdrop click, or Close button."],
				],
			),
	)

	const sheetPreview = `<div class="row">
	<button type="button" data-ts="pressable" data-open-modal="demo-modal-sheet" class="${cls(uiStyles.button({ variant: "secondary", size: "regular" }))}">Present Live Sheet</button>
	<span data-ts="text" class="${cls(uiStyles.text({ role: "caption", tone: "muted" }))}">Demonstrates typed body + optional footer slots</span>
</div>
<dialog id="demo-modal-sheet" class="ui-sheet">
	<div data-ts="box" class="${cls(uiStyles.dialog)}" style="max-width:100%;border-bottom-left-radius:0;border-bottom-right-radius:0">
		<div class="row" style="justify-content:space-between">
			<span data-ts="text" class="${cls(uiStyles.text({ role: "title" }))}">Invite Team Member</span>
			<button type="button" data-ts="pressable" data-close-modal="" class="${cls(uiStyles.button({ variant: "ghost", size: "xsmall", iconOnly: true }))}" aria-label="Close">×</button>
		</div>
		<div data-ts="box" class="${cls(uiStyles.stack({ density: "snug" }))}">
			<span data-ts="text" class="${cls(uiStyles.text({ role: "label" }))}">Email address</span>
			<input data-ts="input" class="${cls(uiStyles.input)}" placeholder="ada@mapletech.dev" aria-label="Email address">
		</div>
		<div data-ts="box" class="${cls(uiStyles.divider)}"></div>
		<div class="row" style="justify-content:flex-end">
			<button type="button" data-ts="pressable" data-close-modal="" class="${cls(uiStyles.button({ variant: "outline", size: "small" }))}">Cancel</button>
			<button type="button" data-ts="pressable" data-close-modal="" class="${cls(uiStyles.button({ variant: "primary", size: "small" }))}">Send Invite</button>
		</div>
	</div>
</dialog>`

	const sheetSection = section(
		"sheet",
		"Sheet & UiSheet",
		"<code class=\"ic\">UiSheet</code> declares typed <code class=\"ic\">slots: [\"body\", \"footer\"]</code> (both optional at call sites), supports <code class=\"ic\">persistent</code> dismissal guards, and maps natively to SwiftUI <code class=\"ic\">.sheet</code> + <code class=\"ic\">.interactiveDismissDisabled(...)</code>.",
		demoCard({
			title: "Slotted Sheet Control",
			subtitle: "Click Present Live Sheet to inspect the sheet layout and footer slot",
			badge: "slots: body, footer",
			preview: sheetPreview,
			tabs: [
				{
					label: "UiSheet (HostComponent)",
					lang: "ts",
					code: `import { UiSheet, uiStyles } from "@mapletechlabs/tessera/ui/style"

UiSheet.render(h, {
  key: "invite-sheet",
  props: { open: model.sheetOpen, title: "Invite Team Member" },
  slots: {
    body: h.input.style(uiStyles.input).placeholder("ada@mapletech.dev"),
    footer: h.pressable
      .style(uiStyles.button({ variant: "primary", size: "small" }))
      .on("press", Msg.SendInvite())
      .children(h.text("Send Invite")),
  },
  onEmit: { Dismissed: () => Msg.CloseSheet() },
})`,
				},
				{
					label: "SwiftUI Mapping",
					lang: "swift",
					code: `let host = TesseraHost(send: sendToJS)
  .register("appleSheet") { ctx in
    Color.clear.frame(width: 0, height: 0)
      .sheet(isPresented: Binding(
        get: { ctx.bool("open") },
        set: { if !$0 && !ctx.bool("persistent") { ctx.emit("dismiss") } }
      )) {
        VStack(alignment: .leading, spacing: 12) {
          if !ctx.string("title").isEmpty { Text(ctx.string("title")).font(.headline) }
          ctx.children
          if ctx.hasSlot("footer") { Divider(); ctx.slot("footer") }
        }
        .padding(16)
        .interactiveDismissDisabled(ctx.bool("persistent"))
      }
  }`,
				},
			],
		}) +
			apiTable(
				["Prop / Slot / Event", "Type", "Notes"],
				[
					[inlineCode("open / title / persistent"), "`boolean` / `string` / `boolean`", "`persistent: true` blocks Escape/swipe dismiss."],
					[inlineCode("slots.body / slots.footer"), "`NoTextInput` (both optional)", "Typed slots forwarded to `ctx.children` & `ctx.slot(\"footer\")` on SwiftUI."],
					[inlineCode("onEmit.Dismissed / dismiss"), "`{}`", "Fired when dismissed by the user."],
				],
			),
	)

	const tabBarPreview = `<div data-ts="box" class="${cls(uiStyles.stack({ density: "compact" }))}">
	<div class="row" data-tabbar="" data-tabbar-panels="demo-tabs" style="padding:4px;border-radius:10px;background:var(--ts-color-muted);width:fit-content">
		<button type="button" data-ts="pressable" data-tab-item="overview" data-selected="" class="${cls(uiStyles.tab)}">Overview</button>
		<button type="button" data-ts="pressable" data-tab-item="tokens" class="${cls(uiStyles.tab)}">Tokens <span data-ts="box" class="${cls(uiStyles.badge({ tone: "accent", size: "small", pill: true }))}">58</span></button>
		<button type="button" data-ts="pressable" data-tab-item="swiftui" class="${cls(uiStyles.tab)}">SwiftUI Host</button>
	</div>
	<div data-tabbar-panel="demo-tabs" data-tab-key="overview" data-ts="box" class="${cls(uiStyles.card)}">
		<span data-ts="text" class="${cls(uiStyles.text({ role: "label", strong: true }))}">Overview Panel</span>
		<span data-ts="text" class="${cls(uiStyles.text({ role: "body", tone: "muted" }))}">Active tabs elevate with surface background and shadow.xs via the selected tier.</span>
	</div>
	<div data-tabbar-panel="demo-tabs" data-tab-key="tokens" hidden data-ts="box" class="${cls(uiStyles.card)}">
		<span data-ts="text" class="${cls(uiStyles.text({ role: "label", strong: true }))}">Tokens Panel</span>
		<span data-ts="text" class="${cls(uiStyles.text({ role: "body", tone: "muted" }))}">Switch any brand preset in the top bar and watch tab accents and badge tones update instantaneously.</span>
	</div>
	<div data-tabbar-panel="demo-tabs" data-tab-key="swiftui" hidden data-ts="box" class="${cls(uiStyles.card)}">
		<span data-ts="text" class="${cls(uiStyles.text({ role: "label", strong: true }))}">SwiftUI Host Panel</span>
		<span data-ts="text" class="${cls(uiStyles.text({ role: "body", tone: "muted" }))}">Every TabBar item uses h.pressable.selected(...) so VoiceOver announces .isSelected on iOS and macOS.</span>
	</div>
</div>`

	const tabBarSection = section(
		"tabbar",
		"TabBar",
		"Horizontal tab strip with selected elevation, optional badges, icons, and keyboard/reorder support.",
		demoCard({
			title: "Interactive TabBar",
			subtitle: "Click tabs to switch active content panels",
			badge: "uiStyles.tab",
			preview: tabBarPreview,
			tabs: [
				{
					label: "Tessera UI Control",
					lang: "ts",
					code: `import { TabBar } from "@mapletechlabs/tessera-ui"

TabBar(
  {
    selected: model.tab,
    tabs: [
      { id: "overview", label: "Overview" },
      { id: "tokens", label: "Tokens", badge: "58" },
      { id: "swiftui", label: "SwiftUI Host" },
    ],
    children: renderActiveTab(model.tab),
  },
  { change: ({ id }) => Msg.SelectTab({ id }) },
)`,
				},
			],
		}) +
			apiTable(
				["Prop / Event", "Type", "Notes"],
				[
					[inlineCode("tabs"), "`Array<{ id, label, icon?, badge?, href? }>`", "Tab items rendered with `uiStyles.tab`."],
					[inlineCode("selected"), "`string`", "Active tab `id` (sets `.selected(true)`)."],
					[inlineCode("reorderable / accessory / children"), "`boolean` / `NoTextInput`", "Optional reorder controls, trailing accessory, and tab content."],
					[inlineCode("change / move"), "`{ id }` / `{ id, before }`", "Fired on tab activation or reorder."],
				],
			),
	)

	return renderPage({
		path: "components/overlays.html",
		title: "Overlays & Navigation",
		eyebrow: "Components Reference · Tessera UI Controls",
		description:
			"Frosted-glass menus, modal dialogs, slotted sheets with native SwiftUI mapping, and accessible tab bars.",
		section: "components",
		toc,
		content: menuSection + dialogSection + sheetSection + tabBarSection,
	})
}
