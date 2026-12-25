import AppKit
import Foundation
import SwiftUI
import WebKit

struct Classes: Decodable {
    let plainPill: String
    let solidPill: String
    let denseBox: String
    let unclampedRow: String
    let restoredText: String
    let revealedBg: String
    let darkSurface: String
    let dashedBox: String
    let dynDisabled: String
    let dynDisabledStyle: String
    let disabledBeatsEnv: String
    let glassWithBg: String
}

struct Fixture: Decodable {
    let denseId: String
    let darkId: String
    let cssPlain: String
    let cssLayered: String
    let classes: Classes
}

func assertEq<T: Equatable>(_ label: String, _ actual: T, _ expected: T) {
    if actual != expected {
        fputs("Swift/WebKit parity failure [\(label)]: expected \(expected), got \(actual)\n", stderr)
        exit(1)
    }
}

@MainActor
final class Runner: NSObject, WKNavigationDelegate {
    let webView: WKWebView
    let fixture: Fixture
    var onDone: ((Result<[String: String], Error>) -> Void)?

    init(fixture: Fixture) {
        self.fixture = fixture
        let config = WKWebViewConfiguration()
        self.webView = WKWebView(frame: NSRect(x: 0, y: 0, width: 1100, height: 800), configuration: config)
        super.init()
        self.webView.navigationDelegate = self
    }

    func run(css: String, completion: @escaping (Result<[String: String], Error>) -> Void) {
        self.onDone = completion
        let html = """
        <!doctype html>
        <html>
        <head><style>\(css)</style></head>
        <body>
          <div id="plainPill" data-ts="box" class="\(fixture.classes.plainPill)"></div>
          <div id="solidPill" data-ts="box" class="\(fixture.classes.solidPill)"></div>
          <div data-ts="box" data-ts-theme="\(fixture.denseId)">
            <div id="denseBox" data-ts="box" class="\(fixture.classes.denseBox)"></div>
          </div>
          <div id="unclampedRow" data-ts="box" class="\(fixture.classes.unclampedRow)"></div>
          <span id="restoredText" data-ts="text" class="\(fixture.classes.restoredText)">Hello</span>
          <div id="revealedBg" data-ts="box" class="\(fixture.classes.revealedBg)"></div>
          <div data-ts="box" data-ts-theme="\(fixture.darkId)">
            <div id="darkSurface" data-ts="box" class="\(fixture.classes.darkSurface)"></div>
          </div>
          <div id="dashedBox" data-ts="box" class="\(fixture.classes.dashedBox)"></div>
          <div id="dynActive" data-ts="box" class="\(fixture.classes.dynDisabled)" style="\(fixture.classes.dynDisabledStyle)"></div>
          <div id="dynDisabled" data-ts="box" data-disabled="true" class="\(fixture.classes.dynDisabled)" style="\(fixture.classes.dynDisabledStyle)"></div>
          <div data-ts="box" data-ts-theme="\(fixture.denseId)">
            <div data-ts="box" data-ts-theme="\(fixture.darkId)" data-ts-scheme="dark">
              <div id="nestedDarkDense" data-ts="box" class="\(fixture.classes.denseBox) \(fixture.classes.darkSurface)"></div>
              <div id="disabledBeatsEnv" data-ts="box" data-disabled="true" class="\(fixture.classes.disabledBeatsEnv)"></div>
            </div>
          </div>
          <div id="glassWithBg" data-ts="box" class="\(fixture.classes.glassWithBg)"></div>
        </body>
        </html>
        """
        webView.loadHTMLString(html, baseURL: nil)
    }

    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        let js = """
        (() => {
          const cs = (id) => getComputedStyle(document.getElementById(id));
          return {
            plainPillPad: cs('plainPill').paddingInlineStart,
            solidPillPad: cs('solidPill').paddingInlineStart,
            densePad: cs('denseBox').paddingInlineStart,
            denseDur: cs('denseBox').transitionDuration,
            reducedMotion: String(matchMedia('(prefers-reduced-motion: reduce)').matches),
            unclampedDisplay: cs('unclampedRow').display,
            restoredFontSize: cs('restoredText').fontSize,
            revealedBg: cs('revealedBg').backgroundColor,
            darkBg: cs('darkSurface').backgroundColor,
            dashedStyle: cs('dashedBox').borderTopStyle,
            dynActiveOpacity: cs('dynActive').opacity,
            dynDisabledOpacity: cs('dynDisabled').opacity,
            nestedDarkDensePad: cs('nestedDarkDense').paddingInlineStart,
            nestedDarkDenseBg: cs('nestedDarkDense').backgroundColor,
            disabledBeatsEnvOpacity: cs('disabledBeatsEnv').opacity,
            glassBackdrop: cs('glassWithBg').backdropFilter || cs('glassWithBg').webkitBackdropFilter || '',
            glassBg: cs('glassWithBg').backgroundColor,
          };
        })()
        """
        webView.evaluateJavaScript(js) { value, error in
            if let error {
                self.onDone?(.failure(error))
            } else if let dict = value as? [String: String] {
                self.onDone?(.success(dict))
            } else {
                self.onDone?(.failure(NSError(domain: "audit", code: 1)))
            }
        }
    }
}

