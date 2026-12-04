import Foundation

/// Key/value strings persisted as one JSON file in Application Support.
/// (localStorage for file:// pages in WKWebView is not dependable across launches.)
final class Store {
    private let url: URL
    private var data: [String: String] = [:]

    init() {
        let dir = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0]
        try? FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
        url = dir.appendingPathComponent("plot.json")
        if let raw = try? Data(contentsOf: url),
           let saved = try? JSONSerialization.jsonObject(with: raw) as? [String: String] {
            data = saved
        }
    }

    func set(_ key: String, _ value: String) {
        data[key] = value
        if let raw = try? JSONSerialization.data(withJSONObject: data) {
            try? raw.write(to: url, options: .atomic)
        }
    }

    /// The stored values as a JSON object literal, for injecting into the page.
    func json() -> String {
        guard let raw = try? JSONSerialization.data(withJSONObject: data),
              let text = String(data: raw, encoding: .utf8) else { return "{}" }
        return text
    }
}
