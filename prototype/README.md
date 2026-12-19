# Tessera v3 · Four desktop hosts and iOS

This is a stand-alone implementation of three slices from the [styling RFC](../docs/style-v3-rfc.md). The demo uses Tessera's typed control builders and [annotation API](../src/vocabulary/annotations.ts). The player and Apple host live here. A [separate integration test](#test-against-hazelui) runs the same annotation API through HazelUI.

## Try it

From the repository root on the development Mac, run `cd prototype && bun run compare`. This opens the self-contained Web page and starts SwiftUI, Rune and Compose Desktop as independent windows. Close each window when finished. Each instance has its own state. The same program and images load locally in every process. Sending stores one message in memory and never contacts a service.

On a clean checkout, run `bun install --frozen-lockfile` at the repository root for Effect and again in `prototype/` for the demo. Use a recent Rust toolchain with the `wasm32-unknown-unknown` target (`rustup target add wasm32-unknown-unknown`). SwiftUI needs macOS 14+ and Xcode. Rune uses Bark's pinned revision and its macOS Metal backend. Compose uses a JDK 21 installation and Gradle 8.10.1. The runner can find the cached Gradle distribution and Homebrew JDK on this Mac. If your shell already exports a newer JDK, set `export JAVA_HOME=/opt/homebrew/opt/openjdk@21/libexec/openjdk.jdk/Contents/Home` for the desktop commands. The first builds need access to the dependency registries and Rune's Git repository.

| From this directory | What runs |
| --- | --- |
| `bun run web && open out/index.html` | DOM controls and the local WebAssembly player. No server. |
| `bun run swift` | A SwiftUI window with native buttons and text editing, linked to the Rust dylib. |
| `bun run rune` | Rune with its own inputs, images, frame clock and direct Rust calls. |
| `bun run compose` | Compose Multiplatform on the JVM with BasicTextField and JNA. Android packaging, touch and the Android IME remain untested. |
| `bun run replay && open out/compare.html` | A synchronized 30 fps recording with a frame scrubber, 108 captures per host. Keep the four image directories beside the HTML. |
| `bun run showcase && open out/showcase.html` | A single portable HTML file with the live Web app and a half-speed playback of the four captures. Also writes `out/hosts.mp4` at real time. Requires FFmpeg with libx264. |

The tests and recording use Node, Playwright Chromium and a graphical macOS session. If the matching browser is missing, run `bunx playwright install chromium`. All generated files go into ignored output or build directories.

### Run on an iPhone

The iOS 17+ target opens with a [native SwiftUI shell](ios/Adaptive.swift). SwiftUI owns the tabs, navigation stacks, forms, switches, toolbars, command sheet and keyboard. The theme tiles, conversation and composer use [the same renderer as macOS](swift/Host.swift) in the form. The app statically links the Rust player and bundles the same program and images as the four desktop builds.

On Apple silicon, install Xcode with an iOS Simulator runtime, XcodeGen, Bun and Rust. From `prototype/` run

```sh
bun install --frozen-lockfile
rustup target add aarch64-apple-ios-sim
bun run ios
open ios/TesseraMobile.xcodeproj
```

Select an iPhone simulator in Xcode and press ⌘R. The command-line build also writes `out/ios/Build/Products/Release-iphonesimulator/TesseraMobile.app`. For an unsigned device build, install `rustup target add aarch64-apple-ios` and run `bun run ios -- iOS`. To install on hardware, choose a development team in Xcode. The project is generated from [project.yml](ios/project.yml).

Choose Tide and flip Dark mode. Tap the command symbol, enter `mes` and tap Go to open Messages. Edit the draft. Tap the swap arrows at the top left for **Use custom controls**, then **Use native controls** at the bottom. The selected tab, theme, draft and sent message belong to one local model. The switch resets animations and keyboard focus.

In custom mode at widths up to 520 points with at least 550 points of height, [the shared layout](app/build.ts) moves navigation to the bottom, gives controls larger tap areas and places Commands at the top. Below 720 points of height it compacts the header. The indicator follows the same anchors and spring on either axis. Resizing resets geometry. The keyboard changes the scroll viewport while the document keeps its layout.

The [shell description](app/shell.ts) declares sections, switches and embedded regions. The [Apple policy](ios/annotations.ts) uses the [optional Apple keys](../packages/tessera-ui/src/apple.ts) to supply title size, symbols, toolbar background, sheet heights and drag handle. In this demo the comparison changes the entire shell together. A required system presentation disables the comparison, and a custom request selects the complete custom shell. The linker reports conflicting system and custom requests with the names of both controls. The HazelUI example below changes an individual control.

### Test against HazelUI

Use an Apple silicon Mac, Xcode with an iOS 26+ simulator and a local Hazel clone containing commit `ee9d1d2bab77520dec9ba33898089fd4630827c6`. From `prototype/` run

