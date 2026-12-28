import Foundation
import JavaScriptCore
import QuartzCore
import Synchronization
import SwiftUI
import os

/// Runs an app's script, and draws what it writes with its `host`.
///
///     let script = TesseraScript(settings: ["apiOrigin": "https://example.com"], storage: .keychain(service: "session"))
///     script.host.register("map") { MapView(element: $0) }
///     script.start(Bundle.main.url(forResource: "app", withExtension: "js")!)
///
///     TesseraView(host: script.host).onOpenURL { script.open($0.absoluteString) }
///
/// The script has a thread of its own, on which it also reads its batches. `src/native/script.ts` is its side.
@MainActor
public final class TesseraScript {
    /// Something of the app that the script may call. Each runs on the main actor.
    public enum Function: Sendable {
        /// Gives nothing back, and the script does not wait for it.
        case action(@MainActor @Sendable ([Value]) -> Void)
        /// Answers later. The script gets a promise.
        case function(@MainActor @Sendable ([Value]) async throws -> Value)
        /// Tells the script of each value. The script passes a callback, and gets a function that ends it.
        case events(@MainActor @Sendable () -> AsyncStream<Value>)
    }

    /// Draws the script's view. Register elements before `start`.
    public let host: TesseraHost
    /// Told of each error the script did not catch, with its stack, on the script's thread. All are logged too.
    public var onError: (@Sendable (_ error: String, _ stack: String) -> Void)? {
        didSet { let handler = onError; runner.perform { $0.onError = handler } }
    }

    private let runner: Runner
    private let timer = DrawTimer()
    private var exposed: [String: [String: Function]] = [:]
    private let settings: [String: Value]
    #if os(iOS)
    /// Set once in `init`, and read again only in `deinit`.
    private nonisolated(unsafe) var leaving: (any NSObjectProtocol)?
    #endif

    /// `settings` are for the script to read, such as the address of its server.
    public init(
        settings: [String: Value] = [:], storage: TesseraStorage = .userDefaults(),
        configuration: URLSessionConfiguration = .default
    ) {
        self.settings = settings
        let runner = Runner(storage: storage, configuration: configuration)
        self.runner = runner
        host = TesseraHost { runner.tell($0) }
        // The pages of the app start with a slash. The rest belongs to a browser.
        host.onLink = { href in
            guard href.hasPrefix("/"), !href.hasPrefix("//") else { return false }
            runner.perform { $0.open(href) }
            return true
        }
        timer.drew = { took, changes in runner.perform { $0.drew(took, changes) } }
        #if os(iOS)
        leaving = NotificationCenter.default.addObserver(
            forName: UIApplication.didEnterBackgroundNotification, object: nil, queue: .main
        ) { _ in MainActor.assumeIsolated { TesseraScript.leave(runner) } }
        #endif
    }

    deinit {
        #if os(iOS)
        if let leaving { NotificationCenter.default.removeObserver(leaving) }
        #endif
        runner.stop()
    }

    #if os(iOS)
    /// Keeps the app running until the script has done what it wants to, or the system's patience ends.
    private static func leave(_ runner: Runner) {
        let app = UIApplication.shared
        var task = UIBackgroundTaskIdentifier.invalid
        let end: @MainActor () -> Void = {
            app.endBackgroundTask(task)
            task = .invalid
        }
        task = app.beginBackgroundTask { MainActor.assumeIsolated(end) }
        runner.perform { $0.leave { DispatchQueue.main.async { MainActor.assumeIsolated(end) } } }
    }
    #endif

    /// Lets the script call into the app, by `nativeObject(name)`. Call it before `start`.
    public func expose(_ name: String, _ functions: [String: Function]) { exposed[name] = functions }

    /// Starts the script in a file. Later calls do nothing.
    public func start(_ source: URL) {
        do { start(try String(contentsOf: source, encoding: .utf8), name: source) }
        catch { Runner.log.fault("The script at \(source) cannot be read: \(error)") }
    }

    /// Starts a script from its source.
    public func start(_ source: String, name: URL? = nil) {
        let (settings, exposed) = (settings, exposed)
        let deliver: @Sendable (TesseraBatch) -> Void = { [weak self] batch in
            DispatchQueue.main.async { MainActor.assumeIsolated { self?.draw(batch) } }
        }
        runner.perform { $0.start(source, name: name, settings: settings, exposed: exposed, deliver: deliver) }
    }

    /// Has the script follow a link, such as one the system opened the app with. One that comes before the script
    /// is ready is kept for it.
    public func open(_ href: String) { runner.perform { $0.open(href) } }

