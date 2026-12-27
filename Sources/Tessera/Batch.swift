import Foundation

enum WireError: Error {
    case invalidBatch, invalidOperation, unknownNode(Int), unsupportedElement(String)
}

/// One change to the tree. `src/native/wire.ts` describes them.
enum Operation: Sendable {
    case create(Int, tag: String)
    case text(Int, String)
    case props(Int, [String: Value], style: StyleChange)
    case events(Int, Set<String>)
    case insert(parent: Int, child: Int, before: Int?)
    case detach(Int)
    case remove(Int)
    case command(request: Int, Int)
}

enum StyleChange: Sendable {
    case keep
    case set(StyleSheet?)
}

/// Everything one flush of the script changed, read and ready for `TesseraHost.apply`.
public struct TesseraBatch: Sendable {
    let sequence: Int
    let resets: Bool
    let operations: [Operation]

    var changesThemes: Bool {
        operations.contains { if case .props(0, let props, _) = $0 { props["$themes"] != nil } else { false } }
    }
}

/// Reads batches. It belongs to no actor, so a script can read its batches on its own thread and leave only
/// the changes themselves to the main one. Keep one reader for one host: equal styles become one sheet.
public final class TesseraBatchReader {
    private var sheets: [Value: StyleSheet] = [:]

    public init() {}

    public func read(_ json: String) throws -> TesseraBatch {
        guard let root = try JSONSerialization.jsonObject(with: Data(json.utf8)) as? [String: Any],
              root["v"] as? Int == 2, let sequence = root["seq"] as? Int, let operations = root["ops"] as? [Any]
        else { throw WireError.invalidBatch }
        return TesseraBatch(
            sequence: sequence, resets: root["reset"] as? Bool == true, operations: try operations.map(operation)
        )
    }

    private func operation(_ raw: Any) throws -> Operation {
        guard let parts = raw as? [Any], parts.count > 1, let name = parts[0] as? String, let id = parts[1] as? Int
        else { throw WireError.invalidOperation }
        func part<T>(_ index: Int, _ type: T.Type = T.self) throws -> T {
            guard index < parts.count, let part = parts[index] as? T else { throw WireError.invalidOperation }
            return part
        }
        switch name {
        case "create": return .create(id, tag: try part(2))
        case "text": return .text(id, try part(2))
        case "events": return .events(id, Set(try part(2, [String].self)))
        case "insert":
            let isLast = parts.count < 4 || parts[3] is NSNull
            return .insert(parent: id, child: try part(2), before: isLast ? nil : try part(3, Int.self))
        case "detach": return .detach(id)
        case "remove": return .remove(id)
        case "command": return .command(request: id, try part(2))
        case "props":
            var props = try part(2, [String: Any].self).mapValues(Value.init(json:))
            guard let style = props.removeValue(forKey: "style") else { return .props(id, props, style: .keep) }
            return .props(id, props, style: .set(sheet(style)))
        default: throw WireError.invalidOperation
        }
    }

    private func sheet(_ style: Value) -> StyleSheet? {
        if style == .null { return nil }
        if let known = sheets[style] { return known }
        let sheet = StyleSheet(style)
        // A value set while rendering, such as how far a bar is, makes a new style each time.
        if style["d"] == nil { sheets[style] = sheet }
        return sheet
    }
}
