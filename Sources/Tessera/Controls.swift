import SwiftUI

/// The system's own controls, for the elements of `src/native/controls.ts`. An app may register its own view for any.
@MainActor
enum Controls {
    static let renderers: [String: TesseraHost.Renderer] = views.mapValues { view in
        // Their own look has no use for the padding of a style, so it goes around it.
        { element in AnyView(view(element).padding(element.style.arrangement.inset)) }
    }

    private static let views: [String: TesseraHost.Renderer] = [
        "ts:button": { AnyView(ButtonView(element: $0)) },
        "ts:picker": { AnyView(PickerView(element: $0)) },
        "ts:rows": { AnyView(RowsView(element: $0)) },
        "ts:row": { AnyView(RowView(element: $0)) },
        "ts:toggle": { AnyView(ToggleView(element: $0)) },
        "ts:stepper": { AnyView(StepperView(element: $0)) },
        "ts:confirm": { AnyView(ConfirmView(element: $0)) },
    ]

    /// How long a control shows what someone chose before the script has. One that turns it down is shown right again.
    static let patience = Duration.seconds(1)

    /// Behind a group of rows, and behind a control that is as wide as one.
    static var ground: Color {
        #if os(iOS)
        Color(.secondarySystemBackground)
        #else
        Color(.controlBackgroundColor)
        #endif
    }

    static var pressed: Color {
        #if os(iOS)
        Color(.tertiarySystemFill)
        #else
        Color(.quaternaryLabelColor)
        #endif
    }

    static let corner: CGFloat = 24
}

extension TesseraNode {
    /// Has a press felt, then does what it does.
    func pressFelt() {
        if let feedback = pressFeedback { host?.feedback?(feedback) }
        press()
    }

    var choices: [TesseraNode] { children.filter { $0.tag == "ts:choice" } }
    var chosen: Int? { choices.firstIndex { $0.flag("selected") } }
}

extension TesseraElement {
    /// Whether it only holds the place of something that is still loading.
    fileprivate var isBlank: Bool { textStyle.bars != nil }
}

/// The app's own face at one of a control's sizes, which follows the text size someone set.
private struct ControlType: ViewModifier {
    let element: TesseraElement
    let size: CGFloat
    let weight: Int
    private let scale = TextScale()

    init(_ element: TesseraElement, size: CGFloat, weight: Int = 500) {
        (self.element, self.size, self.weight) = (element, size, weight)
    }

    func body(content: Content) -> some View {
        var text = TesseraTextStyle(size: size, weight: weight)
        text.font = element.textStyle.font
        return content.font(Typeface(text: text, scale: scale.wrappedValue, host: element.node.host).font)
    }
}

private struct ButtonView: View {
    let element: TesseraElement

    var body: some View {
        styled
            .disabled(element.isDisabled || element.isBlank)
            .redacted(reason: element.isBlank ? .placeholder : [])
            .accessibilityLabelIfPresent(element.string("label"))
    }

    // The script leaves out a default, such as `filled` and `large`.
    @ViewBuilder private var styled: some View {
        switch element.string("look") {
        case "plain": button.buttonStyle(.borderless)
        case "bordered": button.buttonStyle(.bordered)
        default: button.buttonStyle(.borderedProminent)
        }
    }

    private var button: some View {
        let words = element.string("words")
        return Button(role: element.string("role") == "destructive" ? .destructive : nil) { element.node.pressFelt() } label: {
            let symbol = element.string("symbol"), trailing = element.string("trailingSymbol")
            HStack(spacing: 6) {
                if element.bool("busy") { ProgressView() } else if !symbol.isEmpty { Image(systemName: symbol) }
                if !words.isEmpty { Text(verbatim: words).lineLimit(1) }
                if !trailing.isEmpty { Image(systemName: trailing) }
            }
            .modifier(ControlType(element, size: 15))
            .frame(maxWidth: element.bool("wide") ? .infinity : nil)
        }
        .buttonBorderShape(words.isEmpty ? .circle : .capsule)
        .controlSize(element.string("size") == "small" ? .regular : .large)
    }
}

/// The system's picker over the `choice`s of an element. One shows at once, before the script has drawn it.
struct OptionPicker: View {
    let node: TesseraNode
    /// By their ids, since the choices may change places meanwhile.
    @State private var told = Told<Int>()

    var body: some View {
        let choices = node.choices
        let chosen = choices.first { $0.flag("selected") }?.id
        let shown = choices.first { $0.id == told.last }?.id ?? chosen
        Picker(selection: Binding { shown ?? -1 } set: { id in
            guard id != shown, let choice = choices.first(where: { $0.id == id }) else { return }
            told.add(id)
            choice.press()
        }) {
            ForEach(choices) { choice in
                let symbol = choice.string("symbol")
                if symbol.isEmpty { Text(verbatim: choice.string("label")).tag(choice.id) }
                else { Label(choice.string("label"), systemImage: symbol).tag(choice.id) }
            }
        } label: {
            Text(verbatim: node.string("label"))
        }
        .onChange(of: chosen) { _, id in if !told.takesBack(id) { told = Told() } }
        .onChange(of: choices.map(\.id)) { _, ids in if let id = told.last, !ids.contains(id) { told = Told() } }
        .task(id: told) {
            if told.last != nil, (try? await Task.sleep(for: Controls.patience)) != nil { told = Told() }
        }
    }
}

