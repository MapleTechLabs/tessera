#if os(iOS)
import UIKit
typealias PlatformImage = UIImage
#else
import AppKit
typealias PlatformImage = NSImage
#endif
import SwiftUI

enum Paint: Decodable {
    case literal(UInt32), role(String)
    init(from decoder: Decoder) throws {
        let value = try decoder.singleValueContainer()
        if let n = try? value.decode(UInt32.self) { self = .literal(n) }
        else { self = .role(try value.decode(String.self)) }
    }
}

struct Pose: Decodable {
    let slot: Int
    let x, y, w, h, opacity, scale, turn: Double
    let fill: Paint
}

struct Part: Decodable, Identifiable {
    let slot: Int
    let id, action, input, text, label, completion, image: String
    let radius, size, inset: Double
    let bold, centered, disabled, decorative: Bool
    let selected: Bool?
    let region: String?
    let ink, stroke: Paint
    var x, y, w, h, opacity, scale, turn: Double
    var fill: Paint

    mutating func apply(_ p: Pose) {
        (x, y, w, h) = (p.x, p.y, p.w, p.h)
        (opacity, scale, turn, fill) = (p.opacity, p.scale, p.turn, p.fill)
    }
}

final class BoundPart: ObservableObject, Identifiable {
    @Published var value: Part
    init(_ part: Part) { value = part }
    var id: String { value.id }
}

private struct RenderPart<Content: View>: View {
    @ObservedObject var part: BoundPart
    let draw: (Part) -> Content
    var body: some View { draw(part.value) }
}

struct ShellState: Decodable {
    let page, query, completion: String
    let current: Int
    let reduce: Bool
    let values: [String: Bool]
    let locked: [String]
    let results: [String]
    let accent: UInt32
}
private struct Patch: Decodable {
    struct Palette: Decodable { let revision: UInt64; let colors: [String: UInt32] }
    let palette: Palette?
    let reset, more, modal, dark: Bool
    let minHeight: Double
    let shell: ShellState?
    let put: [Part]
    let sample: [Pose]
    let remove: [Int]
}

struct Frame {
    var shell: ShellState?
    var parts: [BoundPart] = []
    var modal = false, dark = false
    var minHeight = 0.0
}

extension Color {
    init(_ rgba: UInt32) {
        func channel(_ shift: Int) -> Double { Double((rgba >> shift) & 255) / 255 }
        self.init(.sRGB, red: channel(24), green: channel(16), blue: channel(8), opacity: channel(0))
    }
}
@MainActor final class Host: ObservableObject {
    static let size = CGSize(width: 880, height: 584)
    var size = Host.size
    var pending = false
    var hovered = ""
    var capture = false
    var replayTime: Double?
    #if os(iOS)
    let shell: LinkedShell
    #endif
    let assets: [String: PlatformImage]
    private var slots: [Int: BoundPart] = [:]
    @Published private(set) var frame = Frame()
    @Published private var palette: [String: UInt32] = [:]

    func rgba(_ paint: Paint) -> UInt32 {
        switch paint {
        case .literal(let n): return n
        case .role(let name): return palette[name]!
        }
    }

    private func apply(_ patch: Patch) {
        if patch.reset { slots.removeAll() }
        if let table = patch.palette { palette = table.colors }
        var structural = patch.reset || !patch.remove.isEmpty
        for slot in patch.remove { slots[slot] = nil }
        for part in patch.put {
            if let cell = slots[part.slot] { cell.value = part }
            else { slots[part.slot] = BoundPart(part); structural = true }
        }
        for pose in patch.sample { slots[pose.slot]!.value.apply(pose) }
        if structural || patch.shell != nil || frame.modal != patch.modal ||
            frame.minHeight != patch.minHeight || frame.dark != patch.dark {
            var next = frame
            if structural { next.parts = slots.keys.sorted().map { slots[$0]! } }
            if patch.reset || patch.shell != nil { next.shell = patch.shell }
            next.modal = patch.modal
            next.minHeight = patch.minHeight
            next.dark = patch.dark
            frame = next
        }
    }
    init(resources: URL = URL(fileURLWithPath: "out", isDirectory: true)) {
        let data = try! Data(contentsOf: resources.appendingPathComponent("assets.json"))
        let table = try! JSONDecoder().decode([String:String].self, from: data)
        assets = table.mapValues { PlatformImage(data: Data(base64Encoded: $0)!)! }
        let program = try! String(contentsOf: resources.appendingPathComponent("program.json"), encoding: .utf8)
        #if os(iOS)
        struct Manifest: Decodable { let shell: LinkedShell }
        shell = try! JSONDecoder().decode(Manifest.self, from: Data(program.utf8)).shell
        #endif
        dispatch("load:" + program)
        #if os(iOS)
        if shell.usesSystem { dispatch("presentation:embedded") }
        #endif
    }
    func dispatch(_ event: String = "") {
        let t = replayTime ?? ProcessInfo.processInfo.systemUptime * 1000
        let result = slice_step(t, size.width, size.height, event)!
        let bytes = Data(bytes: result, count: strlen(result))
        let patch = try! JSONDecoder().decode(Patch.self, from: bytes)
        apply(patch)
        if patch.more && replayTime == nil && !pending {
            pending = true
            DispatchQueue.main.asyncAfter(deadline: .now() + 1.0/90) {
                self.pending = false
                self.dispatch()
            }
        }
    }
}

