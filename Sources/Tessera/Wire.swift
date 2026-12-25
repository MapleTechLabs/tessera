import Foundation

enum WireError: Error {
    case invalidBatch, invalidOperation, unknownNode(Int), unsupportedElement(String)
}

struct Batch: Decodable {
    let v: Int
    let seq: Int
    let reset: Bool?
    let ops: [Operation]

    var setsThemes: Bool {
        reset == true || ops.contains { if case .props(0, let values) = $0 { values["$themes"] != nil } else { false } }
    }
}

public enum Value: Decodable, Sendable {
    case string(String), number(Double), bool(Bool), null
    case object([String: Value]), array([Value])

    public init(from decoder: Decoder) throws {
        let c = try decoder.singleValueContainer()
        if c.decodeNil() { self = .null }
        else if let s = try? c.decode(String.self) { self = .string(s) }
        else if let b = try? c.decode(Bool.self) { self = .bool(b) }
        else if let n = try? c.decode(Double.self) { self = .number(n) }
        else if let o = try? c.decode([String: Value].self) { self = .object(o) }
        else { self = .array(try c.decode([Value].self)) }
    }

    public var doubleValue: Double? {
        if case .number(let n) = self { return n }
        return nil
    }

    public var cgFloatValue: CGFloat? {
        if case .number(let n) = self { return CGFloat(n) }
        return nil
    }

    public var intValue: Int? {
        if case .number(let n) = self { return Int(n) }
        return nil
    }

    public var stringValue: String? {
        if case .string(let s) = self { return s }
        return nil
    }

    public var boolValue: Bool? {
        if case .bool(let b) = self { return b }
        return nil
    }

    public var arrayValue: [Value]? {
        if case .array(let a) = self { return a }
        return nil
    }

    public var objectValue: [String: Value]? {
        if case .object(let o) = self { return o }
        return nil
    }
}

enum Operation: Decodable {
    case create(Int, String), text(Int, String), props(Int, [String: Value])
    case events(Int, [String]), insert(Int, Int, Int?), detach(Int), remove(Int), command(Int, Int)

    init(from decoder: Decoder) throws {
        var c = try decoder.unkeyedContainer()
        let op = try c.decode(String.self)
        let id = try c.decode(Int.self)
        switch op {
        case "create": self = .create(id, try c.decode(String.self))
        case "text": self = .text(id, try c.decode(String.self))
        case "props": self = .props(id, try c.decode([String: Value].self))
        case "events": self = .events(id, try c.decode([String].self))
        case "insert": self = .insert(id, try c.decode(Int.self), try c.decodeIfPresent(Int.self))
        case "detach": self = .detach(id)
        case "remove": self = .remove(id)
        case "command":
            self = .command(id, try c.decode(Int.self))
            _ = try c.decode(String.self)
            _ = try c.decode(Value.self)
        default: throw WireError.invalidOperation
        }
        guard c.isAtEnd else { throw WireError.invalidOperation }
    }
}

public enum Tag: Hashable, Sendable {
    case root
    case literal
    case box
    case text
    case pressable
    case image
    case input
    case custom(String)

    public init(rawValue: String) {
        switch rawValue {
        case "#root": self = .root
        case "#text": self = .literal
        case "ts:box": self = .box
        case "ts:text": self = .text
        case "ts:pressable": self = .pressable
        case "ts:image": self = .image
        case "ts:input": self = .input
        default: self = .custom(rawValue)
        }
    }

    public var rawValue: String {
        switch self {
        case .root: return "#root"
        case .literal: return "#text"
        case .box: return "ts:box"
        case .text: return "ts:text"
        case .pressable: return "ts:pressable"
        case .image: return "ts:image"
        case .input: return "ts:input"
        case .custom(let name): return name
        }
    }
}

public struct Node: Identifiable, Sendable {
    public let id: Int
    public let tag: Tag
    public var props: [String: Value] = [:]
    public var events: [String] = []
    public var text = ""
    public var children: [Int] = []
    public var parent: Int?
    /// The last batch that changed this node or anything inside it.
    var version = 0