private struct PickerView: View {
    let element: TesseraElement

    var body: some View {
        styled
            .disabled(element.isDisabled || element.isBlank)
            .redacted(reason: element.isBlank ? .placeholder : [])
    }

    @ViewBuilder private var styled: some View {
        let choices = element.node.choices
        // About what fits side by side on the narrowest phone.
        let isShort = choices.count <= 5 && (choices.map { $0.string("label").count }.max() ?? 0) * choices.count <= 36
        if isShort {
            OptionPicker(node: element.node).pickerStyle(.segmented).labelsHidden().frame(maxWidth: .infinity)
        } else {
            HStack {
                Text(verbatim: element.string("label")).modifier(ControlType(element, size: 16))
                Spacer()
                OptionPicker(node: element.node).pickerStyle(.menu).labelsHidden()
            }
            .padding(.leading, 16).padding(.trailing, 4).frame(minHeight: 48)
            .background(Controls.ground, in: .rect(cornerRadius: Controls.corner))
        }
    }
}

/// Rows in one rounded group, as in the system's settings.
private struct RowsView: View {
    let element: TesseraElement

    var body: some View {
        let rows = element.node.children
        VStack(spacing: 0) {
            ForEach(rows) { row in
                ElementView(node: row).frame(maxWidth: .infinity)
                if row !== rows.last {
                    Divider().padding(.leading, row.string("symbol").isEmpty ? 16 : 54)
                }
            }
        }
        .environment(\.isInRows, true)
        .background(Controls.ground)
        .clipShape(.rect(cornerRadius: Controls.corner))
        .accessibilityElement(children: .contain)
        .accessibilityLabelIfPresent(element.string("label"))
    }
}

extension EnvironmentValues {
    /// Whether a group of rows around it has the background already.
    @Entry fileprivate var isInRows = false
}

/// The words of a row, over its explanation.
private struct RowWords: View {
    let element: TesseraElement

    var body: some View {
        let detail = element.string("detail")
        VStack(alignment: .leading, spacing: 2) {
            Text(verbatim: element.string("label")).modifier(ControlType(element, size: 16)).foregroundStyle(.primary)
            if !detail.isEmpty {
                Text(verbatim: detail).modifier(ControlType(element, size: 14, weight: 400)).foregroundStyle(.secondary)
            }
        }
        .multilineTextAlignment(.leading)
        .frame(maxWidth: .infinity, alignment: .leading)
        .redacted(reason: element.isBlank ? .placeholder : [])
    }
}

private struct RowView: View {
    let element: TesseraElement

    var body: some View {
        let symbol = element.string("symbol"), leadsOn = element.string("kind") == "next"
        Button {
            if !leadsOn { element.play(.selection) }
            element.node.press()
        } label: {
            HStack(spacing: 12) {
                if !symbol.isEmpty { Image(systemName: symbol).foregroundStyle(.tint).frame(width: 26) }
                RowWords(element: element)
                if leadsOn {
                    Image(systemName: "chevron.forward").font(.footnote.weight(.semibold)).foregroundStyle(.tertiary)
                } else {
                    Image(systemName: "checkmark").fontWeight(.semibold).foregroundStyle(.tint)
                        .opacity(element.isSelected ? 1 : 0)
                }
            }
            .padding(.horizontal, 16).padding(.vertical, 12).frame(minHeight: 48)
            .contentShape(.rect)
        }
        .buttonStyle(Lit())
        .disabled(element.isDisabled || element.isBlank)
        .accessibilityAddTraits(element.isSelected ? .isSelected : [])
    }

    private struct Lit: ButtonStyle {
        @Environment(\.isEnabled) private var isEnabled

        func makeBody(configuration: Configuration) -> some View {
            configuration.label.opacity(isEnabled ? 1 : 0.4)
                .background(Controls.pressed.opacity(configuration.isPressed ? 1 : 0))
        }
    }
}

private struct ToggleView: View {
    let element: TesseraElement
    @Environment(\.isInRows) private var isInRows
    @State private var told = Told<Bool>()

    var body: some View {
        let isOn = element.bool("checked")
        Toggle(isOn: Binding { told.last ?? isOn } set: { next in
            told.add(next)
            element.emit("change", ["checked": next])
        }) {
            RowWords(element: element)
        }
        .toggleStyle(.switch)
        .onChange(of: isOn) { _, isOn in if !told.takesBack(isOn) { told = Told() } }
        .task(id: told) {
            if told.last != nil, (try? await Task.sleep(for: Controls.patience)) != nil { told = Told() }
        }
        .disabled(element.isDisabled || element.isBlank)
        .padding(.horizontal, 16).padding(.vertical, 10).frame(maxWidth: .infinity)
        .background(isInRows ? .clear : Controls.ground, in: .rect(cornerRadius: Controls.corner))
    }
}

