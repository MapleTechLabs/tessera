/**
 * Builds the full modern cross-platform documentation & interactive
 * showcase website for `@mapletechlabs/tessera-kit`, compiled strictly from `kitTokens`,
 * `kitThemes`, and `kitStyles` via `@mapletechlabs/tessera/css`.
 *
 *   bun run docs:kit   # writes index.html and showcase.html to packages/tessera-kit/docs/out
 */
import { Effect } from "effect"
import { execFileSync } from "node:child_process"
import { mkdirSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import { generateCss } from "../../../scripts/css.ts"
import { compileDynamicInline, compileStyleAtoms, getTokenData } from "../../../src/style/internal.ts"
import { kitStyles, kitThemes, kitTokens } from "../src/style/index.ts"

const here = import.meta.dirname
const out = join(here, "out")
mkdirSync(out, { recursive: true })

const accentPresets = [
	{ key: "neutral", label: "Neutral", swatch: "#262626", theme: null },
	{ key: "blue", label: "Blue", swatch: "#2563EB", theme: kitThemes.blue },
	{ key: "emerald", label: "Emerald", swatch: "#059669", theme: kitThemes.emerald },
	{ key: "rose", label: "Rose", swatch: "#E11D48", theme: kitThemes.rose },
	{ key: "violet", label: "Violet", swatch: "#6D28D9", theme: kitThemes.violet },
	{ key: "amber", label: "Amber", swatch: "#B45309", theme: kitThemes.amber },
] as const

const allThemes = [
	kitThemes.light,
	kitThemes.dark,
	kitThemes.compact,
	kitThemes.pill,
	kitThemes.sharp,
	...accentPresets.flatMap((p) => (p.theme ? [p.theme] : [])),
]

const css = Effect.runSync(
	generateCss({
		tokens: kitTokens,
		themes: allThemes,
		styles: [kitStyles],
		layers: true,
	}),
)

const data = getTokenData(kitTokens)
const cls = (s: Parameters<typeof compileStyleAtoms>[0]) =>
	compileStyleAtoms(s, data.regularBreakpoint)
		.map((a) => a.className)
		.join(" ")

const dynAttrs = (s: Parameters<typeof compileStyleAtoms>[0]) => {
	const patch = s.dynamic ? compileDynamicInline(s.dynamic) : { classes: [], vars: {} }
	const classes = [cls(s), ...patch.classes].filter(Boolean).join(" ")
	const vars = Object.entries(patch.vars)
		.map(([k, v]) => `${k}:${v}`)
		.join(";")
	return `class="${classes}" style="${vars}"`
}

interface ComponentDoc {
	readonly slug: string
	readonly name: string
	readonly category: "Foundations" | "Surfaces" | "Forms" | "Navigation" | "Overlays"
	readonly description: string
	readonly exports: readonly string[]
	readonly primitives: string
	readonly appleHost?: string
	readonly code: string
	readonly previewKey: string
}

const catalog: readonly ComponentDoc[] = [
	{
		slug: "accordion",
		name: "Accordion",
		category: "Navigation",
		description: "A set of collapsible panels with headings and content.",
		exports: ["Accordion", "AccordionItem", "AccordionTrigger", "AccordionPanel"],
		primitives: "box + pressable + text",
		code: `Accordion({
  children: AccordionItem({
    children: [
      AccordionTrigger(
        { title: "How does Tessera work?", open: m.open },
        { toggle: ({ open }) => Msg.Toggle({ open }) },
      ),
      AccordionPanel({
        open: m.open,
        children: h.text("One typed screen renders to Web CSS and SwiftUI."),
      }),
    ],
  }),
})`,
		previewKey: "accordion",
	},
	{
		slug: "alert",
		name: "Alert",
		category: "Surfaces",
		description: "A callout for displaying important contextual information.",
		exports: ["Alert", "AlertTitle", "AlertDescription", "AlertAction"],
		primitives: "box + text",
		code: `Alert({
  variant: "info",
  title: "Token-closed styling",
  description: "Colors, radii, and spacing adapt automatically in light and dark mode.",
})`,
		previewKey: "alert",
	},
	{
		slug: "alert-dialog",
		name: "Alert Dialog",
		category: "Overlays",
		description: "A persistent modal dialog requiring explicit confirmation.",
		exports: ["AlertDialog", "AlertDialogTrigger", "AlertDialogAction", "AlertDialogCancel"],
		primitives: "box(modal, persistent) + pressable + text",
		code: `AlertDialog(
  {
    open: m.confirmOpen,
    title: "Archive workspace?",
    description: "This action cannot be undone.",
    footer: [
      AlertDialogCancel({}, { press: () => Msg.Cancel() }),
      AlertDialogAction({ destructive: true, label: "Archive" }, { press: () => Msg.Confirm() }),
    ],
  },
  { dismiss: () => Msg.Cancel() },
)`,
		previewKey: "overlays",
	},
	{
		slug: "autocomplete",
		name: "Autocomplete",
		category: "Overlays",
		description: "A free-text input that suggests matching options as you type.",
		exports: ["Autocomplete", "AutocompleteInput", "AutocompletePopup", "AutocompleteItem"],
		primitives: "box + input + pressable + text",
		code: `Autocomplete(
  {
    label: "Component",
    value: m.query,
    open: m.query.length > 0,
    suggestions: [
      { value: "button", label: "Button" },
      { value: "dialog", label: "Dialog" },
    ],
  },
  {
    change: ({ value }) => Msg.Query({ value }),
    select: ({ value }) => Msg.Pick({ value }),
  },
)`,
		previewKey: "select",
	},
	{
		slug: "avatar",
		name: "Avatar",
		category: "Surfaces",
		description: "An image element with initials fallback and stacked groups.",
		exports: ["Avatar", "AvatarImage", "AvatarFallback", "AvatarGroup", "AvatarGroupCount"],
		primitives: "box + image + text",
		code: `AvatarGroup({
  children: [
    Avatar({ name: "Ada Lovelace" }),
    Avatar({ name: "Grace Hopper", shape: "square" }),
    AvatarGroupCount({ count: 4 }),
  ],
})`,
		previewKey: "avatar",
	},
	{
		slug: "badge",
		name: "Badge",
		category: "Foundations",
		description: "A compact status indicator with 8 semantic variants.",
		exports: ["Badge"],
		primitives: "box + text",
		code: `Badge({ variant: "success", label: "Deployed", pill: true })`,
		previewKey: "badge",
	},
	{
		slug: "breadcrumb",
		name: "Breadcrumb",
		category: "Navigation",
		description: "Displays the path to the current screen in a hierarchy.",
		exports: ["Breadcrumb", "BreadcrumbList", "BreadcrumbItem", "BreadcrumbLink", "BreadcrumbPage", "BreadcrumbSeparator"],
		primitives: "box + pressable + text",
		code: `Breadcrumb({
  children: BreadcrumbList({
    children: [
      BreadcrumbItem({ children: BreadcrumbLink({ label: "Docs" }, { press: () => Msg.Home() }) }),
      BreadcrumbSeparator(),
      BreadcrumbItem({ children: BreadcrumbPage({ label: "Components" }) }),
    ],
  }),
})`,
		previewKey: "breadcrumb",
	},
	{
		slug: "button",
		name: "Button",
		category: "Foundations",
		description: "A tactile action control with 7 variants and 10 responsive sizes.",
		exports: ["Button"],
		primitives: "pressable + text",
		code: `Button(
  { variant: "default", size: "default", label: "Deploy changes" },
  { press: () => Msg.Deploy() },
)`,
		previewKey: "button",
	},
	{
		slug: "calendar",
		name: "Calendar",
		category: "Forms",
		description: "Pure cross-platform month grid supporting single dates and ranges.",
		exports: ["Calendar", "formatIsoDate", "parseIsoDate"],
		primitives: "box(grid) + pressable + text",
		code: `Calendar(
  { month: m.month, value: m.date, today: "2026-12-21" },
  {
    select: ({ date }) => Msg.SetDate({ date }),
    monthChange: ({ month }) => Msg.SetMonth({ month }),
  },
)`,
		previewKey: "calendar",
	},
	{
		slug: "card",
		name: "Card",
		category: "Surfaces",
		description: "A crisp elevated container with header, panel, footer, and CardFrame.",
		exports: ["Card", "CardHeader", "CardTitle", "CardDescription", "CardAction", "CardPanel", "CardFooter", "CardFrame"],
		primitives: "box + text",
		code: `Card({
  children: [
    CardHeader({
      children: [
        CardTitle({ text: "Release settings" }),
        CardDescription({ text: "Compiled to Web CSS and SwiftUI." }),
      ],
      action: Badge({ variant: "info", label: "v0.4" }),
    }),
    CardPanel({ children: Switch({ label: "Auto-sync", checked: m.sync }, { change: Msg.Sync }) }),
    CardFooter({ bordered: true, children: Button({ size: "sm", label: "Save" }) }),
  ],
})`,
		previewKey: "card",
	},
	{
		slug: "checkbox",
		name: "Checkbox",
		category: "Forms",
		description: "A binary or indeterminate toggle control with label & description.",
		exports: ["Checkbox"],
		primitives: "pressable + box + text",
		code: `Checkbox(
  { label: "Enable SwiftUI host bridge", checked: m.enabled },
  { change: ({ checked }) => Msg.SetEnabled({ checked }) },
)`,
		previewKey: "forms",
	},
	{
		slug: "checkbox-group",
		name: "Checkbox Group",
		category: "Forms",
		description: "Provides shared multi-select state to related checkboxes.",
		exports: ["CheckboxGroup"],
		primitives: "box + pressable + text",
		code: `CheckboxGroup(
  {
    label: "Build targets",
    value: m.targets,
    options: [
      { value: "web", label: "Web (Atomic CSS)" },
      { value: "ios", label: "iOS 17+ (SwiftUI)" },
      { value: "macos", label: "macOS 14+ (SwiftUI)" },
    ],
  },
  { change: ({ value }) => Msg.SetTargets({ value }) },
)`,
		previewKey: "forms",
	},
	{
		slug: "collapsible",
		name: "Collapsible",
		category: "Navigation",
		description: "A controlled disclosure section toggled by a trigger.",
		exports: ["Collapsible", "CollapsibleTrigger", "CollapsiblePanel"],
		primitives: "box + pressable + text",
		code: `Collapsible({
  children: [
    CollapsibleTrigger({ title: "Advanced wire options", open: m.open }, { toggle: Msg.Toggle }),
    CollapsiblePanel({ open: m.open, children: h.text("Wire protocol v2 enabled.") }),
  ],
})`,
		previewKey: "accordion",
	},
	{
		slug: "combobox",
		name: "Combobox",
		category: "Overlays",
		description: "A filterable single- or multi-select input with removable chips.",
		exports: ["Combobox", "ComboboxInput", "ComboboxChips", "ComboboxChip", "ComboboxPopup", "ComboboxItem"],
		primitives: "box + input + pressable + text",
		code: `Combobox(
  {
    multiple: true,
    query: m.query,
    value: m.selected,
    open: m.open,
    options: [
      { value: "web", label: "Web" },
      { value: "swiftui", label: "SwiftUI" },
    ],
  },
  {
    queryChange: ({ query }) => Msg.Query({ query }),
    select: ({ value }) => Msg.ToggleTag({ value }),
    remove: ({ value }) => Msg.ToggleTag({ value }),
  },
)`,
		previewKey: "select",
	},
	{
		slug: "command",
		name: "Command",
		category: "Overlays",
		description: "A keyboard-first command palette built with Dialog and search.",
		exports: ["Command", "CommandDialog", "CommandInput", "CommandList", "CommandGroup", "CommandItem", "CommandShortcut", "CommandFooter"],
		primitives: "box(modal) + input + pressable + text",
		code: `CommandDialog(
  {
    open: m.paletteOpen,
    children: Command({
      children: [
        CommandInput({ value: m.query }, { change: Msg.Query }),
        CommandList({
          children: CommandItem({ label: "Toggle Dark Mode", shortcut: "⌘D" }, { select: Msg.Dark }),
        }),
      ],
    }),
  },
  { dismiss: () => Msg.Close() },
)`,
		previewKey: "menu",
	},
	{
		slug: "context-menu",
		name: "Context Menu",
		category: "Overlays",
		description: "Appears on right-click on Web and long-press on iOS/SwiftUI.",
		exports: ["ContextMenu", "ContextMenuTrigger", "ContextMenuPopup", "ContextMenuItem"],
		primitives: "box + pressable(longPress) + text",
		code: `ContextMenu(
  {
    open: m.menuOpen,
    trigger: Card({ children: CardPanel({ children: h.text("Right-click or long-press") }) }),
    children: ContextMenuItem({ label: "Copy link", shortcut: "⌘C" }, { select: Msg.Copy }),
  },
  { openChange: ({ open }) => Msg.SetMenu({ open }) },
)`,
		previewKey: "menu",
	},
	{
		slug: "date-picker",
		name: "Date Picker",
		category: "Forms",
		description: "Trigger control paired with an interactive cross-platform Calendar.",
		exports: ["DatePicker"],
		primitives: "box + pressable + text",
		appleHost: "KitDatePicker -> SwiftUI.DatePicker (KitAppleLayer)",
		code: `DatePicker(
  { label: "Launch date", value: m.date, open: m.open, clearable: true },
  {
    openChange: ({ open }) => Msg.SetOpen({ open }),
    change: ({ value }) => Msg.SetDate({ value }),
  },
)`,
		previewKey: "calendar",
	},
	{
		slug: "dialog",
		name: "Dialog",
		category: "Overlays",
		description: "Modal overlay rendering to <dialog> on Web and .sheet on SwiftUI.",
		exports: ["Dialog", "DialogTrigger", "DialogPopup", "DialogHeader", "DialogTitle", "DialogDescription", "DialogPanel", "DialogFooter", "DialogClose"],
		primitives: "box(modal) + pressable + text",
		appleHost: "KitDialog -> SwiftUI .sheet (KitAppleLayer)",
		code: `Dialog(
  {
    open: m.open,
    title: "Edit workspace",
    description: "Updates sync across Web and SwiftUI.",
    footer: [
      DialogClose({}, { close: () => Msg.Close() }),
      Button({ size: "sm", label: "Save" }, { press: () => Msg.Save() }),
    ],
  },
  { dismiss: () => Msg.Close() },
)`,
		previewKey: "overlays",
	},
	{
		slug: "drawer",
		name: "Drawer",
		category: "Overlays",
		description: "Edge sheet with grab handle built for mobile & touch ergonomics.",
		exports: ["Drawer", "DrawerTrigger", "DrawerPopup", "DrawerBar", "DrawerHeader", "DrawerPanel", "DrawerFooter"],
		primitives: "box(modal) + pressable + text",
		code: `Drawer(
  { open: m.drawerOpen, position: "bottom", title: "Quick actions" },
  { dismiss: () => Msg.CloseDrawer() },
)`,
		previewKey: "overlays",
	},
	{
		slug: "empty",
		name: "Empty",
		category: "Surfaces",
		description: "Dashed placeholder container for empty states with icon & CTA.",
		exports: ["Empty", "EmptyHeader", "EmptyMedia", "EmptyTitle", "EmptyDescription", "EmptyContent"],
		primitives: "box + text",
		code: `Empty({
  children: [
    EmptyHeader({
      children: [
        EmptyMedia({ symbol: "◇" }),
        EmptyTitle({ text: "No deployments yet" }),
        EmptyDescription({ text: "Push your first Tessera screen to Web or TestFlight." }),
      ],
    }),
    EmptyContent({ children: Button({ size: "sm", label: "Create release" }) }),
  ],
})`,
		previewKey: "empty",
	},
	{
		slug: "field",
		name: "Field",
		category: "Forms",
		description: "Form field wrapper with label, helper description, and error state.",
		exports: ["Field", "FieldLabel", "FieldDescription", "FieldError", "FieldControl", "FieldItem"],
		primitives: "box + text",
		code: `Field({
  label: "Workspace URL",
  description: "Used for both Web routes and iOS Universal Links.",
  error: m.urlError,
  required: true,
  children: Input({ value: m.url, invalid: Boolean(m.urlError) }, { change: Msg.SetUrl }),
})`,
		previewKey: "forms",
	},
	{
		slug: "fieldset",
		name: "Fieldset",
		category: "Forms",
		description: "Groups related form fields under a bordered surface and legend.",
		exports: ["Fieldset", "FieldsetLegend"],
		primitives: "box + text",
		code: `Fieldset({
  legend: "Notifications",
  description: "Choose how alerts reach your devices.",
  children: Switch({ label: "Push notifications", checked: m.push }, { change: Msg.Push }),
})`,
		previewKey: "forms",
	},
	{
		slug: "form",
		name: "Form",
		category: "Forms",
		description: "Structured vertical form layout container for fields and actions.",
		exports: ["Form"],
		primitives: "box",
		code: `Form({
  label: "Profile settings",
  children: [
    Field({ label: "Name", children: Input({ value: m.name }, { change: Msg.Name }) }),
    Button({ label: "Save profile" }, { press: () => Msg.Submit() }),
  ],
})`,
		previewKey: "forms",
	},
	{
		slug: "frame",
		name: "Frame",
		category: "Surfaces",
		description: "Tessera Kit signature recessed muted container framing elevated panels.",
		exports: ["Frame", "FramePanel", "FrameHeader", "FrameTitle", "FrameDescription", "FrameFooter"],
		primitives: "box + text",
		code: `Frame({
  children: [
    FrameHeader({ children: [FrameTitle({ text: "Billing" }), FrameDescription({ text: "Active plan" })] }),
    FramePanel({ children: h.text("Pro Workspace · Unlimited platforms") }),
    FrameFooter({ children: h.text("Renews Jan 2027") }),
  ],
})`,
		previewKey: "card",
	},
	{
		slug: "group",
		name: "Group",
		category: "Surfaces",
		description: "Joins buttons, inputs, and addons with shared borders (ButtonGroup).",
		exports: ["Group", "GroupText", "GroupSeparator", "ButtonGroup"],
		primitives: "box + text",
		code: `Group({
  attached: true,
  children: [
    GroupText({ text: "Status" }),
    Button({ variant: "ghost", size: "sm", label: "Healthy" }),
  ],
})`,
		previewKey: "button",
	},
	{
		slug: "input",
		name: "Input",
		category: "Forms",
		description: "Text, email, password, number, or URL input across DOM & SwiftUI.",
		exports: ["Input"],
		primitives: "input",
		code: `Input(
  { value: m.email, kind: "email", placeholder: "ada@tessera.dev", size: "default" },
  { change: ({ value }) => Msg.SetEmail({ value }) },
)`,
		previewKey: "forms",
	},
	{
		slug: "input-group",
		name: "Input Group",
		category: "Forms",
		description: "Combines an input with leading/trailing addons and unified focus ring.",
		exports: ["InputGroup", "InputGroupAddon", "InputGroupText", "InputGroupInput", "InputGroupTextarea"],
		primitives: "box + input + text",
		code: `InputGroup({
  children: [
    InputGroupAddon({ text: "https://" }),
    InputGroupInput({ value: m.domain, placeholder: "app.tessera.dev" }, { change: Msg.Domain }),
    InputGroupAddon({ children: Kbd({ keys: "↵" }) }),
  ],
})`,
		previewKey: "forms",
	},
	{
		slug: "kbd",
		name: "Kbd",
		category: "Foundations",
		description: "Displays crisp keyboard keys and grouped shortcut chords.",
		exports: ["Kbd", "KbdGroup"],
		primitives: "box + text",
		code: `KbdGroup({ keys: ["⌘", "K"] })`,
		previewKey: "badge",
	},
	{
		slug: "label",
		name: "Label",
		category: "Foundations",
		description: "Accessible form control label with optional required indicator.",
		exports: ["Label"],
		primitives: "box + text",
		code: `Label({ text: "API Key", required: true })`,
		previewKey: "forms",
	},
	{
		slug: "menu",
		name: "Menu",
		category: "Overlays",
		description: "Floating frosted-material action menu with shortcuts & check items.",
		exports: ["Menu", "MenuTrigger", "MenuPopup", "MenuGroup", "MenuGroupLabel", "MenuItem", "MenuCheckboxItem", "MenuRadioItem", "MenuSeparator", "MenuShortcut", "DropdownMenu"],
		primitives: "box + pressable + text",
		appleHost: "KitMenu -> SwiftUI.Menu (KitAppleLayer)",
		code: `Menu({
  open: m.open,
  trigger: MenuTrigger({ label: "Actions" }, { toggle: () => Msg.Toggle() }),
  children: [
    MenuGroupLabel({ text: "Workspace" }),
    MenuItem({ label: "Duplicate", shortcut: "⌘D" }, { select: Msg.Duplicate }),
    MenuSeparator(),
    MenuItem({ label: "Delete", variant: "destructive" }, { select: Msg.Delete }),
  ],
})`,
		previewKey: "menu",
	},
	{
		slug: "meter",
		name: "Meter",
		category: "Surfaces",
		description: "Graphical range gauge with automatic low/optimum/high tone ramps.",
		exports: ["Meter", "MeterLabel", "MeterTrack", "MeterIndicator", "MeterValue"],
		primitives: "box(dynamic %) + text",
		code: `Meter({ label: "Storage quota", value: 78, low: 30, high: 80, optimum: 20 })`,
		previewKey: "progress",
	},
	{
		slug: "number-field",
		name: "Number Field",
		category: "Forms",
		description: "Stepped numeric input with clamped increment/decrement controls.",
		exports: ["NumberField", "NumberFieldGroup", "NumberFieldDecrement", "NumberFieldIncrement", "NumberFieldInput"],
		primitives: "box + input + pressable + text",
		code: `NumberField(
  { label: "Team seats", value: m.seats, min: 1, max: 50, step: 1 },
  { change: ({ value }) => Msg.SetSeats({ value }) },
)`,
		previewKey: "forms",
	},
	{
		slug: "otp-field",
		name: "OTP Field",
		category: "Forms",
		description: "Segmented one-time verification code input with active slot highlight.",
		exports: ["OTPField", "OTPFieldSeparator"],
		primitives: "box + input + text",
		code: `OTPField(
  { label: "Verification code", value: m.code, length: 6, groupSize: 3 },
  { change: ({ value }) => Msg.SetCode({ value }), complete: ({ value }) => Msg.Verify({ value }) },
)`,
		previewKey: "forms",
	},
	{
		slug: "pagination",
		name: "Pagination",
		category: "Navigation",
		description: "Page navigation controls with previous, next, and active states.",
		exports: ["Pagination", "PaginationContent", "PaginationItem", "PaginationLink", "PaginationPrevious", "PaginationNext", "PaginationEllipsis"],
		primitives: "box + pressable + text",
		code: `Pagination({
  children: PaginationContent({
    children: [
      PaginationItem({ children: PaginationPrevious({ disabled: m.page <= 1 }, { press: Msg.Prev }) }),
      PaginationItem({ children: PaginationLink({ label: "1", active: m.page === 1 }, { press: Msg.Page1 }) }),
      PaginationItem({ children: PaginationNext({ disabled: m.page >= 5 }, { press: Msg.Next }) }),
    ],
  }),
})`,
		previewKey: "breadcrumb",
	},
	{
		slug: "popover",
		name: "Popover",
		category: "Overlays",
		description: "Floating frosted container anchored near a trigger control.",
		exports: ["Popover", "PopoverTrigger", "PopoverPopup", "PopoverTitle", "PopoverDescription", "PopoverClose"],
		primitives: "box(material) + pressable + text",
		code: `Popover(
  {
    open: m.open,
    title: "Panel dimensions",
    description: "Adjust viewport width and density.",
    trigger: PopoverTrigger({ label: "Configure" }, { open: () => Msg.Toggle() }),
    children: Slider({ label: "Width", value: m.width }, { change: Msg.Width }),
  },
  { dismiss: () => Msg.Close() },
)`,
		previewKey: "overlays",
	},
	{
		slug: "preview-card",
		name: "Preview Card",
		category: "Overlays",
		description: "Rich preview card for linked entities on hover or tap (HoverCard).",
		exports: ["PreviewCard", "PreviewCardTrigger", "PreviewCardPopup", "HoverCard"],
		primitives: "box + pressable(hover) + text",
		code: `PreviewCard({
  open: m.open,
  trigger: PreviewCardTrigger({ label: "@mapletechlabs/tessera-kit" }, { hover: Msg.Hover }),
  children: h.text("55 cross-platform components for Web & SwiftUI."),
})`,
		previewKey: "overlays",
	},
	{
		slug: "progress",
		name: "Progress",
		category: "Surfaces",
		description: "Determinate and indeterminate progress bar using dynamic % widths.",
		exports: ["Progress", "ProgressLabel", "ProgressTrack", "ProgressIndicator", "ProgressValue"],
		primitives: "box(dynamic %) + text",
		code: `Progress({ label: "Compiling SwiftUI theme", value: 74, showValue: true })`,
		previewKey: "progress",
	},
	{
		slug: "radio-group",
		name: "Radio Group",
		category: "Forms",
		description: "Mutually exclusive options presented as crisp radio buttons.",
		exports: ["RadioGroup", "Radio", "RadioGroupItem"],
		primitives: "box + pressable + text",
		code: `RadioGroup(
  {
    label: "Deployment tier",
    value: m.tier,
    options: [
      { value: "hobby", label: "Hobby" },
      { value: "pro", label: "Pro" },
    ],
  },
  { change: ({ value }) => Msg.SetTier({ value }) },
)`,
		previewKey: "forms",
	},
	{
		slug: "scroll-area",
		name: "Scroll Area",
		category: "Surfaces",
		description: "Cross-platform scroll container with reachStart/reachEnd events.",
		exports: ["ScrollArea"],
		primitives: "box(scroll)",
		code: `ScrollArea({ orientation: "vertical", children: items }, { reachEnd: () => Msg.LoadMore() })`,
		previewKey: "table",
	},
	{
		slug: "select",
		name: "Select",
		category: "Overlays",
		description: "Dropdown picker with selected checkmark and native SwiftUI mapping.",
		exports: ["Select", "SelectTrigger", "SelectValue", "SelectPopup", "SelectGroup", "SelectGroupLabel", "SelectItem", "SelectSeparator"],
		primitives: "box + pressable + text",
		appleHost: "KitSelect -> SwiftUI.Picker (KitAppleLayer)",
		code: `Select(
  {
    label: "Host target",
    value: m.host,
    open: m.open,
    options: [
      { value: "web", label: "WebHost (Atomic CSS)" },
      { value: "swiftui", label: "TesseraHost (SwiftUI)" },
    ],
  },
  { openChange: Msg.SetOpen, change: Msg.SetHost },
)`,
		previewKey: "select",
	},
	{
		slug: "separator",
		name: "Separator",
		category: "Foundations",
		description: "Hairline horizontal or vertical divider with optional centered label.",
		exports: ["Separator"],
		primitives: "box + text",
		code: `Separator({ orientation: "horizontal", label: "Or continue with" })`,
		previewKey: "badge",
	},
	{
		slug: "sheet",
		name: "Sheet",
		category: "Overlays",
		description: "Slide-over flyout panel supporting all four edges and inset framing.",
		exports: ["Sheet", "SheetTrigger", "SheetPopup", "SheetHeader", "SheetTitle", "SheetDescription", "SheetPanel", "SheetFooter", "SheetClose"],
		primitives: "box(modal) + pressable + text",
		appleHost: "KitSheet -> SwiftUI .sheet (KitAppleLayer)",
		code: `Sheet(
  { open: m.open, side: "right", variant: "inset", title: "Inspector" },
  { dismiss: () => Msg.Close() },
)`,
		previewKey: "overlays",
	},
	{
		slug: "sidebar",
		name: "Sidebar",
		category: "Navigation",
		description: "Collapsible app-shell navigation panel with rail & mobile sheet modes.",
		exports: ["SidebarLayout", "Sidebar", "SidebarHeader", "SidebarContent", "SidebarFooter", "SidebarGroup", "SidebarGroupLabel", "SidebarMenu", "SidebarMenuButton", "SidebarTrigger", "SidebarInset"],
		primitives: "box + pressable + text",
		code: `SidebarLayout({
  children: [
    Sidebar({
      collapsed: m.collapsed,
      children: [
        SidebarHeader({ children: SidebarTrigger({ collapsed: m.collapsed }, { toggle: Msg.Toggle }) }),
        SidebarContent({ children: SidebarMenuButton({ label: "Overview", active: true }) }),
      ],
    }),
    SidebarInset({ children: mainContent }),
  ],
})`,
		previewKey: "breadcrumb",
	},
	{
		slug: "skeleton",
		name: "Skeleton",
		category: "Foundations",
		description: "Animated loading placeholder in line, block, circle, and pill shapes.",
		exports: ["Skeleton"],
		primitives: "box(motion)",
		code: `Skeleton({ shape: "line" })`,
		previewKey: "progress",
	},
	{
		slug: "slider",
		name: "Slider",
		category: "Forms",
		description: "Continuous range control compiling to range input & SwiftUI Slider.",
		exports: ["Slider", "SliderValue"],
		primitives: "box + input(range) + text",
		appleHost: "KitSlider -> SwiftUI.Slider (KitAppleLayer)",
		code: `Slider(
  { label: "Opacity", value: m.opacity, min: 0, max: 100, showValue: true },
  { change: ({ value }) => Msg.SetOpacity({ value }) },
)`,
		previewKey: "progress",
	},
	{
		slug: "spinner",
		name: "Spinner",
		category: "Foundations",
		description: "Compact cross-platform loading indicator in 4 sizes.",
		exports: ["Spinner"],
		primitives: "box(motion) + text",
		code: `Spinner({ size: "default", label: "Syncing" })`,
		previewKey: "badge",
	},
	{
		slug: "switch",
		name: "Switch",
		category: "Forms",
		description: "Binary toggle pill switch with optional native SwiftUI.Toggle binding.",
		exports: ["Switch"],
		primitives: "pressable + box + text",
		appleHost: "KitSwitch -> SwiftUI.Toggle (KitAppleLayer)",
		code: `Switch(
  { label: "Dark mode", description: "Sync with system appearance", checked: m.dark },
  { change: ({ checked }) => Msg.SetDark({ checked }) },
)`,
		previewKey: "forms",
	},
	{
		slug: "table",
		name: "Table",
		category: "Surfaces",
		description: "Structured data table with framed surface, sort indicators & selection.",
		exports: ["Table", "TableHeader", "TableBody", "TableFooter", "TableRow", "TableHead", "TableCell", "TableCaption"],
		primitives: "box(scroll) + pressable + text",
		code: `Table({
  variant: "frame",
  children: [
    TableHeader({ children: TableRow({ head: true, children: [TableHead({ text: "Target" }), TableHead({ text: "Status" })] }) }),
    TableBody({ children: TableRow({ children: [TableCell({ text: "SwiftUI" }), TableCell({ children: Badge({ variant: "success", label: "Ready" }) })] }) }),
  ],
})`,
		previewKey: "table",
	},
	{
		slug: "tabs",
		name: "Tabs",
		category: "Navigation",
		description: "Segmented pill and underline tabs in horizontal or vertical orientation.",
		exports: ["Tabs", "TabsList", "TabsTab", "TabsTrigger", "TabsPanel", "TabsContent"],
		primitives: "box + pressable + text",
		code: `Tabs({
  children: [
    TabsList({
      variant: "default",
      children: [
        TabsTab({ label: "Preview", active: m.tab === "preview" }, { select: () => Msg.Tab("preview") }),
        TabsTab({ label: "Code", active: m.tab === "code" }, { select: () => Msg.Tab("code") }),
      ],
    }),
    TabsPanel({ active: m.tab === "preview", children: preview }),
  ],
})`,
		previewKey: "tabs",
	},
	{
		slug: "textarea",
		name: "Textarea",
		category: "Forms",
		description: "Multiline controlled text input supporting invalid & size states.",
		exports: ["Textarea"],
		primitives: "input(multiline)",
		code: `Textarea(
  { value: m.notes, placeholder: "Write release notes…", size: "default" },
  { change: ({ value }) => Msg.SetNotes({ value }) },
)`,
		previewKey: "forms",
	},
	{
		slug: "toast",
		name: "Toast",
		category: "Overlays",
		description: "Floating frosted notification cards across 6 semantic variants.",
		exports: ["Toast", "ToastViewport", "ToastTitle", "ToastDescription", "ToastAction", "ToastClose"],
		primitives: "box(material) + pressable + text",
		code: `Toast(
  { variant: "success", title: "Published", description: "Synced to Web and iOS." },
  { dismiss: () => Msg.Dismiss() },
)`,
		previewKey: "alert",
	},
	{
		slug: "toggle",
		name: "Toggle",
		category: "Foundations",
		description: "Two-state pressed button in default and outline variants.",
		exports: ["Toggle"],
		primitives: "pressable + text",
		code: `Toggle({ variant: "outline", label: "Bold", pressed: m.bold }, { change: Msg.SetBold })`,
		previewKey: "button",
	},
	{
		slug: "toggle-group",
		name: "Toggle Group",
		category: "Foundations",
		description: "Grouped toggle buttons for single or multiple selection.",
		exports: ["ToggleGroup", "ToggleGroupItem", "ToggleGroupSeparator"],
		primitives: "box + pressable + text",
		code: `ToggleGroup({
  children: [
    ToggleGroupItem({ label: "Left", pressed: m.align === "left" }, { change: () => Msg.Align("left") }),
    ToggleGroupItem({ label: "Center", pressed: m.align === "center" }, { change: () => Msg.Align("center") }),
  ],
})`,
		previewKey: "button",
	},
	{
		slug: "toolbar",
		name: "Toolbar",
		category: "Foundations",
		description: "Compact surface container grouping related formatting & screen actions.",
		exports: ["Toolbar", "ToolbarGroup", "ToolbarSeparator", "ToolbarButton", "ToolbarLink"],
		primitives: "box + pressable + text",
		code: `Toolbar({
  children: [
    ToolbarGroup({ children: [ToolbarButton({ label: "Undo" }), ToolbarButton({ label: "Redo" })] }),
    ToolbarSeparator(),
    ToolbarButton({ variant: "default", label: "Publish" }),
  ],
})`,
		previewKey: "button",
	},
	{
		slug: "tooltip",
		name: "Tooltip",
		category: "Overlays",
		description: "Contextual hint mapping to DOM title/tooltip and SwiftUI accessibilityHint.",
		exports: ["Tooltip", "TooltipTrigger", "TooltipPopup"],
		primitives: "box(hint) + text",
		code: `Tooltip({ label: "Open command palette (⌘K)", children: Button({ size: "icon-sm", label: "⌕" }) })`,
		previewKey: "overlays",
	},
] as const

const buttonVariants = ["default", "outline", "secondary", "ghost", "destructive", "destructive-outline", "link"] as const
const badgeVariants = ["default", "secondary", "outline", "info", "success", "warning", "error", "destructive"] as const
const trackOn = cls(kitStyles.switchTrack({ checked: true }))
const trackOff = cls(kitStyles.switchTrack({ checked: false }))
const tabActiveCls = cls(kitStyles.tabsTab({ variant: "default", size: "default" }))
const tabUnderCls = cls(kitStyles.tabsTab({ variant: "underline", size: "default" }))
const calDefaultCls = cls(kitStyles.calendarDay({ state: "default" }))
const calTodayCls = cls(kitStyles.calendarDay({ state: "today" }))
const calSelectedCls = cls(kitStyles.calendarDay({ state: "selected" }))
const calOutsideCls = cls(kitStyles.calendarDay({ state: "outside" }))
const cbOnCls = cls(kitStyles.checkboxBox({ checked: true }))
const cbOffCls = cls(kitStyles.checkboxBox({ checked: false }))
const radioOnCls = cls(kitStyles.radioOuter({ checked: true }))
const radioOffCls = cls(kitStyles.radioOuter({ checked: false }))

const previewTemplates: Record<string, string> = {
	button: `<div class="demo-stack">
		<div class="row">${buttonVariants.map((v) => `<button type="button" data-ts="pressable" class="${cls(kitStyles.button({ variant: v, size: "sm" }))}">${v}</button>`).join("")}</div>
		<div class="row">
			<div data-ts="box" class="${cls(kitStyles.toolbar())}">
				<button type="button" data-ts="pressable" data-demo-toggle="" data-selected="" class="${cls(kitStyles.toggle({ size: "sm" }))}">Bold</button>
				<button type="button" data-ts="pressable" data-demo-toggle="" class="${cls(kitStyles.toggle({ size: "sm" }))}">Italic</button>
				<div data-ts="box" class="${cls(kitStyles.separator({ orientation: "vertical" }))}"></div>
				<button type="button" data-ts="pressable" class="${cls(kitStyles.button({ variant: "default", size: "xs" }))}">Publish</button>
			</div>
			<div data-ts="box" class="${cls(kitStyles.group({ attached: true }))}">
				<span data-ts="box" class="${cls(kitStyles.groupText)}">Targets</span>
				<button type="button" data-ts="pressable" class="${cls(kitStyles.button({ variant: "ghost", size: "sm" }))}">Web + SwiftUI</button>
			</div>
		</div>
	</div>`,
	badge: `<div class="demo-stack">
		<div class="row">${badgeVariants.map((v) => `<span data-ts="box" class="${cls(kitStyles.badge({ variant: v }))}">${v}</span>`).join("")}</div>
		<div class="row">
			<span data-ts="box" class="${cls(kitStyles.kbdGroup)}"><span data-ts="box" class="${cls(kitStyles.kbd)}">⌘</span><span data-ts="box" class="${cls(kitStyles.kbd)}">K</span></span>
			<span data-ts="box" class="${cls(kitStyles.kbdGroup)}"><span data-ts="box" class="${cls(kitStyles.kbd)}">⇧</span><span data-ts="box" class="${cls(kitStyles.kbd)}">⌘</span><span data-ts="box" class="${cls(kitStyles.kbd)}">P</span></span>
			<span data-ts="box" class="${cls(kitStyles.spinner({ size: "sm" }))}">◌</span>
			<span data-ts="text" class="${cls(kitStyles.text({ role: "xs", tone: "muted" }))}">Syncing wire v2…</span>
		</div>
		<div data-ts="box" class="${cls(kitStyles.separatorRow)}">
			<div data-ts="box" class="${cls(kitStyles.separatorLine)}"></div>
			<span data-ts="text" class="${cls(kitStyles.text({ role: "xs", tone: "muted" }))}">OR</span>
			<div data-ts="box" class="${cls(kitStyles.separatorLine)}"></div>
		</div>
	</div>`,
	card: `<div data-ts="box" class="${cls(kitStyles.frame)}" style="width:100%">
		<div data-ts="box" class="${cls(kitStyles.frameHeader)}">
			<span data-ts="text" class="${cls(kitStyles.text({ role: "label", weight: "semibold" }))}">Workspace Frame</span>
			<span data-ts="box" class="${cls(kitStyles.badge({ variant: "info", size: "sm" }))}">Frame + FramePanel</span>
		</div>
		<div data-ts="box" class="${cls(kitStyles.framePanel)}">
			<div data-ts="box" class="${cls(kitStyles.stack({ gap: 1 }))}">
				<span data-ts="text" class="${cls(kitStyles.text({ role: "title" }))}">Production Deployment</span>
				<span data-ts="text" class="${cls(kitStyles.text({ role: "sm", tone: "muted" }))}">Strict DesignSystem&lt;"tessera-kit"&gt; tokens compiled across Web and SwiftUI.</span>
			</div>
			<div class="row" style="justify-content:space-between">
				<span data-ts="box" class="${cls(kitStyles.badge({ variant: "success", size: "sm" }))}">Healthy</span>
				<button type="button" data-ts="pressable" class="${cls(kitStyles.button({ variant: "default", size: "sm" }))}">Deploy</button>
			</div>
		</div>
	</div>`,
	alert: `<div class="demo-stack" style="width:100%">
		<div data-ts="box" class="${cls(kitStyles.alert({ variant: "info" }))}"><div data-ts="box" class="${cls(kitStyles.alertBody)}"><span data-ts="text" class="${cls(kitStyles.text({ role: "label", tone: "inherit", weight: "semibold" }))}">Cross-platform build ready</span><span data-ts="text" class="${cls(kitStyles.text({ role: "sm", tone: "inherit" }))}">Zero platform forks across Web CSS and SwiftUI.</span></div></div>
		<div data-ts="box" class="${cls(kitStyles.alert({ variant: "success" }))}"><div data-ts="box" class="${cls(kitStyles.alertBody)}"><span data-ts="text" class="${cls(kitStyles.text({ role: "label", tone: "inherit", weight: "semibold" }))}">145 TS + 8 SwiftUI tests passed</span><span data-ts="text" class="${cls(kitStyles.text({ role: "sm", tone: "inherit" }))}">All 55 components verified on both hosts.</span></div></div>
		<div data-ts="box" class="${cls(kitStyles.alert({ variant: "warning" }))}"><div data-ts="box" class="${cls(kitStyles.alertBody)}"><span data-ts="text" class="${cls(kitStyles.text({ role: "label", tone: "inherit", weight: "semibold" }))}">Compact mode available</span><span data-ts="text" class="${cls(kitStyles.text({ role: "sm", tone: "inherit" }))}">Scoped sub-themes override spacing without global state.</span></div></div>
	</div>`,
	avatar: `<div class="row">
		<span data-ts="box" class="${cls(kitStyles.avatar({ size: "sm" }))}">AL</span>
		<span data-ts="box" class="${cls(kitStyles.avatar({ size: "default" }))}">GH</span>
		<span data-ts="box" class="${cls(kitStyles.avatar({ size: "lg", shape: "square" }))}">TS</span>
		<span data-ts="box" class="${cls(kitStyles.avatarGroupCount)}">+6</span>
	</div>`,
	empty: `<div data-ts="box" class="${cls(kitStyles.empty)}">
		<div data-ts="box" class="${cls(kitStyles.emptyHeader)}">
			<div data-ts="box" class="${cls(kitStyles.emptyMedia({ variant: "icon" }))}">◇</div>
			<span data-ts="text" class="${cls(kitStyles.text({ role: "title", align: "center" }))}">No projects yet</span>
			<span data-ts="text" class="${cls(kitStyles.text({ role: "sm", tone: "muted", align: "center" }))}">Create your first cross-platform Tessera screen to get started.</span>
		</div>
		<div data-ts="box" class="${cls(kitStyles.emptyContent)}">
			<button type="button" data-ts="pressable" class="${cls(kitStyles.button({ size: "sm" }))}">New screen</button>
			<button type="button" data-ts="pressable" class="${cls(kitStyles.button({ variant: "outline", size: "sm" }))}">Import</button>
		</div>
	</div>`,
	forms: `<div class="demo-stack" style="width:100%">
		<div data-ts="box" class="${cls(kitStyles.field)}">
			<span data-ts="text" class="${cls(kitStyles.text({ role: "label" }))}">Workspace domain</span>
			<div data-ts="box" class="${cls(kitStyles.inputGroup())}">
				<span data-ts="box" class="${cls(kitStyles.inputGroupAddon)}">https://</span>
				<input data-ts="input" class="${cls(kitStyles.input({ unstyled: true }))}" value="app.tessera.dev">
			</div>
		</div>
		<div class="row" style="gap:16px">
			<button type="button" data-ts="pressable" data-demo-switch="" aria-pressed="true" class="${cls(kitStyles.switchRow)}">
				<span data-ts="text" class="${cls(kitStyles.text({ role: "sm" }))}">Native SwiftUI</span>
				<span data-ts="box" data-switch-track="" class="${trackOn}"><span data-ts="box" class="${cls(kitStyles.switchThumb())}"></span></span>
			</button>
			<button type="button" data-ts="pressable" data-demo-check="" aria-pressed="true" class="${cls(kitStyles.checkboxRow)}">
				<span data-ts="box" data-check-box="" class="${cbOnCls}">✓</span>
				<span data-ts="text" class="${cls(kitStyles.text({ role: "sm" }))}">Strict tokens</span>
			</button>
		</div>
		<div class="row" style="gap:6px">
			${["4", "2", "9", "·", "·", "·"].map((c, i) => `<span data-ts="box" class="${cls(kitStyles.otpSlot({ active: i === 3 }))}">${c}</span>`).join("")}
		</div>
	</div>`,
	progress: `<div class="demo-stack" style="width:100%">
		<div data-ts="box" class="${cls(kitStyles.progressRoot)}">
			<div data-ts="box" class="${cls(kitStyles.progressHeader)}">
				<span data-ts="text" class="${cls(kitStyles.text({ role: "label" }))}">Build progress</span>
				<span data-ts="text" class="${cls(kitStyles.text({ role: "xs", tone: "muted", numeric: true }))}">74%</span>
			</div>
			<div data-ts="box" class="${cls(kitStyles.progressTrack)}"><div data-ts="box" ${dynAttrs(kitStyles.progressIndicator(74))}></div></div>
		</div>
		<div data-ts="box" class="${cls(kitStyles.progressRoot)}">
			<div data-ts="box" class="${cls(kitStyles.progressHeader)}">
				<span data-ts="text" class="${cls(kitStyles.text({ role: "label" }))}">Storage meter</span>
				<span data-ts="text" class="${cls(kitStyles.text({ role: "xs", tone: "muted", numeric: true }))}">82%</span>
			</div>
			<div data-ts="box" class="${cls(kitStyles.meterTrack)}"><div data-ts="box" class="${cls(kitStyles.meterIndicator({ tone: "warning" }))}" style="width:82%"></div></div>
		</div>
		<div data-ts="box" class="${cls(kitStyles.skeleton({ shape: "line" }))}"></div>
	</div>`,
	tabs: `<div class="demo-stack" style="width:100%">
		<div data-ts="box" class="${cls(kitStyles.tabsList({ variant: "default" }))}" data-tab-group="doc-tabs">
			<button type="button" data-ts="pressable" data-tab-btn="a" data-selected="" class="${tabActiveCls}">Preview</button>
			<button type="button" data-ts="pressable" data-tab-btn="b" class="${tabActiveCls}">Web DOM</button>
			<button type="button" data-ts="pressable" data-tab-btn="c" class="${tabActiveCls}">SwiftUI</button>
		</div>
		<div data-ts="box" class="${cls(kitStyles.tabsList({ variant: "underline" }))}" data-tab-group="doc-tabs-u">
			<button type="button" data-ts="pressable" data-tab-btn="u1" data-selected="" class="${tabUnderCls}">Overview</button>
			<button type="button" data-ts="pressable" data-tab-btn="u2" class="${tabUnderCls}">Tokens</button>
			<button type="button" data-ts="pressable" data-tab-btn="u3" class="${tabUnderCls}">API</button>
		</div>
	</div>`,
	accordion: `<div data-ts="box" class="${cls(kitStyles.accordion)}" style="width:100%">
		<div data-ts="box" class="${cls(kitStyles.accordionItem)}">
			<button type="button" data-ts="pressable" data-acc-trigger="" class="${cls(kitStyles.accordionTrigger)}">
				<span>How does Tessera share components across Web and SwiftUI?</span><span data-acc-arrow="">▴</span>
			</button>
			<div data-ts="box" data-acc-panel="" class="${cls(kitStyles.accordionPanel)}">Every component expands to 5 primitives (box, text, pressable, image, input) with identical design tokens on both hosts.</div>
		</div>
		<div data-ts="box" class="${cls(kitStyles.accordionItem)}">
			<button type="button" data-ts="pressable" data-acc-trigger="" class="${cls(kitStyles.accordionTrigger)}">
				<span>Can I opt into native Apple controls?</span><span data-acc-arrow="">▾</span>
			</button>
			<div data-ts="box" data-acc-panel="" hidden class="${cls(kitStyles.accordionPanel)}">Yes — swap KitPortableLayer for KitAppleLayer to render SwiftUI.Toggle, .sheet, Menu, Picker, DatePicker, and Slider.</div>
		</div>
	</div>`,
	breadcrumb: `<div class="demo-stack">
		<div data-ts="box" class="${cls(kitStyles.breadcrumbList)}">
			<span class="${cls(kitStyles.breadcrumbLink)}">tessera</span><span>/</span>
			<span class="${cls(kitStyles.breadcrumbLink)}">tessera-kit</span><span>/</span>
			<span data-ts="text" class="${cls(kitStyles.text({ role: "sm", weight: "medium" }))}">Components</span>
		</div>
		<div data-ts="box" class="${cls(kitStyles.paginationList)}">
			<button type="button" data-ts="pressable" class="${cls(kitStyles.button({ variant: "ghost", size: "sm" }))}">‹ Prev</button>
			<button type="button" data-ts="pressable" data-selected="" class="${cls(kitStyles.button({ variant: "outline", size: "icon-sm" }))}">1</button>
			<button type="button" data-ts="pressable" class="${cls(kitStyles.button({ variant: "ghost", size: "icon-sm" }))}">2</button>
			<button type="button" data-ts="pressable" class="${cls(kitStyles.button({ variant: "ghost", size: "icon-sm" }))}">3</button>
			<button type="button" data-ts="pressable" class="${cls(kitStyles.button({ variant: "ghost", size: "sm" }))}">Next ›</button>
		</div>
	</div>`,
	table: `<div data-ts="box" class="${cls(kitStyles.tableContainer({ variant: "frame" }))}" style="width:100%">
		<div data-ts="box" class="${cls(kitStyles.tableHeader)}">
			<div data-ts="box" class="${cls(kitStyles.tableRow({ head: true }))}">
				<div data-ts="box" class="${cls(kitStyles.tableCell)}"><span class="${cls(kitStyles.text({ role: "xs", tone: "muted", weight: "medium" }))}">Target</span></div>
				<div data-ts="box" class="${cls(kitStyles.tableCell)}"><span class="${cls(kitStyles.text({ role: "xs", tone: "muted", weight: "medium" }))}">Host</span></div>
				<div data-ts="box" class="${cls(kitStyles.tableCell)}"><span class="${cls(kitStyles.text({ role: "xs", tone: "muted", weight: "medium" }))}">Status</span></div>
			</div>
		</div>
		<div data-ts="box" class="${cls(kitStyles.tableBody)}">
			<div data-ts="box" class="${cls(kitStyles.tableRow({ interactive: true }))}">
				<div data-ts="box" class="${cls(kitStyles.tableCell)}"><span class="${cls(kitStyles.text({ role: "sm" }))}">Web DOM</span></div>
				<div data-ts="box" class="${cls(kitStyles.tableCell)}"><span class="${cls(kitStyles.text({ role: "sm", tone: "muted" }))}">WebHost</span></div>
				<div data-ts="box" class="${cls(kitStyles.tableCell)}"><span class="${cls(kitStyles.badge({ variant: "success", size: "sm" }))}">Ready</span></div>
			</div>
			<div data-ts="box" class="${cls(kitStyles.tableRow({ interactive: true }))}">
				<div data-ts="box" class="${cls(kitStyles.tableCell)}"><span class="${cls(kitStyles.text({ role: "sm" }))}">iOS / macOS</span></div>
				<div data-ts="box" class="${cls(kitStyles.tableCell)}"><span class="${cls(kitStyles.text({ role: "sm", tone: "muted" }))}">TesseraHost</span></div>
				<div data-ts="box" class="${cls(kitStyles.tableCell)}"><span class="${cls(kitStyles.badge({ variant: "info", size: "sm" }))}">Native</span></div>
			</div>
		</div>
	</div>`,
	menu: `<div class="glass-stage" style="width:100%">
		<div data-ts="box" class="${cls(kitStyles.menuPopup)}" style="width:240px">
			<span data-ts="text" class="${cls(kitStyles.menuGroupLabel)}">Workspace</span>
			<button type="button" data-ts="pressable" class="${cls(kitStyles.menuItem())}"><span>Command palette</span><span class="${cls(kitStyles.kbd)}">⌘K</span></button>
			<button type="button" data-ts="pressable" data-selected="" class="${cls(kitStyles.menuItem())}"><span>Sync SwiftUI</span><span class="${cls(kitStyles.kbd)}">⌘S</span></button>
			<div data-ts="box" class="${cls(kitStyles.separator({ orientation: "horizontal" }))}"></div>
			<button type="button" data-ts="pressable" class="${cls(kitStyles.menuItem({ variant: "destructive" }))}"><span>Archive</span><span class="${cls(kitStyles.kbd)}">⌫</span></button>
		</div>
	</div>`,
	select: `<div class="demo-stack" style="width:100%;max-width:300px">
		<div data-ts="box" class="${cls(kitStyles.selectTrigger())}">
			<span data-ts="text" class="${cls(kitStyles.text({ role: "sm" }))}">Tessera (Web + SwiftUI)</span>
			<span data-ts="text" class="${cls(kitStyles.text({ role: "xs", tone: "muted" }))}">▾</span>
		</div>
		<div data-ts="box" class="${cls(kitStyles.menuPopup)}" style="width:100%;max-width:none">
			<button type="button" data-ts="pressable" data-selected="" class="${cls(kitStyles.menuItem())}"><span>Tessera (Web + SwiftUI)</span><span>✓</span></button>
			<button type="button" data-ts="pressable" class="${cls(kitStyles.menuItem())}"><span>WebHost (Atomic CSS)</span></button>
			<button type="button" data-ts="pressable" class="${cls(kitStyles.menuItem())}"><span>TesseraHost (SwiftUI)</span></button>
		</div>
	</div>`,
	calendar: `<div data-ts="box" class="${cls(kitStyles.calendar)}" style="width:268px">
		<div class="row" style="justify-content:space-between">
			<span data-ts="text" class="${cls(kitStyles.text({ role: "label", weight: "semibold" }))}">December 2026</span>
			<span data-ts="box" class="${cls(kitStyles.badge({ variant: "secondary", size: "sm" }))}">ISO</span>
		</div>
		<div class="cal-grid">
			${["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"].map((w) => `<span class="cal-wd">${w}</span>`).join("")}
			${[29, 30].map((d) => `<button type="button" data-ts="pressable" class="${calOutsideCls}">${d}</button>`).join("")}
			${Array.from({ length: 26 }, (_, i) => {
				const d = i + 1
				const c = d === 21 ? calSelectedCls : d === 15 ? calTodayCls : calDefaultCls
				return `<button type="button" data-ts="pressable" class="${c}">${d}</button>`
			}).join("")}
		</div>
	</div>`,
	overlays: `<div class="row">
		<button type="button" data-ts="pressable" data-open-modal="dialog" class="${cls(kitStyles.button({ variant: "outline", size: "sm" }))}">Open Dialog</button>
		<button type="button" data-ts="pressable" data-open-modal="alert" class="${cls(kitStyles.button({ variant: "destructive-outline", size: "sm" }))}">Alert Dialog</button>
		<button type="button" data-ts="pressable" data-open-modal="sheet" class="${cls(kitStyles.button({ variant: "secondary", size: "sm" }))}">Open Sheet</button>
		<button type="button" data-ts="pressable" data-open-modal="drawer" class="${cls(kitStyles.button({ variant: "ghost", size: "sm" }))}">Open Drawer</button>
		<button type="button" data-ts="pressable" data-spawn-toast="" class="${cls(kitStyles.button({ variant: "default", size: "sm" }))}">Show Toast</button>
	</div>`,
}

const esc = (s: string) =>
	s.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;")

const colorTokens = Object.keys(data.color)
const catalogJson = JSON.stringify(catalog).replaceAll("</script>", "<\\/script>")
const previewsJson = JSON.stringify(previewTemplates).replaceAll("</script>", "<\\/script>")

const page = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Tessera UI — Cross-Platform UI Component Library</title>
<style>${css}</style>
<style>
  * { box-sizing: border-box; }
  html {
    margin: 0;
    padding: 0;
    background: var(--ts-color-background);
    color: var(--ts-color-foreground);
    color-scheme: light;
    scrollbar-gutter: stable;
  }
  html.dark {
    color-scheme: dark;
  }
  body {
    margin: 0;
    padding: 0;
    background: var(--ts-color-background);
    font-family: var(--ts-font-sans);
    color: var(--ts-color-foreground);
    -webkit-font-smoothing: antialiased;
  }
  html.modal-open, html.modal-open body {
    overflow: hidden;
  }
  .site-shell {
    background: var(--ts-color-background);
    color: var(--ts-color-foreground);
    transition: background-color 160ms ease, color 160ms ease;
    width: 100%;
    min-width: 0;
  }
  /* Top Navigation Bar (Tessera UI editorial hairline chrome) */
  .site-header {
    position: sticky;
    top: 0;
    z-index: 30;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    padding: 10px 18px;
    background: color-mix(in srgb, var(--ts-color-background) 86%, transparent);
    backdrop-filter: blur(12px);
    -webkit-backdrop-filter: blur(12px);
    border-bottom: 1px solid var(--ts-color-border);
    flex-wrap: wrap;
  }
  .brand {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    background: none;
    border: 0;
    padding: 0;
    color: inherit;
    cursor: pointer;
    font: inherit;
  }
  .brand-mark {
    width: 22px;
    height: 22px;
    border-radius: 6px;
    background: var(--ts-color-primary);
    color: var(--ts-color-primary-foreground);
    display: inline-flex;
    align-items: center;
    justify-content: center;
    font-size: 12px;
    font-weight: 700;
  }
  .brand-slash { color: var(--ts-color-muted-foreground); opacity: 0.55; }
  .nav-links { display: flex; align-items: center; gap: 4px; flex-wrap: wrap; }
  .nav-link {
    background: transparent;
    border: 0;
    padding: 5px 10px;
    border-radius: 7px;
    font: inherit;
    font-size: 13px;
    font-weight: 500;
    color: var(--ts-color-muted-foreground);
    cursor: pointer;
    text-decoration: none;
    transition: background-color 120ms ease, color 120ms ease;
  }
  .nav-link:hover, .nav-link[data-active="true"] {
    background: var(--ts-color-accent);
    color: var(--ts-color-foreground);
  }
  .site-container {
    max-width: 1120px;
    margin: 0 auto;
    padding: 0 18px 32px;
  }
  /* Hero section modeled on Tessera UI */
  .hero {
    position: relative;
    padding: 36px 20px 32px;
    margin: 18px 0 22px;
    border: 1px solid var(--ts-color-border);
    border-radius: 16px;
    background:
      radial-gradient(600px circle at 85% 0%, color-mix(in srgb, var(--ts-color-primary) 7%, transparent), transparent 60%),
      linear-gradient(to right, var(--ts-color-border) 1px, transparent 1px) 0 0 / 48px 48px,
      linear-gradient(to bottom, var(--ts-color-border) 1px, transparent 1px) 0 0 / 48px 48px,
      var(--ts-color-card);
    overflow: hidden;
  }
  .hero-blueprint {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    flex-wrap: wrap;
    margin-bottom: 16px;
    font-family: var(--ts-font-mono);
    font-size: 11px;
    color: var(--ts-color-muted-foreground);
  }
  .hero-title {
    margin: 0 0 12px;
    font-size: clamp(1.75rem, 1.3rem + 1.8vw, 2.85rem);
    line-height: 1.08;
    letter-spacing: -0.035em;
    font-weight: 700;
    max-width: 18ch;
  }
  .hero-lead {
    margin: 0 0 20px;
    font-size: 14.5px;
    line-height: 1.55;
    color: var(--ts-color-muted-foreground);
    max-width: 58ch;
  }
  .hero-install {
    margin-top: 16px;
    display: inline-flex;
    align-items: center;
    gap: 10px;
    padding: 6px 8px 6px 12px;
    border-radius: 10px;
    border: 1px solid var(--ts-color-border);
    background: var(--ts-color-background);
    font-family: var(--ts-font-mono);
    font-size: 12px;
    color: var(--ts-color-foreground);
    max-width: 100%;
    overflow-x: auto;
    overscroll-behavior-x: contain;
  }
  .row { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
  .demo-stack { display: flex; flex-direction: column; gap: 12px; }
  .bento-grid {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(290px, 1fr));
    gap: 14px;
    margin-bottom: 24px;
  }
  .section-head {
    display: flex;
    align-items: flex-end;
    justify-content: space-between;
    gap: 12px;
    flex-wrap: wrap;
    margin: 24px 0 12px;
  }
  .section-head h2 {
    margin: 0;
    font-size: 18px;
    letter-spacing: -0.02em;
    font-weight: 600;
  }
  /* Iconic Tessera UI hairline-bordered component directory grid */
  .directory-grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(210px, 1fr));
    border-top: 1px solid var(--ts-color-border);
    border-left: 1px solid var(--ts-color-border);
    border-radius: 14px;
    overflow: hidden;
    background: var(--ts-color-card);
  }
  .dir-card {
    display: flex;
    flex-direction: column;
    gap: 6px;
    padding: 14px 16px;
    text-align: left;
    background: transparent;
    border: 0;
    border-right: 1px solid var(--ts-color-border);
    border-bottom: 1px solid var(--ts-color-border);
    color: inherit;
    font: inherit;
    cursor: pointer;
    transition: background-color 120ms ease;
  }
  .dir-card:hover { background: var(--ts-color-accent); }
  .dir-card-top { display: flex; align-items: center; justify-content: space-between; gap: 6px; }
  .dir-card-name { font-size: 13.5px; font-weight: 600; color: var(--ts-color-foreground); }
  .dir-card-cat { font-size: 10.5px; color: var(--ts-color-muted-foreground); font-family: var(--ts-font-mono); }
  .dir-card-desc { font-size: 12px; line-height: 1.45; color: var(--ts-color-muted-foreground); }
  /* Docs 2-pane layout */
  .docs-layout {
    display: grid;
    grid-template-columns: 205px minmax(0, 1fr);
    gap: 16px;
    margin-top: 16px;
    align-items: start;
  }
  @media (max-width: 660px) {
    .docs-layout { grid-template-columns: 1fr; }
    .docs-sidebar { position: static; max-height: 220px; }
  }
  .docs-sidebar {
    position: sticky;
    top: 64px;
    border: 1px solid var(--ts-color-border);
    border-radius: 12px;
    background: var(--ts-color-sidebar);
    padding: 8px;
    max-height: 680px;
    overflow-y: auto;
    overscroll-behavior: contain;
    display: flex;
    flex-direction: column;
    gap: 2px;
  }
  .docs-side-cat {
    font-size: 10.5px;
    text-transform: uppercase;
    letter-spacing: 0.05em;
    color: var(--ts-color-muted-foreground);
    padding: 8px 8px 4px;
    font-weight: 600;
  }
  .docs-side-btn {
    width: 100%;
    text-align: left;
    background: transparent;
    border: 0;
    border-radius: 7px;
    padding: 6px 8px;
    font: inherit;
    font-size: 12.5px;
    color: var(--ts-color-sidebar-foreground);
    cursor: pointer;
    display: flex;
    justify-content: space-between;
    align-items: center;
  }
  .docs-side-btn:hover, .docs-side-btn[data-active="true"] {
    background: var(--ts-color-sidebar-accent);
    color: var(--ts-color-sidebar-accent-foreground);
    font-weight: 500;
  }
  .preview-stage {
    padding: 24px 20px;
    border-radius: 12px;
    border: 1px solid var(--ts-color-border);
    background: var(--ts-color-background);
    display: flex;
    align-items: center;
    justify-content: center;
    min-height: 180px;
  }
  .code-block {
    margin: 0;
    padding: 14px 16px;
    border-radius: 12px;
    border: 1px solid var(--ts-color-border);
    background: var(--ts-color-muted);
    font-family: var(--ts-font-mono);
    font-size: 12px;
    line-height: 1.55;
    overflow-x: auto;
    overscroll-behavior-x: contain;
    white-space: pre;
    color: var(--ts-color-foreground);
  }
  .glass-stage {
    padding: 22px 16px;
    border-radius: 12px;
    background:
      radial-gradient(circle at 20% 25%, rgba(59, 130, 246, 0.55), transparent 52%),
      radial-gradient(circle at 80% 30%, rgba(16, 185, 129, 0.48), transparent 52%),
      radial-gradient(circle at 50% 88%, rgba(244, 63, 94, 0.42), transparent 55%),
      linear-gradient(135deg, #171717 0%, #262626 100%);
    display: flex;
    align-items: center;
    justify-content: center;
  }
  .cal-grid {
    display: grid;
    grid-template-columns: repeat(7, 1fr);
    gap: 2px;
    margin-top: 6px;
  }
  .cal-wd {
    text-align: center;
    font-size: 11px;
    color: var(--ts-color-muted-foreground);
    padding: 4px 0;
  }
  .swatch-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(170px, 1fr)); gap: 8px; }
  .swatch {
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 6px 8px;
    border-radius: 8px;
    border: 1px solid var(--ts-color-border);
    background: var(--ts-color-card);
  }
  .chip { width: 16px; height: 16px; border-radius: 4px; border: 1px solid var(--ts-color-border); flex-shrink: 0; }
  .dot { width: 9px; height: 9px; border-radius: 9999px; display: inline-block; flex-shrink: 0; }
  code { font-family: var(--ts-font-mono); font-size: 11.5px; }
  input[type="range"] { accent-color: var(--ts-color-primary); width: 100%; }
  /* Modal & Toast overlays */
  .overlay-backdrop {
    position: fixed;
    inset: 0;
    z-index: 60;
    background: var(--ts-color-scrim);
    backdrop-filter: blur(4px);
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 16px;
    overflow-y: auto;
    overscroll-behavior: contain;
  }
  .overlay-backdrop[hidden] { display: none; }
  #modal-slot > [data-ts="box"]:not([data-edge]) {
    max-height: 640px;
  }
  #modal-slot > [data-edge] {
    margin: auto;
  }
  #cmd-results {
    overscroll-behavior: contain;
  }
  .toast-dock {
    position: fixed;
    right: 18px;
    bottom: 18px;
    z-index: 70;
    display: flex;
    flex-direction: column;
    gap: 8px;
  }
  .site-footer {
    margin-top: 28px;
    padding-top: 16px;
    border-top: 1px solid var(--ts-color-border);
    display: flex;
    justify-content: space-between;
    align-items: center;
    flex-wrap: wrap;
    gap: 8px;
    font-size: 12px;
    color: var(--ts-color-muted-foreground);
  }
  [hidden] { display: none !important; }
