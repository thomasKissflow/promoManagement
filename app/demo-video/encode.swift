// Encodes the recorder's frames into an H.264 MP4 (1920x1080, 30 fps, BT.709) with Apple's AVFoundation, so no
// ffmpeg is needed. Usage: swift encode.swift <manifest.tsv> <out.mp4>. Each manifest line is "<seconds>\t<jpeg path>";
// every output tick shows the newest frame at or before it (the screencast only sends frames when the page repaints).
import AVFoundation
import CoreGraphics
import Foundation
import ImageIO

let args = CommandLine.arguments
guard args.count == 3 else { fatalError("usage: swift encode.swift <manifest.tsv> <out.mp4>") }
let W = 1920, H = 1080, FPS: Int32 = 30

let frames: [(Double, String)] = try String(contentsOfFile: args[1], encoding: .utf8).split(separator: "\n").compactMap { line in
  let p = line.split(separator: "\t")
  guard p.count == 2, let t = Double(p[0]) else { return nil }
  return (t, String(p[1]))
}
guard !frames.isEmpty else { fatalError("no frames") }

let url = URL(fileURLWithPath: args[2])
try? FileManager.default.removeItem(at: url)
let writer = try AVAssetWriter(outputURL: url, fileType: .mp4)
writer.shouldOptimizeForNetworkUse = true
let input = AVAssetWriterInput(mediaType: .video, outputSettings: [
  AVVideoCodecKey: AVVideoCodecType.h264,
  AVVideoWidthKey: W,
  AVVideoHeightKey: H,
  AVVideoColorPropertiesKey: [
    AVVideoColorPrimariesKey: AVVideoColorPrimaries_ITU_R_709_2,
    AVVideoTransferFunctionKey: AVVideoTransferFunction_ITU_R_709_2,
    AVVideoYCbCrMatrixKey: AVVideoYCbCrMatrix_ITU_R_709_2
  ],
  AVVideoCompressionPropertiesKey: [
    AVVideoAverageBitRateKey: 12_000_000,
    AVVideoProfileLevelKey: AVVideoProfileLevelH264HighAutoLevel,
    AVVideoMaxKeyFrameIntervalKey: 60,
    AVVideoExpectedSourceFrameRateKey: FPS
  ]
])
input.expectsMediaDataInRealTime = false
let adaptor = AVAssetWriterInputPixelBufferAdaptor(assetWriterInput: input, sourcePixelBufferAttributes: [
  kCVPixelBufferPixelFormatTypeKey as String: kCVPixelFormatType_32BGRA,
  kCVPixelBufferWidthKey as String: W,
  kCVPixelBufferHeightKey as String: H
])
writer.add(input)
guard writer.startWriting() else { fatalError("cannot start: \(String(describing: writer.error))") }
writer.startSession(atSourceTime: .zero)

func load(_ path: String) -> CGImage? {
  guard let src = CGImageSourceCreateWithURL(URL(fileURLWithPath: path) as CFURL, nil) else { return nil }
  return CGImageSourceCreateImageAtIndex(src, 0, nil)
}

let space = CGColorSpace(name: CGColorSpace.sRGB)!
let total = frames.last!.0
var idx = 0, shown = -1, tick: Int64 = 0
var image: CGImage? = nil
while Double(tick) / Double(FPS) <= total {
  let t = Double(tick) / Double(FPS)
  while idx + 1 < frames.count && frames[idx + 1].0 <= t { idx += 1 }
  if idx != shown { image = load(frames[idx].1) ?? image; shown = idx }
  while !input.isReadyForMoreMediaData { usleep(1000) }
  var pb: CVPixelBuffer?
  CVPixelBufferPoolCreatePixelBuffer(nil, adaptor.pixelBufferPool!, &pb)
  guard let buffer = pb, let img = image else { fatalError("no pixel buffer or image at \(t)s") }
  CVPixelBufferLockBaseAddress(buffer, [])
  let ctx = CGContext(data: CVPixelBufferGetBaseAddress(buffer), width: W, height: H, bitsPerComponent: 8, bytesPerRow: CVPixelBufferGetBytesPerRow(buffer), space: space,
                      bitmapInfo: CGImageAlphaInfo.premultipliedFirst.rawValue | CGBitmapInfo.byteOrder32Little.rawValue)!
  ctx.interpolationQuality = .high
  ctx.draw(img, in: CGRect(x: 0, y: 0, width: W, height: H))
  CVPixelBufferUnlockBaseAddress(buffer, [])
  adaptor.append(buffer, withPresentationTime: CMTime(value: tick, timescale: FPS))
  tick += 1
}
input.markAsFinished()
let done = DispatchSemaphore(value: 0)
writer.finishWriting { done.signal() }
done.wait()
if writer.status == .completed { print("ok: \(tick) frames, \(String(format: "%.1f", Double(tick) / Double(FPS)))s -> \(args[2])") } else { fatalError("failed: \(String(describing: writer.error))") }
