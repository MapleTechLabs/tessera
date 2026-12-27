// swift-tools-version: 6.0
import PackageDescription

let package = Package(
    name: "Tessera",
    platforms: [.iOS(.v18), .macOS(.v15)],
    products: [.library(name: "Tessera", targets: ["Tessera"])],
    targets: [
        .target(name: "Tessera"),
        .testTarget(name: "TesseraTests", dependencies: ["Tessera"], resources: [.copy("Fixtures")])
    ]
)
