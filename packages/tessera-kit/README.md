# `@mapletechlabs/tessera-kit`

Cross-platform [Tessera UI](https://tessera.dev/ui) built natively on [Tessera](../../README.md). Write one typed Effect UI screen and run it identically on **Web** (atomic CSS via `WebHost`) and **iOS / macOS** (SwiftUI via `NativeHost` + `TesseraHost`).

## What's included

- **Strict token-closed `DesignSystem<"tessera-kit">`** (`kit`, `kitTokens`, `kitThemes`, `kitStyles`, `kitLayouts`):
  - High-contrast neutral primary (`neutral-800` light / `neutral-100` dark), translucent opaque borders (`black/8%` / `white/6%`), crisp layered inset+drop shadows, frosted glass materials, and semantic ramps (`destructive`, `info`, `success`, `warning`).
  - Responsive `compact` (mobile/touch) -> `regular` (desktop/iPad/macOS) control heights and typography.
  - Compiles cleanly to Web CSS (`generateCss`), Swift 6 (`generateSwift`), and JSON v4 (`generateJson`).
  - Layout-only style override slots (`kit.layout(...)`) enforced at both compile time and runtime (`WebHost.layer({ designSystem: kit })`).
- **55 cross-platform components** expanding strictly to Tessera's 5 core primitives (`box`, `text`, `pressable`, `image`, `input`):
  - **Foundations**: `Button`, `Badge`, `Kbd`, `KbdGroup`, `Label`, `Separator`, `Skeleton`, `Spinner`, `Toggle`, `ToggleGroup`, `Toolbar`
  - **Surfaces & Data**: `Card` (+ `CardFrame`), `Frame`, `Group` (`ButtonGroup`), `Alert`, `Empty`, `Avatar` (+ `AvatarGroup`), `Progress`, `Meter`, `ScrollArea`, `Table`
  - **Forms & Inputs**: `Input`, `Textarea`, `InputGroup`, `Field`, `Fieldset`, `Form`, `Checkbox`, `CheckboxGroup`, `RadioGroup`, `Switch`, `Slider`, `NumberField`, `OTPField`, `Calendar`, `DatePicker`
  - **Navigation**: `Tabs`, `Accordion`, `Collapsible`, `Breadcrumb`, `Pagination`, `Sidebar`
  - **Overlays & Pickers**: `Dialog`, `AlertDialog`, `Sheet`, `Drawer`, `Popover`, `Tooltip`, `PreviewCard` (`HoverCard`), `Menu` (`DropdownMenu`), `ContextMenu`, `Select`, `Combobox`, `Autocomplete`, `Command`, `Toast`
- **Adaptive native host mapping** (`@mapletechlabs/tessera-kit/host`):
  - `KitSwitch`, `KitDialog`, `KitSheet`, `KitMenu`, `KitSelect`, `KitDatePicker`, `KitSlider`
  - Swap `KitPortableLayer` (styled 5-primitive default) for `KitAppleLayer` + `KitAppleElements` to bind the exact same screens to native SwiftUI controls via `host.register(...)`.

## Quick start

```ts
import { Renderer, UiSchema } from "@effect/ui"
import { WebHost } from "@mapletechlabs/tessera/web/host"
import {
	Badge,
	Button,
	Card,
	CardDescription,
	CardFooter,
	CardHeader,
	CardPanel,
	CardTitle,
	Switch,
	kit,
	kitThemes,
} from "@mapletechlabs/tessera-kit"
import { Effect, Schema } from "effect"

const Msg = UiSchema.TaggedEnum({
	Toggle: { checked: Schema.Boolean },
	Save: {},
})

const Settings = kit
	.screen({
		name: "Settings",
		props: Schema.Struct({}),
		model: Schema.Struct({ dark: Schema.Boolean, saved: Schema.Boolean }),
		message: Msg,
	})
	.make({
		init: () => ({ dark: false, saved: false }),
		update: {
			Toggle: ($, { checked }) => $.evolve({ dark: checked, saved: false }),
			Save: ($) => $.evolve({ saved: true }),
		},
		view: (_, m) =>
			Card({
				theme: m.dark ? kitThemes.dark : kitThemes.light,
				children: [
					CardHeader({
						children: [
							CardTitle({ text: "Appearance" }),
							CardDescription({ text: "Shared across Web and SwiftUI." }),
						],
						action: Badge({ variant: m.saved ? "success" : "secondary", label: m.saved ? "Saved" : "Draft" }),
					}),
					CardPanel({
						children: Switch(
							{ label: "Dark mode", checked: m.dark },
							{ change: ({ checked }) => Msg.Toggle({ checked }) },
						),
					}),
					CardFooter({
						bordered: true,
						children: Button({ label: "Save changes" }, { press: () => Msg.Save() }),
					}),
				],
			}),
	})

// Mount on Web with strict token enforcement:
const web = Renderer.mount(Settings, {}, document.body).pipe(
	Effect.provide(WebHost.layer({ designSystem: kit })),
)
```

## Build the showcase

```sh
bun run docs:kit
```
