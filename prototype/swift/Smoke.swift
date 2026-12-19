import AppKit

// Inject events only into this app's own window. No global input or permissions.
@MainActor func smoke(_ window: NSWindow, _ host: Host) async {
    func settle(_ ms: Int = 90) async {
        try? await Task.sleep(for: .milliseconds(ms))
    }
    func part(_ id: String) -> Part {
        host.frame.nodes.first { $0.id == id }!
    }
    func tap(_ id: String) async {
        let n = part(id)
        let at = NSPoint(x: n.x+n.w/2, y: host.size.height-n.y-n.h/2)
        for type in [NSEvent.EventType.leftMouseDown, .leftMouseUp] {
            let event = NSEvent.mouseEvent(with: type, location: at, modifierFlags: [],
                timestamp: ProcessInfo.processInfo.systemUptime, windowNumber: window.windowNumber,
                context: nil, eventNumber: 1, clickCount: 1, pressure: 1)!
            NSApp.postEvent(event, atStart: false)
        }
        await settle()
    }
    func expect(_ test: Bool, _ why: String) {
        if !test { print("SwiftUI input failed at " + why); exit(1) }
    }
    await settle(250)
    await tap("messages")
    expect(part("heading").text == "Messages", "navigation")
    await tap("appearance")
    await tap("theme:Tide")
    await tap("dark")
    await settle(200)
    expect(part("send").fill == 0x269fa5ff, "theme")
    await tap("commands")
    await settle(220)
    expect(host.frame.modal, "open")
    if let editor = window.firstResponder as? NSTextView {
        editor.insertText("mes", replacementRange: NSRange(location: NSNotFound, length: 0))
        await settle()
        expect(part("query").text == "mes", "editor binding")
    } else { expect(false, "query focus") }
    await tap("row:0")
    expect(!host.frame.modal && part("heading").text == "Messages", "command dispatch")
    print("SwiftUI: native buttons, theme, editor focus and command selection passed")
    NSApp.terminate(nil)
}

import SwiftUI

@MainActor func snapshot(_ root: Surface, to path: String) {
    let render = ImageRenderer(content: root.frame(width: Host.size.width, height: Host.size.height))
    let bitmap = NSBitmapImageRep(cgImage: render.cgImage!)
    try! bitmap.representation(using: .png, properties: [:])!.write(to: URL(fileURLWithPath: path))
}

@MainActor func replay(_ host: Host, _ root: Surface) {
    host.capture = true
    let events = try! JSONDecoder().decode([String].self, from: Data(contentsOf: URL(fileURLWithPath: "out/events.json")))
    host.replayTime = 0
    host.dispatch("load:" + (try! String(contentsOfFile: "out/program.json", encoding: .utf8)))
    for (i, event) in events.enumerated() {
        host.replayTime = Double(i)*1000/30
        host.dispatch(event)
        snapshot(root, to: String(format: "out/swift/frame_%04d.png", i))
    }
}
