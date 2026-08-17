#!/usr/bin/env swift
//
// Regenerates the macOS/Linux app icons from icons/source/master-square-1024.png.
//
//   npm run icons
//
// macOS does not round or inset app icons for you the way iOS does — every Mac app
// ships artwork that is already squircle-shaped with its own transparent margin, and
// the system draws it verbatim. This script takes the full-bleed square master and
// composes it onto Apple's icon grid so Kaori sits in the Dock like everything else:
//
//   1024 canvas (transparent)
//    +- 100px margin
//    +- 824x824 body, continuous ("squircle") corners, radius 185.4
//    |    +- centre 824x824 crop of the master, 1:1, no rescaling
//    +- drop shadow underneath
//
// The body geometry and the shadow falloff were measured off shipping macOS icons
// (Claude.app, Discord.app): both have an opaque 824x824 body at (100,100) in a 1024
// canvas, and a shadow whose alpha profile this one matches to ~1/255.
//
// Windows assets (icon.ico, Square*Logo.png) are deliberately NOT touched — Windows
// wants square icons, and those are still generated from the square master.

import AppKit
import QuartzCore

// MARK: - Geometry

let canvas = 1024.0
let bodySize = 824.0
let bodyOrigin = (canvas - bodySize) / 2  // 100
let cornerRadius = 185.4                  // Apple's macOS icon grid

let shadowOpacity = 0.30
let shadowBlur = 22.0
let shadowOffsetY = 10.0

// MARK: - Paths

let scriptDir = URL(fileURLWithPath: CommandLine.arguments[0]).deletingLastPathComponent()
let projectDir = scriptDir.deletingLastPathComponent()
let iconsDir = projectDir.appendingPathComponent("src-tauri/icons")
let masterURL = iconsDir.appendingPathComponent("source/master-square-1024.png")

func fail(_ message: String) -> Never {
    FileHandle.standardError.write("error: \(message)\n".data(using: .utf8)!)
    exit(1)
}

// MARK: - Bitmap helpers

func loadImage(_ url: URL) -> CGImage {
    guard let source = CGImageSourceCreateWithURL(url as CFURL, nil),
          let image = CGImageSourceCreateImageAtIndex(source, 0, nil)
    else { fail("could not read \(url.path)") }
    return image
}

func newContext(_ size: Int) -> CGContext {
    guard let ctx = CGContext(data: nil, width: size, height: size, bitsPerComponent: 8,
                              bytesPerRow: 0, space: CGColorSpaceCreateDeviceRGB(),
                              bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue)
    else { fail("could not create a \(size)x\(size) bitmap") }
    ctx.clear(CGRect(x: 0, y: 0, width: size, height: size))
    return ctx
}

func writePNG(_ image: CGImage, to url: URL) {
    try? FileManager.default.createDirectory(at: url.deletingLastPathComponent(),
                                             withIntermediateDirectories: true)
    guard let dest = CGImageDestinationCreateWithURL(url as CFURL, "public.png" as CFString, 1, nil)
    else { fail("could not write \(url.path)") }
    CGImageDestinationAddImage(dest, image, nil)
    guard CGImageDestinationFinalize(dest) else { fail("could not finalize \(url.path)") }
}

/// Halve repeatedly before the final step — a single 1024 -> 16 draw loses too much detail.
func resized(_ image: CGImage, to size: Int) -> CGImage {
    var current = image
    while current.width / 2 > size {
        let half = current.width / 2
        let ctx = newContext(half)
        ctx.interpolationQuality = .high
        ctx.draw(current, in: CGRect(x: 0, y: 0, width: half, height: half))
        guard let next = ctx.makeImage() else { fail("resize to \(half) failed") }
        current = next
    }
    if current.width == size { return current }
    let ctx = newContext(size)
    ctx.interpolationQuality = .high
    ctx.draw(current, in: CGRect(x: 0, y: 0, width: size, height: size))
    guard let out = ctx.makeImage() else { fail("resize to \(size) failed") }
    return out
}

