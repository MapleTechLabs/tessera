// @vitest-environment happy-dom
import { Renderer, UiSchema, View } from "@effect/ui"
import { primitives, screen } from "@mapletechlabs/tessera"
import { generateCss } from "@mapletechlabs/tessera/css"
import { generateJson, readJson } from "@mapletechlabs/tessera/json"
import { NativeHost, NativeTestHarness } from "@mapletechlabs/tessera/native/host"
import { createEngine, createTheme, defineTokens, StyleContractError, toHex } from "@mapletechlabs/tessera/style"
import { generateSwift } from "@mapletechlabs/tessera/swift"
import { WebHost } from "@mapletechlabs/tessera/web/host"
import { Effect, Schema } from "effect"
import { readFileSync, writeFileSync } from "node:fs"
import { resolve } from "node:path"
import { describe, expect, it } from "vitest"
import { KitShowcaseScreen } from "../../docs/site/kit/ShowcaseScreen.ts"
import {
	Accordion,
	AccordionItem,
	AccordionPanel,
	AccordionTrigger,
	Alert,
	AlertDialog,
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
	CommandInput,
	CommandItem,
	CommandList,
	ContextMenu,
	DatePicker,
	Dialog,
	Drawer,
	Empty,
	EmptyHeader,
	EmptyMedia,
	EmptyTitle,
	Field,
	Fieldset,
	Form,
	Frame,
	FramePanel,
	Group,
	GroupText,
	Input,
	InputGroup,
	InputGroupAddon,
	InputGroupInput,
	Kbd,
	KbdGroup,
	Label,
	Menu,
	MenuItem,
	Meter,
	NumberField,
	OTPField,
	Pagination,
	PaginationContent,
	PaginationItem,
	PaginationLink,
	Popover,
	PreviewCard,
	Progress,
	RadioGroup,
	ScrollArea,
	Select,
	Separator,
	Sheet,
	Sidebar,
	SidebarContent,
	SidebarInset,
	SidebarLayout,
	Skeleton,
	Slider,
	Spinner,
	Switch,
	Table,
	TableBody,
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
	Toolbar,
	Tooltip,
	kit,
	kitLayouts,
	kitStyles,
	kitThemes,
	kitTokens,
} from "@mapletechlabs/tessera/kit"

const pause = Effect.sleep("20 millis")
const allowedPrimitives = new Set(Object.keys(primitives).map((k) => `ts:${k}`))

function assertOnlyFivePrimitives(node: View.Node<unknown, unknown>): void {
	if (node._tag === "Text") return
	if (node._tag !== "Element") throw new Error(`Unexpected node tag: ${node._tag}`)
	expect(allowedPrimitives.has(node.tag), `Expected 5-primitive tag, got ${node.tag}`).toBe(true)
	for (const child of node.children) assertOnlyFivePrimitives(child)
}