</style>
</head>
<body>
<div class="site-shell" id="accent-scope">
<div id="density-scope">
<div id="radius-scope">
  <header class="site-header">
    <div class="row" style="gap:14px">
      <button type="button" class="brand" data-view-nav="home">
        <span class="brand-mark">T</span>
        <strong style="font-size:14px;letter-spacing:-0.02em">tessera</strong>
        <span class="brand-slash">/</span>
        <span style="font-size:14px;font-weight:600">kit</span>
      </button>
      <nav class="nav-links" aria-label="Primary">
        <button type="button" class="nav-link" data-view-nav="home" data-active="true">Home</button>
        <button type="button" class="nav-link" data-view-nav="docs">Components <span style="opacity:0.6">55</span></button>
        <button type="button" class="nav-link" data-view-nav="themes">Themes &amp; Tokens</button>
        <a class="nav-link" href="showcase.html">Showcase</a>
      </nav>
    </div>
    <div class="row" style="gap:6px">
      <button type="button" id="cmd-open-btn" data-ts="pressable" class="${cls(kitStyles.button({ variant: "outline", size: "xs" }))}">
        <span>Search…</span>
        <span data-ts="box" class="${cls(kitStyles.kbd)}">⌘K</span>
      </button>
      <button type="button" id="dark-btn" data-ts="pressable" class="${cls(kitStyles.button({ variant: "outline", size: "xs" }))}">Dark</button>
    </div>
  </header>

  <main class="site-container">
    <!-- =================================================================== -->
    <!-- VIEW 1: HOME (Hero + Live Interactive Bento + 55-Component Directory) -->
    <!-- =================================================================== -->
    <div id="view-home">
      <section class="hero">
        <div class="hero-blueprint">
          <div class="row" style="gap:6px">
            <span data-ts="box" class="${cls(kitStyles.badge({ variant: "secondary", size: "sm" }))}">@mapletechlabs/tessera-kit</span>
            <span data-ts="box" class="${cls(kitStyles.badge({ variant: "success", size: "sm" }))}">Web + SwiftUI</span>
            <span data-ts="box" class="${cls(kitStyles.badge({ variant: "outline", size: "sm" }))}">Strict DesignSystem</span>
          </div>
          <span>01 · 5 primitives · r = 10px · 0 raw px</span>
        </div>
        <h1 class="hero-title">A modern cross-platform UI component library.</h1>
        <p class="hero-lead">
          55 accessible, token-closed components built natively on <strong>Tessera</strong> and <strong>Effect UI</strong>.
          Define your screen once with strict styles and render cleanly to atomic CSS on Web and native SwiftUI on iOS &amp; macOS.
        </p>
        <div class="row">
          <button type="button" data-ts="pressable" data-view-nav="docs" class="${cls(kitStyles.button({ variant: "default", size: "default" }))}">Browse 55 components</button>
          <button type="button" data-ts="pressable" data-view-nav="themes" class="${cls(kitStyles.button({ variant: "outline", size: "default" }))}">Themes &amp; Tokens</button>
          <button type="button" data-ts="pressable" data-open-modal="dialog" class="${cls(kitStyles.button({ variant: "ghost", size: "default" }))}">Live Dialog</button>
        </div>
        <div class="hero-install">
          <span>import { Button, Card, Dialog, kit } from "@mapletechlabs/tessera-kit"</span>
          <button type="button" id="copy-import-btn" data-ts="pressable" class="${cls(kitStyles.button({ variant: "secondary", size: "xs" }))}">Copy</button>
        </div>
      </section>

      <!-- Live Accent & Density Bar -->
      <div class="row" style="justify-content:space-between;margin-bottom:16px">
        <div class="row" style="gap:6px">
          ${accentPresets
						.map(
							(p, i) =>
								`<button type="button" data-ts="pressable" data-accent="${p.theme ? p.theme.id : ""}" ${i === 0 ? 'data-selected=""' : ""} class="${cls(kitStyles.button({ variant: "outline", size: "xs" }))}"><span class="dot" style="background:${p.swatch}"></span>${p.label}</button>`,
						)
						.join("")}
        </div>
        <div class="row" style="gap:6px">
          <button type="button" id="compact-btn" data-ts="pressable" class="${cls(kitStyles.button({ variant: "secondary", size: "xs" }))}">Compact: Off</button>
          <button type="button" id="radius-btn" data-ts="pressable" class="${cls(kitStyles.button({ variant: "ghost", size: "xs" }))}">Radius: Default</button>
        </div>
      </div>

      <!-- Interactive Component Bento -->
      <div class="bento-grid">
        <!-- Card 1: Buttons, Badges, Toolbar & Kbd -->
        <section data-ts="box" class="${cls(kitStyles.card)}">
          <div data-ts="box" class="${cls(kitStyles.cardHeader)}">
            <div data-ts="box" class="${cls(kitStyles.cardHeaderText)}">
              <span data-ts="text" class="${cls(kitStyles.text({ role: "title" }))}">Buttons &amp; Badges</span>
              <span data-ts="text" class="${cls(kitStyles.text({ role: "xs", tone: "muted" }))}">7 variants · 10 responsive sizes · 8 badge ramps</span>
            </div>
            <span data-ts="box" class="${cls(kitStyles.kbdGroup)}"><span data-ts="box" class="${cls(kitStyles.kbd)}">⌘</span><span data-ts="box" class="${cls(kitStyles.kbd)}">K</span></span>
          </div>
          <div data-ts="box" class="${cls(kitStyles.cardPanel)}">
            <div class="row">${buttonVariants.map((v) => `<button type="button" data-ts="pressable" class="${cls(kitStyles.button({ variant: v, size: "sm" }))}">${v}</button>`).join("")}</div>
            <div data-ts="box" class="${cls(kitStyles.separator({ orientation: "horizontal" }))}"></div>
            <div class="row">${badgeVariants.map((v) => `<span data-ts="box" class="${cls(kitStyles.badge({ variant: v, size: "sm" }))}">${v}</span>`).join("")}</div>
            <div data-ts="box" class="${cls(kitStyles.separator({ orientation: "horizontal" }))}"></div>
            <div class="row" style="justify-content:space-between">
              <div data-ts="box" class="${cls(kitStyles.avatarGroup)}">
                <span data-ts="box" class="${cls(kitStyles.avatar({ size: "sm" }))}">AL</span>
                <span data-ts="box" class="${cls(kitStyles.avatar({ size: "sm" }))}">GH</span>
                <span data-ts="box" class="${cls(kitStyles.avatar({ size: "sm", shape: "square" }))}">TS</span>
                <span data-ts="box" class="${cls(kitStyles.avatarGroupCount)}" style="width:28px;height:28px">+5</span>
              </div>
              <button type="button" data-ts="pressable" data-spawn-toast="" class="${cls(kitStyles.button({ variant: "outline", size: "xs" }))}">Trigger Toast</button>
            </div>
          </div>
        </section>

        <!-- Card 2: Interactive Forms & Controls -->
        <section data-ts="box" class="${cls(kitStyles.card)}">
          <div data-ts="box" class="${cls(kitStyles.cardHeader)}">
            <div data-ts="box" class="${cls(kitStyles.cardHeaderText)}">
              <span data-ts="text" class="${cls(kitStyles.text({ role: "title" }))}">Forms &amp; Live State</span>
              <span data-ts="text" class="${cls(kitStyles.text({ role: "xs", tone: "muted" }))}">InputGroup · Switch · NumberField · Slider · Progress</span>
            </div>
          </div>
          <div data-ts="box" class="${cls(kitStyles.cardPanel)}">
            <div data-ts="box" class="${cls(kitStyles.inputGroup())}">
              <span data-ts="box" class="${cls(kitStyles.inputGroupAddon)}">https://</span>
              <input data-ts="input" class="${cls(kitStyles.input({ unstyled: true, size: "sm" }))}" value="app.tessera.dev" aria-label="Workspace domain">
            </div>
            <button type="button" data-ts="pressable" data-demo-switch="" aria-pressed="true" class="${cls(kitStyles.switchRow)}" style="width:100%">
              <span data-ts="box" class="${cls(kitStyles.stack({ gap: 0 }))}" style="text-align:left">
                <span data-ts="text" class="${cls(kitStyles.text({ role: "label" }))}">KitAppleLayer</span>
                <span data-ts="text" class="${cls(kitStyles.text({ role: "xs", tone: "muted" }))}">Swap portable switch for SwiftUI.Toggle</span>
              </span>
              <span data-ts="box" data-switch-track="" class="${trackOn}"><span data-ts="box" class="${cls(kitStyles.switchThumb())}"></span></span>
            </button>
            <div class="row" style="justify-content:space-between">
              <div class="row" style="gap:10px">
                <button type="button" data-ts="pressable" data-demo-check="" aria-pressed="true" class="${cls(kitStyles.checkboxRow)}">
                  <span data-ts="box" data-check-box="" class="${cbOnCls}">✓</span>
                  <span data-ts="text" class="${cls(kitStyles.text({ role: "xs" }))}">Strict</span>
                </button>
                <div class="row" style="gap:8px" data-radio-group="">
                  <button type="button" data-ts="pressable" data-radio-opt="pro" aria-pressed="true" class="${cls(kitStyles.checkboxRow)}">
                    <span data-ts="box" data-radio-circle="" class="${radioOnCls}"><span data-ts="box" class="${cls(kitStyles.radioDot)}"></span></span>
                    <span data-ts="text" class="${cls(kitStyles.text({ role: "xs" }))}">Pro</span>
                  </button>
                  <button type="button" data-ts="pressable" data-radio-opt="team" aria-pressed="false" class="${cls(kitStyles.checkboxRow)}">
                    <span data-ts="box" data-radio-circle="" class="${radioOffCls}"></span>
                    <span data-ts="text" class="${cls(kitStyles.text({ role: "xs" }))}">Team</span>
                  </button>
                </div>
              </div>
              <div data-ts="box" class="${cls(kitStyles.inputGroup())}" style="width:104px">
                <button type="button" id="num-dec" data-ts="pressable" class="${cls(kitStyles.button({ variant: "ghost", size: "icon-xs" }))}">−</button>
                <span id="num-val" style="flex:1;text-align:center;font-size:13px;font-variant-numeric:tabular-nums">4</span>
                <button type="button" id="num-inc" data-ts="pressable" class="${cls(kitStyles.button({ variant: "ghost", size: "icon-xs" }))}">+</button>
              </div>
            </div>
            <div data-ts="box" class="${cls(kitStyles.progressRoot)}">
              <div data-ts="box" class="${cls(kitStyles.progressHeader)}">
                <span data-ts="text" class="${cls(kitStyles.text({ role: "xs", weight: "medium" }))}">Readiness (<span id="pct-label">74%</span>)</span>
                <input id="pct-slider" type="range" min="0" max="100" value="74" style="width:110px" aria-label="Readiness">
              </div>
              <div data-ts="box" class="${cls(kitStyles.progressTrack)}">
                <div id="pct-fill" data-ts="box" ${dynAttrs(kitStyles.progressIndicator(74))}></div>
              </div>
            </div>
          </div>
        </section>

        <!-- Card 3: Interactive Calendar & Overlays -->
        <section data-ts="box" class="${cls(kitStyles.card)}">
          <div data-ts="box" class="${cls(kitStyles.cardHeader)}">
            <div data-ts="box" class="${cls(kitStyles.cardHeaderText)}">
              <span data-ts="text" class="${cls(kitStyles.text({ role: "title" }))}">Calendar &amp; Overlays</span>
              <span data-ts="text" class="${cls(kitStyles.text({ role: "xs", tone: "muted" }))}">Pure ISO date math · Dialog · Sheet · Drawer</span>
            </div>
            <span id="cal-picked-badge" data-ts="box" class="${cls(kitStyles.badge({ variant: "secondary", size: "sm" }))}">2026-12-21</span>
          </div>
          <div data-ts="box" class="${cls(kitStyles.cardPanel)}">
            <div data-ts="box" class="${cls(kitStyles.calendar)}" style="width:100%">
              <div class="row" style="justify-content:space-between">
                <button type="button" id="cal-prev" data-ts="pressable" class="${cls(kitStyles.button({ variant: "outline", size: "icon-xs" }))}">‹</button>
                <span id="cal-title" data-ts="text" class="${cls(kitStyles.text({ role: "sm", weight: "semibold" }))}">December 2026</span>
                <button type="button" id="cal-next" data-ts="pressable" class="${cls(kitStyles.button({ variant: "outline", size: "icon-xs" }))}">›</button>
              </div>
              <div id="cal-grid" class="cal-grid"></div>
            </div>
            <div class="row">
              <button type="button" data-ts="pressable" data-open-modal="dialog" class="${cls(kitStyles.button({ variant: "outline", size: "xs" }))}">Dialog</button>
              <button type="button" data-ts="pressable" data-open-modal="alert" class="${cls(kitStyles.button({ variant: "destructive-outline", size: "xs" }))}">AlertDialog</button>
              <button type="button" data-ts="pressable" data-open-modal="sheet" class="${cls(kitStyles.button({ variant: "secondary", size: "xs" }))}">Sheet</button>
              <button type="button" data-ts="pressable" data-open-modal="drawer" class="${cls(kitStyles.button({ variant: "ghost", size: "xs" }))}">Drawer</button>
            </div>
          </div>
        </section>

        <!-- Card 4: Frosted Glass Menu + Table + Tabs -->
        <section data-ts="box" class="${cls(kitStyles.card)}">
          <div data-ts="box" class="${cls(kitStyles.cardHeader)}">
            <div data-ts="box" class="${cls(kitStyles.cardHeaderText)}">
              <span data-ts="text" class="${cls(kitStyles.text({ role: "title" }))}">Frosted Material &amp; Data</span>
              <span data-ts="text" class="${cls(kitStyles.text({ role: "xs", tone: "muted" }))}">Glass backdrop on Web + .ultraThinMaterial on SwiftUI</span>
            </div>
          </div>
          <div data-ts="box" class="${cls(kitStyles.cardPanel)}">
            <div class="glass-stage">
              <div data-ts="box" class="${cls(kitStyles.menuPopup)}" style="width:236px">
                <span data-ts="text" class="${cls(kitStyles.menuGroupLabel)}">Workspace</span>
                <button type="button" data-ts="pressable" id="menu-cmd" class="${cls(kitStyles.menuItem())}"><span>Command palette</span><span data-ts="box" class="${cls(kitStyles.kbd)}">⌘K</span></button>
                <button type="button" data-ts="pressable" data-selected="" class="${cls(kitStyles.menuItem())}"><span>Compile Swift 6</span><span data-ts="box" class="${cls(kitStyles.kbd)}">⌘B</span></button>
                <div data-ts="box" class="${cls(kitStyles.separator({ orientation: "horizontal" }))}"></div>
                <button type="button" data-ts="pressable" data-open-modal="alert" class="${cls(kitStyles.menuItem({ variant: "destructive" }))}"><span>Archive</span><span data-ts="box" class="${cls(kitStyles.kbd)}">⌫</span></button>
              </div>
            </div>
            ${previewTemplates.table}
          </div>
        </section>
      </div>

      <!-- 55-Component Architectural Grid (just like Tessera UI) -->
      <div class="section-head">
        <div>
          <h2>Components</h2>
          <span data-ts="text" class="${cls(kitStyles.text({ role: "xs", tone: "muted" }))}">Click any of the 55 cross-platform components to inspect its live preview, Tessera code, and SwiftUI mapping.</span>
        </div>
        <div class="row" style="gap:6px">
          ${(["All", "Foundations", "Surfaces", "Forms", "Navigation", "Overlays"] as const)
						.map(
							(cat, idx) =>
								`<button type="button" data-ts="pressable" data-cat-filter="${cat}" ${idx === 0 ? 'data-selected=""' : ""} class="${cls(kitStyles.button({ variant: "outline", size: "xs" }))}">${cat}</button>`,
						)
						.join("")}
        </div>
      </div>
      <div id="directory-grid" class="directory-grid"></div>
    </div>

    <!-- =================================================================== -->
    <!-- VIEW 2: COMPONENT DOCS EXPLORER (55 components + Preview / Code / Parity) -->
    <!-- =================================================================== -->
    <div id="view-docs" hidden>
      <div class="docs-layout">
        <aside id="docs-sidebar" class="docs-sidebar" aria-label="Component list"></aside>
        <article id="docs-main" data-ts="box" class="${cls(kitStyles.card)}">
          <div data-ts="box" class="${cls(kitStyles.cardHeader)}">
            <div data-ts="box" class="${cls(kitStyles.cardHeaderText)}">
              <div id="doc-crumb" data-ts="box" class="${cls(kitStyles.breadcrumbList)}"></div>
              <span id="doc-title" data-ts="text" class="${cls(kitStyles.text({ role: "heading" }))}">Button</span>
              <span id="doc-desc" data-ts="text" class="${cls(kitStyles.text({ role: "sm", tone: "muted" }))}"></span>
            </div>
            <div id="doc-badges" class="row"></div>
          </div>
          <div data-ts="box" class="${cls(kitStyles.cardPanel)}">
            <div class="row" style="justify-content:space-between">
              <div data-ts="box" class="${cls(kitStyles.tabsList({ variant: "default" }))}" id="doc-mode-tabs">
                <button type="button" data-ts="pressable" data-doc-tab="preview" data-selected="" class="${tabActiveCls}">Preview</button>
                <button type="button" data-ts="pressable" data-doc-tab="code" class="${tabActiveCls}">Tessera TS</button>
                <button type="button" data-ts="pressable" data-doc-tab="platform" class="${tabActiveCls}">Web + SwiftUI</button>
              </div>
              <button type="button" id="doc-copy-btn" data-ts="pressable" class="${cls(kitStyles.button({ variant: "outline", size: "xs" }))}">Copy code</button>
            </div>
            <div id="doc-panel-preview" class="preview-stage"></div>
            <pre id="doc-panel-code" class="code-block" hidden></pre>
            <div id="doc-panel-platform" class="demo-stack" hidden></div>
            <div data-ts="box" class="${cls(kitStyles.separator({ orientation: "horizontal" }))}"></div>
            <div class="demo-stack" style="gap:6px">
              <span data-ts="text" class="${cls(kitStyles.text({ role: "overline", tone: "muted" }))}">Exported symbols</span>
              <div id="doc-exports" class="row"></div>
            </div>
          </div>
        </article>
      </div>
    </div>

    <!-- =================================================================== -->
    <!-- VIEW 3: THEMES & SEMANTIC TOKENS -->
    <!-- =================================================================== -->
    <div id="view-themes" hidden>
      <div class="section-head">
        <div>
          <h2>Scoped Themes &amp; Semantic Tokens</h2>
          <span data-ts="text" class="${cls(kitStyles.text({ role: "xs", tone: "muted" }))}">Every token compiles to CSS custom properties on Web and SwiftUI Environment values on iOS/macOS.</span>
        </div>
      </div>
      <div class="bento-grid">
        <div data-ts="box" data-ts-theme="${kitThemes.light.id}" class="${cls(kitStyles.frame)}">
          <div data-ts="box" class="${cls(kitStyles.frameHeader)}">
            <span data-ts="text" class="${cls(kitStyles.text({ role: "label", weight: "semibold" }))}">Pinned Light Subtree</span>
            <span data-ts="box" class="${cls(kitStyles.badge({ variant: "outline", size: "sm" }))}">kitThemes.light</span>
          </div>
          <div data-ts="box" class="${cls(kitStyles.framePanel)}">
            <span data-ts="text" class="${cls(kitStyles.text({ role: "sm", tone: "muted" }))}">Renders light neutral tokens even when the surrounding app is dark.</span>
            <div class="row">
              <button type="button" data-ts="pressable" class="${cls(kitStyles.button({ size: "sm" }))}">Deploy</button>
              <button type="button" data-ts="pressable" class="${cls(kitStyles.button({ variant: "outline", size: "sm" }))}">Inspect</button>
              <span data-ts="box" class="${cls(kitStyles.badge({ variant: "success", size: "sm" }))}">Healthy</span>
            </div>
          </div>
        </div>
        <div data-ts="box" data-ts-theme="${kitThemes.dark.id}" class="${cls(kitStyles.frame)}">
          <div data-ts="box" class="${cls(kitStyles.frameHeader)}">
            <span data-ts="text" class="${cls(kitStyles.text({ role: "label", weight: "semibold" }))}">Pinned Dark Subtree</span>
            <span data-ts="box" class="${cls(kitStyles.badge({ variant: "outline", size: "sm" }))}">kitThemes.dark</span>
          </div>
          <div data-ts="box" class="${cls(kitStyles.framePanel)}">
            <span data-ts="text" class="${cls(kitStyles.text({ role: "sm", tone: "muted" }))}">Renders dark neutral tokens even when the surrounding app is light.</span>
            <div class="row">
              <button type="button" data-ts="pressable" class="${cls(kitStyles.button({ size: "sm" }))}">Deploy</button>
              <button type="button" data-ts="pressable" class="${cls(kitStyles.button({ variant: "outline", size: "sm" }))}">Inspect</button>
              <span data-ts="box" class="${cls(kitStyles.badge({ variant: "info", size: "sm" }))}">Native</span>
            </div>
          </div>
        </div>
      </div>

      <section data-ts="box" class="${cls(kitStyles.card)}">
        <div data-ts="box" class="${cls(kitStyles.cardHeader)}">
          <div data-ts="box" class="${cls(kitStyles.cardHeaderText)}">
            <span data-ts="text" class="${cls(kitStyles.text({ role: "title" }))}">All ${colorTokens.length} Semantic Color Tokens</span>
            <span data-ts="text" class="${cls(kitStyles.text({ role: "xs", tone: "muted" }))}">Live-updating CSS variables from kitTokens</span>
          </div>
        </div>
        <div data-ts="box" class="${cls(kitStyles.cardPanel)}">
          <div class="swatch-grid">
            ${colorTokens.map((name) => `<div class="swatch"><span class="chip" style="background:var(--ts-color-${name})"></span><code>${name}</code></div>`).join("")}
          </div>
        </div>
      </section>
    </div>

    <footer class="site-footer">
      <span><strong>@mapletechlabs/tessera-kit</strong> · Built on Tessera &amp; Effect UI</span>
      <span>55 components · Web Atomic CSS + SwiftUI Wire v2</span>
    </footer>
  </main>

  <!-- Live Modal Backdrop (Dialog / AlertDialog / Sheet / Drawer / Command Palette) -->
  <div id="modal-backdrop" class="overlay-backdrop" hidden>
    <div id="modal-slot" style="width:100%;max-width:480px"></div>
  </div>

  <!-- Live Toast Dock -->
  <div id="toast-dock" class="toast-dock"></div>