/// A count with the system's stepper. The script says what the next one is.
private struct StepperView: View {
    let element: TesseraElement

    var body: some View {
        let count = element.int("count") ?? 0
        let most = element.int("most") ?? .max
        HStack(spacing: 12) {
            Text(verbatim: "\(count)").modifier(ControlType(element, size: 18, weight: 600))
                .monospacedDigit().contentTransition(.numericText())
            Stepper {
                Text(verbatim: element.string("label"))
            } onIncrement: {
                if count < most { element.emit("add") }
            } onDecrement: {
                if count > 0 { element.emit("remove") }
            }
            .labelsHidden()
        }
        .animation(.snappy, value: count)
        .onChange(of: count) { element.play(.selection) }
        .disabled(element.isDisabled || element.isBlank)
        .redacted(reason: element.isBlank ? .placeholder : [])
        .accessibilityElement(children: .combine)
        .accessibilityLabelIfPresent(element.string("label"))
        .accessibilityValue(Text(verbatim: "\(count)"))
    }
}

/// The system's alert. It closes as someone answers, though the script may still be busy with the answer.
private struct ConfirmView: View {
    let element: TesseraElement
    @State private var isAnswered = false

    var body: some View {
        let isOpen = element.bool("open"), cancel = element.string("cancel")
        Color.clear
            .frame(width: 0, height: 0)
            .alert(Text(verbatim: element.string("title")), isPresented: .constant(isOpen && !isAnswered)) {
                Button(role: element.bool("destructive") ? .destructive : nil) {
                    isAnswered = true
                    element.emit("confirm")
                } label: {
                    Text(verbatim: element.string("action"))
                }
                Button(role: .cancel) {
                    isAnswered = true
                    element.emit("dismiss")
                } label: {
                    if cancel.isEmpty { Text("Cancel") } else { Text(verbatim: cancel) }
                }
            } message: {
                Text(verbatim: element.string("detail"))
            }
            .onChange(of: isOpen) { isAnswered = false }
            .tesseraPlacement(.none)
    }
}

/// Puts a page's `search` in the system's bar. It stands beside the page, which it would otherwise make anew.
struct SearchHome: View {
    let page: TesseraNode
    let inherited: TesseraInherited
    private let resolver = TesseraResolver()

    init(page: TesseraNode, inherited: TesseraInherited) { (self.page, self.inherited) = (page, inherited) }

    var body: some View { if let field = page.searchField(in: inherited, resolver) { SearchView(node: field) } }
}

/// What the script was told and has not repeated yet, the earliest first. A late answer must not undo what was typed
/// or chosen since.
struct Told<Value: Equatable>: Equatable {
    private var values: [Value] = []
    var last: Value? { values.last }

    mutating func add(_ value: Value) { values.append(value) }

    /// Whether the script only repeats what it was told. What it was told after that is still on its way.
    mutating func takesBack(_ value: Value?) -> Bool {
        guard let known = values.firstIndex(where: { $0 == value }) else { return false }
        values.removeSubrange(...known)
        return true
    }

    /// Nothing came for a while. Unless the script is at the newest text its answers are only late, and still count.
    mutating func settle(at value: Value) { if last == value { self = Told() } }
}

/// What is typed shows at once, before the script knows of it.
private struct SearchView: View {
    let node: TesseraNode
    @State private var typed = ""
    @State private var told = Told<String>()

    var body: some View {
        let value = node.string("value")
        Color.clear
            .frame(width: 0, height: 0)
            .searchable(text: $typed, placement: placement, prompt: Text(verbatim: node.string("placeholder")))
            .autocorrectionDisabled()
            .onSubmit(of: .search) { node.emit("submit", ["value": typed]) }
            .onChange(of: typed) { _, text in
                guard text != told.last ?? node.string("value") else { return }
                told.add(text)
                node.emit("change", ["value": text])
            }
            .onChange(of: value, initial: true) { _, text in
                if !told.takesBack(text) { (told, typed) = (Told(), text) }
            }
            // The page made another field, which keeps this view so that the bar does not move.
            .onChange(of: node.id) { (told, typed) = (Told(), node.string("value")) }
            // The script may take several in one turn and repeat only the last.
            .task(id: told) {
                if told.last != nil, (try? await Task.sleep(for: Controls.patience)) != nil { told.settle(at: node.string("value")) }
            }
    }

    private var placement: SearchFieldPlacement {
        #if os(iOS)
        .navigationBarDrawer(displayMode: node.flag("stays") ? .always : .automatic)
        #else
        .toolbar
        #endif
    }
}
