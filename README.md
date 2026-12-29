# Tessera

**Write a screen once with Effect UI. Get a real web page and a real iPhone app.**

[Effect UI](https://github.com/Effect-TS/ui) is a TypeScript library for building interfaces with [Effect](https://effect.website). Tessera gives it controls, styling and a way to draw the same screen in a browser and in SwiftUI.

![The same settings screen in a browser and on an iPhone, where the switch and the list of plans are Apple's own](docs/images/web-and-iphone.png)

Both pictures come from this one `view`:

```ts
view: (_, model) =>
	Card({
		children: [
			CardHeader({
				children: [CardTitle({ text: "Workspace" }), CardDescription({ text: "Changes apply to everyone." })],
				action: Badge({ label: model.saved ? "Saved" : "Draft", variant: model.saved ? "success" : "secondary" }),
			}),
			CardPanel({
				children: [
					Switch({ label: "Email alerts", checked: model.alerts }, { change: ({ checked }) => Message.SetAlerts({ checked }) }),
					RadioGroup({ label: "Plan", value: model.plan, options: plans }, { change: ({ value }) => Message.SetPlan({ value }) }),
					Button({ label: "Save changes" }, { press: () => Message.Save() }),
				],
			}),
		],
	})
```

There is no `if (iPhone)` in it. The browser gets HTML and CSS. The iPhone gets SwiftUI, with Apple's own switch and list.

## Why Tessera

**You build each feature once.** State, logic, layout and styling are shared, so a fix or a new screen reaches the web, iPhone and Mac together.

**It feels at home on an iPhone.** Tessera draws SwiftUI views, not a web page inside an app. Switches, pickers, tab bars, swipe to go back, menus and haptics are the system's.

**It is still a proper website.** Buttons are buttons, links are links and headings are headings. Pages can be [rendered on a server](docs/web-app.md) first.

**It looks the same where it should.** The SwiftUI side follows the web's flex and grid rules. Tests compare 250 random layouts with the same ones measured in a browser.

**You don't start from zero.** The [kit](docs/kit.md) has more than 50 controls, from forms and tables to dialogs and command menus, with light and dark themes.

**Your editor catches the mistakes.** A misspelled prop, a message you forgot to handle, or a color that is not in your design system is a type error, not a bug someone finds later.

**You can test the app without a phone.** Run the real iPhone bundle in a normal test, press its buttons and read what it shows. No simulator needed.

**You are never stuck.** Need a map, a camera or a chart? [Register your own SwiftUI view](docs/custom-elements.md) and use it like any other element. You can also bring [your own design system](docs/style-language.md) and leave the kit out.

## Is it for you?

Tessera fits if you want one team and one codebase for a web app and an iPhone or Mac app, and you like TypeScript and Effect.

It is not the right choice yet if you need:

- **Android.** There is no Android version.
- **A settled API.** Tessera is at 0.4, is installed from GitHub, and builds on a preview of Effect UI.
- **iOS 17 or older.** Apps need iOS 18 or macOS 15.

## Get started

The [quick start](docs/quick-start.md) takes you from an empty folder to an app in the browser and on an iPhone.

| I want to | Read |
| --- | --- |
| Build my first screen | [Quick start](docs/quick-start.md) |
| See the ready-made controls | [The kit](docs/kit.md) |
| Style things, or bring my own design system | [Styling](docs/style-language.md) and [materials](docs/materials.md) |
| Render on a server, or manage keyboard focus | [A web app](docs/web-app.md) |
| Add tabs, navigation, storage or haptics | [An iPhone app](docs/native-app.md) |
| Add an element Tessera does not have | [Custom elements](docs/custom-elements.md) |
| Know where web and SwiftUI differ | [What each host draws](docs/host-support.md) |

To see every control live, clone this repository and run `bun install` and `bun run docs:dev`.

## Work on Tessera

```sh
bun install --frozen-lockfile
bun run check   # types, tests, docs, and the packed package in a fresh project
swift test      # the SwiftUI side, on a Mac
```

To compare styles between SwiftUI and WebKit on a Mac, run `bun scripts/style-audit.ts --apple`.

| Folder | What is in it |
| --- | --- |
| `src` | The TypeScript package: elements, kit, styling, and the web and native hosts |
| `Sources/Tessera` | The Swift package that draws with SwiftUI |
| `docs` | The guides, [examples](docs/examples) and the documentation site |
| `test`, `Tests` | The TypeScript and Swift tests |

## License

[FSL-1.1-ALv2](LICENSE). You can use Tessera for anything except a product that competes with it. Each version becomes Apache 2.0 two years after its release. [NOTICE](NOTICE) says where the code came from.
