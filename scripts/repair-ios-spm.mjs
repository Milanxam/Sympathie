// Capacitor iOS sync creates directory symlinks. Windows often blocks that
// unless Developer Mode is on. Junctions keep the same folder names SwiftPM
// expects, and this rewrites Package.swift after a failed Windows sync.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";

const web = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "web");
const spm = path.join(web, "ios/App/CapApp-SPM");
const links = path.join(spm, "symlinks");

const packages = [
  ["capacitor-ios", path.join(web, "node_modules/@capacitor/ios")],
  ["CapacitorApp", path.join(web, "node_modules/@capacitor/app")],
  ["CapacitorKeyboard", path.join(web, "node_modules/@capacitor/keyboard")],
  ["CapacitorSplashScreen", path.join(web, "node_modules/@capacitor/splash-screen")],
  ["CapacitorStatusBar", path.join(web, "node_modules/@capacitor/status-bar")],
];

if (!fs.existsSync(spm)) {
  console.log("skip ios spm repair; ios project missing");
  process.exit(0);
}

fs.mkdirSync(links, { recursive: true });

for (const [name, target] of packages) {
  const dest = path.join(links, name);
  if (fs.existsSync(dest)) continue;
  if (process.platform === "win32") {
    const result = spawnSync("cmd", ["/c", "mklink", "/J", dest, target], { stdio: "inherit" });
    if (result.status !== 0) {
      console.error("junction failed", name);
      process.exit(result.status || 1);
    }
  } else {
    fs.symlinkSync(target, dest, "dir");
  }
}

const packageSwift = `// swift-tools-version: 5.9
import PackageDescription

// Repaired so Windows can prepare the iOS project without symlink privileges.
// On a Mac, \`npx cap sync ios\` rewrites this file the official way.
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
`;

fs.writeFileSync(path.join(spm, "Package.swift"), packageSwift);
console.log("repaired ios/App/CapApp-SPM/Package.swift");
