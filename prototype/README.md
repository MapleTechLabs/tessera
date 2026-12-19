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

The [shell description](app/shell.ts) declares sections, switches and embedded regions. The [Apple policy](ios/annotations.ts) uses the [optional Apple keys](../src/apple.ts) to supply title size, symbols, toolbar background, sheet heights and drag handle. In this demo the comparison changes the entire shell together. A required system presentation disables the comparison, and a custom request selects the complete custom shell. The linker reports conflicting system and custom requests with the names of both controls. The HazelUI example below changes an individual control.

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

[skin.ts](app/skin.ts) checks field types and the two component part sets. [build.ts](app/build.ts) links [Settings](app/settings.ts), the [command palette](app/palette.ts), the [composer](app/composer.ts) and six color tables. [art.ts](app/art.ts) supplies the original tiles and landscapes. The linker checks duplicate identities, references, ordering and image names. Some guard and action names remain strings.

[app.rs](player/src/app.rs) is the example application. It turns input into flags, text, palette choice and visibility. [lib.rs](player/src/lib.rs) folds ordered rules and resolves the local boxes and paints. [motion.rs](player/src/motion.rs) samples cubic timing curves and analytic springs, including velocity on reversal. A single presence owner tracks a cancellable exit generation. The compositor keeps drawing the exiting parts while their inputs are disabled.

The experiment uses a **full frame** in place of the RFC's incremental six-method port. The in-process call is `slice_frame(timeMs, width, height, event)`. Load first with `load:<linked JSON>`, send an input such as `hover:messages` or `click:commands`, and pass an empty event on scheduled frames. Results are ordered nodes with logical rectangles, RGBA8, text, native input or action bindings, opacity and transform values. `more` requests another tick. `hold`, `releases` and `cancels` expose lifetime state. Rune consumes the Rust value directly. The other hosts use [the bridge](player/src/bridge.rs), which returns borrowed UTF-8 JSON until the next call on that UI thread. Only load trusted local fixtures. There is one player per UI thread.

### Evidence and limits

- The linked program has 79 slots and 240 rules. It weighs 25,228 bytes, plus 83,937 bytes of base64 image data. The local release build produced a 339,313-byte Wasm module and a 739,616-byte arm64 dylib. The self-contained Web page was 589,627 bytes before transport compression. These sizes exclude the host frameworks.
- The seven TypeScript files under `app/` include product content, artwork and linking. Rust totals 839 lines including 241 for the demo application and 44 for the bridge. The shared SwiftUI renderer is 177 lines. The three iOS Swift files add 329 lines, excluding build and test support. This sample covers a fraction of the two products. Comparing those totals directly to all of Bark's design pack would overstate the savings.
- The player computes parent-relative rectangles, caps and named row anchors. This proves the indicator follows a changed destination. It leaves native intrinsic measurement, nested scrolling, arbitrary reparenting, matched elements, multi-window lifetimes and general layout open. The editor is single-line. Group opacity is approximated per part, and there is no production accessibility or IME conformance claim.
- The switch for reduced motion works everywhere. Web and SwiftUI listen to the system preference. Rune samples it during layout. Compose Desktop currently uses the explicit switch. SwiftUI's offscreen ImageRenderer uses text for the editor while the live smoke test exercises the real field.
- Frame construction walks the slots and resolves colors again, and the JSON hosts decode a complete frame. Palette choice is a table lookup, but applying it still costs work proportional to the scene. The sample does not demonstrate constant-time publication, large-list throughput, AOT codegen, the v2 importer or a full product migration.

## Verification

Run `bun run test` for TypeScript checking, shell policy tests and thirteen deterministic player scenarios, including phone geometry, embedded regions, presentation changes, a horizontal glide, resize, filtering and reduced motion. Run `bun run check` for those plus Chromium input automation, a SwiftUI window test, Compose pointer and live-window tests, and a Rune input script. The native window tests briefly open and close their own windows.

The iOS build and simulator checks are separate from `bun run check`. On an iPhone 17e simulator running iOS 26.5 we exercised theme selection, dark mode, the Reduce motion switch, tab navigation, command completion, keyboard submission and sending with the software keyboard visible. The device build compiled unsigned. Physical hardware, iPad, Dynamic Type and VoiceOver still need evaluation.

[replay.mjs](tests/replay.mjs) supplies one event sequence to the four renderers. [inspect.mjs](tests/inspect.mjs) checks the scrubber and files. [pixels.mjs](tests/pixels.mjs) reads the white indicator edge directly from all four sets of PNGs. The eight sampled positions were 97, 134, 167, 175, 179, 180, 181 and 181 in every host. Fixed-clock replay compares rendering at a common time. It does not measure live smoothness. The exercise caught an sRGB conversion error in Rune and a pending recomposition in the Compose capture path.

**Recommendation.** Keep the co-located rules and shared motion semantics. Before adopting this runtime, bind a real control with native measurement and replace full-frame serialization with retained targets, sampled deltas and palette revisions. Measure those paths on long lists and Android hardware before committing to distribution.
