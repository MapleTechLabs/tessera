import SwiftUI
import XCTest
@testable import Tessera

/// A script's side of the bridge, without the TypeScript in between.
@MainActor
final class ScriptTests: XCTestCase {
    /// What the script stored, which is how these tests hear from it.
    private final class Notes: @unchecked Sendable {
        private let lock = NSLock()
        private var kept: [String: String] = [:]

        subscript(key: String) -> String? {
            get { lock.withLock { kept[key] } }
            set { lock.withLock { kept[key] = newValue } }
        }

        var keys: [String] { lock.withLock { kept.keys.sorted() } }
        var storage: TesseraStorage { TesseraStorage(keys: { self.keys }, read: { self[$0] }, write: { self[$0] = $1 }) }
    }

    private let notes = Notes()
    private static let shorthand = """
    const { storage, app, settings } = __tessera
    const note = (key, value) => storage.set(key, String(value));

    """

    private func run(_ source: String, _ script: TesseraScript? = nil) -> TesseraScript {
        let script = script ?? TesseraScript(settings: ["origin": "https://api.test", "beta": true], storage: notes.storage)
        script.start(Self.shorthand + source)
        return script
    }

    private func wait(for key: String, _ script: TesseraScript) async -> String? {
        for _ in 0..<200 where notes[key] == nil { try? await Task.sleep(for: .milliseconds(10)) }
        return withExtendedLifetime(script) { notes[key] }
    }

    func testTimersSettingsAndBytes() async {
        let script = run("""
        note("settings", settings.origin + settings.beta)
        const log = []
        const every = setInterval(() => { log.push("every"); if (log.length === 3) { clearInterval(every); note("log", log) } }, 5)
        clearTimeout(setTimeout(() => log.push("never"), 1))
        setTimeout((one, two) => note("arguments", one + two), 0, 1, 2)
        const bytes = __tessera.encodeUtf8("aä€😀")
        note("bytes", bytes.length + __tessera.decodeUtf8(bytes.subarray(1)))
        note("random", new Uint8Array(__tessera.randomBytes(16)).some((byte) => byte > 0))
        """)
        let log = await wait(for: "log", script)
        XCTAssertEqual(log, "every,every,every")
        XCTAssertEqual(notes["settings"], "https://api.testtrue")
        XCTAssertEqual(notes["arguments"], "3")
        XCTAssertEqual(notes["bytes"], "10ä€😀")
        XCTAssertEqual(notes["random"], "true")
    }

    /// An interval without a delay that makes sense still leaves time for the rest.
    func testIntervalsWithoutADelay() async throws {
        let script = run("""
        const counts = [0, 0, 0]
        ;[undefined, Infinity, 0].forEach((delay, index) => setInterval(() => counts[index]++, delay))
        setTimeout(() => note("counts", counts), 100)
        """)
        let noted = await wait(for: "counts", script)
        let counts = try XCTUnwrap(noted).split(separator: ",").compactMap { Int($0) }
        XCTAssertEqual(counts.count, 3)
        for count in counts { XCTAssertTrue((1...40).contains(count), "\(counts)") }
    }

    /// A script that goes on at once is not idle, though its thread sleeps for a moment each time.
    func testIsIdleOnceNothingIsDue() async {
        let script = run("""
        const log = []
        let hops = 0
        const hop = () => { log.push("hop"); if (++hops < 5) setTimeout(hop, 0) }
        __tessera.whenIdle(() => { log.push("idle"); setTimeout(() => note("log", log), 30) })
        setTimeout(hop, 0)
        clearTimeout(setTimeout(() => log.push("never"), 0))
        setTimeout(() => log.push("later"), 20)
        """)
        let log = await wait(for: "log", script)
        // On a busy machine the 20 ms may be over first.
        XCTAssertTrue(["hop,hop,hop,hop,hop,idle,later", "hop,hop,hop,hop,hop,later,idle"].contains(log), log ?? "nothing")
    }

    func testTellsTheScriptHowLongADrawTook() async throws {
        let script = run("""
        __tessera.connect({ receive() {}, open() {}, drew: (took, changes) => note("drew", `${took > 0} ${changes}`) })
        for (const seq of [1, 2]) __tessera.post(JSON.stringify({ v: 4, seq, ops: [["create", seq, "ts:box"], ["insert", 0, seq, null]] }))
        """)
        let drew = await wait(for: "drew", script)
        XCTAssertTrue(["true 4", "true 2"].contains(drew), drew ?? "nothing")
    }

