// Prints the face box of each picture given (macOS Vision, local): path, picture size, then x y w h in pixels from the top-left.
import Foundation
import Vision
import CoreImage

for path in CommandLine.arguments.dropFirst() {
    guard let ci = CIImage(contentsOf: URL(fileURLWithPath: path), options: [.applyOrientationProperty: true]) else { print("\(path)\tunreadable"); continue }
    let W = ci.extent.width, H = ci.extent.height
    let req = VNDetectFaceRectanglesRequest()
    try VNImageRequestHandler(ciImage: ci).perform([req])
    let faces = (req.results ?? []).sorted { $0.boundingBox.width * $0.boundingBox.height > $1.boundingBox.width * $1.boundingBox.height }
    guard let f = faces.first else { print("\(path)\t\(Int(W))x\(Int(H))\tno face"); continue }
    let b = f.boundingBox
    print("\(path)\t\(Int(W))x\(Int(H))\t\(Int(b.minX * W)) \(Int((1 - b.maxY) * H)) \(Int(b.width * W)) \(Int(b.height * H))\tfaces=\(faces.count)")
}