struct PressStyle: ButtonStyle {
    let report: (Bool) -> Void
    func makeBody(configuration: Configuration) -> some View {
        configuration.label.onChange(of: configuration.isPressed) { _, down in report(down) }
    }
}

struct Surface: View {
    @ObservedObject var host: Host
    var region: String? = nil
    @FocusState private var focus: String?
    @Environment(\.accessibilityReduceMotion) var reduced
    @ViewBuilder func label(_ p: Part) -> some View {
        if let image = host.assets[p.image] {
            #if os(iOS)
            Image(uiImage: image).resizable().scaledToFill()
            #else
            Image(nsImage: image).resizable().scaledToFill()
            #endif
        } else if !p.input.isEmpty && host.capture {
            ZStack(alignment: .leading) {
                Text(p.completion).opacity(0.32).accessibilityHidden(true).allowsHitTesting(false)
                if p.text.isEmpty { Text(p.label).opacity(0.5) } else { Text(p.text) }
            }
        } else if !p.input.isEmpty {
            ZStack(alignment: .leading) {
                Text(p.completion).opacity(0.32).accessibilityHidden(true).allowsHitTesting(false)
                TextField("", text: Binding(get: { p.text }, set: { host.dispatch(p.input + ":" + $0) }),
                          prompt: Text(p.label).foregroundColor(Color(host.rgba(p.ink)).opacity(0.5)))
                    .textFieldStyle(.plain)
                    .focused($focus, equals: p.input)
                    #if os(iOS)
                    .textInputAutocapitalization(p.input == "query" ? .never : .sentences)
                    .autocorrectionDisabled(p.input == "query")
                    .submitLabel(p.input == "query" ? .go : .send)
                    #endif
                    .onSubmit { host.dispatch(p.input == "draft" ? "click:send" : "key:Enter") }
                    .accessibilityLabel(p.label)
                    .accessibilityIdentifier(p.id)
            }
        } else {
            Text(p.text).lineLimit(1).padding(.leading, p.inset)
        }
    }
    func painted(_ p: Part) -> some View {
        label(p)
            .foregroundStyle(Color(host.rgba(p.ink)))
            .font(.system(size: p.size, weight: p.bold ? .semibold : .regular))
            .frame(width: p.w, height: p.h, alignment: p.centered || !p.image.isEmpty ? .center : .leading)
            .background(Color(host.rgba(p.fill)))
            .clipShape(RoundedRectangle(cornerRadius: p.radius))
            .overlay(RoundedRectangle(cornerRadius: p.radius).strokeBorder(Color(host.rgba(p.stroke))))
            .contentShape(Rectangle())
    }
    @ViewBuilder func control(_ p: Part) -> some View {
        if p.decorative && !p.action.isEmpty && !p.text.isEmpty {
            painted(p).onTapGesture { host.dispatch("click:" + p.action) }
        } else if !p.action.isEmpty {
            Button { host.dispatch("click:" + p.action) } label: { painted(p) }
                .buttonStyle(PressStyle { host.dispatch("press:" + ($0 ? p.id : "")) })
                .onHover { inside in
                    if inside || host.hovered == p.id {
                        host.hovered = inside ? p.id : ""
                        host.dispatch("hover:" + host.hovered)
                    }
                }
                .accessibilityLabel(p.label)
                .accessibilityIdentifier(p.id)
                .accessibilityAddTraits(p.selected == true ? .isSelected : [])
                #if os(iOS)
                .keyboardShortcut(p.action == "commands" ? KeyboardShortcut("k", modifiers: .command) : nil)
                #endif
        } else {
            painted(p).allowsHitTesting(!p.input.isEmpty)
        }
    }
    var body: some View {
        GeometryReader { geo in
            ZStack(alignment: .topLeading) {
                ForEach(host.frame.parts.filter { $0.value.region == region }) { cell in
                    RenderPart(part: cell) { p in
                        control(p).disabled(p.disabled).allowsHitTesting(!p.disabled)
                            .accessibilityHidden(p.decorative || (p.text.isEmpty && p.input.isEmpty && p.action.isEmpty))
                            .opacity(p.opacity).scaleEffect(p.scale).rotationEffect(.degrees(p.turn))
                            .position(x: p.x + p.w/2, y: p.y + p.h/2)
                    }
                }
            }
            .frame(width: geo.size.width, height: geo.size.height, alignment: .topLeading)
            .onChange(of: geo.size, initial: true) { _, size in
                let proposal = CGSize(width: size.width, height: region == nil ? size.height : 0)
                guard proposal.width > 0 else { return }
                if proposal != host.size { host.size = proposal; host.dispatch() }
            }
            .onChange(of: reduced, initial: true) { _, value in host.dispatch(value ? "system:reduce" : "system:full") }
            .onChange(of: focus) { _, id in host.dispatch("focus:" + (id ?? "")) }
            .onChange(of: host.frame.modal) { _, open in focus = open && region == nil ? "query" : nil }
        }
    }
}
