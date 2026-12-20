import AppKit

let args = CommandLine.arguments
let logoPath = args[1]
let outPath = args[2]
let width = 1536
let height = 1080

let yellow = NSColor(srgbRed: 0xFD / 255.0, green: 0xBD / 255.0, blue: 0x2F / 255.0, alpha: 1)
let background = NSColor(srgbRed: 0x0A / 255.0, green: 0x0E / 255.0, blue: 0x14 / 255.0, alpha: 1)

let rep = NSBitmapImageRep(
    bitmapDataPlanes: nil, pixelsWide: width, pixelsHigh: height, bitsPerSample: 8,
    samplesPerPixel: 4, hasAlpha: true, isPlanar: false, colorSpaceName: .deviceRGB,
    bytesPerRow: 0, bitsPerPixel: 0)!
NSGraphicsContext.saveGraphicsState()
NSGraphicsContext.current = NSGraphicsContext(bitmapImageRep: rep)

background.setFill()
NSRect(x: 0, y: 0, width: width, height: height).fill()

func centered(_ text: NSAttributedString, top: CGFloat) {
    let size = text.size()
    text.draw(at: NSPoint(x: (CGFloat(width) - size.width) / 2, y: CGFloat(height) - top - size.height))
}

let logo = NSImage(contentsOfFile: logoPath)!
let logoSize: CGFloat = 260
logo.draw(in: NSRect(
    x: (CGFloat(width) - logoSize) / 2, y: CGFloat(height) - 200 - logoSize,
    width: logoSize, height: logoSize))

let titleFont = NSFont.systemFont(ofSize: 112, weight: .bold)
let title = NSMutableAttributedString(
    string: "Open", attributes: [.font: titleFont, .foregroundColor: NSColor.white, .kern: -2])
title.append(NSAttributedString(
    string: "Tasklog", attributes: [.font: titleFont, .foregroundColor: yellow, .kern: -2]))
centered(title, top: 490)

centered(NSAttributedString(
    string: "Free and open source  ·  Mac  ·  Windows  ·  Linux",
    attributes: [
        .font: NSFont.systemFont(ofSize: 44, weight: .medium),
        .foregroundColor: NSColor.white.withAlphaComponent(0.85),
    ]), top: 660)

centered(NSAttributedString(
    string: "github.com/tanin47/opentasklog",
    attributes: [
        .font: NSFont.monospacedSystemFont(ofSize: 40, weight: .medium),
        .foregroundColor: yellow,
    ]), top: 770)

NSGraphicsContext.restoreGraphicsState()
try! rep.representation(using: .png, properties: [:])!.write(to: URL(fileURLWithPath: outPath))
