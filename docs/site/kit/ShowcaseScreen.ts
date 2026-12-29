/**
 * Interactive Cross-Platform Tessera Kit Showcase Screen built with `kit.screen(...)`.
 *
 * Mounts identically on:
 * - `WebHost.layer({ designSystem: kit })` (runtime token-closed verification!)
 * - `NativeHost` -> SwiftUI `TesseraHost` (iOS 18+ & macOS 15+)
 */
import { UiSchema } from "effect/ui"
import { Schema } from "effect"
import {
	Accordion,
	AccordionItem,
	AccordionPanel,
	AccordionTrigger,
	Alert,
	AlertDialog,
	AlertDialogAction,
	AlertDialogCancel,
	Autocomplete,
	Avatar,
	AvatarGroup,
	AvatarGroupCount,
	Badge,
	Breadcrumb,
	BreadcrumbItem,
	BreadcrumbLink,
	BreadcrumbList,
	BreadcrumbPage,
	BreadcrumbSeparator,
	Button,
	Calendar,
	Card,
	CardDescription,
	CardFooter,
	CardHeader,
	CardPanel,
	CardTitle,
	Checkbox,
	CheckboxGroup,
	Collapsible,
	CollapsiblePanel,
	CollapsibleTrigger,
	Combobox,
	Command,
	CommandDialog,
	CommandFooter,
	CommandGroup,
	CommandGroupLabel,
	CommandInput,
	CommandItem,
	CommandList,
	ContextMenu,
	ContextMenuItem,
	DatePicker,
	Dialog,
	DialogClose,
	Drawer,
	Empty,
	EmptyContent,
	EmptyDescription,
	EmptyHeader,
	EmptyMedia,
	EmptyTitle,
	Field,
	Fieldset,
	Form,
	Frame,
	FrameDescription,
	FrameFooter,
	FrameHeader,
	FramePanel,
	FrameTitle,
	Group,
	GroupText,
	Input,
	InputGroup,
	InputGroupAddon,
	InputGroupInput,
	Kbd,
	KbdGroup,
	Menu,
	MenuGroupLabel,
	MenuItem,
	MenuSeparator,
	MenuTrigger,
	Meter,
	NumberField,
	OTPField,
	Pagination,
	PaginationContent,
	PaginationItem,
	PaginationLink,
	PaginationNext,
	PaginationPrevious,
	Popover,
	PopoverTrigger,
	PreviewCard,
	PreviewCardTrigger,
	Progress,
	RadioGroup,
	ScrollArea,
	Select,
	Separator,
	Sheet,
	Sidebar,
	SidebarContent,
	SidebarFooter,
	SidebarGroup,
	SidebarGroupContent,
	SidebarGroupLabel,
	SidebarHeader,
	SidebarInset,
	SidebarLayout,
	SidebarMenu,
	SidebarMenuButton,
	SidebarMenuItem,
	SidebarTrigger,
	Skeleton,
	Slider,
	Spinner,
	Switch,
	Table,
	TableBody,
	TableCaption,
	TableCell,
	TableHead,
	TableHeader,
	TableRow,
	Tabs,
	TabsList,
	TabsPanel,
	TabsTab,
	Textarea,
	Toast,
	ToastViewport,
	Toggle,
	ToggleGroup,
	ToggleGroupItem,
	Toolbar,
	ToolbarButton,
	ToolbarGroup,
	ToolbarSeparator,
	Tooltip,
	kit,
	kitLayouts,
	kitStyles,
	kitThemes,
} from "@mapletechlabs/tessera/kit"

const StringArray = Schema.Array(Schema.String)