    private func draw(_ batch: TesseraBatch) { timer.time(batch) { apply(batch) } }

    private func apply(_ batch: TesseraBatch) {
        do {
            try host.apply(batch)
        } catch {
            Runner.log.error("Batch \(batch.sequence) was refused: \(String(describing: error), privacy: .public)")
            // The script can send all of it again, unless that is what this was.
            if !batch.resets { runner.tell("[\"resync\",\(host.sequence)]") }
        }
    }
}

/// Lets something of the script's cross into a closure that runs on the script's thread again.
private struct OnScriptThread<Wrapped>: @unchecked Sendable {
    let value: Wrapped
}

/// The JavaScript context and what a browser would give it. All but `perform` and `stop` runs on its thread, and
/// the thread's queue keeps this alive until it has stopped.
private final class Runner: @unchecked Sendable {
    static let log = Logger(subsystem: Bundle.main.bundleIdentifier ?? "tessera", category: "script")

    var onError: (@Sendable (String, String) -> Void)?
    private let thread = ScriptThread.launch()
    private let storage: TesseraStorage
    private let session: URLSession
    private let reader = TesseraBatchReader()
    private var context: JSContext?
    private var handlers: JSValue?
    /// Calls from before the script was ready for them.
    private var early: [(method: String, argument: String)] = []
    private var timers: [Int: Timer] = [:]
    /// Timers without a delay. The next turn of the run loop has them, sooner than it would see a timer.
    private var immediate: [Int: () -> Void] = [:]
    private var requests: [Int: URLSessionTask] = [:]
    private var streams: [Int: Task<Void, Never>] = [:]
    private var lastId = 0

    init(storage: TesseraStorage, configuration: URLSessionConfiguration) {
        self.storage = storage
        session = URLSession(configuration: configuration)
    }

    /// Messages the script takes in one turn. Only touched under the lock of `burst`.
    private final class Burst: @unchecked Sendable {
        var messages: [String]
        init(_ message: String) { messages = [message] }
    }
    /// The one that still takes more: nothing was sent to the thread after it, and the thread was busy since.
    private let burst = Mutex<Burst?>(nil)

    func perform(_ work: @escaping @Sendable (Runner) -> Void) {
        // Sent under the lock, or a message could still join a burst that this comes after.
        burst.withLock { open in
            open = nil
            thread.perform { work(self) }
        }
    }

    /// Has the script receive a message, together with those that come before it has time for it.
    func tell(_ message: String) {
        burst.withLock { open in
            if let open { return open.messages.append(message) }
            let made = Burst(message)
            open = made
            thread.perform { [self] in
                receive(burst.withLock { open in
                    if open === made { open = nil }
                    return made.messages
                })
            }
        }
    }

    func stop() {
        perform { runner in
            for timer in runner.timers.values { timer.invalidate() }
            for stream in runner.streams.values { stream.cancel() }
            runner.session.invalidateAndCancel()
            (runner.timers, runner.streams, runner.requests) = ([:], [:], [:])
            runner.immediate = [:]
            (runner.handlers, runner.context) = (nil, nil)
            runner.thread.stop()
        }
    }

    func start(
        _ source: String, name: URL?, settings: [String: Value], exposed: [String: [String: TesseraScript.Function]],
        deliver: @escaping @Sendable (TesseraBatch) -> Void
    ) {
        guard context == nil, let context = JSContext() else { return }
        self.context = context
        context.name = "Tessera"
        #if DEBUG
        context.isInspectable = true
        #endif
        context.exceptionHandler = { [unowned self] _, error in
            let (words, stack) = (error?.toString() ?? "?", error?.objectForKeyedSubscript("stack")?.toString() ?? "")
            Self.log.error("\(words, privacy: .public)\n\(stack, privacy: .public)")
            onError?(words, stack)
        }
        installGlobals(in: context)
        var bridge = bridge(in: context, deliver: deliver)
        bridge["settings"] = Value.object(settings).json
        bridge["app"] = exposed.mapValues { $0.mapValues { made($0, in: context) } }
        context.setObject(bridge, forKeyedSubscript: "__tessera" as NSString)
        context.evaluateScript(source, withSourceURL: name)
    }

    private func receive(_ messages: [String]) {
        guard messages.count > 1, let handlers, handlers.hasProperty("receiveMany") else {
            return messages.forEach { call("receive", $0) }
        }
        handlers.invokeMethod("receiveMany", withArguments: ["[\(messages.joined(separator: ","))]"])
    }

    func open(_ href: String) { call("open", href) }

