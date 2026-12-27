import os
import Synchronization

/// Says once, in development, what a style or a view asks for that this host leaves out.
enum Undrawn {
    /// Properties of the web that SwiftUI has nothing for. `docs/host-support.md` lists them too.
    private static let properties: Set<String> = [
        "selectionBackground", "selectionColor", "scrollPadding", "overflowWrap", "motion",
    ]
    private static let known: Set<String> = Set([
        "layout", "columns", "wrap", "align", "alignSelf", "justify", "columnGap", "rowGap", "grow", "shrink", "hidden",
        "width", "height", "minWidth", "maxWidth", "minHeight", "maxHeight", "aspectRatio", "marginTop", "marginBottom",
        "marginStart", "marginEnd", "paddingTop", "paddingBottom", "paddingStart", "paddingEnd", "overflow", "scrollbar",
        "pin", "zIndex", "pointerEvents", "objectFit", "objectPosition", "text", "font", "fontSize", "fontWeight",
        "lineHeight", "letterSpacing", "italic", "uppercase", "numeric", "color", "textAlign", "textWrap", "whiteSpace",
        "lineClamp", "truncate", "selectable", "caretColor", "placeholderColor", "background", "backgroundOverlay",
        "backgroundGradient", "material", "borderColor", "borderWidth", "borderStyle", "borderTop", "borderBottom",
        "borderStart", "borderEnd", "divideColor", "divideInsetStart", "divideInsetEnd", "radiusTopStart", "radiusTopEnd",
        "radiusBottomStart", "radiusBottomEnd", "cornerShape", "ring", "focusRing", "shadow", "opacity", "scale", "rotate",
        "translateX", "translateY", "transition",
        // Nothing to do on a touch screen, or for the browser alone.
        "cursor", "host",
    ])
    private static let said = Mutex<Set<String>>([])
    private static let log = Logger(subsystem: "Tessera", category: "undrawn")

    static func report(properties names: some Sequence<String>) {
        #if DEBUG
        for name in names where properties.contains(name) || !known.contains(name) {
            say("SwiftUI does not draw the style property \(name)")
        }
        #endif
    }

    static func report(tag: String) {
        #if DEBUG
        say("No view is registered for \(tag), so it is drawn as a box")
        #endif
    }

    private static func say(_ message: String) {
        guard said.withLock({ $0.insert(message).inserted }) else { return }
        log.warning("\(message, privacy: .public)")
    }
}
