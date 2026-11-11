// Prints, for each picture, the lowest point of the face outline (the chin) in pixels from the top (macOS Vision, local).
import Foundation
import Vision
import CoreImage

for path in CommandLine.arguments.dropFirst() {
    guard let ci = CIImage(contentsOf: URL(fileURLWithPath: path), options: [.applyOrientationProperty: true]) else { print("unreadable"); continue }
    let H = ci.extent.height
    let req = VNDetectFaceLandmarksRequest()
    try VNImageRequestHandler(ciImage: ci).perform([req])
    let faces = (req.results ?? []).sorted { $0.boundingBox.width * $0.boundingBox.height > $1.boundingBox.width * $1.boundingBox.height }
    guard let f = faces.first, let contour = f.landmarks?.faceContour else { print("none"); continue }
    let b = f.boundingBox
    let lowest = contour.normalizedPoints.map { b.minY + $0.y * b.height }.min() ?? b.minY
    print(Int((1 - lowest) * H))
}
