// Makes the smaller share copy of the finished video with Apple's AVFoundation (no ffmpeg): the picture is decoded,
// scaled to 1280x720 and re-encoded as H.264 at a low average bitrate; the AAC soundtrack is copied as it is.
// Usage: share <in.mp4> <out.mp4> [video bits per second, default 700000]. Same content and length as the input.
// share --info <file.mp4> [seconds…] prints whether it plays, its length, size and tracks, and saves a decoded frame
// at each given second next to the file (to check the copy really decodes).
import AVFoundation
import Foundation
import ImageIO
import UniformTypeIdentifiers

let a = CommandLine.arguments
if a.count >= 3 && a[1] == "--info" {
  let url = URL(fileURLWithPath: a[2])
  let s = DispatchSemaphore(value: 0)
  Task {
    do {
      let asset = AVURLAsset(url: url)
      let (playable, dur, tracks) = try await asset.load(.isPlayable, .duration, .tracks)
      var desc: [String] = []
      for t in tracks {
        let (rate, size) = try await t.load(.estimatedDataRate, .naturalSize)
        let type = t.mediaType
        desc.append("\(type.rawValue) \(Int(size.width))x\(Int(size.height)) \(Int(rate / 1000)) kbps")
      }
      let bytes = (try FileManager.default.attributesOfItem(atPath: url.path)[.size] as? NSNumber)?.intValue ?? 0
      print(String(format: "playable %@ · %.2f s · %.1f MB · ", playable ? "yes" : "no", dur.seconds, Double(bytes) / 1_048_576) + desc.joined(separator: " · "))
      let gen = AVAssetImageGenerator(asset: asset)
      gen.requestedTimeToleranceBefore = .zero
      gen.requestedTimeToleranceAfter = .zero
      for sec in a.dropFirst(3).compactMap(Double.init) {
        let (img, _) = try await gen.image(at: CMTime(seconds: sec, preferredTimescale: 600))
        let out = url.deletingPathExtension().path + String(format: "-%07.2f.jpg", sec)
        let dest = CGImageDestinationCreateWithURL(URL(fileURLWithPath: out) as CFURL, UTType.jpeg.identifier as CFString, 1, nil)!
        CGImageDestinationAddImage(dest, img, nil)
        CGImageDestinationFinalize(dest)
        print("frame \(sec)s -> \(out)")
      }
    } catch { print("error: \(error)") }
    s.signal()
  }
  s.wait()
  exit(0)
}
guard a.count >= 3 else { fatalError("usage: share <in.mp4> <out.mp4> [video bps]") }
let bps = a.count > 3 ? Int(a[3]) ?? 700_000 : 700_000
let W = 1280, H = 720
let asset = AVURLAsset(url: URL(fileURLWithPath: a[1]))
let outURL = URL(fileURLWithPath: a[2])
try? FileManager.default.removeItem(at: outURL)

let sem = DispatchSemaphore(value: 0)
var failure: String? = nil
Task {
  do {
    let vTrack = try await asset.loadTracks(withMediaType: .video).first!
    let aTrack = try await asset.loadTracks(withMediaType: .audio).first
    let fps = try await vTrack.load(.nominalFrameRate)
    let reader = try AVAssetReader(asset: asset)
    let vOut = AVAssetReaderTrackOutput(track: vTrack, outputSettings: [
      kCVPixelBufferPixelFormatTypeKey as String: kCVPixelFormatType_420YpCbCr8BiPlanarVideoRange,
      kCVPixelBufferWidthKey as String: W,
      kCVPixelBufferHeightKey as String: H
    ])
    vOut.alwaysCopiesSampleData = false
    reader.add(vOut)
    var aOut: AVAssetReaderTrackOutput? = nil
    var aHint: CMFormatDescription? = nil
    if let t = aTrack {
      let o = AVAssetReaderTrackOutput(track: t, outputSettings: nil)
      reader.add(o)
      aOut = o
      aHint = try await t.load(.formatDescriptions).first
    }
    let writer = try AVAssetWriter(outputURL: outURL, fileType: .mp4)
    writer.shouldOptimizeForNetworkUse = true
    let vIn = AVAssetWriterInput(mediaType: .video, outputSettings: [
      AVVideoCodecKey: AVVideoCodecType.h264,
      AVVideoWidthKey: W,
      AVVideoHeightKey: H,
      AVVideoScalingModeKey: AVVideoScalingModeResizeAspect,
      AVVideoColorPropertiesKey: [
        AVVideoColorPrimariesKey: AVVideoColorPrimaries_ITU_R_709_2,
        AVVideoTransferFunctionKey: AVVideoTransferFunction_ITU_R_709_2,
        AVVideoYCbCrMatrixKey: AVVideoYCbCrMatrix_ITU_R_709_2
      ],
      AVVideoCompressionPropertiesKey: [
        AVVideoAverageBitRateKey: bps,
        AVVideoProfileLevelKey: AVVideoProfileLevelH264HighAutoLevel,
        AVVideoMaxKeyFrameIntervalKey: 150,
        AVVideoExpectedSourceFrameRateKey: Int(fps.rounded())
      ]
    ])
    vIn.expectsMediaDataInRealTime = false
    writer.add(vIn)
    var aIn: AVAssetWriterInput? = nil
    if aOut != nil {
      let i = AVAssetWriterInput(mediaType: .audio, outputSettings: nil, sourceFormatHint: aHint)
      i.expectsMediaDataInRealTime = false
      writer.add(i)
      aIn = i
    }
    guard reader.startReading() else { throw NSError(domain: "share", code: 1, userInfo: [NSLocalizedDescriptionKey: "reader: \(String(describing: reader.error))"]) }
    guard writer.startWriting() else { throw NSError(domain: "share", code: 2, userInfo: [NSLocalizedDescriptionKey: "writer: \(String(describing: writer.error))"]) }
    writer.startSession(atSourceTime: .zero)
    let group = DispatchGroup()
    func pump(_ input: AVAssetWriterInput, _ output: AVAssetReaderTrackOutput, _ label: String) {
      group.enter()
      let q = DispatchQueue(label: label)
      input.requestMediaDataWhenReady(on: q) {
        while input.isReadyForMoreMediaData {
          guard let sample = output.copyNextSampleBuffer() else {
            input.markAsFinished()
            group.leave()
            return
          }
          if !input.append(sample) {
            input.markAsFinished()
            group.leave()
            return
          }
        }
      }
    }
    pump(vIn, vOut, "video")
    if let i = aIn, let o = aOut { pump(i, o, "audio") }
    await withCheckedContinuation { (c: CheckedContinuation<Void, Never>) in group.notify(queue: .global()) { c.resume() } }
    await writer.finishWriting()
    if writer.status != .completed { throw NSError(domain: "share", code: 3, userInfo: [NSLocalizedDescriptionKey: "writer: \(String(describing: writer.error))"]) }
  } catch { failure = "\(error)" }
  sem.signal()
}
sem.wait()
if let f = failure { fatalError(f) }
print("ok -> \(a[2])")