```sh
HAZEL_ROOT=/path/to/hazel SIMULATOR_ID="your-simulator-udid" bun run check:hazel
```

[The runner](tests/hazel/check.sh) extracts the pinned Swift package to a new ignored directory under `out/`. It leaves the Hazel checkout untouched. [The test adapter](tests/hazel/install.ts) adds the annotation decoder to that copy, uses the title and toolbar hints on screens, and lets Hazel's existing toggle select its native switch style. The original bindings, labels, haptics, wire and event handlers stay in place.

The [probe](tests/hazel/fixture.ts) uses Hazel's four tab descriptors, JavaScriptCore runtime shims, `SettingsPage` and `SettingsRow`. It runs a small local model through Tessera's renderer and HazelUI's real `TreeHost`. It does not sign in, load customer data or persist a preference. The Swift package runner has no foreground scene. [The test](tests/hazel/AdaptiveTests.swift) mounts the selected navigation subtree in its test window, sends change events through Hazel's outbox and checks UIKit views and the native back event. The command also runs HazelUI's navigation and overlay tests.

For touch testing, set `path` to the **Prepared HazelUI** directory printed by the runner. Run `bash tests/hazel/demo.sh "$path"` with that directory and open `$path/Demo/HazelProbe.xcodeproj` in Xcode. Run HazelProbe on the simulator. Go to **More → Appearance**, turn on Dark mode and alternate **Use Hazel switch** and **Use system switch**. Go back and reopen the page. The control should retain its value throughout. This switch exercises local state only.

### Three things to try

1. Hover the tiles and switch between Appearance and Keyboard quickly. Resize through 700 points and try 640 × 480. The marker follows a bound row. Change `glide` or `tilt` in [settings.ts](app/settings.ts), rerun `bun run compare`, and the four hosts pick up the edit.
2. Select Tide, enable dark mode and send a draft. Open Commands while the spinner is running. Type `mes`, complete with Tab, and press Return. The latest local message appears in Messages. Click Commands if your browser reserves ⌘K.
3. Dismiss with Escape, then reopen before the fade ends. Enable Reduce motion and repeat. The send delay is simulated work and still finishes. Decorative poses stop, geometry snaps and no exit waits for the spinner.

## What crossed the boundary

[styles.ts](app/styles.ts) checks field types and the two component part sets. [build.ts](app/build.ts) links [Settings](app/settings.ts), the [command palette](app/palette.ts), the [composer](app/composer.ts) and six color tables. [art.ts](app/art.ts) supplies the original tiles and landscapes. The linker checks duplicate identities, references, ordering and image names. Some guard and action names remain strings.

[app.rs](player/src/app.rs) supplies demo flags, text, palette choice and visibility. The reusable [Scene](player/src/scene.rs) accepts a linked program and a snapshot of those facts. At load it indexes readers of each flag and text key, plus parent and anchor dependencies. A tick visits changed readers, measured targets and active tracks in link order. Only changed bounds or inherited opacity propagate to dependents. Resize, motion policy and modal input gating can still visit the entire scene.

[The sampler](player/src/motion.rs) runs on the host. Cubic timing curves and analytic springs drive state changes. Numeric spring reversals retain velocity. Fill transitions interpolate premultiplied sRGB when the role changes. Spring fills retain velocity on the return trip between the same endpoints. A third color starts a new path from the displayed color at zero velocity. Editing the palette updates role references immediately, including the endpoints of a running blend. A single presence owner keeps exiting parts visible with input disabled until the exit completes or is cancelled.

The composer uses the same clip format that can drive a pulse or pop. Offsets must increase from 0 to 1. Turns add degrees, scale and opacity multiply the base value, and a one-shot returns to identity. Reduction snaps changes, finishes one-shots and suppresses loops. This subset supports one linear, single-property clip per binding.

```ts
animation: {
    property: "turn",
    ms: 850,
    repeat: "loop",
    stops: [[0, 0], [1, 360]],
}
```

### Applying a patch

Call `slice_step(timeMs, width, height, event)` in the renderer process. Start with `load:<linked JSON>`. Pass inputs such as `hover:messages` and `click:commands`, or an empty string on a scheduled tick. The [bridge](player/src/bridge.rs) returns borrowed UTF-8 JSON until the next call on that UI thread. Consume every patch in order. A lost patch requires a reload. This fixture assumes trusted, locally linked data and one player per UI thread.

| Field | Host responsibility |
| --- | --- |
| `reset` | Discard all bindings and previous shell state at load or on a presentation change. |
| `palette?` | Publish one revision of the root color table. A paint is a symbolic role or a literal packed RGBA8 integer. |
| `remove`, then `put` | Remove by numeric slot, then insert or update complete parts in slot order. Preserve existing controls and focus on update. |
| `sample` | Update only the rectangle, opacity, scale, turn and fill of existing slots. Keep input, text and accessibility bindings. |
| `shell?`, `modal`, `dark`, `minHeight` | Retain omitted shell state. Apply the current presentation metadata. |
| `more`, `hold`, `releases`, `cancels` | Request the next local tick if needed. Observe exit ownership and completion independently of unrelated loops. |

