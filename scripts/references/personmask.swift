// Writes the PERSON mask of each picture (macOS Vision person segmentation, accurate) as a grey PNG at the picture's size.
// usage: personmask in1 out1 [in2 out2 ...]
import Foundation
import Vision
import CoreImage

let a = Array(CommandLine.arguments.dropFirst())
guard a.count >= 2, a.count % 2 == 0 else { print("usage: personmask in out [in out ...]"); exit(2) }
let ctx = CIContext()
var i = 0
while i < a.count {
    let (src, dst) = (a[i], a[i + 1]); i += 2
    guard let ci = CIImage(contentsOf: URL(fileURLWithPath: src), options: [.applyOrientationProperty: true]) else { print("unreadable \(src)"); continue }
    let req = VNGeneratePersonSegmentationRequest()
    req.qualityLevel = .accurate
    req.outputPixelFormat = kCVPixelFormatType_OneComponent8
    do {
        try VNImageRequestHandler(ciImage: ci).perform([req])
        guard let buf = req.results?.first?.pixelBuffer else { print("NO PERSON \(src)"); continue }
        var m = CIImage(cvPixelBuffer: buf)
        m = m.transformed(by: CGAffineTransform(scaleX: ci.extent.width / m.extent.width, y: ci.extent.height / m.extent.height))
        try ctx.writePNGRepresentation(of: m.cropped(to: ci.extent), to: URL(fileURLWithPath: dst), format: .L8,
                                       colorSpace: CGColorSpace(name: CGColorSpace.linearGray)!)
        print("ok \(Int(CVPixelBufferGetWidth(buf)))x\(Int(CVPixelBufferGetHeight(buf))) \(dst)")
    } catch { print("FAILED \(src): \(error)") }
}