    func testDrawsBatchesAndSendsEventsBack() async throws {
        let script = run("""
        __tessera.connect({ receive: (message) => note("message", message), open: (href) => note("link", href) })
        __tessera.post(JSON.stringify({ v: 4, seq: 1, ops: [
          ["create", 1, "ts:pressable"], ["events", 1, ["press"]], ["insert", 0, 1, null]] }))
        """)
        for _ in 0..<200 where script.host.root.children.isEmpty { try await Task.sleep(for: .milliseconds(10)) }
        try XCTUnwrap(script.host.root.children.first).emit("press")
        let message = await wait(for: "message", script)
        XCTAssertEqual(message, #"["fire",1,"press",{},1]"#)
        XCTAssertEqual(script.host.onLink?("/sets"), true)
        XCTAssertEqual(script.host.onLink?("https://example.com"), false)
        XCTAssertEqual(script.host.onLink?("//example.com"), false)
        let link = await wait(for: "link", script)
        XCTAssertEqual(link, "/sets")
    }

    /// What someone does while the script is busy reaches it in one turn, and a link after it stays after it.
    func testSendsWhatHappenedMeanwhileInOneTurn() async throws {
        let script = run("""
        const log = []
        const ids = (message) => log.push(JSON.parse(message)[1])
        __tessera.connect({
          drew: () => note("drew", true),
          receive: (message) => {
            ids(message)
            if (log.length > 1) return
            note("busy", true)
            const end = performance.now() + 5000
            while (storage.get("go") === null && performance.now() < end);
          },
          receiveMany: (messages) => log.push(JSON.parse(messages).map((message) => message[1]).join("+")),
          open: (href) => { log.push(href); if (href === "/last") note("log", log) },
        })
        __tessera.post(JSON.stringify({ v: 4, seq: 1, ops: [1, 2, 3, 4].flatMap((id) => [
          ["create", id, "ts:pressable"], ["events", id, ["press"]], ["insert", 0, id, null]]) }))
        """)
        // The script heard of the draw before it is pressed.
        _ = await wait(for: "drew", script)
        let nodes = script.host.root.children
        XCTAssertEqual(nodes.count, 4)
        nodes[0].emit("press")
        let busy = await wait(for: "busy", script)
        XCTAssertNotNil(busy)
        nodes[1].emit("press")
        nodes[2].emit("press")
        script.open("/between")
        nodes[3].emit("press")
        script.open("/last")
        notes["go"] = "now"
        let log = await wait(for: "log", script)
        XCTAssertEqual(log, "1,2+3,/between,4,/last")
    }

    func testLinksWaitForTheScript() async {
        let script = TesseraScript(storage: notes.storage)
        script.open("/one")
        _ = run("setTimeout(() => __tessera.connect({ receive() {}, open: (href) => note('link', href) }), 20)", script)
        let link = await wait(for: "link", script)
        XCTAssertEqual(link, "/one")
    }

    /// An event from before the script listens reaches it after all, in its order among the links.
    func testMessagesWaitForTheScript() async throws {
        let script = TesseraScript(storage: notes.storage)
        let press = #"["create",1,"ts:pressable"],["events",1,["press"]],["insert",0,1,null]"#
        try script.host.apply(TesseraBatchReader().read(#"{"v":4,"seq":1,"ops":[\#(press)]}"#))
        try XCTUnwrap(script.host.root.children.first).emit("press")
        script.open("/one")
        _ = run("""
        const heard = []
        const hear = (what) => { if (heard.push(what) === 2) note("heard", heard) }
        setTimeout(() => __tessera.connect({ receive: hear, open: hear }), 20)
        """, script)
        let heard = await wait(for: "heard", script)
        XCTAssertEqual(heard, #"["fire",1,"press",{},1],/one"#)
    }

    /// A batch that cannot be applied makes the script send everything again.
    func testAsksForEverythingAfterARefusedBatch() async {
        let script = run("""
        __tessera.connect({ receive: (message) => note("message", message), open() {} })
        __tessera.post(JSON.stringify({ v: 4, seq: 1, ops: [["text", 99, "nobody"]] }))
        """)
        let message = await wait(for: "message", script)
        XCTAssertEqual(message, #"["resync",0]"#)
    }

    func testCallsIntoTheApp() async {
        struct Refused: LocalizedError { var errorDescription: String? { "Not today" } }
        let script = TesseraScript(storage: notes.storage)
        let (values, source) = AsyncStream.makeStream(of: Value.self)
        var given: [Value] = []
        script.expose("account", [
            "tell": .action { given = $0 },
            "token": .function { ["token": $0[0], "at": 1.5] },
            "refuse": .function { _ in throw Refused() },
            "changes": .events { values },
        ])
        _ = run("""
        const { account } = app
        account.tell("a", { b: [1, null, true] })
        account.token("t").then((answer) => note("token", JSON.stringify(answer.token) + answer.at))
        account.refuse().catch((error) => note("refused", error instanceof Error && error.message))
        let count = 0
        const stop = account.changes((value) => { note("change", value); if (++count === 2) { stop(); note("stopped", value) } })
        """, script)
        source.yield("one")
        source.yield("two")
        source.yield("three")
        let stopped = await wait(for: "stopped", script)
        XCTAssertEqual(stopped, "two")
        let token = await wait(for: "token", script)
        XCTAssertEqual(token, #""t"1.5"#)
        let refused = await wait(for: "refused", script)
        XCTAssertEqual(refused, "Not today")
        try? await Task.sleep(for: .milliseconds(50))
        XCTAssertEqual(notes["change"], "two")
        XCTAssertEqual(given, ["a", ["b": [1, nil, true]]])
    }

    func testReportsWhatTheScriptDidNotCatch() async {
        let script = TesseraScript(storage: notes.storage)
        let notes = notes
        script.onError = { error, stack in notes["error"] = error + (stack.isEmpty ? "" : " with a stack") }
        _ = run("setTimeout(() => { throw new TypeError('broken') }, 0)", script)
        let error = await wait(for: "error", script)
        XCTAssertEqual(error, "TypeError: broken with a stack")
    }

    /// Requests go to a server in this process.
    func testRequests() async {
        final class Server: URLProtocol {
            override class func canInit(with request: URLRequest) -> Bool { true }
            override class func canonicalRequest(for request: URLRequest) -> URLRequest { request }
            override func stopLoading() {}
            override func startLoading() {
                guard request.url?.path != "/down" else {
                    client?.urlProtocol(self, didFailWithError: URLError(.notConnectedToInternet))
                    return
                }
                let words = "\(request.httpMethod ?? "") \(request.value(forHTTPHeaderField: "X-One") ?? "")"
                let response = HTTPURLResponse(
                    url: request.url!, statusCode: 201, httpVersion: nil, headerFields: ["X-Two": "two"]
                )!
                client?.urlProtocol(self, didReceive: response, cacheStoragePolicy: .notAllowed)
                client?.urlProtocol(self, didLoad: Data(words.utf8))
                client?.urlProtocolDidFinishLoading(self)
            }
        }
        let configuration = URLSessionConfiguration.ephemeral
        configuration.protocolClasses = [Server.self]
        let script = TesseraScript(storage: notes.storage, configuration: configuration)
        _ = run("""
        const { request, cancel, encodeUtf8, decodeUtf8 } = __tessera
        request("POST", "https://api.test/a", { "X-One": "one" }, encodeUtf8("hi"),
          (status, headers, body) => note("answer", [status, headers["x-two"], decodeUtf8(body)]), () => {})
        request("GET", "https://api.test/down", {}, null, () => {}, (words) => note("down", words !== ""))
        request("GET", "/no-origin", {}, null, () => {}, (words) => note("origin", words))
        cancel(request("GET", "https://api.test/b", {}, null, () => note("cancelled", "answered"), () => note("cancelled", "failed")))
        """, script)
        let answer = await wait(for: "answer", script)
        XCTAssertEqual(answer, "201,two,POST one")
        let down = await wait(for: "down", script)
        XCTAssertEqual(down, "true")
        let origin = await wait(for: "origin", script)
        XCTAssertEqual(origin, "Not a full address: /no-origin")
        try? await Task.sleep(for: .milliseconds(50))
        XCTAssertNil(notes["cancelled"])
    }

    /// A script that is let go of stops, timers and all.
    func testStopsWithItsOwner() async {
        var script: TesseraScript? = run("let n = 0; setInterval(() => note('n', ++n), 5)")
        _ = await wait(for: "n", script!)
        script = nil
        try? await Task.sleep(for: .milliseconds(50))
        let last = notes["n"]
        try? await Task.sleep(for: .milliseconds(50))
        XCTAssertEqual(notes["n"], last)
    }

    /// So does its thread, also when nothing was ever started on it.
    func testEndsItsThread() async {
        func threads() -> Int {
            var (list, count): (thread_act_array_t?, mach_msg_type_number_t) = (nil, 0)
            guard task_threads(mach_task_self_, &list, &count) == KERN_SUCCESS, let list else { return -1 }
            return (0..<Int(count)).filter { index in
                var name = [CChar](repeating: 0, count: 64)
                guard let thread = pthread_from_mach_thread_np(list[index]) else { return false }
                pthread_getname_np(thread, &name, name.count)
                return name.starts(with: Array("Tessera script".utf8CString))
            }.count
        }
        var script: TesseraScript? = TesseraScript(storage: notes.storage)
        XCTAssertGreaterThan(withExtendedLifetime(script) { threads() }, 0)
        script = nil
        for _ in 0..<200 where threads() != 0 { try? await Task.sleep(for: .milliseconds(10)) }
        XCTAssertEqual(threads(), 0)
    }

    /// What an app ships with, which the other tests replace.
    func testStorages() {
        let name = "tessera.test.\(UUID().uuidString)."
        for storage in [TesseraStorage.userDefaults(prefix: name), .keychain(service: name)] {
            defer { for key in storage.keys() { storage.write(key, nil) } }
            XCTAssertEqual(storage.keys(), [])
            storage.write("b", "one")
            storage.write("a", "ä€😀")
            storage.write("b", "two")
            XCTAssertEqual(storage.keys(), ["a", "b"])
            XCTAssertEqual(storage.read("a"), "ä€😀")
            XCTAssertEqual(storage.read("b"), "two")
            storage.write("b", nil)
            XCTAssertNil(storage.read("b"))
            XCTAssertEqual(storage.keys(), ["a"])
        }
    }
}