Rune reads the retained Rust nodes directly. The Web adapter uses CSS variables and stable DOM nodes. SwiftUI observes each part separately. Compose retains state per slot and reads the root palette when resolving a role. No product application receives animation samples.

A host can submit measured rectangles relative to the parent with `measure:[["anchor:appearance",[12,96,164,40]]]`. Measurements survive a temporary unmount. Use `null` to restore authored layout. Invalid measurement or color batches are ignored as a whole and the clock still advances. Supply unanimated layout targets to avoid a feedback loop. Send live role edits with `colors:["Iris",[["brand",305420031]]]`. Rust callers can use `Scene::measure` and `Scene::update_palette` before advancing. The [Chromium test](tests/web.mjs) measures a button, checks the gliding indicator and verifies a theme change preserves the editor.

### Evidence and limits

The [108-step Settings trace](tests/trace.mjs) runs at 30 Hz and 880 × 584. Counts below are uncompressed WebAssembly response bytes. They exclude the terminating NUL, the request and all host rendering work. The baseline uses the full-frame player at `5d05a6b`.

| Measurement | Full frames | Retained player |
| --- | ---: | ---: |
| Initial load | 15,686 | 16,218 |
| 108 steps after load | 1,721,679 | 154,098 |
| Idle step 1 | 15,686 | 143 |
| Mid-glide step 12 | 10,874 | 505 |
| Largest step | 20,072 | 20,147 |
| Release Wasm module | 339,313 | 473,922 |
| Release arm64 dylib | 739,616 | 909,888 |
| Standalone page | 589,627 | 770,066 |

The trace transfers 91% fewer bytes after load. The player binary grew, and opening a modal still updates the input and accessibility state of background controls. The 79 slots and 240 rules take 25,298 bytes of linked JSON, plus 83,937 bytes of image data. A direct comparison with the previous player found identical layout and text. Three fills change immediately on a palette edit where the previous player started short fades.

[The list test](player/tests/retained.rs) publishes 200 live edits to a two-role palette over 10, 1,000 and 10,000 synthetic rows. All three runs emitted 41,494 bytes total and visited zero slots for rule resolution or geometry. One hover then touched one row. From the prototype directory, run `bun run link && cargo test --release --manifest-path player/Cargo.toml --test retained -- --nocapture` for local timing. Cost depends on table size and changing facts. Hosts still invalidate readers and paint visible content. This test excludes real product rendering, startup, native list recycling and dropped frames.

The slice handles parent-relative boxes, caps, measured anchors and a single modal. Intrinsic layout across hosts, nested scrolling, reparenting, matched elements, multi-window lifetimes and general layout remain open. The editor is single-line. Group opacity is approximated per part. Web and SwiftUI listen to system motion preferences, Rune samples during layout, and Compose Desktop uses the explicit switch. SwiftUI's offscreen ImageRenderer uses text for the editor while the live smoke test exercises the real field.

## Verification

Run `bun run test` for TypeScript checking, shell policy tests and thirteen scenarios and five retained-player tests covering phone geometry, embedded regions, presentation changes, a horizontal glide, resize, filtering and reduced motion. Run `bun run check` for those plus Chromium input automation, a SwiftUI window test, Compose pointer and live-window tests, and a Rune input script. The native window tests briefly open and close their own windows.

The iOS build and simulator checks are separate from `bun run check`. The earlier full-frame build on an iPhone 17e simulator running iOS 26.5 exercised theme selection, dark mode, the Reduce motion switch, tab navigation, command completion, keyboard submission and sending with the software keyboard visible. The retained player also builds for the iOS simulator. Physical hardware, iPad, Dynamic Type and VoiceOver still need evaluation.

[replay.mjs](tests/replay.mjs) supplies one event sequence to the four renderers. [inspect.mjs](tests/inspect.mjs) checks the scrubber and files. [pixels.mjs](tests/pixels.mjs) reads the white indicator edge directly from all four sets of PNGs. The eight sampled positions were 97, 134, 167, 175, 179, 180, 181 and 181 in every host. Separate pixel checks cover the theme picker leaving and returning, then the active chat color. Those checks caught a stale Compose page even while its heading and indicator were correct. Compose now publishes each patch in one snapshot. Fixed-clock replay compares rendering at a common time. It does not measure live smoothness. The exercise caught an sRGB conversion error in Rune and a pending recomposition in the Compose capture path.

**Recommendation.** Keep the player experimental. Compare one real product root with v2 under scrolling, palette edits, interruptions and reduced motion. Measure cold start, host redraws and dropped frames on Android and iOS before choosing a distribution format.