</div>
</div>
</div>

<script>
const CATALOG = ${catalogJson};
const PREVIEWS = ${previewsJson};
const CLS = {
  trackOn: ${JSON.stringify(trackOn)},
  trackOff: ${JSON.stringify(trackOff)},
  cbOn: ${JSON.stringify(cbOnCls)},
  cbOff: ${JSON.stringify(cbOffCls)},
  radioOn: ${JSON.stringify(radioOnCls)},
  radioOff: ${JSON.stringify(radioOffCls)},
  radioDot: ${JSON.stringify(cls(kitStyles.radioDot))},
  calDefault: ${JSON.stringify(calDefaultCls)},
  calToday: ${JSON.stringify(calTodayCls)},
  calSelected: ${JSON.stringify(calSelectedCls)},
  calOutside: ${JSON.stringify(calOutsideCls)},
  dialogPopup: ${JSON.stringify(cls(kitStyles.dialogPopup))},
  dialogHeader: ${JSON.stringify(cls(kitStyles.dialogHeader))},
  dialogPanel: ${JSON.stringify(cls(kitStyles.dialogPanel))},
  dialogFooter: ${JSON.stringify(cls(kitStyles.dialogFooter()))},
  sheetPopup: ${JSON.stringify(cls(kitStyles.sheetPopup({ side: "right", variant: "inset" })))},
  drawerPopup: ${JSON.stringify(cls(kitStyles.drawerPopup()))},
  drawerBar: ${JSON.stringify(cls(kitStyles.drawerBar))},
  command: ${JSON.stringify(cls(kitStyles.command))},
  commandInputRow: ${JSON.stringify(cls(kitStyles.commandInputRow))},
  commandList: ${JSON.stringify(cls(kitStyles.commandList))},
  commandFooter: ${JSON.stringify(cls(kitStyles.commandFooter))},
  menuItem: ${JSON.stringify(cls(kitStyles.menuItem()))},
  menuGroupLabel: ${JSON.stringify(cls(kitStyles.menuGroupLabel))},
  inputUnstyled: ${JSON.stringify(cls(kitStyles.input({ unstyled: true })))},
  btnDefaultSm: ${JSON.stringify(cls(kitStyles.button({ variant: "default", size: "sm" })))},
  btnOutlineSm: ${JSON.stringify(cls(kitStyles.button({ variant: "outline", size: "sm" })))},
  btnDestructiveSm: ${JSON.stringify(cls(kitStyles.button({ variant: "destructive", size: "sm" })))},
  btnGhostXs: ${JSON.stringify(cls(kitStyles.button({ variant: "ghost", size: "icon-xs" })))},
  badgeSecondarySm: ${JSON.stringify(cls(kitStyles.badge({ variant: "secondary", size: "sm" })))},
  badgeSuccessSm: ${JSON.stringify(cls(kitStyles.badge({ variant: "success", size: "sm" })))},
  badgeInfoSm: ${JSON.stringify(cls(kitStyles.badge({ variant: "info", size: "sm" })))},
  badgeOutlineSm: ${JSON.stringify(cls(kitStyles.badge({ variant: "outline", size: "sm" })))},
  heading: ${JSON.stringify(cls(kitStyles.text({ role: "heading" })))},
  smMuted: ${JSON.stringify(cls(kitStyles.text({ role: "sm", tone: "muted" })))},
  xsMuted: ${JSON.stringify(cls(kitStyles.text({ role: "xs", tone: "muted" })))},
  labelBold: ${JSON.stringify(cls(kitStyles.text({ role: "label", weight: "semibold" })))},
  toastSuccess: ${JSON.stringify(cls(kitStyles.toast({ variant: "success" })))},
  kbd: ${JSON.stringify(cls(kitStyles.kbd))},
};