export const ShowcaseMessage = UiSchema.TaggedEnum({
	SetSection: { section: Schema.Literals(["overview", "forms", "overlays", "data"]) },
	ToggleDark: {},
	ToggleSidebar: {},
	SetTab: { tab: Schema.String },
	SetName: { value: Schema.String },
	SetBio: { value: Schema.String },
	SetNotifications: { checked: Schema.Boolean },
	SetAgreed: { checked: Schema.Boolean },
	SetChannels: { value: StringArray },
	SetPlan: { value: Schema.String },
	SetVolume: { value: Schema.Finite },
	SetSeats: { value: Schema.Finite },
	SetOtp: { value: Schema.String },
	SetDate: { value: Schema.NullOr(Schema.String) },
	SetMonth: { month: Schema.String },
	ToggleDatePicker: { open: Schema.Boolean },
	ToggleAccordion: { open: Schema.Boolean },
	ToggleCollapsible: { open: Schema.Boolean },
	SetPage: { page: Schema.Int },
	SetBold: { pressed: Schema.Boolean },
	ToggleDialog: { open: Schema.Boolean },
	ToggleAlertDialog: { open: Schema.Boolean },
	ToggleSheet: { open: Schema.Boolean },
	ToggleDrawer: { open: Schema.Boolean },
	TogglePopover: { open: Schema.Boolean },
	TogglePreview: { open: Schema.Boolean },
	ToggleMenu: {},
	ToggleContextMenu: { open: Schema.Boolean },
	ToggleSelect: { open: Schema.Boolean },
	SetFramework: { value: Schema.String },
	SetComboQuery: { query: Schema.String },
	ToggleComboTag: { value: Schema.String },
	ToggleComboOpen: { open: Schema.Boolean },
	SetAutoValue: { value: Schema.String },
	ToggleCommand: { open: Schema.Boolean },
	SetCommandQuery: { value: Schema.String },
	DismissToast: {},
	SelectRow: { id: Schema.String },
	LogAction: { action: Schema.String },
})

