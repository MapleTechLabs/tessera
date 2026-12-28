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
            Input(element: element, onFiles: node.host?.onFiles)
                .tint(element.style.caretColor?.color)
                .focusEffectDisabled(element.style.focusEffectDisabled)
                .allowsHitTesting(!element.ignoresTouches)
                .modifier(Standing(element: element, isHovered: $isHovered))
        }
    }
}

private struct Input: View {
    let element: TesseraElement
    private let node: TesseraNode
    let onFiles: (([URL]) -> Void)?
    @State private var draft: String
    @State private var editing: Editing?
    @State private var picking = false
    @FocusState private var focused: Bool

    init(element: TesseraElement, onFiles: (([URL]) -> Void)?) {
        self.element = element
        let node = element.node
        self.node = node
        self.onFiles = onFiles
        let value = node.string("value"), typed = node.typed
        let editing = InputState(node).map { typed?.editing ?? Editing($0) }
        _draft = State(initialValue: editing?.current.text ?? (typed?.value == value ? typed?.text : nil) ?? value)
        _editing = State(initialValue: editing)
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
        case "password": SecureField("", text: text, prompt: prompt).textContentType(content ?? .password)
        case "multiline": TextField("", text: text, prompt: prompt, axis: .vertical)
        case "range": slider
        case "date", "dateTime", "time": date
        case "file": files
        default:
            // Only prose is corrected, as in a browser.
            let isProse = ["", "text"].contains(node.string("kind"))
            #if os(iOS)
            TextField("", text: text, prompt: prompt)
                .keyboardType(keyboards[node.string("kind")] ?? .default)
                .textInputAutocapitalization(isProse ? .sentences : .never)
                .autocorrectionDisabled(!isProse)
                .textContentType(content)
            #else
            TextField("", text: text, prompt: prompt).autocorrectionDisabled(!isProse).textContentType(content)
            #endif
        }
    }

    private var prompt: Text {
        let words = Text(verbatim: node.string("placeholder"))
        return element.style.placeholderColor.map { words.foregroundStyle($0.color) } ?? words
    }

    private var takesText: Bool { node.takesText }
    private var isLocked: Bool { node.isLocked }

    #if os(iOS)
    private let keyboards: [String: UIKeyboardType] = ["email": .emailAddress, "url": .URL, "number": .decimalPad]
    #endif

    /// What the system may fill in, from the web's word for it.
    #if os(iOS)
    private var content: UITextContentType? {
        switch node.string("autocomplete") {
        case "username": .username
        case "email": .emailAddress
        case "current-password": .password
        case "new-password": .newPassword
        case "one-time-code": .oneTimeCode
        default: nil
        }
    }
    #else
    private var content: NSTextContentType? {
        switch node.string("autocomplete") {
        case "username": .username
        case "email": .emailAddress
        case "current-password": .password
        case "new-password": .newPassword
        case "one-time-code": .oneTimeCode
        default: nil
        }
    }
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
        FieldRoom {
            control.focused($focused)
            if takesText, node.string("kind") != "multiline" {
                Text(verbatim: FieldRoom.letters).lineLimit(1).fixedSize().hidden()
            }
        }
            // Its style paints the field.
            .textFieldStyle(.plain)
            .modifier(Ambient(text: element.textStyle, host: node.host))
            .padding(element.style.arrangement.inset)
            .frame(maxWidth: .infinity, maxHeight: .infinity)
            // All of the field takes a tap, not only its line of text.
            .background {
                if takesText, !isLocked { Color.clear.contentShape(.rect).onTapGesture { focused = true } }
            }
            .onChange(of: focused) { _, value in
                if !value && editing == nil && node.string("kind") == "number" &&
                    node.props["value"] != nil && node.events.contains("change") { draft = node.string("value") }
                node.setHoldsFocus(value)
                node.emit(value ? "focus" : "blur")
                if node.command?.name == (value ? "focus" : "blur") { node.finish(["focused": value]) }
            }
            .onChange(of: node.command, initial: true) { _, command in
                guard let command, ["focus", "blur"].contains(command.name) else { return }
                let isWanted = command.name == "focus"
                if focused == isWanted { node.finish(["focused": isWanted]) } else { focused = isWanted }
            }
            .onChange(of: node.string("value")) { _, value in draft = value }
            .onChange(of: InputState(node)) { _, state in receive(state) }
            .onChange(of: Typed(text: draft, editing: editing, value: node.string("value"))) { node.typed = $1 }
            .onAppear {
                // The model may have moved on while the field was away.
                if editing != nil { receive(InputState(node)) }
                guard node.flag("autofocus"), !node.wasFocused else { return }
                node.wasFocused = true
                focused = true
            }
            .monospaced(node.flag("mono"))
            .submitLabel(returnKey)
            .onSubmit {
                if let editing { node.emit("commit", editing.current.payload) }
                else { node.emit("submit", ["value": draft]) }
            }
            .disabled(isLocked)
            .accessibilityLabelIfPresent(node.string("label"))
            .accessibilityHint(Text(verbatim: node.string("hint")))
    }
}

/// Holds a field. Where nothing gives it a width, HTML makes it 20 average letters wide whatever it holds.
private struct FieldRoom: Layout {
    static let letters = "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ"

    func sizeThatFits(proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) -> CGSize {
        guard subviews.count > 1 else { return subviews.first?.sizeThatFits(proposal) ?? .zero }
        let width = proposal.width.flatMap { $0 > 0 && $0.isFinite ? $0 : nil }
            ?? subviews[1].sizeThatFits(.unspecified).width * 20 / CGFloat(FieldRoom.letters.count)
        return CGSize(width: width, height: subviews[0].sizeThatFits(ProposedViewSize(width: width, height: proposal.height)).height)
    }

    func placeSubviews(in bounds: CGRect, proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) {
        for view in subviews { view.place(at: bounds.origin, proposal: ProposedViewSize(bounds.size)) }
    }

    func explicitAlignment(
        of guide: VerticalAlignment, in bounds: CGRect, proposal: ProposedViewSize, subviews: Subviews, cache: inout ()
    ) -> CGFloat? {
        subviews.first.map { bounds.minY + $0.dimensions(in: ProposedViewSize(bounds.size))[guide] }
    }
}