const escHtml = (s) => String(s).replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;");
const accentScope = document.getElementById("accent-scope");
const densityScope = document.getElementById("density-scope");
const radiusScope = document.getElementById("radius-scope");
const darkBtn = document.getElementById("dark-btn");
const compactBtn = document.getElementById("compact-btn");
const radiusBtn = document.getElementById("radius-btn");
const backdrop = document.getElementById("modal-backdrop");
const modalSlot = document.getElementById("modal-slot");
const toastDock = document.getElementById("toast-dock");

const siteTitle = document.title;
let currentView = "home";
let currentSlug = "button";
let currentDocTab = "preview";
let currentCat = "All";
let compact = false;
const radii = [
  { label: "Default", id: "" },
  { label: "Pill", id: ${JSON.stringify(kitThemes.pill.id)} },
  { label: "Sharp", id: ${JSON.stringify(kitThemes.sharp.id)} },
];
let radiusIdx = 0;

function showView(view, slug, options) {
  const viewChanged = currentView !== view;
  currentView = view;
  if (slug) currentSlug = slug;
  for (const v of ["home", "docs", "themes"]) {
    document.getElementById("view-" + v).hidden = v !== view;
  }
  document.querySelectorAll("[data-view-nav]").forEach((btn) => {
    if (btn.classList.contains("nav-link")) {
      btn.setAttribute("data-active", String(btn.getAttribute("data-view-nav") === view));
    }
  });
  if (view === "docs") renderDocs({ scrollSidebar: !options || options.scrollSidebar !== false });
  if (viewChanged || slug) {
    window.scrollTo({ top: 0, behavior: "instant" });
  }
  document.title = view === "docs" ? CATALOG.find((c) => c.slug === currentSlug).name + " — Tessera UI" : siteTitle;
  const hash = view === "docs" ? "#components/" + currentSlug : view === "themes" ? "#themes" : "";
  if (location.hash !== hash) history[options && options.restoring ? "replaceState" : "pushState"](null, "", location.href.split("#")[0] + hash);
}