    /// Neither this nor `leave` waits for a script that is not ready: it has nothing to say about either yet.
    func drew(_ milliseconds: Double, _ changes: Int) {
        guard let handlers, handlers.hasProperty("drew") else { return }
        handlers.invokeMethod("drew", withArguments: [milliseconds, changes])
    }

    func leave(_ done: @escaping @Sendable () -> Void) {
        guard let handlers, handlers.hasProperty("leave") else { return done() }
        let answer: @convention(block) () -> Void = done
        handlers.invokeMethod("leave", withArguments: [answer])
    }

    private func call(_ method: String, _ argument: String) {
        if let handlers { handlers.invokeMethod(method, withArguments: [argument]) } else { early.append((method, argument)) }
    }

    private func nextId() -> Int {
        lastId += 1
        return lastId
    }

    // MARK: What a browser has

    private func installGlobals(in context: JSContext) {
        func set(_ name: String, _ value: Any) { context.setObject(value, forKeyedSubscript: name as NSString) }
        func print(_ level: OSLogType) -> @convention(block) () -> Void {
            return {
                let words = (JSContext.currentArguments() as? [JSValue] ?? []).map(Runner.describe)
                Self.log.log(level: level, "\(words.joined(separator: " "), privacy: .public)")
            }
        }
        set("console", [
            "log": print(.default), "info": print(.default), "warn": print(.error), "error": print(.error),
            "debug": print(.debug), "trace": print(.debug), "group": print(.default),
            "groupCollapsed": print(.default), "groupEnd": print(.debug),
        ])
        func timer(repeats: Bool) -> @convention(block) (JSValue, Double) -> Int {
            return { [unowned self] in time($0, $1, repeats: repeats) }
        }
        let stop: @convention(block) (JSValue) -> Void = { [unowned self] id in
            immediate[Int(id.toInt32())] = nil
            timers.removeValue(forKey: Int(id.toInt32()))?.invalidate()
        }
        set("setTimeout", timer(repeats: false))
        set("setInterval", timer(repeats: true))
        set("clearTimeout", stop)
        set("clearInterval", stop)
        let now: @convention(block) () -> Double = { CACurrentMediaTime() * 1000 }
        set("performance", [
            "now": now, "timeOrigin": Date().timeIntervalSince1970 * 1000 - CACurrentMediaTime() * 1000,
        ] as [String: Any])
    }

    /// As a console shows it: errors with their stack, objects as JSON.
    private static func describe(_ value: JSValue) -> String {
        guard value.isObject else { return value.toString() ?? "" }
        let stack = value.objectForKeyedSubscript("stack")
        if let stack, stack.isString { return "\(value.toString() ?? "")\n\(stack.toString() ?? "")" }
        let json = value.context.objectForKeyedSubscript("JSON")?.invokeMethod("stringify", withArguments: [value])
        return (json?.isString == true ? json : value)?.toString() ?? ""
    }

    private func time(_ callback: JSValue, _ milliseconds: Double, repeats: Bool) -> Int {
        let id = nextId()
        // A repeating timer without a delay would leave no time for anything else.
        let delay = max(milliseconds.isFinite ? milliseconds : 0, repeats ? 4 : 0) / 1000
        let arguments = (JSContext.currentArguments() as? [JSValue] ?? []).dropFirst(2)
        let work = OnScriptThread(value: (callback, Array(arguments)))
        if delay == 0 {
            immediate[id] = { work.value.0.call(withArguments: work.value.1) }
            thread.next { [unowned self] in immediate.removeValue(forKey: id)?() }
            return id
        }
        let timer = Timer(timeInterval: delay, repeats: repeats) { [unowned self] _ in
            if !repeats { timers[id] = nil }
            work.value.0.call(withArguments: work.value.1)
        }
        timers[id] = timer
        RunLoop.current.add(timer, forMode: .default)
        return id
    }

    // MARK: The bridge

