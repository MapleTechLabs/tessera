import SwiftUI

struct AdaptiveWindow: View {
    @ObservedObject var host: Host
    let state: ShellState
    @Environment(\.accessibilityReduceMotion) private var reduced

    var body: some View {
        TabView(selection: Binding(get: { state.page }, set: { id in
            if id != host.frame.shell?.page { host.dispatch("click:" + id) }
        })) {
            ForEach(host.shell.bar.tabs) { tab in
                NavigationStack {
                    if tab.id == state.page, let screen = host.shell.screens.first(where: { $0.key == tab.id }) {
                        page(screen)
                    }
                }
                .tabItem { Label(tab.label, systemImage: tab.symbol) }
                .tag(tab.id)
            }
        }
        .sheet(isPresented: Binding(get: { host.frame.modal }, set: { visible in
            if !visible && host.frame.modal { host.dispatch("click:close") }
        })) {
            CommandsSheet(host: host)
        }
        .tint(Color(state.accent))
        .onChange(of: reduced, initial: true) { _, value in host.dispatch(value ? "system:reduce" : "system:full") }
        .transaction { if state.reduce { $0.disablesAnimations = true } }
    }

    private func page(_ screen: LinkedShell.Screen) -> some View {
        let hints = screen.annotations ?? PresentationHints()
        return Form {
            ForEach(screen.sections.indices, id: \.self) { i in
                let group = screen.sections[i]
                Section {
                    switch group.kind {
                    case .region:
                        if let name = group.name { region(name) }
                    case .switches:
                        ForEach(group.items ?? [], id: \.key) { preference($0) }
                    case .values:
                        ForEach(group.rows ?? [], id: \.label) { item in
                            LabeledContent(item.label, value: item.value)
                        }
                    }
                } header: {
                    if let title = group.title { Text(title) }
                }
            }
        }
        .scrollDismissesKeyboard(.interactively)
        .navigationTitle(screen.title)
        .navigationBarTitleDisplayMode(hints.titleMode)
        .toolbarBackground(hints.visibility(hints.background), for: .navigationBar)
        .toolbar {
            if host.shell.allowsComparison {
                ToolbarItem(placement: .topBarLeading) {
                    Button("Use custom controls", systemImage: "rectangle.2.swap") {
                        host.dispatch("presentation:custom")
                    }
                }
            }
            ToolbarItem(placement: .topBarTrailing) {
                Button(host.shell.palette.title, systemImage: "command") { host.dispatch("click:commands") }
                    .keyboardShortcut("k", modifiers: .command)
            }
        }
    }

    private func preference(_ item: LinkedShell.Preference) -> some View {
        let binding = Binding(
            get: { host.frame.shell?.values[item.key] ?? false },
            set: { value in
                if value != host.frame.shell?.values[item.key] { host.dispatch("click:" + item.key) }
            }
        )
        return Toggle(isOn: binding) {
            Group {
                if let symbol = item.annotations?.symbol { Label(item.label, systemImage: symbol) }
                else { Text(item.label) }
            }
            .frame(maxWidth: .infinity, minHeight: 44, alignment: .leading)
            .contentShape(Rectangle())
            .onTapGesture { binding.wrappedValue.toggle() }
        }
        .disabled(state.locked.contains(item.key))
    }

    // Only the active tab measures and renders its embedded regions.
    @ViewBuilder private func region(_ name: String) -> some View {
        let height = host.frame.parts.lazy.map(\.value).filter { $0.region == name }.map { $0.y + $0.h }.max() ?? 0
        if height > 0 {
            Surface(host: host, region: name)
                .frame(height: height)
                .padding(.top, name == "themes" ? 9 : 0)
                .listRowInsets(EdgeInsets())
                .listRowBackground(Color.clear)
                .listRowSeparator(.hidden)
        }
    }
}

private struct CommandsSheet: View {
    @ObservedObject var host: Host
    @FocusState private var editing: Bool

    var body: some View {
        let palette = host.shell.palette
        let hints = palette.annotations ?? PresentationHints()
        let results = host.frame.shell?.results ?? []
        NavigationStack {
            List {
                ZStack(alignment: .leading) {
                    Text(host.frame.shell?.completion ?? "")
                        .foregroundStyle(.tertiary).allowsHitTesting(false).accessibilityHidden(true)
                    TextField(palette.placeholder, text: Binding(
                        get: { host.frame.shell?.query ?? "" },
                        set: { host.dispatch("query:" + $0) }
                    ))
                    .autocorrectionDisabled().textInputAutocapitalization(.never)
                    .focused($editing).submitLabel(.go).onSubmit { host.dispatch("key:Enter") }
                    .onKeyPress(.downArrow) { host.dispatch("key:ArrowDown"); return .handled }
                    .onKeyPress(.upArrow) { host.dispatch("key:ArrowUp"); return .handled }
                    .onKeyPress(.tab) { host.dispatch("key:Tab"); return .handled }
                    .onKeyPress(.escape) { host.dispatch("key:Escape"); return .handled }
                }
                if results.isEmpty {
                    Text("No matching commands").foregroundStyle(.secondary)
                }
                ForEach(results.indices, id: \.self) { i in
                    Button { host.dispatch("click:row:\(i)") } label: {
                        HStack {
                            Text(results[i])
                            Spacer()
                            if i == host.frame.shell?.current {
                                Image(systemName: "return").foregroundStyle(.secondary)
                            }
                        }
                    }
                }
            }
            .navigationTitle(palette.title)
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Cancel") { host.dispatch("click:close") }
                }
            }
        }
        .presentationDetents(hints.detents)
        .presentationDragIndicator(hints.visibility(hints.indicator))
        .onAppear { editing = true }
    }
}
