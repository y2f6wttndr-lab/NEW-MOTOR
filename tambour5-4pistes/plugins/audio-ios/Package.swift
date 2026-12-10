// swift-tools-version: 5.9
// Réglages audio iOS de TAMBOUR MIXER (Capacitor 8, Swift Package Manager).
import PackageDescription

let package = Package(
    name: "AudioReglages",
    platforms: [.iOS(.v15)],
    products: [
        .library(name: "AudioReglages", targets: ["AudioReglagesPlugin"])
    ],
    dependencies: [
        .package(url: "https://github.com/ionic-team/capacitor-swift-pm.git", from: "8.0.0")
    ],
    targets: [
        .target(
            name: "AudioReglagesPlugin",
            dependencies: [
                .product(name: "Capacitor", package: "capacitor-swift-pm"),
                .product(name: "Cordova", package: "capacitor-swift-pm")
            ],
            path: "ios/Sources/AudioReglagesPlugin",
            linkerSettings: [.linkedFramework("AVFoundation")]
        )
    ]
)