    private func bridge(in context: JSContext, deliver: @escaping @Sendable (TesseraBatch) -> Void) -> [String: Any] {
        let post: @convention(block) (String) -> Void = { [unowned self] json in
            do { deliver(try reader.read(json)) }
            catch { Self.log.fault("The script wrote a batch that cannot be read: \(String(describing: error), privacy: .public)") }
        }
        let whenIdle: @convention(block) (JSValue) -> Void = { [unowned self] run in
            let work = OnScriptThread(value: run)
            // The thread is about to sleep, though it also says so when something is due at once.
            let observer = CFRunLoopObserverCreateWithHandler(nil, CFRunLoopActivity.beforeWaiting.rawValue, true, .max) {
                [unowned self] observer, _ in
                let now = Date()
                guard immediate.isEmpty, !timers.values.contains(where: { $0.fireDate <= now }) else { return }
                CFRunLoopObserverInvalidate(observer)
                work.value.call(withArguments: [])
            }
            CFRunLoopAddObserver(CFRunLoopGetCurrent(), observer, .defaultMode)
        }
        let connect: @convention(block) (JSValue) -> Void = { [unowned self] given in
            handlers = given
            for (method, argument) in early { call(method, argument) }
            early = []
        }
        let openUrl: @convention(block) (String) -> Void = { href in
            guard let url = URL(string: href) else { return }
            DispatchQueue.main.async {
                #if os(macOS)
                NSWorkspace.shared.open(url)
                #else
                UIApplication.shared.open(url)
                #endif
            }
        }
        let request: @convention(block) (String, String, [String: String], JSValue, JSValue, JSValue) -> Int = {
            [unowned self] method, url, headers, body, done, failed in
            send(method, url, headers: headers, body: body.isObject ? Runner.data(of: body) : nil, done: done, failed: failed)
        }
        let cancel: @convention(block) (Int) -> Void = { [unowned self] in
            requests.removeValue(forKey: $0)?.cancel()
        }
        let encode: @convention(block) (String) -> JSValue? = { [unowned context] text in
            guard let buffer = Runner.buffer(Data(text.utf8), in: context) else { return nil }
            return context.objectForKeyedSubscript("Uint8Array").construct(withArguments: [buffer])
        }
        let decode: @convention(block) (JSValue) -> String = {
            let data = Runner.data(of: $0)
            // As the web does, without the mark some files begin with.
            return String(decoding: data.starts(with: [0xEF, 0xBB, 0xBF]) ? data.dropFirst(3) : data, as: UTF8.self)
        }
        let random: @convention(block) (Int) -> JSValue? = { [unowned context] count in
            var generator = SystemRandomNumberGenerator()
            return Runner.buffer(Data((0..<max(count, 0)).map { _ in UInt8.random(in: 0...255, using: &generator) }), in: context)
        }
        let storage = storage
        let keys: @convention(block) () -> [String] = { storage.keys() }
        let get: @convention(block) (String) -> Any = { storage.read($0) ?? NSNull() }
        let set: @convention(block) (String, String) -> Void = { storage.write($0, $1) }
        let remove: @convention(block) (String) -> Void = { storage.write($0, nil) }
        return [
            "post": post, "whenIdle": whenIdle, "connect": connect, "openUrl": openUrl, "request": request, "cancel": cancel,
            "encodeUtf8": encode, "decodeUtf8": decode, "randomBytes": random,
            "storage": ["keys": keys, "get": get, "set": set, "remove": remove] as [String: Any],
        ]
    }

    /// A function of the app as the script calls it.
    private func made(_ function: TesseraScript.Function, in context: JSContext) -> Any {
        func arguments() -> [Value] {
            (JSContext.currentArguments() as? [JSValue] ?? []).map { Value(json: $0.toObject() ?? NSNull()) }
        }
        switch function {
        case .action(let act):
            let call: @convention(block) () -> Void = {
                let given = arguments()
                DispatchQueue.main.async { MainActor.assumeIsolated { act(given) } }
            }
            return call
        case .function(let answer):
            let call: @convention(block) () -> JSValue? = { [unowned self, unowned context] in
                let given = arguments()
                return JSValue(newPromiseIn: context) { resolve, reject in
                    let settle = OnScriptThread(value: (resolve, reject))
                    Task { @MainActor in
                        do {
                            let value = try await answer(given)
                            self.perform { _ in settle.value.0?.call(withArguments: [value.json]) }
                        } catch {
                            let words = error.localizedDescription
                            self.perform { runner in
                                guard let context = runner.context else { return }
                                settle.value.1?.call(withArguments: [JSValue(newErrorFromMessage: words, in: context) as Any])
                            }
                        }
                    }
                }
            }
            return call
        case .events(let open):
            let call: @convention(block) (JSValue) -> Any = { [unowned self] callback in
                let id = nextId()
                let callback = OnScriptThread(value: callback)
                streams[id] = Task { @MainActor in
                    for await value in open() {
                        // One that was ended may still have values on their way.
                        self.perform { if $0.streams[id] != nil { callback.value.call(withArguments: [value.json]) } }
                    }
                    self.perform { $0.streams[id] = nil }
                }
                let stop: @convention(block) () -> Void = { [unowned self] in streams.removeValue(forKey: id)?.cancel() }
                return stop
            }
            return call
        }
    }

