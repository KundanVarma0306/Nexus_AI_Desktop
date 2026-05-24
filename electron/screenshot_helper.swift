import ScreenCaptureKit
import CoreGraphics
import Foundation
import ImageIO
import UniformTypeIdentifiers

@main
struct ScreenshotHelper {
    static func main() async {
        let arguments = CommandLine.arguments
        guard arguments.count >= 3 else {
            print("Usage: screenshot_helper <output_path> <display_id> [exclude_app_name1] [exclude_app_name2] ...")
            exit(1)
        }
        
        let outputPath = arguments[1]
        let displayIDStr = arguments[2]
        let appsToExclude = Array(arguments.dropFirst(3))
        
        do {
            // Get shareable content (excluding offscreen windows)
            let content = try await SCShareableContent.excludingDesktopWindows(false, onScreenWindowsOnly: true)
            
            // Find target display matching displayIDStr
            var targetDisplay = content.displays.first
            if let displayIDVal = UInt32(displayIDStr) {
                if let foundDisplay = content.displays.first(where: { $0.displayID == displayIDVal }) {
                    targetDisplay = foundDisplay
                }
            }
            
            guard let display = targetDisplay else {
                print("Error: No displays found.")
                exit(1)
            }
            
            // Filter applications to exclude
            let excludedApps = content.applications.filter { app in
                let appName = app.applicationName.lowercased()
                let bundleId = app.bundleIdentifier.lowercased()
                return appsToExclude.contains { excludeName in
                    let lowerExclude = excludeName.lowercased()
                    return appName.contains(lowerExclude) || bundleId.contains(lowerExclude)
                }
            }
            
            // Create content filter (exclude the selected applications)
            let filter = SCContentFilter(display: display, excludingApplications: excludedApps, exceptingWindows: [])
            
            // Configure stream properties
            let config = SCStreamConfiguration()
            config.width = Int(display.width)
            config.height = Int(display.height)
            config.showsCursor = false
            
            // Capture the image from screen
            let cgImage = try await SCScreenshotManager.captureImage(contentFilter: filter, configuration: config)
            
            // Write image to destination path
            let url = URL(fileURLWithPath: outputPath)
            guard let destination = CGImageDestinationCreateWithURL(url as CFURL, UTType.png.identifier as CFString, 1, nil) else {
                print("Error: Failed to create image destination.")
                exit(1)
            }
            
            CGImageDestinationAddImage(destination, cgImage, nil)
            guard CGImageDestinationFinalize(destination) else {
                print("Error: Failed to write image to disk.")
                exit(1)
            }
            
            print("Success: Screenshot saved to \(outputPath)")
            exit(0)
        } catch {
            print("Error: \(error.localizedDescription)")
            exit(1)
        }
    }
}