@main
enum StyleAudit {
    @MainActor
    static func main() {
        // 1. Verify compiled Swift 6 TesseraTheme token lookups & scoped theme deltas
        assertEq("Swift root space 2", TesseraTheme.space("2"), 8)
        assertEq("Swift dense space 2", TesseraTheme.space("2", theme: .dense), 5)
        assertEq("Swift root duration fast", TesseraTheme.duration("fast"), 150)
        assertEq("Swift dense duration fast", TesseraTheme.duration("fast", theme: .dense), 75)
        assertEq("Swift dark theme colorScheme", TesseraTheme.colorScheme(for: .dark), .dark)
        assertEq("Swift body regular size", TesseraTheme.text("body")?.size(for: .regular), 14)
        assertEq("Swift body compact size", TesseraTheme.text("body")?.size(for: .compact), 16)
        assertEq("Swift radius pill unscaled", TesseraTheme.radius("full", scale: 1.5), 9999)
        assertEq("Swift radius lg scaled", TesseraTheme.radius("lg", scale: 1.5), 12)
        assertEq("Swift floating material variant", TesseraTheme.material("floating")?.variant, .regular)

        // 2. Verify live computed CSS styles in offscreen 1100px WKWebView (default & @layer modes)
        guard CommandLine.arguments.count >= 3 else {
            fputs("Usage: audit <fixture.json> <preferences.js>\n", stderr)
            exit(1)
        }
        guard let data = try? Data(contentsOf: URL(fileURLWithPath: CommandLine.arguments[1])),
              let fixture = try? JSONDecoder().decode(Fixture.self, from: data) else {
            fputs("Failed to decode fixture JSON\n", stderr)
            exit(1)
        }

        let app = NSApplication.shared
        let runner = Runner(fixture: fixture)
        var modes: [(String, String)] = [("default", fixture.cssPlain), ("layered", fixture.cssLayered)]

        func runNext() {
            guard !modes.isEmpty else {
                // Mount the same TypeScript entry point shown on the docs site in real WebKit.
                guard let script = try? String(contentsOfFile: CommandLine.arguments[2], encoding: .utf8) else {
                    fputs("Unable to read the quickstart bundle\n", stderr)
                    exit(1)
                }
                let check = """
                document.body.replaceChildren()
                document.head.replaceChildren();
                \(script)
                async function waitFor(read) {
                  for (let i = 0; i < 100; i++) {
                    if (read()) return
                    await new Promise(resolve => setTimeout(resolve, 25))
                  }
                  throw new Error("Missing UI update: " + document.body.textContent)
                }
                const toggle = () => document.querySelector('[aria-label="Sync across devices"]')
                await waitFor(() => toggle()?.getAttribute('aria-pressed') === 'true')
                toggle().click()
                await waitFor(() => toggle()?.getAttribute('aria-pressed') === 'false')
                const save = [...document.querySelectorAll('button')].find(el => el.textContent === 'Save changes')
                save.click()
                await waitFor(() => save.disabled && save.textContent === 'Saved')
                return document.head.querySelectorAll('style[data-ts-bucket]').length
                """
                runner.webView.callAsyncJavaScript(check, arguments: [:], in: nil, in: .page) { result in
                    switch result {
                    case .failure(let error):
                        fputs("Quickstart failed in WebKit: \(error)\n", stderr)
                        exit(1)
                    case .success(let value):
                        assertEq("Quickstart style buckets", value as? Int, 12)
                        print("style-audit --apple: Swift 6, WKWebView styles and quickstart interactions verified!")
                        exit(0)
                    }
                }
                return
            }
            let (label, css) = modes.removeFirst()
            runner.run(css: css) { result in
                switch result {
                case .failure(let error):
                    fputs("WebKit error (\(label)): \(error)\n", stderr)
                    exit(1)
                case .success(let got):
                    assertEq("\(label) plainPillPad", got["plainPillPad"], "0px")
                    assertEq("\(label) solidPillPad", got["solidPillPad"], "8px")
                    assertEq("\(label) densePad", got["densePad"], "5px")
                    // WebKit follows this Mac's own setting, and the CI machines have reduced motion on.
                    assertEq("\(label) denseDur", got["denseDur"], got["reducedMotion"] == "true" ? "0s" : "0.075s")
                    assertEq("\(label) unclampedDisplay", got["unclampedDisplay"], "flex")
                    assertEq("\(label) restoredFontSize", got["restoredFontSize"], "14px")
                    assertEq("\(label) revealedBg", got["revealedBg"], "rgb(37, 99, 235)")
                    assertEq("\(label) darkBg", got["darkBg"], "oklch(0.185 0 0)")
                    assertEq("\(label) dashedStyle", got["dashedStyle"], "dashed")
                    assertEq("\(label) dynActiveOpacity", got["dynActiveOpacity"], "0.85")
                    assertEq("\(label) dynDisabledOpacity", got["dynDisabledOpacity"], "0.4")
                    assertEq("\(label) nestedDarkDensePad", got["nestedDarkDensePad"], "5px")
                    assertEq("\(label) nestedDarkDenseBg", got["nestedDarkDenseBg"], "oklch(0.185 0 0)")
                    assertEq("\(label) disabledBeatsEnvOpacity", got["disabledBeatsEnvOpacity"], "0.35")
                    if got["glassBackdrop"]?.contains("blur") != true {
                        fputs("WebKit glass parity failure (\(label)): expected blur backdropFilter, got \(got["glassBackdrop"] ?? "nil")\n", stderr)
                        exit(1)
                    }
                    if got["glassBg"] == "rgb(37, 99, 235)" || got["glassBg"] == "rgb(255, 255, 255)" {
                        fputs("WebKit glass tint clobbered (\(label)): expected translucent glass tint, got \(got["glassBg"] ?? "nil")\n", stderr)
                        exit(1)
                    }
                    runNext()
                }
            }
        }

        DispatchQueue.main.async { runNext() }
        app.run()
    }
}