function showLocation() {
  const [view, slug] = location.hash.slice(1).split("/");
  if (view === "components" && CATALOG.some((c) => c.slug === slug)) return showView("docs", slug, { restoring: true });
  if (view === "themes") return showView("themes", undefined, { restoring: true });
  history.replaceState(null, "", location.href.split("#")[0]);
  showView("home");
}
window.addEventListener("popstate", showLocation);

document.querySelectorAll("[data-view-nav]").forEach((btn) => {
  btn.addEventListener("click", () => showView(btn.getAttribute("data-view-nav")));
});

// Theme controls (sync initial scheme with host/viewer prefers-color-scheme)
if (window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches) {
  document.documentElement.classList.add("dark");
  darkBtn.textContent = "Light";
}
darkBtn.addEventListener("click", () => {
  const dark = document.documentElement.classList.toggle("dark");
  darkBtn.textContent = dark ? "Light" : "Dark";
});
compactBtn.addEventListener("click", () => {
  compact = !compact;
  compactBtn.textContent = compact ? "Compact: On" : "Compact: Off";
  if (compact) densityScope.setAttribute("data-ts-theme", ${JSON.stringify(kitThemes.compact.id)});
  else densityScope.removeAttribute("data-ts-theme");
});
radiusBtn.addEventListener("click", () => {
  radiusIdx = (radiusIdx + 1) % radii.length;
  const r = radii[radiusIdx];
  radiusBtn.textContent = "Radius: " + r.label;
  if (r.id) radiusScope.setAttribute("data-ts-theme", r.id);
  else radiusScope.removeAttribute("data-ts-theme");
});
document.querySelectorAll("[data-accent]").forEach((btn) => {
  btn.addEventListener("click", () => {
    document.querySelectorAll("[data-accent]").forEach((b) => b.removeAttribute("data-selected"));
    btn.setAttribute("data-selected", "");
    const id = btn.getAttribute("data-accent");
    if (id) accentScope.setAttribute("data-ts-theme", id);
    else accentScope.removeAttribute("data-ts-theme");
  });
});

