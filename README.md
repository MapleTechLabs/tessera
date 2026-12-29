# Tessera

**Write a screen once with Effect UI. Get a real web page and a real iPhone app.**

Effect UI is the part of [Effect](https://effect.website) for building interfaces in TypeScript. Tessera gives it controls, styling and a way to draw the same screen on any platform. Web, iPhone and Mac come with it, and you can [add others](#any-other-platform).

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

## Any other platform

Your screens don't know what draws them. That is the job of a **host**, and Tessera brings three: one for the web, one for SwiftUI and one for Android. For anything else, write your own. It is one function that draws:

```ts
const host = yield* Host.make({ draw: (root) => paint(root) })
```

Tessera calls it when something changed. Each element comes with its final style, so themes, dark mode and hover are already worked out into plain numbers and colors.

[This one for the terminal](docs/examples/terminal.ts) is a single file of 54 lines. It has no text fields or dialogs, but buttons, switches and lists from the kit show up and can be pressed:

```
Workspace Preferences
1.  [x] Sync across devices
2.  Save changes
```

Your platform is not JavaScript? The same elements come as JSON, and [this host in Python](docs/examples/terminal.py) takes 49 lines.

There are only five elements to draw, because the whole kit is made of them. Getting something on screen is quick. Matching the web's layout closely is the real work, and you choose how far to take it. [Write your own host](docs/your-own-host.md) shows how.

## Is it for you?

Tessera fits if you want one team and one codebase for a web app and an iPhone or Mac app, and you like TypeScript and Effect.

It is not the right choice yet if you need:

- **A finished Android.** Its [host](android/README.md) is new: it runs a real app, but has been on one emulator only.
- **A settled API.** Tessera is at 0.5 and is installed from GitHub.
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
| Bring Tessera to another platform | [Your own host](docs/your-own-host.md) |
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
| [`android`](android/README.md) | The Android library that draws with Jetpack Compose |
| `docs` | The guides, [examples](docs/examples) and the documentation site |
| `test`, `Tests` | The TypeScript and Swift tests |

## License

[FSL-1.1-ALv2](LICENSE). You can use Tessera for anything except a product that competes with it. Each version becomes Apache 2.0 two years after its release. [NOTICE](NOTICE) says where the code came from.
