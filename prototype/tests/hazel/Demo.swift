import HazelUI
import SwiftUI

@main
struct HazelProbe: App {
    @State private var host = TreeHost(engine: JSEngine())

    var body: some Scene {
        WindowGroup {
            Group {
                if let error = host.lastException ?? host.lastError {
                    Text(error)
                } else {
                    TreeView(tree: host.tree)
                }
            }
            .task {
                guard host.batches == 0 else { return }
                let url = Bundle.main.url(forResource: "v3", withExtension: "js")!
                let script = try! String(contentsOf: url, encoding: .utf8)
                host.engine.perform("mount") { engine in
                    engine.boot(ready: [])
                    engine.evaluate(script, url: url)
                }
            }
        }
    }
}
