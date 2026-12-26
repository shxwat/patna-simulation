// The subjects of a picture as one grey mask each, found by macOS itself: swift cutout.swift in.png out-prefix
import AppKit
import Vision
let url = URL(fileURLWithPath: CommandLine.arguments[1]), out = CommandLine.arguments[2]
let handler = VNImageRequestHandler(url: url), request = VNGenerateForegroundInstanceMaskRequest()
try handler.perform([request])
guard let found = request.results?.first else { print("nothing found"); exit(1) }
for i in found.allInstances {
  let buffer = try found.generateScaledMaskForImage(forInstances: IndexSet(integer: i), from: handler)
  let image = CIImage(cvPixelBuffer: buffer), context = CIContext()
  try context.writePNGRepresentation(of: image, to: URL(fileURLWithPath: "\(out)-\(i).png"), format: .L8, colorSpace: CGColorSpace(name: CGColorSpace.linearGray)!)
}
print(out, found.allInstances.count)
