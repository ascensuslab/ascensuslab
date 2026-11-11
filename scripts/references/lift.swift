// Lifts the main subject out of a picture (macOS Vision) and puts it on plain white. Local, free; the source is only read.
import Foundation
import Vision
import CoreImage

let a = CommandLine.arguments
guard a.count == 3, let ci = CIImage(contentsOf: URL(fileURLWithPath: a[1]), options: [.applyOrientationProperty: true]) else {
    print("usage: lift in out"); exit(2)
}
let handler = VNImageRequestHandler(ciImage: ci)
let req = VNGenerateForegroundInstanceMaskRequest()
try handler.perform([req])
guard let res = req.results?.first else { print("no subject found"); exit(1) }
let buf = try res.generateMaskedImage(ofInstances: res.allInstances, from: handler, croppedToInstancesExtent: false)
let cut = CIImage(cvPixelBuffer: buf)
let white = CIImage(color: CIColor(red: 1, green: 1, blue: 1)).cropped(to: cut.extent)
try CIContext().writePNGRepresentation(of: cut.composited(over: white), to: URL(fileURLWithPath: a[2]),
                                       format: .RGBA8, colorSpace: CGColorSpace(name: CGColorSpace.sRGB)!)
print("lifted \(res.allInstances.count) subject(s) → \(a[2])")
