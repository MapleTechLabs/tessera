import SwiftUI
import UniformTypeIdentifiers

/// `ts:input`, painted by its style.
struct InputView: View {
    let node: TesseraNode
    private let resolver = TesseraResolver()
    @State private var isHovered = false

    init(node: TesseraNode) { self.node = node }

    var body: some View {
        let _ = node.host?.onDraw?(node.id)
        let element = resolver.element(node, states: isHovered ? .hover : [])
        if element.style.isHidden != true {
            Input(node: node, onFiles: node.host?.onFiles)
                .modifier(Ambient(text: element.textStyle, host: node.host))
                .padding(element.style.arrangement.inset)
                .frame(maxWidth: .infinity, maxHeight: .infinity)
                .modifier(Standing(element: element, isHovered: $isHovered))
        }
    }
}

private struct Input: View {
    let node: TesseraNode
    let onFiles: (([URL]) -> Void)?
    @State private var draft: String
    @State private var editing: Editing?
    @State private var picking = false
    @FocusState private var focused: Bool

    init(node: TesseraNode, onFiles: (([URL]) -> Void)?) {
        self.node = node
        self.onFiles = onFiles
        let state = InputState(node)
        _draft = State(initialValue: state?.text ?? node.string("value"))
        _editing = State(initialValue: state.map(Editing.init))
    }

    private var text: Binding<String> {
        Binding(get: { draft }, set: { value in
            let limit = node.length("maxLength").map { Int(min($0, CGFloat(value.count))) } ?? value.count
            draft = String(value.prefix(limit))
            if var field = editing {
                guard draft != field.current.text else { return }
                field.change(draft)
                editing = field
                node.emit("edit", field.current.payload)
            } else { node.emit("change", ["value": draft]) }
            if node.events.contains("cursor") && node.string("kind") != "password" {
                node.emit("cursor", ["before": draft])
            }
        })
    }

    private var slider: some View {
        let low = Double(node.string("min")) ?? 0
        let high = max(low, Double(node.string("max")) ?? 100)
        let step = Double(node.length("step") ?? 1)
        return Slider(value: Binding(
            get: { min(high, max(low, Double(draft) ?? low)) },
            set: { text.wrappedValue = String($0) }
        ), in: low...max(high, low + step), step: step)
    }

    private var date: some View {
        let kind = node.string("kind")
        let format = DateFormatter()
        format.locale = Locale(identifier: "en_US_POSIX")
        format.dateFormat = kind == "time" ? "HH:mm" : kind == "date" ? "yyyy-MM-dd" : "yyyy-MM-dd'T'HH:mm"
        let low = format.date(from: node.string("min")) ?? .distantPast
        let high = max(low, format.date(from: node.string("max")) ?? .distantFuture)
        let selection = Binding<Date>(
            get: { min(high, max(low, format.date(from: draft) ?? Date())) },
            set: { text.wrappedValue = format.string(from: $0) }
        )
        return DatePicker(node.string("label"), selection: selection, in: low...high,
                          displayedComponents: kind == "time" ? .hourAndMinute : kind == "date" ? .date : [.date, .hourAndMinute])
            .labelsHidden()
    }

    private var files: some View {
        let types = node.string("accept").split(separator: ",").compactMap { entry -> UTType? in
            let value = entry.trimmingCharacters(in: .whitespaces)
            if value.hasPrefix(".") { return UTType(filenameExtension: String(value.dropFirst())) }
            if value == "image/*" { return .image }
            if value == "video/*" { return .movie }
            if value == "audio/*" { return .audio }
            return UTType(mimeType: value)
        }
        return Button(node.string("label").isEmpty ? "Choose files" : node.string("label")) { picking = true }
            .fileImporter(isPresented: $picking, allowedContentTypes: types.isEmpty ? [.item] : types,
                          allowsMultipleSelection: node.flag("multiple")) { result in
                guard case .success(let urls) = result else { return }
                onFiles?(urls)
                node.emit("files", ["count": urls.count])
            }
    }

    @ViewBuilder private var control: some View {
        switch node.string("kind") {
        case "password": SecureField(node.string("placeholder"), text: text)
        case "multiline": TextField(node.string("placeholder"), text: text, axis: .vertical)
        case "range": slider
        case "date", "dateTime", "time": date
        case "file": files
        default:
            #if os(iOS)
            TextField(node.string("placeholder"), text: text)
                .keyboardType(keyboards[node.string("kind")] ?? .default)
            #else
            TextField(node.string("placeholder"), text: text)
            #endif
        }
    }

    #if os(iOS)
    private let keyboards: [String: UIKeyboardType] = ["email": .emailAddress, "url": .URL, "number": .decimalPad]
    #endif

    private var returnKey: SubmitLabel {
        switch node.string("submitLabel") {
        case "search": return .search
        case "send": return .send
        case "next": return .next
        case "go": return .go
        default: return .done
        }
    }

    private func receive(_ state: InputState?) {
        guard let state else {
            editing = nil
            draft = node.string("value")
            return
        }
        var field = editing ?? Editing(state)
        let rebased = field.receive(state)
        editing = field
        draft = field.current.text
        if rebased { node.emit("edit", field.current.payload) }
    }

    var body: some View {
        control.focused($focused)
            .onChange(of: focused) { _, value in
                if !value && editing == nil && node.string("kind") == "number" &&
                    node.props["value"] != nil && node.events.contains("change") { draft = node.string("value") }
                node.setHoldsFocus(value)
                node.emit(value ? "focus" : "blur")
            }
            .onChange(of: node.string("value")) { _, value in draft = value }
            .onChange(of: InputState(node)) { _, state in receive(state) }
            .onAppear { if node.flag("autofocus") { focused = true } }
            .monospaced(node.flag("mono"))
            .submitLabel(returnKey)
            .onSubmit {
                if let editing { node.emit("commit", editing.current.payload) }
                else { node.emit("submit", ["value": draft]) }
            }
            .disabled(node.flag("disabled") || node.flag("readOnly"))
            .accessibilityLabelIfPresent(node.string("label"))
            .accessibilityHint(Text(verbatim: node.string("hint")))
    }
}