// Directory grid
function renderDirectory() {
  const grid = document.getElementById("directory-grid");
  const items = currentCat === "All" ? CATALOG : CATALOG.filter((c) => c.category === currentCat);
  grid.innerHTML = items.map((c) =>
    '<button type="button" class="dir-card" data-open-doc="' + c.slug + '">' +
      '<div class="dir-card-top"><span class="dir-card-name">' + escHtml(c.name) + '</span><span class="dir-card-cat">' + c.category + '</span></div>' +
      '<span class="dir-card-desc">' + escHtml(c.description) + '</span>' +
    '</button>'
  ).join("");
  grid.querySelectorAll("[data-open-doc]").forEach((el) => {
    el.addEventListener("click", () => showView("docs", el.getAttribute("data-open-doc")));
  });
}
document.querySelectorAll("[data-cat-filter]").forEach((btn) => {
  btn.addEventListener("click", () => {
    document.querySelectorAll("[data-cat-filter]").forEach((b) => b.removeAttribute("data-selected"));
    btn.setAttribute("data-selected", "");
    currentCat = btn.getAttribute("data-cat-filter") || "All";
    renderDirectory();
  });
});

// Docs Explorer — build sidebar once so clicking items never resets sidebar scrollTop
let sidebarInitialized = false;
function initDocsSidebar() {
  if (sidebarInitialized) return;
  sidebarInitialized = true;
  const sb = document.getElementById("docs-sidebar");
  const cats = ["Foundations", "Surfaces", "Forms", "Navigation", "Overlays"];
  sb.innerHTML = cats.map((cat) => {
    const items = CATALOG.filter((c) => c.category === cat);
    return '<div class="docs-side-cat">' + cat + ' (' + items.length + ')</div>' +
      items.map((c) =>
        '<button type="button" class="docs-side-btn" data-side-slug="' + c.slug + '" data-active="' + String(c.slug === currentSlug) + '">' +
        '<span>' + escHtml(c.name) + '</span>' +
        (c.appleHost ? '<span style="font-size:10px;opacity:0.65"></span>' : '') +
        '</button>'
      ).join("");
  }).join("");
  sb.querySelectorAll("[data-side-slug]").forEach((b) => {
    b.addEventListener("click", () => {
      showView("docs", b.getAttribute("data-side-slug"), { scrollSidebar: false });
    });
  });
}

