import Foundation
import OSLog
import Security

/// Where a script's `localStorage` is kept. The script waits for each call, on a thread of its own.
public struct TesseraStorage: Sendable {
    let keys: @Sendable () -> [String]
    let read: @Sendable (String) -> String?
    /// Nil removes it.
    let write: @Sendable (String, String?) -> Void

    public init(
        keys: @escaping @Sendable () -> [String], read: @escaping @Sendable (String) -> String?,
        write: @escaping @Sendable (_ key: String, _ value: String?) -> Void
    ) {
        (self.keys, self.read, self.write) = (keys, read, write)
    }

    /// In the keychain, for a script that keeps its session in there. `service` tells it from the app's other items.
    /// It stays on this device, and is there again when the app is installed anew.
    public static func keychain(service: String) -> TesseraStorage {
        @Sendable func query(_ key: String?) -> [CFString: Any] {
            var query: [CFString: Any] = [kSecClass: kSecClassGenericPassword, kSecAttrService: service]
            if let key { query[kSecAttrAccount] = key }
            return query
        }
        let log = Logger(subsystem: Bundle.main.bundleIdentifier ?? "tessera", category: "storage")
        /// The script is not told, as `localStorage` has no error for it. A value that was not there is removed already.
        @Sendable func report(_ status: OSStatus, _ what: String) {
            guard status != errSecSuccess, status != errSecItemNotFound else { return }
            let reason = SecCopyErrorMessageString(status, nil) as String? ?? ""
            log.error("The keychain did not \(what, privacy: .public) a value: \(status) \(reason, privacy: .public)")
        }
        return TesseraStorage {
            var found: CFTypeRef?
            let search = query(nil).merging([kSecReturnAttributes: true, kSecMatchLimit: kSecMatchLimitAll]) { $1 }
            guard SecItemCopyMatching(search as CFDictionary, &found) == errSecSuccess else { return [] }
            return (found as? [[CFString: Any]] ?? []).compactMap { $0[kSecAttrAccount] as? String }.sorted()
        } read: { key in
            var found: CFTypeRef?
            let search = query(key).merging([kSecReturnData: true]) { $1 }
            guard SecItemCopyMatching(search as CFDictionary, &found) == errSecSuccess else { return nil }
            return (found as? Data).map { String(decoding: $0, as: UTF8.self) }
        } write: { key, value in
            guard let value else { return report(SecItemDelete(query(key) as CFDictionary), "remove") }
            let data: [CFString: Any] = [kSecValueData: Data(value.utf8)]
            let updated = SecItemUpdate(query(key) as CFDictionary, data as CFDictionary)
            guard updated == errSecItemNotFound else { return report(updated, "write") }
            let item = query(key).merging(data) { $1 }
                .merging([kSecAttrAccessible: kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly]) { $1 }
            report(SecItemAdd(item as CFDictionary, nil), "write")
        }
    }

    /// In the app's settings, where anything on the device that can read its files can read it.
    public static func userDefaults(prefix: String = "tessera.") -> TesseraStorage {
        TesseraStorage {
            UserDefaults.standard.dictionaryRepresentation().keys.filter { $0.hasPrefix(prefix) }
                .map { String($0.dropFirst(prefix.count)) }.sorted()
        } read: {
            UserDefaults.standard.string(forKey: prefix + $0)
        } write: {
            UserDefaults.standard.set($1, forKey: prefix + $0)
        }
    }
}