    private func send(
        _ method: String, _ url: String, headers: [String: String], body: Data?, done: JSValue, failed: JSValue
    ) -> Int {
        let id = nextId()
        let answer = OnScriptThread(value: (done, failed))
        guard let address = URL(string: url), address.scheme != nil else {
            // Later, as every other answer: the caller does not know the id yet.
            perform { _ in answer.value.1.call(withArguments: ["Not a full address: \(url)"]) }
            return id
        }
        var request = URLRequest(url: address)
        request.httpMethod = method
        request.httpBody = body
        for (name, value) in headers { request.setValue(value, forHTTPHeaderField: name) }
        let task = session.dataTask(with: request) { [weak self] data, response, error in
            self?.perform { runner in
                guard runner.requests.removeValue(forKey: id) != nil, let context = runner.context else { return }
                guard let response = response as? HTTPURLResponse, let bytes = Runner.buffer(data ?? Data(), in: context)
                else {
                    answer.value.1.call(withArguments: [error?.localizedDescription ?? "No answer"])
                    return
                }
                var fields: [String: String] = [:]
                for (name, value) in response.allHeaderFields { fields["\(name)".lowercased()] = "\(value)" }
                answer.value.0.call(withArguments: [response.statusCode, fields, bytes])
            }
        }
        requests[id] = task
        task.resume()
        return id
    }

    /// Copies bytes into an `ArrayBuffer` the script owns.
    private static func buffer(_ data: Data, in context: JSContext) -> JSValue? {
        let bytes = UnsafeMutableRawPointer.allocate(byteCount: max(data.count, 1), alignment: 1)
        data.withUnsafeBytes { source in
            if let base = source.baseAddress { bytes.copyMemory(from: base, byteCount: data.count) }
        }
        let buffer = JSObjectMakeArrayBufferWithBytesNoCopy(
            context.jsGlobalContextRef, bytes, data.count, { bytes, _ in bytes?.deallocate() }, nil, nil
        )
        return buffer.map { JSValue(jsValueRef: $0, in: context) }
    }

    /// The bytes of an `ArrayBuffer`, or of a view into one.
    private static func data(of value: JSValue) -> Data {
        guard let context = value.context?.jsGlobalContextRef, let object = value.jsValueRef else { return Data() }
        if JSValueGetTypedArrayType(context, object, nil) == kJSTypedArrayTypeArrayBuffer {
            guard let bytes = JSObjectGetArrayBufferBytesPtr(context, object, nil) else { return Data() }
            return Data(bytes: bytes, count: JSObjectGetArrayBufferByteLength(context, object, nil))
        }
        // The pointer is to the start of the buffer, not of this view into it.
        guard let bytes = JSObjectGetTypedArrayBytesPtr(context, object, nil) else { return Data() }
        let start = JSObjectGetTypedArrayByteOffset(context, object, nil)
        return Data(bytes: bytes + start, count: JSObjectGetTypedArrayByteLength(context, object, nil))
    }
}

/// The one thread a script runs on. Its run loop holds the script's timers and the work sent to it.
private final class ScriptThread: Thread, @unchecked Sendable {
    private var loop: CFRunLoop?
    private let started = DispatchSemaphore(value: 0)

    static func launch() -> ScriptThread {
        let thread = ScriptThread()
        thread.name = "Tessera script"
        thread.qualityOfService = .userInteractive
        // Deeply nested views need more than the half megabyte a thread gets.
        thread.stackSize = 8 << 20
        thread.start()
        thread.started.wait()
        return thread
    }

    override func main() {
        loop = CFRunLoopGetCurrent()
        // A run loop with nothing in it ends at once.
        RunLoop.current.add(Port(), forMode: .default)
        started.signal()
        while !isCancelled { autoreleasepool { _ = RunLoop.current.run(mode: .default, before: .distantFuture) } }
    }

    /// Ends the thread. Called on it.
    func stop() {
        cancel()
        // Work sent to a run loop does not end its wait, so without this it would never look.
        CFRunLoopStop(loop)
    }

    /// Runs something after what the thread is doing now. Called on it.
    func next(_ work: @escaping () -> Void) {
        CFRunLoopPerformBlock(loop, CFRunLoopMode.defaultMode.rawValue, work)
        CFRunLoopWakeUp(loop)
    }

    func perform(_ work: @escaping @Sendable () -> Void) {
        guard let loop else { return }
        CFRunLoopPerformBlock(loop, CFRunLoopMode.defaultMode.rawValue, work)
        CFRunLoopWakeUp(loop)
    }
}
