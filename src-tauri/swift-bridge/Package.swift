// swift-tools-version:5.10
// Pinned to Swift 5 language mode (not 6) so the FFI plumbing below — a module-global
// mutable dictionary shared across @_cdecl entry points — doesn't need to satisfy Swift
// 6's strict-concurrency Sendable checking. It's still built by the Swift 6.3.1
// toolchain; this only affects which language-mode diagnostics apply.
import PackageDescription

let package = Package(
    name: "SpeechBridge",
    platforms: [.macOS(.v13)],
    products: [
        // Static lib so build.rs can link it straight into the Rust binary via
        // cargo:rustc-link-lib=static=... — no dylib to bundle/rpath separately.
        .library(name: "SpeechBridge", type: .static, targets: ["SpeechBridge"])
    ],
    targets: [
        .target(name: "SpeechBridge")
    ]
)
