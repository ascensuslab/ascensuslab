// Prints one JSON line per picture: the face's eyes, pupils and lips as pixel points from the top-left (macOS Vision).
import Foundation
import Vision
import CoreImage

func pts(_ r: VNFaceLandmarkRegion2D?, _ b: CGRect, _ W: CGFloat, _ H: CGFloat) -> [[Int]] {
    guard let r = r else { return [] }
    return r.normalizedPoints.map { [Int((b.minX + $0.x * b.width) * W), Int((1 - (b.minY + $0.y * b.height)) * H)] }
}
for path in CommandLine.arguments.dropFirst() {
    guard let ci = CIImage(contentsOf: URL(fileURLWithPath: path), options: [.applyOrientationProperty: true]) else { print("{}"); continue }
    let (W, H) = (ci.extent.width, ci.extent.height)
    let req = VNDetectFaceLandmarksRequest()
    try VNImageRequestHandler(ciImage: ci).perform([req])
    let faces = (req.results ?? []).sorted { $0.boundingBox.width * $0.boundingBox.height > $1.boundingBox.width * $1.boundingBox.height }
    guard let f = faces.first, let l = f.landmarks else { print("{}"); continue }
    let b = f.boundingBox
    let d: [String: Any] = ["leftEye": pts(l.leftEye, b, W, H), "rightEye": pts(l.rightEye, b, W, H), "leftPupil": pts(l.leftPupil, b, W, H),
                            "rightPupil": pts(l.rightPupil, b, W, H), "outerLips": pts(l.outerLips, b, W, H), "innerLips": pts(l.innerLips, b, W, H),
                            "jaw": pts(l.faceContour, b, W, H), "leftBrow": pts(l.leftEyebrow, b, W, H), "rightBrow": pts(l.rightEyebrow, b, W, H), "nose": pts(l.noseCrest, b, W, H),
                            "box": [Int(b.minX * W), Int((1 - b.maxY) * H), Int(b.width * W), Int(b.height * H)]]
    print(String(data: try JSONSerialization.data(withJSONObject: d), encoding: .utf8)!)
}
