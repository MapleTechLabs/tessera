import SwiftUI

/// The host only decodes keys it recognizes. An older client can skip new optional hints.
struct PresentationHints: Decodable {
    enum Mode: String, Decodable { case adaptive, system, custom }
    enum Title: String, Decodable { case automatic, large, inline }
    enum VisibilityHint: String, Decodable { case automatic, visible, hidden }
    enum Height: String, Decodable { case medium, large }
    var mode: Mode?
    var title: Title?
    var symbol: String?
    var background: VisibilityHint?
    var heights: [Height]?
    var indicator: VisibilityHint?

    enum CodingKeys: String, CodingKey {
        case mode = "tessera.presentation"
        case symbol = "apple.symbol"
        case title = "apple.navigationTitle"
        case background = "apple.toolbarBackground"
        case heights = "apple.detents"
        case indicator = "apple.dragIndicator"
    }

    init() {}

    init(from decoder: Decoder) throws {
        let data = try decoder.container(keyedBy: CodingKeys.self)
        mode = try data.decodeIfPresent(Mode.self, forKey: .mode)
        // Newer senders can add hint values without erasing a required presentation.
        title = try? data.decode(Title.self, forKey: .title)
        symbol = try? data.decode(String.self, forKey: .symbol)
        background = try? data.decode(VisibilityHint.self, forKey: .background)
        heights = try? data.decode([Height].self, forKey: .heights)
        indicator = try? data.decode(VisibilityHint.self, forKey: .indicator)
    }

    var titleMode: NavigationBarItem.TitleDisplayMode {
        switch title {
        case .large: return .large
        case .inline: return .inline
        default: return .automatic
        }
    }

    func visibility(_ hint: VisibilityHint?) -> Visibility {
        switch hint {
        case .visible: return .visible
        case .hidden: return .hidden
        default: return .automatic
        }
    }

    var detents: Set<PresentationDetent> {
        Set((heights ?? [.large]).map { $0 == .large ? .large : .medium })
    }
}

/// Static controls arrive once. Dynamic selection, text and values come from the player.
struct LinkedShell: Decodable {
    struct Tab: Decodable, Identifiable {
        let id, label, icon: String
        var symbol: String {
            switch icon {
            case "messages": return "bubble.left.and.bubble.right"
            case "paintbrush": return "paintbrush"
            case "keyboard": return "keyboard"
            default: return "circle"
            }
        }
    }
    struct Bar: Decodable { let tabs: [Tab]; let annotations: PresentationHints? }
    struct Screen: Decodable {
        let key, title: String
        let annotations: PresentationHints?
        let sections: [Group]
    }
    struct Group: Decodable {
        enum Kind: String, Decodable { case region, switches, values }
        let kind: Kind
        let name, title: String?
        let items: [Preference]?
        let rows: [Row]?
    }
    struct Row: Decodable { let label, value: String }
    struct Preference: Decodable { let key, label: String; let annotations: PresentationHints? }
    struct Palette: Decodable { let title, placeholder: String; let annotations: PresentationHints? }
    let bar: Bar
    let screens: [Screen]
    let palette: Palette

    let mode: PresentationHints.Mode
    var usesSystem: Bool { mode != .custom }
    var allowsComparison: Bool { mode == .adaptive }
}
