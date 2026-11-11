// Cuts the main subject out of each picture (macOS Vision) and writes it as a PNG with a transparent background, same
// size and position as the source. Local, free; the sources are only read. usage: cutout in1 out1 [in2 out2 ...]
import Foundation
import Vision
import CoreImage

let a = Array(CommandLine.arguments.dropFirst())
guard a.count >= 2, a.count % 2 == 0 else { print("usage: cutout in out [in out ...]"); exit(2) }
let ctx = CIContext()
var i = 0
while i < a.count {
    let (src, dst) = (a[i], a[i + 1]); i += 2
    guard let ci = CIImage(contentsOf: URL(fileURLWithPath: src), options: [.applyOrientationProperty: true]) else { print("unreadable \(src)"); continue }
    let handler = VNImageRequestHandler(ciImage: ci)
    let req = VNGenerateForegroundInstanceMaskRequest()
    do {
        try handler.perform([req])
        guard let res = req.results?.first else { print("NO SUBJECT \(src)"); continue }
        let buf = try res.generateMaskedImage(ofInstances: res.allInstances, from: handler, croppedToInstancesExtent: false)
        try ctx.writePNGRepresentation(of: CIImage(cvPixelBuffer: buf), to: URL(fileURLWithPath: dst), format: .RGBA8,
                                       colorSpace: CGColorSpace(name: CGColorSpace.sRGB)!)
        print("ok \(res.allInstances.count) \(dst)")
    } catch { print("FAILED \(src): \(error)") }
}
