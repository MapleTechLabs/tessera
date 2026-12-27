import Foundation

/// One JSON value of the script: a prop, a style value or part of one.
public enum Value: Hashable, Sendable {
    case string(String), number(Double), bool(Bool), null
    case object([String: Value]), array([Value])

    /// Takes what `JSONSerialization` read.
    init(json: Any) {
        switch json {
        case let text as String: self = .string(text)
        case let number as NSNumber:
            self = CFGetTypeID(number) == CFBooleanGetTypeID() ? .bool(number.boolValue) : .number(number.doubleValue)
        case let list as [Any]: self = .array(list.map(Value.init(json:)))
        case let fields as [String: Any]: self = .object(fields.mapValues(Value.init(json:)))
        default: self = .null
        }
    }

    /// The same as Foundation and JavaScriptCore take it.
    var json: Any {
        switch self {
        case .string(let text): text
        case .number(let number): number
        case .bool(let flag): flag
        case .null: NSNull()
        case .object(let fields): fields.mapValues(\.json)
        case .array(let list): list.map(\.json)
        }
    }

    /// A field of an object. Nil where there is none, or where it is null.
    public subscript(key: String) -> Value? {
        guard case .object(let fields) = self, let value = fields[key], value != .null else { return nil }
        return value
    }

    public var doubleValue: Double? {
        if case .number(let number) = self { return number }
        return nil
    }

    public var cgFloatValue: CGFloat? { doubleValue.map { CGFloat($0) } }
    public var intValue: Int? { doubleValue.flatMap { Int(exactly: $0.rounded(.towardZero)) } }

    public var stringValue: String? {
        if case .string(let text) = self { return text }
        return nil
    }

    public var boolValue: Bool? {
        if case .bool(let flag) = self { return flag }
        return nil
    }

    public var arrayValue: [Value]? {
        if case .array(let list) = self { return list }
        return nil
    }

    public var objectValue: [String: Value]? {
        if case .object(let fields) = self { return fields }
        return nil
    }
}

extension Value: ExpressibleByStringLiteral, ExpressibleByFloatLiteral, ExpressibleByIntegerLiteral,
    ExpressibleByBooleanLiteral, ExpressibleByNilLiteral, ExpressibleByArrayLiteral, ExpressibleByDictionaryLiteral {
    public init(stringLiteral value: String) { self = .string(value) }
    public init(floatLiteral value: Double) { self = .number(value) }
    public init(integerLiteral value: Int) { self = .number(Double(value)) }
    public init(booleanLiteral value: Bool) { self = .bool(value) }
    public init(nilLiteral: ()) { self = .null }
    public init(arrayLiteral elements: Value...) { self = .array(elements) }
    public init(dictionaryLiteral elements: (String, Value)...) {
        self = .object(Dictionary(elements) { $1 })
    }

    /// Text that may not be there.
    public init(_ text: String?) { self = text.map(Value.string) ?? .null }
}