function updateDocsSidebarActive(scrollIntoSidebar) {
  initDocsSidebar();
  const sb = document.getElementById("docs-sidebar");
  let activeBtn = null;
  sb.querySelectorAll("[data-side-slug]").forEach((b) => {
    const isActive = b.getAttribute("data-side-slug") === currentSlug;
    b.setAttribute("data-active", String(isActive));
    if (isActive) activeBtn = b;
  });
  if (scrollIntoSidebar && activeBtn) {
    const top = activeBtn.offsetTop - sb.clientHeight / 2 + activeBtn.clientHeight / 2;
    sb.scrollTop = Math.max(0, top);
  }
}

function renderDocs(options) {
  updateDocsSidebarActive(Boolean(options && options.scrollSidebar));
  const doc = CATALOG.find((c) => c.slug === currentSlug) || CATALOG[0];
  document.getElementById("doc-crumb").innerHTML =
    '<span>Components</span><span>/</span><span>' + doc.category + '</span><span>/</span><strong>' + escHtml(doc.name) + '</strong>';
  document.getElementById("doc-title").textContent = doc.name;
  document.getElementById("doc-desc").textContent = doc.description;
  document.getElementById("doc-badges").innerHTML =
    '<span data-ts="box" class="' + CLS.badgeSecondarySm + '">' + escHtml(doc.primitives) + '</span>' +
    (doc.appleHost ? '<span data-ts="box" class="' + CLS.badgeInfoSm + '">SwiftUI Host Layer</span>' : '<span data-ts="box" class="' + CLS.badgeSuccessSm + '">Web + SwiftUI</span>');
  const previewEl = document.getElementById("doc-panel-preview");
  previewEl.innerHTML = PREVIEWS[doc.previewKey] || PREVIEWS.button;
  wireInteractiveControls(previewEl);
  document.getElementById("doc-panel-code").textContent =
    'import { ' + doc.exports.slice(0, 4).join(", ") + ' } from "@mapletechlabs/tessera-kit"\\n\\n' + doc.code;
  document.getElementById("doc-panel-platform").innerHTML =
    '<div class="swatch" style="justify-content:space-between"><strong>Shared Primitives</strong><code>' + escHtml(doc.primitives) + '</code></div>' +
    '<div class="swatch" style="justify-content:space-between"><strong>WebHost Target</strong><code>Atomic CSS + Semantic DOM</code></div>' +
    '<div class="swatch" style="justify-content:space-between"><strong>SwiftUI Target</strong><code>TesseraHost Wire v2 + Environment</code></div>' +
    (doc.appleHost ? '<div class="swatch" style="justify-content:space-between"><strong>Native Apple Override</strong><code>' + escHtml(doc.appleHost) + '</code></div>' : '');
  document.getElementById("doc-exports").innerHTML = doc.exports
    .map((e) => '<span data-ts="box" class="' + CLS.badgeOutlineSm + '"><code>' + escHtml(e) + '</code></span>')
    .join("");
  updateDocTabs();
}

function updateDocTabs() {
  document.querySelectorAll("[data-doc-tab]").forEach((btn) => {
    const active = btn.getAttribute("data-doc-tab") === currentDocTab;
    if (active) btn.setAttribute("data-selected", "");
    else btn.removeAttribute("data-selected");
  });
  document.getElementById("doc-panel-preview").hidden = currentDocTab !== "preview";
  document.getElementById("doc-panel-code").hidden = currentDocTab !== "code";
  document.getElementById("doc-panel-platform").hidden = currentDocTab !== "platform";
}
document.querySelectorAll("[data-doc-tab]").forEach((btn) => {
  btn.addEventListener("click", () => {
    currentDocTab = btn.getAttribute("data-doc-tab");
    updateDocTabs();
  });
});

