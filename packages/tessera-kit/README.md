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

## Many rows

When one row changes, the screen's `view` runs again and builds every row. With hundreds of rows, wrap each one in `h.lazy`. It gives back the row it built last time while the arguments stay the same:

```ts
view: (h, m) =>
	TableBody({
		children: m.services.map((service) => h.lazy(serviceRow, service, service.id === m.selected)),
	})
```

[`LazyRows.ts`](../../docs/examples/LazyRows.ts) is the whole screen. The same call works for the rows of `List` and for `h.box.children`, on the web and in SwiftUI. Three rules:

- **Declare the row function outside the view.** A function made during a render is new every time, so nothing is reused.
- **Keep a row's object while the row is unchanged.** Arguments are compared with `===`. Change one row with `rows.map((row) => (row.id === id ? { ...row, name } : row))`. Pass the row first, because the first argument tells rows apart.
- **Read nothing in the row function except its arguments.** Anything else, such as another part of the model, shows old data. Pass it as an argument instead.

If every row is a new object, for example after a refetch, every row is built again and `h.lazy` adds its own cost: updates of the kit table were 14 to 45% slower than without it. Keep the old object for each row that did not change, as `keepUnchanged` does in the example.

The components do not do this for you. They receive rows that are already built. A `reorderable` `List` gains less, about 2x, because it wraps every row in new move controls on each render.

## Build the showcase

```sh
bun run docs:kit
```
