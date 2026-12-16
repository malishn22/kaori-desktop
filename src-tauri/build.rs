use std::env;
use std::process::Command;

fn main() {
    tauri_build::build();

    let target_os = env::var("CARGO_CFG_TARGET_OS").unwrap_or_default();
    if target_os != "macos" {
        return; // dictation is macOS-only; keep other platforms building cleanly
    }

    println!("cargo:rerun-if-changed=build.rs");
    println!("cargo:rustc-link-lib=framework=Speech");
    println!("cargo:rustc-link-lib=framework=AVFoundation");
    println!("cargo:rustc-link-lib=framework=CoreMedia");
    println!("cargo:rustc-link-lib=framework=Foundation");

    let swift_dir = "swift-bridge";
    let out_dir = env::var("OUT_DIR").unwrap();
    let swift_build_dir = format!("{out_dir}/swift-build");
    println!("cargo:rerun-if-changed={swift_dir}");

    let target_arch = env::var("CARGO_CFG_TARGET_ARCH").unwrap_or_default();
    let swift_triple = match target_arch.as_str() {
        "x86_64" => "x86_64-apple-macosx",
        "aarch64" => "arm64-apple-macosx",
        other => panic!("unsupported target arch '{other}' for the Swift dictation bridge"),
    };

    let output = Command::new("swift")
        .args([
            "build",
            "-c",
            "release",
            "--triple",
            swift_triple,
            "--package-path",
            swift_dir,
            "--scratch-path",
            &swift_build_dir,
        ])
        .output()
        .expect("Failed to invoke `swift build` — is a Swift toolchain installed?");
    if !output.status.success() {
        eprintln!("Swift build STDOUT:\n{}", String::from_utf8_lossy(&output.stdout));
        eprintln!("Swift build STDERR:\n{}", String::from_utf8_lossy(&output.stderr));
        panic!("Swift dictation bridge build failed with exit code: {:?}", output.status.code());
    }

    println!("cargo:rustc-link-search=native={swift_build_dir}/release");
    println!("cargo:rustc-link-lib=static=SpeechBridge");
    // The Swift runtime itself isn't statically linked in — these rpaths point the
    // linked binary at it. /usr/lib/swift covers modern macOS's bundled runtime;
    // the Xcode toolchain path is a fallback for older systems that predate it.
    println!("cargo:rustc-link-arg=-Wl,-rpath,/usr/lib/swift");
    if let Ok(xcode_output) = Command::new("xcode-select").arg("-p").output() {
        if xcode_output.status.success() {
            let xcode_path = String::from_utf8_lossy(&xcode_output.stdout).trim().to_string();
            println!(
                "cargo:rustc-link-arg=-Wl,-rpath,{xcode_path}/Toolchains/XcodeDefault.xctoolchain/usr/lib/swift-5.5/macosx"
            );
            println!(
                "cargo:rustc-link-arg=-Wl,-rpath,{xcode_path}/Toolchains/XcodeDefault.xctoolchain/usr/lib/swift/macosx"
            );
        }
    }
}
