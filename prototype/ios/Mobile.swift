import SwiftUI

@main
struct TesseraMobile: App {
    @StateObject private var host = Host(resources: Bundle.main.resourceURL!)

    var body: some Scene {
        WindowGroup {
            Comparison(host: host)
                .preferredColorScheme(host.frame.dark ? .dark : .light)
        }
    }
}

struct Comparison: View {
    @ObservedObject var host: Host

    var body: some View {
        if let state = host.frame.shell {
            AdaptiveWindow(host: host, state: state)
        } else {
            MobileWindow(host: host)
                .safeAreaInset(edge: .bottom, spacing: 0) {
                    if host.shell.allowsComparison && !host.frame.modal {
                        Button("Use native controls", systemImage: "iphone") {
                            host.dispatch("presentation:embedded")
                        }
                        .font(.subheadline).frame(maxWidth: .infinity, minHeight: 44)
                        .background(.bar)
                    }
                }
        }
    }
}

struct MobileWindow: View {
    @ObservedObject var host: Host
    @State private var documentHeight: CGFloat = 0

    var body: some View {
        ZStack {
            // The keyboard changes the scroll viewport, not the layout class of the document.
            GeometryReader { paper in
                Color.clear.onChange(of: paper.size.height, initial: true) { _, h in documentHeight = h }
            }
            .ignoresSafeArea(.keyboard)

            GeometryReader { area in
                ScrollViewReader { reader in
                    ScrollView(.vertical) {
                        Surface(host: host)
                            .frame(width: area.size.width, height: max(documentHeight, area.size.height, host.frame.minHeight))
                            .id("surface")
                    }
                    .scrollBounceBehavior(.basedOnSize)
                    .scrollDismissesKeyboard(.interactively)
                    .onChange(of: area.size.height) { _, _ in
                        reader.scrollTo("surface", anchor: host.frame.modal ? .top : .bottom)
                    }
                    .onChange(of: host.frame.modal) { _, open in
                        if open { reader.scrollTo("surface", anchor: .top) }
                    }
                }
            }
        }
        .background(Color(host.frame.parts.first.map { host.rgba($0.value.fill) } ?? 0).ignoresSafeArea())
        .onKeyPress(keys: [.upArrow, .downArrow, .escape, .tab]) { key in
            guard host.frame.modal else { return .ignored }
            switch key.key {
            case .upArrow: host.dispatch("key:ArrowUp")
            case .downArrow: host.dispatch("key:ArrowDown")
            case .tab: host.dispatch("key:Tab")
            default: host.dispatch("key:Escape")
            }
            return .handled
        }
    }
}
