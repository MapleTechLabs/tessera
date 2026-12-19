import * as Apple from "../../packages/tessera-ui/src/apple"

/** These are host defaults for the demo. Product components only know the shared vocabulary. */
export const preferences: Parameters<typeof import("../app/shell").shell>[0] = {
	toggle: (toggle, id) => toggle.annotate(Apple.Symbol, id === "dark" ? "moon.fill" : "figure.walk.motion"),
	screen: (screen) =>
		screen.annotate(Apple.NavigationTitle, "large").annotate(Apple.ToolbarBackground, "automatic"),
	palette: (palette) =>
		palette.annotate(Apple.Detents, ["medium", "large"]).annotate(Apple.DragIndicator, "visible"),
}
