import AppKit
import SwiftUI

extension Host {
    func key(_ event: NSEvent) -> Bool {
        guard event.type == .keyDown else { return false }
        if event.modifierFlags.contains(.command), event.charactersIgnoringModifiers == "k" {
            dispatch("click:commands")
            return true
        }
        guard frame.modal, let key = [125:"ArrowDown",126:"ArrowUp",53:"Escape",48:"Tab"][Int(event.keyCode)]
            else { return false }
        if let field = event.window?.firstResponder as? NSTextView, field.hasMarkedText() { return false }
        dispatch("key:" + key)
        return true
    }
}

@main @MainActor struct Demo {
    static func main() {
        let app = NSApplication.shared
        let host = Host()
        let root = Surface(host: host)
        if CommandLine.arguments.contains("--replay") {
            replay(host, root)
            return
        }
        if let i = CommandLine.arguments.firstIndex(of: "--snap") {
            host.capture = true
            for event in CommandLine.arguments.dropFirst(i + 2) { host.dispatch(event) }
            Thread.sleep(forTimeInterval: 0.3)
            host.dispatch()
            snapshot(root, to: CommandLine.arguments[i+1])
            return
        }
        app.setActivationPolicy(.regular)
        let window = NSWindow(contentRect: CGRect(origin: .zero, size: Host.size),
            styleMask: [.titled, .closable, .resizable, .miniaturizable], backing: .buffered, defer: false)
        window.title = "Tessera · SwiftUI"
        window.contentView = NSHostingView(rootView: root)
        window.setContentSize(Host.size)
        window.contentMinSize = CGSize(width: 420, height: 468)
        window.center()
        window.isReleasedWhenClosed = false
        let menu = NSMenu(), appItem = NSMenuItem(), editItem = NSMenuItem()
        menu.addItem(appItem); menu.addItem(editItem)
        appItem.submenu = NSMenu()
        appItem.submenu?.addItem(withTitle: "Quit", action: #selector(NSApp.terminate(_:)), keyEquivalent: "q")
        let edit = NSMenu(title: "Edit")
        editItem.submenu = edit
        for (name,key) in [("Cut","x"),("Copy","c"),("Paste","v"),("Select All","a")] {
            edit.addItem(withTitle: name, action: NSSelectorFromString(name.prefix(1).lowercased() +
                name.dropFirst().replacingOccurrences(of: " ", with: "") + ":"), keyEquivalent: key)
        }
        app.mainMenu = menu
        _ = NSEvent.addLocalMonitorForEvents(matching: .keyDown) { host.key($0) ? nil : $0 }
        _ = NotificationCenter.default.addObserver(forName: NSWindow.willCloseNotification,
            object: window, queue: .main) { _ in NSApp.terminate(nil) }
        // Keep synthetic pointer coordinates stable while the test window opens.
        if CommandLine.arguments.contains("--smoke") { window.animationBehavior = .none }
        window.makeKeyAndOrderFront(nil)
        app.activate(ignoringOtherApps: true)
        if CommandLine.arguments.contains("--smoke") { Task { await smoke(window, host) } }
        app.run()
    }
}
