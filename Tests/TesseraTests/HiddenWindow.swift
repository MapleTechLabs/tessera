#if os(macOS)
import AppKit

/// A window that whoever works at this Mac never sees: tests must not show anything or take the keyboard or mouse.
/// Every test that needs a window takes this one. It is on the screen all the same, so it draws, lays out and gives
/// its views the focus as any other.
@MainActor
final class HiddenWindow: NSWindow {
    init(_ size: CGSize, styleMask: NSWindow.StyleMask = .titled) {
        // A process that may not be activated has no menu bar, and its key window does not get what someone types.
        NSApplication.shared.setActivationPolicy(.prohibited)
        HiddenWindow.staysOffTheGPU
        super.init(contentRect: CGRect(origin: .zero, size: size), styleMask: styleMask, backing: .buffered, defer: false)
        isReleasedWhenClosed = false
        hide(self)
    }

    /// SwiftUI has the GPU draw a `Canvas` that is on the screen, and aborts on a Mac without a usable one, such as in
    /// CI. Nobody sees these windows, and the pictures tests take of them are drawn by the processor.
    /// How often one would have been drawn is counted.
    private(set) static var canvasesDrawn = 0
    private static let staysOffTheGPU: Void = {
        guard let layer = NSClassFromString("RBLayer"), let display = class_getInstanceMethod(layer, #selector(CALayer.display))
        else { return }
        let count: @convention(block) (CALayer) -> Void = { _ in MainActor.assumeIsolated { canvasesDrawn += 1 } }
        method_setImplementation(display, imp_implementationWithBlock(count))
    }()

    private func hide(_ window: NSWindow) {
        window.alphaValue = 0
        window.ignoresMouseEvents = true
        window.hasShadow = false
        window.animationBehavior = .none
        window.collectionBehavior = [.stationary, .ignoresCycle]
    }

    override func beginSheet(_ sheet: NSWindow, completionHandler: ((NSApplication.ModalResponse) -> Void)? = nil) {
        hide(sheet)
        super.beginSheet(sheet, completionHandler: completionHandler)
        hide(sheet)
    }

    override func addChildWindow(_ child: NSWindow, ordered place: NSWindow.OrderingMode) {
        hide(child)
        super.addChildWindow(child, ordered: place)
    }
}
#endif