// Interactive widgets wiring (works on Home + Docs previews)
function wireInteractiveControls(scope) {
  scope.querySelectorAll("[data-demo-switch]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const next = btn.getAttribute("aria-pressed") !== "true";
      btn.setAttribute("aria-pressed", String(next));
      const track = btn.querySelector("[data-switch-track]");
      if (track) track.className = next ? CLS.trackOn : CLS.trackOff;
    });
  });
  scope.querySelectorAll("[data-demo-check]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const next = btn.getAttribute("aria-pressed") !== "true";
      btn.setAttribute("aria-pressed", String(next));
      const box = btn.querySelector("[data-check-box]");
      if (box) { box.className = next ? CLS.cbOn : CLS.cbOff; box.textContent = next ? "✓" : ""; }
    });
  });
  scope.querySelectorAll("[data-demo-toggle]").forEach((btn) => {
    btn.addEventListener("click", () => {
      if (btn.hasAttribute("data-selected")) btn.removeAttribute("data-selected");
      else btn.setAttribute("data-selected", "");
    });
  });
  scope.querySelectorAll("[data-radio-group]").forEach((grp) => {
    grp.querySelectorAll("[data-radio-opt]").forEach((opt) => {
      opt.addEventListener("click", () => {
        grp.querySelectorAll("[data-radio-opt]").forEach((o) => {
          o.setAttribute("aria-pressed", "false");
          const c = o.querySelector("[data-radio-circle]");
          if (c) { c.className = CLS.radioOff; c.innerHTML = ""; }
        });
        opt.setAttribute("aria-pressed", "true");
        const c = opt.querySelector("[data-radio-circle]");
        if (c) { c.className = CLS.radioOn; c.innerHTML = '<span data-ts="box" class="' + CLS.radioDot + '"></span>'; }
      });
    });
  });
  scope.querySelectorAll("[data-tab-group]").forEach((grp) => {
    grp.querySelectorAll("[data-tab-btn]").forEach((tab) => {
      tab.addEventListener("click", () => {
        grp.querySelectorAll("[data-tab-btn]").forEach((t) => t.removeAttribute("data-selected"));
        tab.setAttribute("data-selected", "");
      });
    });
  });
  scope.querySelectorAll("[data-acc-trigger]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const panel = btn.nextElementSibling;
      const arrow = btn.querySelector("[data-acc-arrow]");
      if (panel) {
        panel.hidden = !panel.hidden;
        if (arrow) arrow.textContent = panel.hidden ? "▾" : "▴";
      }
    });
  });
  scope.querySelectorAll("[data-open-modal]").forEach((btn) => {
    btn.addEventListener("click", () => openModal(btn.getAttribute("data-open-modal")));
  });
  scope.querySelectorAll("[data-spawn-toast]").forEach((btn) => {
    btn.addEventListener("click", () => spawnToast("Synced across hosts", "WebHost atomic CSS + SwiftUI wire v2 ready."));
  });
}

// NumberField & Slider on Home
let numVal = 4;
const numEl = document.getElementById("num-val");
document.getElementById("num-dec").addEventListener("click", () => { numVal = Math.max(1, numVal - 1); numEl.textContent = String(numVal); });
document.getElementById("num-inc").addEventListener("click", () => { numVal = Math.min(20, numVal + 1); numEl.textContent = String(numVal); });
const pctSlider = document.getElementById("pct-slider");
const pctFill = document.getElementById("pct-fill");
const pctLabel = document.getElementById("pct-label");
pctSlider.addEventListener("input", () => {
  pctFill.style.setProperty("--ts-dyn-w", pctSlider.value + "%");
  pctLabel.textContent = pctSlider.value + "%";
});

// Interactive Calendar on Home
const MONTHS = ["January","February","March","April","May","June","July","August","September","October","November","December"];
let calY = 2026, calM = 12, calSel = "2026-12-21";
const pad2 = (n) => (n < 10 ? "0" + n : String(n));
function renderCalendar() {
  document.getElementById("cal-title").textContent = MONTHS[calM - 1] + " " + calY;
  const firstDow = new Date(Date.UTC(calY, calM - 1, 1)).getUTCDay();
  const total = new Date(Date.UTC(calY, calM, 0)).getUTCDate();
  const prevTotal = new Date(Date.UTC(calY, calM - 1, 0)).getUTCDate();
  let html = ["Su","Mo","Tu","We","Th","Fr","Sa"].map((w) => '<span class="cal-wd">' + w + '</span>').join("");
  for (let i = firstDow - 1; i >= 0; i--) html += '<button type="button" data-ts="pressable" class="' + CLS.calOutside + '" disabled>' + (prevTotal - i) + '</button>';
  for (let d = 1; d <= total; d++) {
    const iso = calY + "-" + pad2(calM) + "-" + pad2(d);
    const c = iso === calSel ? CLS.calSelected : iso === "2026-12-21" ? CLS.calToday : CLS.calDefault;
    html += '<button type="button" data-ts="pressable" data-cal-iso="' + iso + '" class="' + c + '">' + d + '</button>';
  }
  const grid = document.getElementById("cal-grid");
  grid.innerHTML = html;
  grid.querySelectorAll("[data-cal-iso]").forEach((btn) => {
    btn.addEventListener("click", () => {
      calSel = btn.getAttribute("data-cal-iso");
      document.getElementById("cal-picked-badge").textContent = calSel;
      renderCalendar();
    });
  });
}
document.getElementById("cal-prev").addEventListener("click", () => { calM--; if (calM < 1) { calM = 12; calY--; } renderCalendar(); });
document.getElementById("cal-next").addEventListener("click", () => { calM++; if (calM > 12) { calM = 1; calY++; } renderCalendar(); });

// Modals & Command Palette
function closeModal() {
  backdrop.hidden = true;
  modalSlot.innerHTML = "";
  document.documentElement.classList.remove("modal-open");
}
backdrop.addEventListener("click", (e) => { if (e.target === backdrop) closeModal(); });

function openModal(kind) {
  backdrop.hidden = false;
  document.documentElement.classList.add("modal-open");
  if (kind === "dialog") {
    modalSlot.innerHTML =
      '<div data-ts="box" class="' + CLS.dialogPopup + '">' +
        '<div data-ts="box" class="' + CLS.dialogHeader + '">' +
          '<div class="row" style="justify-content:space-between"><span class="' + CLS.heading + '">Edit workspace</span><button type="button" data-ts="pressable" data-close-modal="" class="' + CLS.btnGhostXs + '">×</button></div>' +
          '<span class="' + CLS.smMuted + '">Rendered via Tessera modal box — &lt;dialog&gt; on Web, .sheet on SwiftUI.</span>' +
        '</div>' +
        '<div data-ts="box" class="' + CLS.dialogPanel + '"><span class="' + CLS.smMuted + '">All styles in this dialog come strictly from kitStyles.dialogPopup.</span></div>' +
        '<div data-ts="box" class="' + CLS.dialogFooter + '">' +
          '<button type="button" data-ts="pressable" data-close-modal="" class="' + CLS.btnOutlineSm + '">Cancel</button>' +
          '<button type="button" data-ts="pressable" data-close-modal="" class="' + CLS.btnDefaultSm + '">Save changes</button>' +
        '</div>' +
      '</div>';
  } else if (kind === "alert") {
    modalSlot.innerHTML =
      '<div data-ts="box" class="' + CLS.dialogPopup + '">' +
        '<div data-ts="box" class="' + CLS.dialogHeader + '">' +
          '<span class="' + CLS.heading + '">Archive workspace?</span>' +
          '<span class="' + CLS.smMuted + '">This confirmation uses persistent modal dismissal so accidental backdrop taps are ignored.</span>' +
        '</div>' +
        '<div data-ts="box" class="' + CLS.dialogFooter + '">' +
          '<button type="button" data-ts="pressable" data-close-modal="" class="' + CLS.btnOutlineSm + '">Cancel</button>' +
          '<button type="button" data-ts="pressable" data-close-modal="" class="' + CLS.btnDestructiveSm + '">Archive</button>' +
        '</div>' +
      '</div>';
  } else if (kind === "sheet") {
    modalSlot.innerHTML =
      '<div data-ts="box" data-edge="" class="' + CLS.sheetPopup + '">' +
        '<div data-ts="box" class="' + CLS.dialogHeader + '">' +
          '<div class="row" style="justify-content:space-between"><span class="' + CLS.heading + '">Inspector Sheet</span><button type="button" data-ts="pressable" data-close-modal="" class="' + CLS.btnGhostXs + '">×</button></div>' +
          '<span class="' + CLS.smMuted + '">Inset sheet panel with KitAppleLayer native SwiftUI option.</span>' +
        '</div>' +
        '<div data-ts="box" class="' + CLS.dialogPanel + '"><span class="' + CLS.smMuted + '">Design System: tessera-kit · Targets: Web, iOS 17+, macOS 14+</span></div>' +
        '<div data-ts="box" class="' + CLS.dialogFooter + '"><button type="button" data-ts="pressable" data-close-modal="" class="' + CLS.btnDefaultSm + '">Done</button></div>' +
      '</div>';
  } else if (kind === "drawer") {
    modalSlot.innerHTML =
      '<div data-ts="box" data-edge="" class="' + CLS.drawerPopup + '">' +
        '<div data-ts="box" class="' + CLS.drawerBar + '"></div>' +
        '<div data-ts="box" class="' + CLS.dialogHeader + '">' +
          '<div class="row" style="justify-content:space-between"><span class="' + CLS.heading + '">Quick Actions Drawer</span><button type="button" data-ts="pressable" data-close-modal="" class="' + CLS.btnGhostXs + '">×</button></div>' +
          '<span class="' + CLS.smMuted + '">Touch-friendly bottom drawer with grab indicator bar.</span>' +
        '</div>' +
        '<div data-ts="box" class="' + CLS.dialogFooter + '"><button type="button" data-ts="pressable" data-close-modal="" class="' + CLS.btnOutlineSm + '">Close</button></div>' +
      '</div>';
  } else if (kind === "command") {
    modalSlot.innerHTML =
      '<div data-ts="box" class="' + CLS.command + '">' +
        '<div data-ts="box" class="' + CLS.commandInputRow + '">' +
          '<span class="' + CLS.smMuted + '">⌕</span>' +
          '<input id="cmd-input" data-ts="input" class="' + CLS.inputUnstyled + '" placeholder="Search 55 components or actions…" style="flex:1">' +
          '<span class="' + CLS.kbd + '">Esc</span>' +
        '</div>' +
        '<div id="cmd-results" data-ts="box" class="' + CLS.commandList + '"></div>' +
        '<div data-ts="box" class="' + CLS.commandFooter + '"><span>55 Tessera UI components</span><span>Click or press Esc</span></div>' +
      '</div>';
    const cmdInput = document.getElementById("cmd-input");
    const cmdResults = document.getElementById("cmd-results");
    const renderCmd = (q) => {
      const needle = q.trim().toLowerCase();
      const hits = CATALOG.filter((c) => !needle || c.name.toLowerCase().includes(needle) || c.category.toLowerCase().includes(needle)).slice(0, 10);
      cmdResults.innerHTML =
        '<span class="' + CLS.menuGroupLabel + '">Components</span>' +
        hits.map((c) =>
          '<button type="button" data-ts="pressable" data-cmd-slug="' + c.slug + '" class="' + CLS.menuItem + '"><span>' + escHtml(c.name) + '</span><span class="' + CLS.xsMuted + '">' + c.category + '</span></button>'
        ).join("");
      cmdResults.querySelectorAll("[data-cmd-slug]").forEach((b) => {
        b.addEventListener("click", () => { closeModal(); showView("docs", b.getAttribute("data-cmd-slug")); });
      });
    };
    renderCmd("");
    cmdInput.addEventListener("input", () => renderCmd(cmdInput.value));
    setTimeout(() => cmdInput.focus({ preventScroll: true }), 10);
  }
  modalSlot.querySelectorAll("[data-close-modal]").forEach((b) => b.addEventListener("click", closeModal));
}

function spawnToast(title, desc) {
  const el = document.createElement("div");
  el.setAttribute("data-ts", "box");
  el.className = CLS.toastSuccess;
  el.innerHTML =
    '<div style="display:flex;flex-direction:column;gap:2px"><span class="' + CLS.labelBold + '">' + escHtml(title) + '</span><span class="' + CLS.xsMuted + '">' + escHtml(desc) + '</span></div>' +
    '<button type="button" data-ts="pressable" class="' + CLS.btnGhostXs + '">×</button>';
  el.querySelector("button").addEventListener("click", () => el.remove());
  toastDock.appendChild(el);
  setTimeout(() => el.remove(), 3500);
}

document.getElementById("cmd-open-btn").addEventListener("click", () => openModal("command"));
document.getElementById("menu-cmd").addEventListener("click", () => openModal("command"));
document.addEventListener("keydown", (e) => {
  if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") { e.preventDefault(); openModal("command"); }
  else if (e.key === "Escape" && !backdrop.hidden) closeModal();
});
document.getElementById("copy-import-btn").addEventListener("click", (e) => {
  navigator.clipboard?.writeText('import { Button, Card, Dialog, kit } from "@mapletechlabs/tessera-kit"').catch(() => {});
  e.target.textContent = "Copied";
  setTimeout(() => { e.target.textContent = "Copy"; }, 1200);
});
document.getElementById("doc-copy-btn").addEventListener("click", (e) => {
  const text = document.getElementById("doc-panel-code").textContent || "";
  navigator.clipboard?.writeText(text).catch(() => {});
  e.target.textContent = "Copied";
  setTimeout(() => { e.target.textContent = "Copy code"; }, 1200);
});

wireInteractiveControls(document.body);
renderDirectory();
renderCalendar();
showLocation();
</script>
</body>
</html>
`

const showcase = execFileSync("bun", ["build", join(here, "showcase.ts"), "--target", "browser", "--minify"], {
	encoding: "utf8",
	maxBuffer: 16 * 1024 * 1024,
})

// The index links to the showcase, so neither is written until both are ready.
writeFileSync(join(out, "index.html"), page)
console.log(`Built ${join(out, "index.html")} (${Math.round(page.length / 1024)} KB)`)
writeFileSync(
	join(out, "showcase.html"),
	`<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Showcase — Tessera UI</title>
<style>${css}</style>
<style>
  body { margin: 0; font-family: var(--ts-font-sans); }
  body > [data-ts] { min-height: 100vh; }
</style>
</head>
<body>
<script type="module">${showcase.replaceAll("</script", "<\\/script")}</script>
</body>
</html>
`,
)
console.log(`Built ${join(out, "showcase.html")} (${Math.round(showcase.length / 1024)} KB of script)`)
