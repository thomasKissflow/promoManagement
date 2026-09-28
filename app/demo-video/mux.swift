// Puts the silent video and the soundtrack together: swift mux.swift <video.mp4> <audio.m4a> <out.mp4>. Both tracks are
// copied as they are (H.264 + AAC), trimmed to the video's length.
import AVFoundation
import Foundation

let a = CommandLine.arguments
guard a.count == 4 else { fatalError("usage: mux <video.mp4> <audio.m4a> <out.mp4>") }
let video = AVURLAsset(url: URL(fileURLWithPath: a[1]))
let audio = AVURLAsset(url: URL(fileURLWithPath: a[2]))
let comp = AVMutableComposition()
let sem = DispatchSemaphore(value: 0)
var failure: String? = nil
Task {
  do {
    let vTrack = try await video.loadTracks(withMediaType: .video).first!
    let aTrack = try await audio.loadTracks(withMediaType: .audio).first!
    let vDur = try await video.load(.duration)
    let aDur = try await audio.load(.duration)
    let cv = comp.addMutableTrack(withMediaType: .video, preferredTrackID: kCMPersistentTrackID_Invalid)!
    try cv.insertTimeRange(CMTimeRange(start: .zero, duration: vDur), of: vTrack, at: .zero)
    cv.preferredTransform = try await vTrack.load(.preferredTransform)
    let ca = comp.addMutableTrack(withMediaType: .audio, preferredTrackID: kCMPersistentTrackID_Invalid)!
    try ca.insertTimeRange(CMTimeRange(start: .zero, duration: CMTimeMinimum(vDur, aDur)), of: aTrack, at: .zero)
    let url = URL(fileURLWithPath: a[3])
    try? FileManager.default.removeItem(at: url)
    let export = AVAssetExportSession(asset: comp, presetName: AVAssetExportPresetPassthrough)!
    export.shouldOptimizeForNetworkUse = true
    try await export.export(to: url, as: .mp4)
  } catch { failure = "\(error)" }
  sem.signal()
}
sem.wait()
if let f = failure { fatalError(f) }
print("ok -> \(a[3])")
