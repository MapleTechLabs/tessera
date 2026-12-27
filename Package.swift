// swift-tools-version: 6.0
import Foundation
import PackageDescription

let package = Package(
    name: "Tessera",
    platforms: [.iOS(.v18), .macOS(.v15)],
    products: [.library(name: "Tessera", targets: ["Tessera"])],
    targets: [.target(name: "Tessera")]
)

// The npm package brings the sources, so that an app can use the ones that belong to its script, but not the tests.
if FileManager.default.fileExists(atPath: Context.packageDirectory + "/Tests") {
    package.targets.append(
        .testTarget(name: "TesseraTests", dependencies: ["Tessera"], resources: [.copy("Fixtures")])
    )
}
