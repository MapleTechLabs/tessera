// Adapt only a disposable archive of the pinned HazelUI package. Keep its rendering and wire.
import { readFileSync, writeFileSync, copyFileSync } from "node:fs"
import { join } from "node:path"

const archive = process.argv[2]
if (!archive) throw Error("Expected a HazelUI archive directory")
const sources = join(archive, "Sources/HazelUI")
const tests = join(archive, "Tests/HazelUITests")
copyFileSync("ios/Presentation.swift", join(sources, "Presentation.swift"))
copyFileSync("tests/hazel/AdaptiveTests.swift", join(tests, "AdaptiveTests.swift"))
function edit(name: string, before: string, after: string) {
	const file = join(sources, "Primitives", name + ".swift")
	const source = readFileSync(file, "utf8")
	if (source.split(before).length !== 2) throw Error("HazelUI source has changed: " + name)
	writeFileSync(
		file,
		source.replace(before, () => after),
	)
}
const screen = "Structure/HzScreen"
edit(
	screen,
	"let leadingTitle = stackRoot",
	`let hints = try? node[prop: "annotations"]?.decode(PresentationHints.self)
            let requestedTitle = hints.flatMap { h in h.title.map { _ in h.titleMode } }
            let titleMode: NavigationBarItem.TitleDisplayMode = centered ? .inline
                : (requestedTitle ?? (large ? .large : .inline))
            let leadingTitle = hints?.title == nil && stackRoot`,
)
edit(
	screen,
	".navigationBarTitleDisplayMode(large ? .large : .inline)",
	".navigationBarTitleDisplayMode(titleMode)",
)
edit(
	screen,
	".toolbarBackground(.visible, for: .navigationBar)",
	".toolbarBackground(hints.flatMap { h in h.background.map { h.visibility($0) } } ?? .visible, for: .navigationBar)",
)
// Keep Hazel's existing label, binding, haptics, and event callback. Only swap the style.
edit("Controls/HzToggle", ".toggleStyle(ToggleFace(", ".modifier(HostSwitch(node: node, skin: ToggleFace(")
edit(
	"Controls/HzToggle",
	"reduceMotion: reduceMotion))\n        .disabled",
	"reduceMotion: reduceMotion)))\n        .disabled",
)
edit(
	"Controls/HzToggle",
	"private struct ToggleFace: ToggleStyle {",
	`private struct HostSwitch: ViewModifier {
    let node: Node
    let skin: ToggleFace

    func body(content: Content) -> some View {
        let hints = try? node[prop: "annotations"]?.decode(PresentationHints.self)
        if let mode = hints?.mode, mode != .custom {
            content.toggleStyle(.switch)
        } else {
            content.toggleStyle(skin)
        }
    }
}

private struct ToggleFace: ToggleStyle {`,
)