// MARK: - Compose the master

let master = loadImage(masterURL)
guard master.width == master.height else { fail("master must be square, got \(master.width)x\(master.height)") }

// The body is masked by a CALayer so the corners are true continuous curves;
// CGPath(roundedRect:) only gives circular ones, which read subtly wrong next to
// other Dock icons.
let bodyContext = newContext(Int(canvas))
let root = CALayer()
root.frame = CGRect(x: 0, y: 0, width: canvas, height: canvas)
root.isGeometryFlipped = false  // keeps the artwork the right way up

let body = CALayer()
body.frame = CGRect(x: bodyOrigin, y: bodyOrigin, width: bodySize, height: bodySize)
body.cornerRadius = cornerRadius
body.cornerCurve = .continuous
body.masksToBounds = true
body.contents = master
// Centre-crop the master instead of shrinking it into the body: the outer band of the
// artwork is flat background, and this keeps the moon at exactly the apparent size it
// has today. At a 1024 master it is a pixel-for-pixel crop.
let visible = bodySize / canvas
let inset = (1 - visible) / 2
body.contentsRect = CGRect(x: inset, y: inset, width: visible, height: visible)
root.addSublayer(body)
root.render(in: bodyContext)

guard let bodyImage = bodyContext.makeImage() else { fail("could not render the icon body") }

// CALayer.render(in:) skips layer shadows, so the shadow is drawn here instead.
let composed = newContext(Int(canvas))
composed.setShadow(offset: CGSize(width: 0, height: -shadowOffsetY), blur: shadowBlur,
                   color: CGColor(red: 0, green: 0, blue: 0, alpha: shadowOpacity))
composed.draw(bodyImage, in: CGRect(x: 0, y: 0, width: canvas, height: canvas))
guard let icon = composed.makeImage() else { fail("could not compose the icon") }

// MARK: - Emit

writePNG(icon, to: iconsDir.appendingPathComponent("icon.png"))

// PNGs referenced by tauri.conf.json (window icon on Linux/Windows).
for (size, name) in [(32, "32x32.png"), (128, "128x128.png"), (256, "128x128@2x.png")] {
    writePNG(resized(icon, to: size), to: iconsDir.appendingPathComponent(name))
}

// icon.icns via iconutil.
let iconsetDir = iconsDir.appendingPathComponent("icon.iconset")
try? FileManager.default.removeItem(at: iconsetDir)
try? FileManager.default.createDirectory(at: iconsetDir, withIntermediateDirectories: true)
let slots: [(Int, String)] = [
    (16, "icon_16x16.png"), (32, "icon_16x16@2x.png"),
    (32, "icon_32x32.png"), (64, "icon_32x32@2x.png"),
    (128, "icon_128x128.png"), (256, "icon_128x128@2x.png"),
    (256, "icon_256x256.png"), (512, "icon_256x256@2x.png"),
    (512, "icon_512x512.png"), (1024, "icon_512x512@2x.png"),
]
for (size, name) in slots {
    writePNG(resized(icon, to: size), to: iconsetDir.appendingPathComponent(name))
}

let iconutil = Process()
iconutil.executableURL = URL(fileURLWithPath: "/usr/bin/iconutil")
iconutil.arguments = ["-c", "icns", iconsetDir.path,
                      "-o", iconsDir.appendingPathComponent("icon.icns").path]
try iconutil.run()
iconutil.waitUntilExit()
guard iconutil.terminationStatus == 0 else { fail("iconutil failed") }
try? FileManager.default.removeItem(at: iconsetDir)

print("""
wrote \(iconsDir.path):
  icon.png (1024), icon.icns, 32x32.png, 128x128.png, 128x128@2x.png
  icon.ico and Square*Logo.png left untouched (Windows keeps the square artwork)
""")