export const KitShowcaseScreen = kit
	.screen({
		name: "KitShowcase",
		props: Schema.Struct({}),
		model: Schema.Struct({
			section: Schema.Literals(["overview", "forms", "overlays", "data"]),
			dark: Schema.Boolean,
			sidebarCollapsed: Schema.Boolean,
			tab: Schema.String,
			name: Schema.String,
			bio: Schema.String,
			notifications: Schema.Boolean,
			agreed: Schema.Boolean,
			channels: StringArray,
			plan: Schema.String,
			volume: Schema.Finite,
			seats: Schema.Finite,
			otp: Schema.String,
			date: Schema.NullOr(Schema.String),
			month: Schema.String,
			datePickerOpen: Schema.Boolean,
			accordionOpen: Schema.Boolean,
			collapsibleOpen: Schema.Boolean,
			page: Schema.Int,
			bold: Schema.Boolean,
			dialogOpen: Schema.Boolean,
			alertDialogOpen: Schema.Boolean,
			sheetOpen: Schema.Boolean,
			drawerOpen: Schema.Boolean,
			popoverOpen: Schema.Boolean,
			previewOpen: Schema.Boolean,
			menuOpen: Schema.Boolean,
			contextMenuOpen: Schema.Boolean,
			selectOpen: Schema.Boolean,
			framework: Schema.String,
			comboQuery: Schema.String,
			comboTags: StringArray,
			comboOpen: Schema.Boolean,
			autoValue: Schema.String,
			commandOpen: Schema.Boolean,
			commandQuery: Schema.String,
			toastOpen: Schema.Boolean,
			selectedRow: Schema.String,
			lastAction: Schema.String,
		}),
		message: ShowcaseMessage,
	})
	.make({
		init: () => ({
			section: "overview",
			dark: false,
			sidebarCollapsed: false,
			tab: "preview",
			name: "Ada Lovelace",
			bio: "Cross-platform UI engineer",
			notifications: true,
			agreed: true,
			channels: ["email"],
			plan: "pro",
			volume: 68,
			seats: 4,
			otp: "429",
			date: "2026-12-21",
			month: "2026-12",
			datePickerOpen: false,
			accordionOpen: true,
			collapsibleOpen: false,
			page: 1,
			bold: true,
			dialogOpen: false,
			alertDialogOpen: false,
			sheetOpen: false,
			drawerOpen: false,
			popoverOpen: false,
			previewOpen: false,
			menuOpen: false,
			contextMenuOpen: false,
			selectOpen: false,
			framework: "tessera",
			comboQuery: "",
			comboTags: ["web", "swiftui"],
			comboOpen: false,
			autoValue: "",
			commandOpen: false,
			commandQuery: "",
			toastOpen: true,
			selectedRow: "row-1",
			lastAction: "Ready",
		}),
		update: {
			SetSection: ($, { section }) => $.evolve({ section }),
			ToggleDark: ($) => $.evolve({ dark: (d) => !d }),
			ToggleSidebar: ($) => $.evolve({ sidebarCollapsed: (c) => !c }),
			SetTab: ($, { tab }) => $.evolve({ tab }),
			SetName: ($, { value }) => $.evolve({ name: value }),
			SetBio: ($, { value }) => $.evolve({ bio: value }),
			SetNotifications: ($, { checked }) => $.evolve({ notifications: checked }),
			SetAgreed: ($, { checked }) => $.evolve({ agreed: checked }),
			SetChannels: ($, { value }) => $.evolve({ channels: value }),
			SetPlan: ($, { value }) => $.evolve({ plan: value }),
			SetVolume: ($, { value }) => $.evolve({ volume: value }),
			SetSeats: ($, { value }) => $.evolve({ seats: value }),
			SetOtp: ($, { value }) => $.evolve({ otp: value }),
			SetDate: ($, { value }) => $.evolve({ date: value, datePickerOpen: false }),
			SetMonth: ($, { month }) => $.evolve({ month }),
			ToggleDatePicker: ($, { open }) => $.evolve({ datePickerOpen: open }),
			ToggleAccordion: ($, { open }) => $.evolve({ accordionOpen: open }),
			ToggleCollapsible: ($, { open }) => $.evolve({ collapsibleOpen: open }),
			SetPage: ($, { page }) => $.evolve({ page }),
			SetBold: ($, { pressed }) => $.evolve({ bold: pressed }),
			ToggleDialog: ($, { open }) => $.evolve({ dialogOpen: open }),
			ToggleAlertDialog: ($, { open }) => $.evolve({ alertDialogOpen: open }),
			ToggleSheet: ($, { open }) => $.evolve({ sheetOpen: open }),
			ToggleDrawer: ($, { open }) => $.evolve({ drawerOpen: open }),
			TogglePopover: ($, { open }) => $.evolve({ popoverOpen: open }),
			TogglePreview: ($, { open }) => $.evolve({ previewOpen: open }),
			ToggleMenu: ($) => $.evolve({ menuOpen: (o) => !o }),
			ToggleContextMenu: ($, { open }) => $.evolve({ contextMenuOpen: open }),
			ToggleSelect: ($, { open }) => $.evolve({ selectOpen: open }),
			SetFramework: ($, { value }) => $.evolve({ framework: value, selectOpen: false }),
			SetComboQuery: ($, { query }) => $.evolve({ comboQuery: query, comboOpen: true }),
			ToggleComboTag: ($, { value }) =>
				$.evolve({
					comboTags: (tags) => (tags.includes(value) ? tags.filter((t) => t !== value) : [...tags, value]),
				}),
			ToggleComboOpen: ($, { open }) => $.evolve({ comboOpen: open }),
			SetAutoValue: ($, { value }) => $.evolve({ autoValue: value }),
			ToggleCommand: ($, { open }) => $.evolve({ commandOpen: open }),
			SetCommandQuery: ($, { value }) => $.evolve({ commandQuery: value }),
			DismissToast: ($) => $.evolve({ toastOpen: false }),
			SelectRow: ($, { id }) => $.evolve({ selectedRow: id }),
			LogAction: ($, { action }) => $.evolve({ lastAction: action, menuOpen: false, contextMenuOpen: false, commandOpen: false }),
		},
		view: (h, m) =>
			SidebarLayout({
				theme: m.dark ? kitThemes.dark : kitThemes.light,
				children: [
					Sidebar({
						collapsed: m.sidebarCollapsed,
						children: [
							SidebarHeader({
								children: h.box
									.style(kitStyles.stack({ axis: "horizontal", justify: "between", align: "center", gap: 2 }))
									.children(
										!m.sidebarCollapsed &&
											h.text.style(kitStyles.text({ role: "title" })).children("Tessera Kit"),
										SidebarTrigger(
											{ collapsed: m.sidebarCollapsed },
											{ toggle: () => ShowcaseMessage.ToggleSidebar() },
										),
									),
							}),
							SidebarContent({
								children: SidebarGroup({
									children: [
										SidebarGroupLabel({ text: "Catalog" }),
										SidebarGroupContent({
											children: SidebarMenu({
												children: (["overview", "forms", "overlays", "data"] as const).map((sec) =>
													SidebarMenuItem({
														key: sec,
														children: SidebarMenuButton(
															{ label: sec, active: m.section === sec },
															{ press: () => ShowcaseMessage.SetSection({ section: sec }) },
														),
													}),
												),
											}),
										}),
									],
								}),
							}),
							SidebarFooter({
								children: Button(
									{ variant: "outline", size: "sm", label: m.dark ? "Light mode" : "Dark mode" },
									{ press: () => ShowcaseMessage.ToggleDark() },
								),
							}),
						],
					}),
					SidebarInset({
						children: ScrollArea({
							children: h.box
								.style(kitStyles.stack({ gap: 6 }), kitLayouts.contentWidth)
								.children(
									Breadcrumb({
										children: BreadcrumbList({
											children: [
												BreadcrumbItem({
													children: BreadcrumbLink(
														{ label: "Tessera Kit" },
														{ press: () => ShowcaseMessage.SetSection({ section: "overview" }) },
													),
												}),
												BreadcrumbSeparator(),
												BreadcrumbItem({ children: BreadcrumbPage({ label: m.section }) }),
											],
										}),
									}),

									m.section === "overview" &&
										h.box.style(kitStyles.stack({ gap: 4 })).children(
											Frame({
												children: [
													FrameHeader({
														children: [
															FrameTitle({ text: "Buttons, Badges & Toolbar" }),
															FrameDescription({ text: "Strict token-closed Tessera Kit running on Web + SwiftUI" }),
														],
														action: KbdGroup({ keys: ["⌘", "K"] }),
													}),
													FramePanel({
														children: [
															h.box
																.style(kitStyles.stack({ axis: "horizontal", gap: 2, wrap: true }))
																.children(
																	Button({ label: "Default" }, { press: () => ShowcaseMessage.LogAction({ action: "default" }) }),
																	Button({ variant: "outline", label: "Outline" }),
																	Button({ variant: "secondary", label: "Secondary" }),
																	Button({ variant: "ghost", label: "Ghost" }),
																	Button({ variant: "destructive", label: "Destructive" }),
																	Button({ variant: "destructive-outline", label: "Delete" }),
																	Button({ variant: "link", label: "Learn more", href: "https://github.com/MapleTechLabs/tessera" }),
																	Button({ label: "Loading", loading: true }),
																),
															h.box
																.style(kitStyles.stack({ axis: "horizontal", gap: 2, wrap: true }))
																.children(
																	Badge({ label: "Default" }),
																	Badge({ variant: "secondary", label: "Secondary" }),
																	Badge({ variant: "outline", label: "Outline" }),
																	Badge({ variant: "info", label: "Info" }),
																	Badge({ variant: "success", label: "Success" }),
																	Badge({ variant: "warning", label: "Warning" }),
																	Badge({ variant: "error", label: "Error" }),
																	Badge({ variant: "destructive", label: "Destructive" }),
																),
															Toolbar({
																children: [
																	ToolbarGroup({
																		children: [
																			ToggleGroup({
																				children: [
																					ToggleGroupItem(
																						{ label: "Bold", pressed: m.bold },
																						{ change: ({ pressed }) => ShowcaseMessage.SetBold({ pressed }) },
																					),
																					Toggle({ label: "Italic", pressed: false }),
																				],
																			}),
																		],
																	}),
																	ToolbarSeparator(),
																	ToolbarButton({ label: "Command ⌘K" }, { press: () => ShowcaseMessage.ToggleCommand({ open: true }) }),
																],
															}),
															Group({
																attached: true,
																children: [
																	GroupText({ text: "Status" }),
																	Button({ variant: "ghost", size: "sm", label: m.lastAction }),
																],
															}),
														],
													}),
													FrameFooter({
														children: [
															AvatarGroup({
																children: [
																	Avatar({ name: "Ada Lovelace" }),
																	Avatar({ name: "Grace Hopper" }),
																	AvatarGroupCount({ count: 3 }),
																],
															}),
															Spinner({ size: "sm" }),
														],
													}),
												],
											}),
											Alert({
												variant: "info",
												title: "Cross-platform Tessera primitives",
												description: "Zero raw CSS or platform forks — compiles to atomic CSS and SwiftUI.",
											}),
											Tabs({
												children: [
													TabsList({
														children: [
															TabsTab(
																{ label: "Preview", active: m.tab === "preview" },
																{ select: () => ShowcaseMessage.SetTab({ tab: "preview" }) },
															),
															TabsTab(
																{ label: "Meters", active: m.tab === "meters" },
																{ select: () => ShowcaseMessage.SetTab({ tab: "meters" }) },
															),
														],
													}),
													TabsPanel({
														active: m.tab === "preview",
														children: Card({
															children: [
																CardHeader({
																	children: [
																		CardTitle({ text: "Workspace Card" }),
																		CardDescription({ text: "Crisp borders and elevated surfaces" }),
																	],
																}),
																CardPanel({
																	children: [
																		Progress({ label: "Build progress", value: m.volume, showValue: true }),
																		Meter({ label: "Storage used", value: 78, high: 80, low: 30 }),
																		Skeleton({ shape: "line" }),
																	],
																}),
																CardFooter({
																	bordered: true,
																	children: [
																		Kbd({ keys: "Esc" }),
																		Button(
																			{ size: "sm", label: "Open Dialog" },
																			{ press: () => ShowcaseMessage.ToggleDialog({ open: true }) },
																		),
																	],
																}),
															],
														}),
													}),
													TabsPanel({
														active: m.tab === "meters",
														children: Empty({
															children: [
																EmptyHeader({
																	children: [
																		EmptyMedia({ symbol: "◇" }),
																		EmptyTitle({ text: "No alerts yet" }),
																		EmptyDescription({ text: "All services are operating normally." }),
																	],
																}),
																EmptyContent({
																	children: Button({ variant: "outline", size: "sm", label: "Refresh" }),
																}),
															],
														}),
													}),
												],
											}),
											Accordion({
												children: AccordionItem({
													children: [
														AccordionTrigger(
															{ title: "How does cross-platform styling work?", open: m.accordionOpen },
															{ toggle: ({ open }) => ShowcaseMessage.ToggleAccordion({ open }) },
														),
														AccordionPanel({
															open: m.accordionOpen,
															children: h.text("Tokens compile to Web CSS variables and SwiftUI Environment values."),
														}),
													],
												}),
											}),
											Collapsible({
												children: [
													CollapsibleTrigger(
														{ title: "Advanced details", open: m.collapsibleOpen },
														{ toggle: ({ open }) => ShowcaseMessage.ToggleCollapsible({ open }) },
													),
													CollapsiblePanel({
														open: m.collapsibleOpen,
														children: h.text("All 55 Tessera Kit components expand to 5 Tessera primitives."),
													}),
												],
											}),
										),

									m.section === "forms" &&
										Form({
											label: "Account settings",
											children: [
												Fieldset({
													legend: "Profile",
													description: "Update your cross-platform workspace details.",
													children: [
														Field({
															label: "Display name",
															required: true,
															children: Input(
																{ value: m.name, placeholder: "Your name" },
																{ change: ({ value }) => ShowcaseMessage.SetName({ value }) },
															),
														}),
														Field({
															label: "Workspace URL",
															children: InputGroup({
																children: [
																	InputGroupAddon({ text: "https://" }),
																	InputGroupInput(
																		{ value: "app.tessera.dev", label: "Domain" },
																		{ change: ({ value }) => ShowcaseMessage.LogAction({ action: value }) },
																	),
																],
															}),
														}),
														Field({
															label: "Bio",
															children: Textarea(
																{ value: m.bio, placeholder: "Tell us about yourself" },
																{ change: ({ value }) => ShowcaseMessage.SetBio({ value }) },
															),
														}),
														Switch(
															{
																label: "Push notifications",
																description: "Receive updates across Web and iOS",
																checked: m.notifications,
															},
															{ change: ({ checked }) => ShowcaseMessage.SetNotifications({ checked }) },
														),
														Checkbox(
															{ label: "Accept terms of service", checked: m.agreed },
															{ change: ({ checked }) => ShowcaseMessage.SetAgreed({ checked }) },
														),
														CheckboxGroup(
															{
																label: "Delivery channels",
																value: m.channels,
																options: [
																	{ value: "email", label: "Email" },
																	{ value: "push", label: "Push" },
																],
															},
															{ change: ({ value }) => ShowcaseMessage.SetChannels({ value }) },
														),
														RadioGroup(
															{
																label: "Plan",
																value: m.plan,
																options: [
																	{ value: "free", label: "Free" },
																	{ value: "pro", label: "Pro" },
																],
															},
															{ change: ({ value }) => ShowcaseMessage.SetPlan({ value }) },
														),
														Slider(
															{ label: "Volume", value: m.volume, showValue: true },
															{ change: ({ value }) => ShowcaseMessage.SetVolume({ value }) },
														),
														NumberField(
															{ label: "Seats", value: m.seats, min: 1, max: 20 },
															{ change: ({ value }) => ShowcaseMessage.SetSeats({ value }) },
														),
														OTPField(
															{ label: "Verification code", value: m.otp, length: 6, groupSize: 3 },
															{ change: ({ value }) => ShowcaseMessage.SetOtp({ value }) },
														),
														DatePicker(
															{
																label: "Launch date",
																value: m.date,
																month: m.month,
																open: m.datePickerOpen,
																clearable: true,
															},
															{
																openChange: ({ open }) => ShowcaseMessage.ToggleDatePicker({ open }),
																change: ({ value }) => ShowcaseMessage.SetDate({ value }),
																monthChange: ({ month }) => ShowcaseMessage.SetMonth({ month }),
															},
														),
														Calendar(
															{ month: m.month, value: m.date, today: "2026-12-21" },
															{
																select: ({ date }) => ShowcaseMessage.SetDate({ value: date }),
																monthChange: ({ month }) => ShowcaseMessage.SetMonth({ month }),
															},
														),
													],
												}),
											],
										}),

									m.section === "overlays" &&
										h.box.style(kitStyles.stack({ gap: 4 })).children(
											h.box
												.style(kitStyles.stack({ axis: "horizontal", gap: 2, wrap: true }))
												.children(
													Button({ variant: "outline", label: "Dialog" }, { press: () => ShowcaseMessage.ToggleDialog({ open: true }) }),
													Button({ variant: "outline", label: "Alert Dialog" }, { press: () => ShowcaseMessage.ToggleAlertDialog({ open: true }) }),
													Button({ variant: "outline", label: "Sheet" }, { press: () => ShowcaseMessage.ToggleSheet({ open: true }) }),
													Button({ variant: "outline", label: "Drawer" }, { press: () => ShowcaseMessage.ToggleDrawer({ open: true }) }),
													Button({ variant: "outline", label: "Command" }, { press: () => ShowcaseMessage.ToggleCommand({ open: true }) }),
												),
											Popover(
												{
													open: m.popoverOpen,
													title: "Dimensions",
													description: "Configure panel size.",
													trigger: PopoverTrigger(
														{ label: "Toggle Popover", expanded: m.popoverOpen },
														{ open: () => ShowcaseMessage.TogglePopover({ open: !m.popoverOpen }) },
													),
													children: h.text("Frosted floating popover panel."),
												},
												{ dismiss: () => ShowcaseMessage.TogglePopover({ open: false }) },
											),
											Tooltip({
												label: "Cross-platform tooltip hint",
												children: Button({ variant: "ghost", size: "sm", label: "Hover for tooltip" }),
											}),
											PreviewCard({
												open: m.previewOpen,
												trigger: PreviewCardTrigger(
													{ label: "@mapletechlabs/tessera/kit" },
													{ press: () => ShowcaseMessage.TogglePreview({ open: !m.previewOpen }) },
												),
												children: h.text("Beautifully designed cross-platform components."),
											}),
											Menu(
												{
													open: m.menuOpen,
													trigger: MenuTrigger({ label: "Actions Menu", expanded: m.menuOpen }, { toggle: () => ShowcaseMessage.ToggleMenu() }),
													children: [
														MenuGroupLabel({ text: "Workspace" }),
														MenuItem({ label: "Duplicate", shortcut: "⌘D" }, { select: () => ShowcaseMessage.LogAction({ action: "duplicate" }) }),
														MenuSeparator(),
														MenuItem({ label: "Delete", variant: "destructive" }, { select: () => ShowcaseMessage.LogAction({ action: "delete" }) }),
													],
												},
												{ dismiss: () => ShowcaseMessage.ToggleMenu() },
											),
											ContextMenu(
												{
													open: m.contextMenuOpen,
													trigger: Card({
														children: CardPanel({ children: h.text("Right-click or long-press here") }),
													}),
													children: ContextMenuItem({ label: "Inspect" }, { select: () => ShowcaseMessage.LogAction({ action: "inspect" }) }),
												},
												{ openChange: ({ open }) => ShowcaseMessage.ToggleContextMenu({ open }) },
											),
											Select(
												{
													label: "Framework",
													value: m.framework,
													open: m.selectOpen,
													options: [
														{ value: "tessera", label: "Tessera" },
														{ value: "swiftui", label: "SwiftUI" },
														{ value: "web", label: "Web DOM" },
													],
												},
												{
													openChange: ({ open }) => ShowcaseMessage.ToggleSelect({ open }),
													change: ({ value }) => ShowcaseMessage.SetFramework({ value }),
												},
											),
											Combobox(
												{
													label: "Targets",
													multiple: true,
													query: m.comboQuery,
													value: m.comboTags,
													open: m.comboOpen,
													options: [
														{ value: "web", label: "Web" },
														{ value: "swiftui", label: "SwiftUI" },
														{ value: "macos", label: "macOS" },
													],
												},
												{
													queryChange: ({ query }) => ShowcaseMessage.SetComboQuery({ query }),
													select: ({ value }) => ShowcaseMessage.ToggleComboTag({ value }),
													remove: ({ value }) => ShowcaseMessage.ToggleComboTag({ value }),
													openChange: ({ open }) => ShowcaseMessage.ToggleComboOpen({ open }),
												},
											),
											Autocomplete(
												{
													label: "Quick search",
													value: m.autoValue,
													open: m.autoValue.length > 0,
													suggestions: [
														{ value: "button", label: "Button" },
														{ value: "dialog", label: "Dialog" },
														{ value: "table", label: "Table" },
													],
												},
												{
													change: ({ value }) => ShowcaseMessage.SetAutoValue({ value }),
													select: ({ value }) => ShowcaseMessage.SetAutoValue({ value }),
												},
											),
										),

									m.section === "data" &&
										h.box.style(kitStyles.stack({ gap: 4 })).children(
											Table({
												variant: "frame",
												label: "Deployments",
												children: [
													TableHeader({
														children: TableRow({
															head: true,
															children: [
																TableHead({ text: "Target" }),
																TableHead({ text: "Status" }),
																TableHead({ text: "Latency", align: "end" }),
															],
														}),
													}),
													TableBody({
														children: [
															TableRow(
																{
																	key: "row-1",
																	selected: m.selectedRow === "row-1",
																	interactive: true,
																	children: [
																		TableCell(
																			{ text: "Web (Atomic CSS)", selected: m.selectedRow === "row-1" },
																			{ press: () => ShowcaseMessage.SelectRow({ id: "row-1" }) },
																		),
																		TableCell({ children: Badge({ variant: "success", size: "sm", label: "Healthy" }) }),
																		TableCell({ text: "4ms", numeric: true, align: "end" }),
																	],
																},
															),
															TableRow(
																{
																	key: "row-2",
																	selected: m.selectedRow === "row-2",
																	interactive: true,
																	children: [
																		TableCell(
																			{ text: "SwiftUI (iOS + macOS)", selected: m.selectedRow === "row-2" },
																			{ press: () => ShowcaseMessage.SelectRow({ id: "row-2" }) },
																		),
																		TableCell({ children: Badge({ variant: "info", size: "sm", label: "Native" }) }),
																		TableCell({ text: "8ms", numeric: true, align: "end" }),
																	],
																},
															),
														],
													}),
													TableCaption({ text: "Cross-platform render targets" }),
												],
											}),
											Pagination({
												children: PaginationContent({
													children: [
														PaginationItem({
															children: PaginationPrevious(
																{ disabled: m.page <= 1 },
																{ press: () => ShowcaseMessage.SetPage({ page: Math.max(1, m.page - 1) }) },
															),
														}),
														PaginationItem({
															children: PaginationLink(
																{ label: "1", active: m.page === 1 },
																{ press: () => ShowcaseMessage.SetPage({ page: 1 }) },
															),
														}),
														PaginationItem({
															children: PaginationLink(
																{ label: "2", active: m.page === 2 },
																{ press: () => ShowcaseMessage.SetPage({ page: 2 }) },
															),
														}),
														PaginationItem({
															children: PaginationNext(
																{ disabled: m.page >= 2 },
																{ press: () => ShowcaseMessage.SetPage({ page: Math.min(2, m.page + 1) }) },
															),
														}),
													],
												}),
											}),
										),

									Separator(),

									// Modals & Toast
									Dialog(
										{
											open: m.dialogOpen,
											title: "Edit workspace",
											description: "Changes sync across Web and SwiftUI.",
											children: h.text("Dialog body rendered cleanly via Tessera's modal primitive."),
											footer: [
												DialogClose({}, { close: () => ShowcaseMessage.ToggleDialog({ open: false }) }),
												Button({ size: "sm", label: "Save" }, { press: () => ShowcaseMessage.ToggleDialog({ open: false }) }),
											],
										},
										{ dismiss: () => ShowcaseMessage.ToggleDialog({ open: false }) },
									),
									AlertDialog(
										{
											open: m.alertDialogOpen,
											title: "Archive project?",
											description: "This action cannot be undone.",
											footer: [
												AlertDialogCancel({}, { press: () => ShowcaseMessage.ToggleAlertDialog({ open: false }) }),
												AlertDialogAction(
													{ destructive: true, label: "Archive" },
													{ press: () => ShowcaseMessage.ToggleAlertDialog({ open: false }) },
												),
											],
										},
										{ dismiss: () => ShowcaseMessage.ToggleAlertDialog({ open: false }) },
									),
									Sheet(
										{
											open: m.sheetOpen,
											side: "right",
											title: "Inspector",
											children: h.text("Side sheet content."),
										},
										{ dismiss: () => ShowcaseMessage.ToggleSheet({ open: false }) },
									),
									Drawer(
										{
											open: m.drawerOpen,
											position: "bottom",
											title: "Quick Actions",
											children: h.text("Bottom drawer with grab bar."),
										},
										{ dismiss: () => ShowcaseMessage.ToggleDrawer({ open: false }) },
									),
									CommandDialog(
										{
											open: m.commandOpen,
											children: Command({
												children: [
													CommandInput(
														{ value: m.commandQuery },
														{ change: ({ value }) => ShowcaseMessage.SetCommandQuery({ value }) },
													),
													CommandList({
														children: CommandGroup({
															children: [
																CommandGroupLabel({ text: "Navigation" }),
																CommandItem(
																	{ label: "Go to Forms", shortcut: "G F" },
																	{ select: () => ShowcaseMessage.SetSection({ section: "forms" }) },
																),
																CommandItem(
																	{ label: "Toggle Dark Mode", shortcut: "⌘D" },
																	{ select: () => ShowcaseMessage.ToggleDark() },
																),
															],
														}),
													}),
													CommandFooter({ children: h.text("Press Esc to close") }),
												],
											}),
										},
										{ dismiss: () => ShowcaseMessage.ToggleCommand({ open: false }) },
									),
									ToastViewport({
										children: Toast(
											{
												open: m.toastOpen,
												variant: "success",
												title: "Tessera Kit ready",
												description: "All 55 cross-platform components mounted.",
											},
											{ dismiss: () => ShowcaseMessage.DismissToast() },
										),
									}),
								),
						}),
					}),
				],
			}),
	})
