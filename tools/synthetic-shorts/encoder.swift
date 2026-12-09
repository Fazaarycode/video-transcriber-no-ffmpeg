// Native macOS MP4 encoder (AVFoundation, no ffmpeg).
//
// Reads raw BGRA frames from stdin and muxes them with a WAV soundtrack into an
// H.264 + AAC .mp4 file.
//
// Usage: encoder <width> <height> <fps> <frameCount> <audio.wav> <out.mp4>
import AVFoundation
import CoreVideo
import Foundation

let args = CommandLine.arguments
guard args.count == 7,
      let width = Int(args[1]), let height = Int(args[2]),
      let fps = Int32(args[3]), let frameCount = Int(args[4]) else {
    FileHandle.standardError.write("usage: encoder <w> <h> <fps> <frames> <audio.wav> <out.mp4>\n".data(using: .utf8)!)
    exit(2)
}
let audioURL = URL(fileURLWithPath: args[5])
let outURL = URL(fileURLWithPath: args[6])
try? FileManager.default.removeItem(at: outURL)

func fail(_ message: String) -> Never {
    FileHandle.standardError.write("encoder: \(message)\n".data(using: .utf8)!)
    exit(1)
}

// MARK: - Writer + video input

// Container is chosen from the output extension: .mp4, .mov or .3gp.
let fileType: AVFileType
let isMobile: Bool
switch outURL.pathExtension.lowercased() {
case "mp4": fileType = .mp4; isMobile = false
case "mov": fileType = .mov; isMobile = false
case "3gp": fileType = .mobile3GPP; isMobile = true
default: fail("unsupported extension .\(outURL.pathExtension) (use mp4, mov or 3gp)")
}

let writer: AVAssetWriter
do { writer = try AVAssetWriter(outputURL: outURL, fileType: fileType) } catch { fail("writer: \(error)") }

// 3GP targets phones, so use Baseline profile and a lower bitrate there.
let videoInput = AVAssetWriterInput(mediaType: .video, outputSettings: [
    AVVideoCodecKey: AVVideoCodecType.h264,
    AVVideoWidthKey: width,
    AVVideoHeightKey: height,
    AVVideoCompressionPropertiesKey: [
        AVVideoAverageBitRateKey: isMobile ? 900_000 : 2_500_000,
        AVVideoProfileLevelKey: isMobile ? AVVideoProfileLevelH264BaselineAutoLevel : AVVideoProfileLevelH264HighAutoLevel,
        AVVideoMaxKeyFrameIntervalKey: Int(fps) * 2,
    ],
])
videoInput.expectsMediaDataInRealTime = false
let adaptor = AVAssetWriterInputPixelBufferAdaptor(assetWriterInput: videoInput, sourcePixelBufferAttributes: [
    kCVPixelBufferPixelFormatTypeKey as String: kCVPixelFormatType_32BGRA,
    kCVPixelBufferWidthKey as String: width,
    kCVPixelBufferHeightKey as String: height,
])
writer.add(videoInput)

// MARK: - Audio reader (WAV -> PCM) + AAC input

let audioAsset = AVURLAsset(url: audioURL)
guard let audioTrack = audioAsset.tracks(withMediaType: .audio).first else { fail("no audio track in \(audioURL.path)") }
let reader: AVAssetReader
do { reader = try AVAssetReader(asset: audioAsset) } catch { fail("reader: \(error)") }
let readerOutput = AVAssetReaderTrackOutput(track: audioTrack, outputSettings: [
    AVFormatIDKey: kAudioFormatLinearPCM,
    AVLinearPCMBitDepthKey: 16,
    AVLinearPCMIsFloatKey: false,
    AVLinearPCMIsBigEndianKey: false,
    AVLinearPCMIsNonInterleaved: false,
])
reader.add(readerOutput)

let audioInput = AVAssetWriterInput(mediaType: .audio, outputSettings: [
    AVFormatIDKey: kAudioFormatMPEG4AAC,
    AVSampleRateKey: 44_100,
    AVNumberOfChannelsKey: 1,
    AVEncoderBitRateKey: 96_000,
])
audioInput.expectsMediaDataInRealTime = false
writer.add(audioInput)

guard reader.startReading() else { fail("reader failed: \(String(describing: reader.error))") }
guard writer.startWriting() else { fail("writer failed: \(String(describing: writer.error))") }
writer.startSession(atSourceTime: .zero)

// MARK: - Pump both inputs; AVAssetWriter interleaves them.

func readExactly(_ count: Int) -> Data? {
    var buffer = Data(capacity: count)
    while buffer.count < count {
        let chunk = FileHandle.standardInput.readData(ofLength: count - buffer.count)
        if chunk.isEmpty { return nil }
        buffer.append(chunk)
    }
    return buffer
}

let group = DispatchGroup()
let frameBytes = width * height * 4
var frameIndex = 0
var videoDone = false
var audioDone = false

group.enter()
videoInput.requestMediaDataWhenReady(on: DispatchQueue(label: "video")) {
    while videoInput.isReadyForMoreMediaData && !videoDone {
        guard frameIndex < frameCount, let data = readExactly(frameBytes),
              let pool = adaptor.pixelBufferPool else {
            videoDone = true
            videoInput.markAsFinished()
            group.leave()
            return
        }
        var pixelBuffer: CVPixelBuffer?
        CVPixelBufferPoolCreatePixelBuffer(nil, pool, &pixelBuffer)
        guard let pb = pixelBuffer else { fail("could not allocate pixel buffer") }
        CVPixelBufferLockBaseAddress(pb, [])
        let base = CVPixelBufferGetBaseAddress(pb)!
        let bytesPerRow = CVPixelBufferGetBytesPerRow(pb)
        data.withUnsafeBytes { raw in
            for y in 0..<height {
                memcpy(base + y * bytesPerRow, raw.baseAddress! + y * width * 4, width * 4)
            }
        }
        CVPixelBufferUnlockBaseAddress(pb, [])
        if !adaptor.append(pb, withPresentationTime: CMTime(value: Int64(frameIndex), timescale: fps)) {
            fail("append video frame \(frameIndex): \(String(describing: writer.error))")
        }
        frameIndex += 1
    }
}

group.enter()
audioInput.requestMediaDataWhenReady(on: DispatchQueue(label: "audio")) {
    while audioInput.isReadyForMoreMediaData && !audioDone {
        if let sample = readerOutput.copyNextSampleBuffer() {
            if !audioInput.append(sample) { fail("append audio: \(String(describing: writer.error))") }
        } else {
            audioDone = true
            audioInput.markAsFinished()
            group.leave()
            return
        }
    }
}

group.wait()
let finished = DispatchSemaphore(value: 0)
writer.finishWriting { finished.signal() }
finished.wait()
guard writer.status == .completed else { fail("finish: \(String(describing: writer.error))") }
print("wrote \(outURL.path) (\(frameIndex) frames)")
