import Foundation

enum WireError: Error {
    case invalidBatch, invalidOperation, unknownNode(Int), unsupportedElement(String)
    /// The script was built with another release of Tessera than this package.
    case otherVersion(script: Int, package: Int)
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
    case command(Command, Int)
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
/// the changes themselves to the main one. Keep one reader for one host: it remembers the styles it was sent.
public final class TesseraBatchReader {
    /// `WIRE_VERSION` in `src/native/wire.ts`.
    private static let version = 3
    /// The styles by the numbers the script gave them.
    private var sheets: [Int: StyleSheet] = [:]

    public init() {}

    public func read(_ json: String) throws -> TesseraBatch {
        guard let root = try JSONSerialization.jsonObject(with: Data(json.utf8)) as? [String: Any],
              let version = root["v"] as? Int
        else { throw WireError.invalidBatch }
        guard version == TesseraBatchReader.version
        else { throw WireError.otherVersion(script: version, package: TesseraBatchReader.version) }
        guard let sequence = root["seq"] as? Int, let operations = root["ops"] as? [Any]
        else { throw WireError.invalidBatch }
        let resets = root["reset"] as? Bool == true
        if resets { sheets = [:] }
        return TesseraBatch(sequence: sequence, resets: resets, operations: try operations.compactMap(operation))
    }

    /// Nil for a style, which is kept here and changes nothing by itself.
    private func operation(_ raw: Any) throws -> Operation? {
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
        case "command":
            let arguments = parts.count > 4 ? Value(json: parts[4]) : .null
            var command = Command(request: id, name: try part(3), arguments: arguments)
            if parts.count > 5 { command.patience = .milliseconds(try part(5, Int.self)) }
            return .command(command, try part(2))
        case "props":
            var props = try part(2, [String: Any].self).mapValues(Value.init(json:))
            guard let style = props.removeValue(forKey: "style") else { return .props(id, props, style: .keep) }
            return .props(id, props, style: .set(try sheet(style)))
        case "style":
            sheets[id] = StyleSheet(Value(json: try part(2, [String: Any].self)))
            return nil
        default: throw WireError.invalidOperation
        }
    }

    /// The style behind a prop: a number, or `{s, d}` with the values set while rendering. One written out whole
    /// works as well, which is for batches written by hand.
    private func sheet(_ style: Value) throws -> StyleSheet? {
        if style == .null { return nil }
        if style["e"] != nil { return StyleSheet(style) }
        guard let number = style.intValue ?? style["s"]?.intValue, let known = sheets[number]
        else { throw WireError.invalidOperation }
        return style["d"]?.objectValue.map { StyleSheet(known, setting: $0) } ?? known
    }
}
