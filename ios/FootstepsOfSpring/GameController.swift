import UIKit
import WebKit

/// Hosts the web game (bundled from ../restoration-game) and bridges it to native
/// haptics and file storage.
final class GameController: NSObject, ObservableObject, WKScriptMessageHandler {
    let haptics = Haptics()
    let store = Store()
    private(set) lazy var webView: WKWebView = makeWebView()

    private static let paper = UIColor(red: 232 / 255, green: 226 / 255, blue: 212 / 255, alpha: 1)

    private func makeWebView() -> WKWebView {
        let config = WKWebViewConfiguration()
        config.allowsInlineMediaPlayback = true
        config.mediaTypesRequiringUserActionForPlayback = []

        let content = WKUserContentController()
        content.addUserScript(WKUserScript(source: bridgeScript(),
                                           injectionTime: .atDocumentStart,
                                           forMainFrameOnly: true))
        content.add(self, name: "haptics")
        content.add(self, name: "store")
        config.userContentController = content

        let web = WKWebView(frame: .zero, configuration: config)
        web.isOpaque = false
        web.backgroundColor = Self.paper
        web.scrollView.backgroundColor = Self.paper
        web.scrollView.isScrollEnabled = false
        web.scrollView.bounces = false
        web.scrollView.contentInsetAdjustmentBehavior = .never
        web.allowsLinkPreview = false
        #if DEBUG
        if #available(iOS 16.4, *) { web.isInspectable = true }
        #endif

        if let index = Bundle.main.url(forResource: "index", withExtension: "html", subdirectory: "restoration-game") {
            web.loadFileURL(index, allowingReadAccessTo: index.deletingLastPathComponent())
        }
        return web
    }

    /// Defines NativeStore and NativeHaptics before the game's scripts run.
    private func bridgeScript() -> String {
        """
        (function () {
          var post = function (name, msg) { window.webkit.messageHandlers[name].postMessage(msg); };
          var data = \(store.json());
          window.NativeStore = {
            get: function (k) { return Object.prototype.hasOwnProperty.call(data, k) ? data[k] : null; },
            set: function (k, v) { data[k] = String(v); post('store', { k: k, v: String(v) }); }
          };
          window.NativeHaptics = {
            hold: function (ms, s) { post('haptics', { t: 'hold', d: ms, s: s }); },
            stop: function () { post('haptics', { t: 'stop' }); },
            pop: function (s) { post('haptics', { t: 'pop', s: s }); },
            tap: function () { post('haptics', { t: 'tap' }); }
          };
        })();
        """
    }

    func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage) {
        guard let body = message.body as? [String: Any] else { return }
        switch message.name {
        case "haptics":
            let strength = (body["s"] as? NSNumber)?.doubleValue ?? 0.5
            switch body["t"] as? String {
            case "hold":
                let ms = (body["d"] as? NSNumber)?.doubleValue ?? 0
                haptics.hold(duration: ms / 1000, strength: strength)
            case "stop": haptics.stop()
            case "pop": haptics.pop(strength: strength)
            case "tap": haptics.tap()
            default: break
            }
        case "store":
            if let key = body["k"] as? String, let value = body["v"] as? String {
                store.set(key, value)
            }
        default: break
        }
    }

    func saveNow() {
        webView.evaluateJavaScript("window.__saveNow && window.__saveNow()", completionHandler: nil)
    }
}
