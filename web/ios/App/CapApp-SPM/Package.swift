// swift-tools-version: 5.9
import PackageDescription

// Repaired so Windows can prepare the iOS project without symlink privileges.
// On a Mac, `npx cap sync ios` rewrites this file the official way.
let package = Package(
    name: "CapApp-SPM",
    platforms: [.iOS(.v16)],
    products: [
        .library(
            name: "CapApp-SPM",
            targets: ["CapApp-SPM"])
    ],
    dependencies: [
        .package(name: "capacitor-ios", path: "symlinks/capacitor-ios"),
        .package(name: "CapacitorApp", path: "symlinks/CapacitorApp"),
        .package(name: "CapacitorKeyboard", path: "symlinks/CapacitorKeyboard"),
        .package(name: "CapacitorSplashScreen", path: "symlinks/CapacitorSplashScreen"),
        .package(name: "CapacitorStatusBar", path: "symlinks/CapacitorStatusBar")
    ],
    targets: [
        .target(
            name: "CapApp-SPM",
            dependencies: [
                .product(name: "Capacitor", package: "capacitor-ios"),
                .product(name: "CapacitorApp", package: "CapacitorApp"),
                .product(name: "CapacitorKeyboard", package: "CapacitorKeyboard"),
                .product(name: "CapacitorSplashScreen", package: "CapacitorSplashScreen"),
                .product(name: "CapacitorStatusBar", package: "CapacitorStatusBar")
            ]
        )
    ]
)