    public func string(_ key: String) -> String {
        if case .string(let value) = props[key] { return value }
        return ""
    }

    public func flag(_ key: String) -> Bool {
        if case .bool(true) = props[key] { return true }
        return false
    }

    public func number(_ key: String) -> Double? {
        if case .number(let value) = props[key] { return value }
        return nil
    }

    public func int(_ key: String) -> Int? {
        if case .number(let value) = props[key] { return Int(value) }
        return nil
    }

    public func length(_ key: String) -> CGFloat? {
        if case .number(let value) = props[key], value > 0 { return CGFloat(value) }
        return nil
    }
}

/// A value snapshot. Only publish it after the whole batch has been applied successfully.
struct Tree {
    var nodes = [0: Node(id: 0, tag: .root)]
    var sequence = 0
    /// The nodes the current batch has changed so far.
    private var touched = Set<Int>()

    func lookup(_ id: Int) throws -> Node {
        guard let node = nodes[id] else { throw WireError.unknownNode(id) }
        return node
    }

    func children(of node: Node) -> [Node] { node.children.compactMap { nodes[$0] } }

    /// Marks nodes, and every node around them, as changed by the current batch.
    mutating func touch(_ ids: some Sequence<Int>) {
        for id in ids {
            var next: Int? = id
            while let id = next, let node = nodes[id], node.version != sequence {
                nodes[id]?.version = sequence
                next = node.parent
            }
        }
    }

    private mutating func detach(_ id: Int) throws {
        guard id != 0 else { throw WireError.invalidOperation }
        if let parent = try lookup(id).parent {
            touched.insert(parent)
            nodes[parent]?.children.removeAll { $0 == id }
            nodes[id]?.parent = nil
        }
    }

    private mutating func remove(_ id: Int) {
        if let node = nodes.removeValue(forKey: id) {
            for child in node.children { remove(child) }
        }
    }

    mutating func apply(_ batch: Batch) throws -> Set<Int> {
        var commands = Set<Int>()
        for op in batch.ops {
            switch op {
            case let .create(id, name):
                guard id > 0, nodes[id] == nil else { throw WireError.invalidOperation }
                let tag = Tag(rawValue: name)
                guard tag != .root else { throw WireError.unsupportedElement(name) }
                nodes[id] = Node(id: id, tag: tag)
                touched.insert(id)
            case let .text(id, text):
                guard try lookup(id).tag == .literal else { throw WireError.invalidOperation }
                nodes[id]?.text = text
                touched.insert(id)
            case let .props(id, values):
                _ = try lookup(id)
                touched.insert(id)
                for (key, value) in values {
                    if case .null = value { nodes[id]?.props[key] = nil }
                    else { nodes[id]?.props[key] = value }
                }
            case let .events(id, names):
                _ = try lookup(id)
                nodes[id]?.events = names
                touched.insert(id)
            case let .insert(parent, id, before):
                var ancestor: Int? = parent
                while let current = ancestor {
                    guard current != id else { throw WireError.invalidOperation }
                    ancestor = try lookup(current).parent
                }
                try detach(id)
                var children = try lookup(parent).children
                if let before {
                    guard let index = children.firstIndex(of: before) else { throw WireError.invalidOperation }
                    children.insert(id, at: index)
                } else { children.append(id) }
                nodes[parent]?.children = children
                touched.insert(parent)
                nodes[id]?.parent = parent
            case .detach(let id): try detach(id)
            case .remove(let id):
                guard batch.reset != true else { throw WireError.invalidOperation }
                try detach(id)
                remove(id)
            case let .command(request, id):
                _ = try lookup(id)
                guard commands.insert(request).inserted else { throw WireError.invalidOperation }
            }
        }
        sequence = batch.seq
        touch(touched)
        touched = []
        return commands
    }
}