describe("the kit", () => {
	it("resolves Tessera Kit tokens and compiles cleanly to CSS, Swift 6, and JSON v4", () => {
		const engine = createEngine(kitTokens)
		const primary = engine.resolvePair("primary")
		const primaryFg = engine.resolvePair("primary-foreground")
		// Light primary is dark neutral, dark primary is light neutral
		expect(primary.light.r).toBeLessThan(0.25)
		expect(primary.dark.r).toBeGreaterThan(0.9)
		expect(primaryFg.light.r).toBeGreaterThan(0.9)
		expect(primaryFg.dark.r).toBeLessThan(0.25)

		const border = engine.resolvePair("border")
		expect(border.light.a).toBeCloseTo(0.08, 2)
		expect(border.dark.a).toBeCloseTo(0.06, 2)

		const info = engine.resolvePair("info")
		expect(toHex(info.light)).toBe(toHex(info.dark))

		const css = Effect.runSync(
			generateCss({
				tokens: kitTokens,
				themes: [kitThemes.light, kitThemes.dark, kitThemes.compact, kitThemes.blue],
				styles: [kitStyles],
				layers: true,
			}),
		)
		expect(css).toContain("@layer ts.reset, ts.tokens, ts.base")
		expect(css).toContain("--ts-color-primary:")
		expect(css).toContain("--ts-color-destructive-foreground:")
		expect(css).toContain("--ts-color-sidebar-border:")
		expect(css).toContain(`data-ts-theme="${kitThemes.compact.id}"`)
		expect(css).toContain("@media (width >= 768px)")

		const swift = Effect.runSync(
			generateSwift({
				tokens: kitTokens,
				themes: [kitThemes.compact, kitThemes.blue],
				namespace: "TesseraKitTheme",
			}),
		)
		expect(swift).toContain("public enum TesseraKitTheme")
		expect(swift).toContain("public static func material")
		expect(swift).toContain("kit_compact")

		const jsonText = Effect.runSync(
			generateJson({
				tokens: kitTokens,
				themes: [kitThemes.compact],
				styles: { primaryBtn: kitStyles.button({ variant: "default" }) },
			}),
		)
		const artifact = Effect.runSync(readJson(jsonText))
		expect(artifact.kind).toBe("tessera.style")
		expect(artifact.version).toBe(4)
		expect(artifact.styles.primaryBtn?.$style).toBe(true)
	})

	it("enforces strict DesignSystem<'tessera-kit'> layout-only overrides and rejects foreign themes/paint styles", () => {
		expect(() => Button({ label: "Save", style: kitLayouts.fullWidth })).not.toThrow()
		expect(() => Button({ label: "Save", theme: kitThemes.dark })).not.toThrow()
		expect(() => Button({ label: "Save", style: kitStyles.card as any })).toThrow(StyleContractError)
		expect(() => Button({ label: "Save", theme: createTheme(defineTokens({ space: { 1: 4 } }), { name: "foreign" }) as any })).toThrow(StyleContractError)
	})

	it("expands all 55 components strictly to Tessera's 5 core primitives", () => {
		const samples = [
			Button({ label: "Save" }),
			Badge({ label: "New" }),
			Kbd({ keys: "K" }),
			KbdGroup({ keys: ["⌘", "K"] }),
			Label({ text: "Email", required: true }),
			Separator({ label: "OR" }),
			Skeleton({ shape: "line" }),
			Spinner(),
			Toggle({ label: "Bold", pressed: true }),
			ToggleGroup({ children: Toggle({ label: "A" }) }),
			Toolbar({ children: Button({ label: "Run", size: "sm" }) }),
			Card({
				children: [
					CardHeader({ children: [CardTitle({ text: "T" }), CardDescription({ text: "D" })] }),
					CardPanel({ children: Badge({ label: "Body" }) }),
					CardFooter({ children: Button({ label: "OK" }) }),
				],
			}),
			Frame({ children: FramePanel({ children: Badge({ label: "Panel" }) }) }),
			Group({ attached: true, children: [GroupText({ text: "@" }), Button({ label: "Go" })] }),
			Alert({ variant: "success", title: "Done", description: "Saved." }),
			Empty({ children: EmptyHeader({ children: [EmptyMedia({ symbol: "◇" }), EmptyTitle({ text: "Empty" })] }) }),
			Avatar({ name: "Ada Lovelace" }),
			AvatarGroup({ children: [Avatar({ name: "Ada" }), AvatarGroupCount({ count: 2 })] }),
			Progress({ label: "Upload", value: 50, showValue: true }),
			Meter({ label: "CPU", value: 82, low: 30, high: 80 }),
			ScrollArea({ children: Badge({ label: "Item" }) }),
			Table({
				children: [
					TableHeader({ children: TableRow({ head: true, children: TableHead({ text: "Name" }) }) }),
					TableBody({ children: TableRow({ children: TableCell({ text: "Tessera" }) }) }),
				],
			}),
			Input({ value: "hello", placeholder: "Name" }),
			Textarea({ value: "notes" }),
			InputGroup({ children: [InputGroupAddon({ text: "$" }), InputGroupInput({ value: "10" })] }),
			Field({ label: "Email", error: "Invalid", children: Input({ value: "x", invalid: true }) }),
			Fieldset({ legend: "Group", children: Input({ value: "" }) }),
			Form({ children: Button({ label: "Submit" }) }),
			Checkbox({ label: "Agree", checked: true }),
			CheckboxGroup({ value: ["a"], options: [{ value: "a", label: "A" }] }),
			RadioGroup({ value: "a", options: [{ value: "a", label: "A" }] }),
			Switch({ label: "Dark", checked: true }),
			Slider({ label: "Vol", value: 50 }),
			NumberField({ label: "Qty", value: 2, min: 0, max: 10 }),
			OTPField({ value: "123", length: 6, groupSize: 3 }),
			Calendar({ month: "2026-12", value: "2026-12-21", today: "2026-12-21" }),
			DatePicker({ value: "2026-12-21", open: true }),
			Tabs({
				children: [
					TabsList({ children: TabsTab({ label: "One", active: true }) }),
					TabsPanel({ active: true, children: Badge({ label: "Content" }) }),
				],
			}),
			Accordion({
				children: AccordionItem({
					children: [AccordionTrigger({ title: "Q", open: true }), AccordionPanel({ open: true, children: Badge({ label: "A" }) })],
				}),
			}),
			Collapsible({
				children: [CollapsibleTrigger({ title: "More", open: true }), CollapsiblePanel({ open: true, children: Badge({ label: "X" }) })],
			}),
			Breadcrumb({
				children: BreadcrumbList({
					children: [
						BreadcrumbItem({ children: BreadcrumbLink({ label: "Home" }) }),
						BreadcrumbSeparator(),
						BreadcrumbItem({ children: BreadcrumbPage({ label: "Docs" }) }),
					],
				}),
			}),
			Pagination({ children: PaginationContent({ children: PaginationItem({ children: PaginationLink({ label: "1", active: true }) }) }) }),
			SidebarLayout({ children: [Sidebar({ children: SidebarContent({ children: Badge({ label: "Nav" }) }) }), SidebarInset({ children: Badge({ label: "Main" }) })] }),
			Dialog({ open: true, title: "Title", children: Badge({ label: "Body" }) }),
			AlertDialog({ open: true, title: "Confirm", description: "Sure?" }),
			Sheet({ open: true, title: "Sheet", side: "right" }),
			Drawer({ open: true, title: "Drawer" }),
			Popover({ open: true, title: "Pop", children: Badge({ label: "Hi" }) }),
			Tooltip({ label: "Hint", open: true, children: Button({ label: "Hover" }) }),
			PreviewCard({ open: true, trigger: Button({ label: "@tessera" }), children: Badge({ label: "Card" }) }),
			Menu({ open: true, children: MenuItem({ label: "Copy", shortcut: "⌘C" }) }),
			ContextMenu({ open: true, trigger: Badge({ label: "Area" }), children: MenuItem({ label: "Inspect" }) }),
			Select({ open: true, value: "a", options: [{ value: "a", label: "Alpha" }] }),
			Combobox({ open: true, multiple: true, query: "", value: ["a"], options: [{ value: "a", label: "Alpha" }] }),
			Autocomplete({ open: true, value: "a", suggestions: [{ value: "a", label: "Alpha" }] }),
			CommandDialog({
				open: true,
				children: Command({
					children: [
						CommandInput({ value: "" }),
						CommandList({ children: CommandItem({ label: "Open" }) }),
					],
				}),
			}),
			ToastViewport({ children: Toast({ open: true, variant: "success", title: "Saved" }) }),
		]

		for (const sample of samples) {
			assertOnlyFivePrimitives(View.toNode(sample))
		}
	})

	it("mounts and interacts with the full KitShowcaseScreen under strict WebHost({ designSystem: kit }) with zero violations", async () => {
		const root = document.createElement("main")
		document.body.append(root)
		const violations: StyleContractError[] = []

		const clickButton = (textOrLabel: string) => {
			const btn = [...root.querySelectorAll("button")].find(
				(b) => b.textContent?.trim() === textOrLabel || b.getAttribute("aria-label") === textOrLabel,
			)
			expect(btn, `button "${textOrLabel}"`).toBeDefined()
			btn!.click()
		}

		try {
			await Effect.gen(function* () {
				yield* Renderer.mount(KitShowcaseScreen, {}, root)
				yield* pause

				expect(root.textContent).toContain("Buttons, Badges & Toolbar")
				expect(root.textContent).toContain("Tessera Kit ready")

				// Open and close Dialog
				clickButton("Open Dialog")
				yield* pause
				const dialogs = [...root.querySelectorAll("dialog")]
				expect(dialogs.some((d) => d.open && d.textContent?.includes("Edit workspace"))).toBe(true)
				clickButton("Save")
				yield* pause

				// Navigate to Forms section and interact with Switch, NumberField, DatePicker
				clickButton("forms")
				yield* pause
				expect(root.textContent).toContain("Profile")
				clickButton("Push notifications")
				yield* pause
				clickButton("Increment")
				yield* pause
				const numberInput = [...root.querySelectorAll("input")].find((i) => i.type === "number")
				expect(numberInput?.value).toBe("5")

				// Navigate to Overlays section and test Select & Menu
				clickButton("overlays")
				yield* pause
				clickButton("Actions Menu")
				yield* pause
				expect(root.textContent).toContain("Duplicate")
				clickButton("Duplicate")
				yield* pause

				// Navigate to Data section and test Table + Pagination
				clickButton("data")
				yield* pause
				expect(root.textContent).toContain("SwiftUI (iOS + macOS)")
				clickButton("2")
				yield* pause

				// Toggle Dark mode
				clickButton("Dark mode")
				yield* pause
				expect(root.querySelector<HTMLElement>("[data-ts-theme]")?.dataset.tsScheme).toBe("dark")
			}).pipe(
				Effect.provide(WebHost.layer({ designSystem: kit, onStyleViolation: (e) => violations.push(e) })),
				Effect.scoped,
				Effect.runPromise,
			)
			expect(violations).toEqual([])
		} finally {
			root.remove()
		}
	})

	it("matches the SwiftUI cross-platform wire fixture (Tests/TesseraTests/Fixtures/kit.json)", async () => {
		const Msg = UiSchema.TaggedEnum({
			ToggleDark: { checked: Schema.Boolean },
		})

		const KitCardScreen = kit
			.screen({
				name: "KitCardFixture",
				props: Schema.Struct({}),
				model: Schema.Struct({ dark: Schema.Boolean }),
				message: Msg,
			})
			.make({
				init: () => ({ dark: false }),
				update: {
					ToggleDark: ($, { checked }) => $.evolve({ dark: checked }),
				},
				view: (_, m) =>
					Card({
						theme: m.dark ? kitThemes.dark : kitThemes.light,
						children: [
							CardHeader({
								children: [
									CardTitle({ text: "Tessera UI" }),
									CardDescription({ text: "Cross-platform Tessera screen" }),
								],
								action: Badge({ variant: m.dark ? "info" : "secondary", label: m.dark ? "Dark" : "Light" }),
							}),
							CardPanel({
								children: [
									Switch(
										{ label: "Dark mode", checked: m.dark },
										{ change: ({ checked }) => Msg.ToggleDark({ checked }) },
									),
									Progress({ label: "Readiness", value: m.dark ? 100 : 60, showValue: true }),
									Input({ kind: "password", label: "Token", value: "" }),
									Menu({ label: "More", children: MenuItem({ label: "Duplicate" }) }),
								],
							}),
							CardFooter({
								bordered: true,
								children: Button({ label: m.dark ? "Deployed" : "Deploy", size: "sm", disabled: m.dark }),
							}),
						],
					}),
			})

		const fixturePath = resolve(import.meta.dirname, "../../Tests/TesseraTests/Fixtures/kit.json")
		await Effect.gen(function* () {
			const native = yield* NativeHost
			const harness = yield* NativeTestHarness
			yield* Renderer.mount(KitCardScreen, {}, native.container)
			yield* pause

			const initialBatches = yield* harness.peekBatches
			const swProp = initialBatches[0]!.ops.find((op) => op[0] === "props" && op[2].label === "Dark mode")!
			const press = ["fire", swProp[1], "press", {}, initialBatches[0]!.seq]
			yield* native.receive(JSON.stringify(press))
			yield* pause

			const batches = yield* harness.peekBatches
			const fixture = { initial: batches[0], press, updated: batches[1] }
			if (process.env.UPDATE_FIXTURES) writeFileSync(fixturePath, JSON.stringify(fixture, null, 2) + "\n")
			expect(fixture).toEqual(JSON.parse(readFileSync(fixturePath, "utf8")))
		}).pipe(Effect.provide(NativeHost.testLayer()), Effect.scoped, Effect.runPromise)
	})
})
