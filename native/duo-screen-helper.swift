import Darwin
import Foundation
import FBSimulatorControl
import FBControlCore
import CoreGraphics
import CoreImage
import CoreVideo
import ImageIO
import IOSurface
import UniformTypeIdentifiers
import VideoToolbox

func argument(_ name: String, in args: [String]) -> String? {
    guard let index = args.firstIndex(of: name), index + 1 < args.count else { return nil }
    return args[index + 1]
}

func intArgument(_ name: String, in args: [String]) -> Int? {
    argument(name, in: args).flatMap(Int.init)
}

func findSurface(io: AnyObject, width: Int, height: Int) -> IOSurface? {
    guard let ports = io.perform(NSSelectorFromString("ioPorts"))?.takeUnretainedValue() as? [Any] else {
        return nil
    }
    for port in ports {
        guard let descriptor = (port as AnyObject)
            .perform(NSSelectorFromString("descriptor"))?
            .takeUnretainedValue() as AnyObject? else { continue }
        guard descriptor.responds(to: NSSelectorFromString("framebufferSurface")) else { continue }
        guard let surface = descriptor
            .perform(NSSelectorFromString("framebufferSurface"))?
            .takeUnretainedValue() as? IOSurface else { continue }
        if Int(surface.width) == width && Int(surface.height) == height {
            return surface
        }
    }
    return nil
}

func waitUntil(_ deadline: Date) {
    while true {
        let remaining = deadline.timeIntervalSinceNow
        if remaining <= 0.002 { break }
        let chunk = min(0.002, max(0.001, remaining - 0.001))
        usleep(useconds_t(chunk * 1_000_000))
    }
    while Date() < deadline {
        // Spin only the last couple of milliseconds for a precise frame edge.
    }
}

func orient(_ image: CIImage, rotation: Int) -> CIImage {
    switch rotation {
    case 90: return image.oriented(.right)
    case 180: return image.oriented(.down)
    case 270: return image.oriented(.left)
    default: return image
    }
}

func encodeJPEG(_ surface: IOSurface, quality: Double, rotation: Int) -> Data? {
    let image = orient(CIImage(ioSurface: surface), rotation: rotation)
    let context = CIContext(options: [.useSoftwareRenderer: false])
    guard let cgImage = context.createCGImage(image, from: image.extent) else {
        return nil
    }
    let output = NSMutableData()
    guard let destination = CGImageDestinationCreateWithData(
        output,
        UTType.jpeg.identifier as CFString,
        1,
        nil
    ) else { return nil }
    CGImageDestinationAddImage(
        destination,
        cgImage,
        [kCGImageDestinationLossyCompressionQuality: quality] as CFDictionary
    )
    guard CGImageDestinationFinalize(destination) else { return nil }
    return output as Data
}

private func h264OutputCallback(
    refcon: UnsafeMutableRawPointer?,
    sourceFrameRefcon: UnsafeMutableRawPointer?,
    status: OSStatus,
    infoFlags: VTEncodeInfoFlags,
    sampleBuffer: CMSampleBuffer?
) {
    guard status == noErr, let refcon, let sampleBuffer else { return }
    let encoder = Unmanaged<H264Encoder>.fromOpaque(refcon).takeUnretainedValue()
    encoder.handle(sampleBuffer)
}

final class H264Encoder {
    private var session: VTCompressionSession!
    private let width: Int
    private let height: Int
    private let fps: Int
    private let rotation: Int
    private let context = CIContext(options: [.useSoftwareRenderer: false])
    private let pool: CVPixelBufferPool
    private let lock = NSLock()
    private var frameIndex: Int64 = 0
    private var renderSeconds: Double = 0
    private var encodeSeconds: Double = 0
    private var encodedFrames = 0

    init(width: Int, height: Int, fps: Int, bitrate: Int, rotation: Int) throws {
        self.width = width
        self.height = height
        self.fps = fps
        self.rotation = rotation

        let attributes: [CFString: Any] = [
            kCVPixelBufferWidthKey: width,
            kCVPixelBufferHeightKey: height,
            kCVPixelBufferPixelFormatTypeKey: kCVPixelFormatType_420YpCbCr8BiPlanarFullRange,
            kCVPixelBufferIOSurfacePropertiesKey: [:],
        ]
        let poolAttributes: [CFString: Any] = [
            kCVPixelBufferPoolMinimumBufferCountKey: 6,
        ]
        var createdPool: CVPixelBufferPool?
        let poolStatus = CVPixelBufferPoolCreate(
            kCFAllocatorDefault,
            poolAttributes as CFDictionary,
            attributes as CFDictionary,
            &createdPool
        )
        guard poolStatus == kCVReturnSuccess, let createdPool else {
            throw NSError(domain: "duo-screen-helper", code: 1, userInfo: [
                NSLocalizedDescriptionKey: "Could not create the video pixel buffer pool",
            ])
        }
        self.pool = createdPool

        var createdSession: VTCompressionSession?
        let encoderSpecification: [CFString: Any] = [
            kVTVideoEncoderSpecification_EnableHardwareAcceleratedVideoEncoder: true,
        ]
        let sessionStatus = VTCompressionSessionCreate(
            allocator: kCFAllocatorDefault,
            width: Int32(width),
            height: Int32(height),
            codecType: kCMVideoCodecType_H264,
            encoderSpecification: encoderSpecification as CFDictionary,
            imageBufferAttributes: nil,
            compressedDataAllocator: nil,
            outputCallback: h264OutputCallback,
            refcon: Unmanaged.passUnretained(self).toOpaque(),
            compressionSessionOut: &createdSession
        )
        guard sessionStatus == noErr, let createdSession else {
            throw NSError(domain: "duo-screen-helper", code: 2, userInfo: [
                NSLocalizedDescriptionKey: "Could not create the H.264 encoder (\(sessionStatus))",
            ])
        }
        self.session = createdSession

        VTSessionSetProperty(session, key: kVTCompressionPropertyKey_RealTime, value: kCFBooleanTrue)
        VTSessionSetProperty(session, key: kVTCompressionPropertyKey_ProfileLevel, value: kVTProfileLevel_H264_High_AutoLevel)
        VTSessionSetProperty(session, key: kVTCompressionPropertyKey_AllowFrameReordering, value: kCFBooleanFalse)
        VTSessionSetProperty(session, key: kVTCompressionPropertyKey_AverageBitRate, value: bitrate as CFNumber)
        VTSessionSetProperty(session, key: kVTCompressionPropertyKey_ExpectedFrameRate, value: fps as CFNumber)
        VTSessionSetProperty(session, key: kVTCompressionPropertyKey_MaxKeyFrameInterval, value: (fps * 2) as CFNumber)
        VTSessionSetProperty(session, key: kVTCompressionPropertyKey_PrioritizeEncodingSpeedOverQuality, value: kCFBooleanTrue)
        VTCompressionSessionPrepareToEncodeFrames(session)
        var hardware: CFTypeRef?
        let hardwareStatus = VTSessionCopyProperty(
            session,
            key: kVTCompressionPropertyKey_UsingHardwareAcceleratedVideoEncoder,
            allocator: kCFAllocatorDefault,
            valueOut: &hardware
        )
        fputs("hardware=\(String(describing: hardware)) status=\(hardwareStatus)\n", stderr)
    }

    func encode(surface: IOSurface) {
        guard let source = CIImage(ioSurface: surface) as CIImage? else { return }
        let renderStart = Date()
        let image = orient(source, rotation: rotation)
        let scaleX = CGFloat(width) / image.extent.width
        let scaleY = CGFloat(height) / image.extent.height
        let scaled = image.transformed(by: CGAffineTransform(scaleX: scaleX, y: scaleY))
        let normalized = scaled.transformed(by: CGAffineTransform(
            translationX: -scaled.extent.origin.x,
            y: -scaled.extent.origin.y
        ))
        var pixelBuffer: CVPixelBuffer?
        guard CVPixelBufferPoolCreatePixelBuffer(kCFAllocatorDefault, pool, &pixelBuffer) == kCVReturnSuccess,
              let pixelBuffer else { return }
        context.render(
            normalized,
            to: pixelBuffer,
            bounds: CGRect(x: 0, y: 0, width: width, height: height),
            colorSpace: CGColorSpaceCreateDeviceRGB()
        )
        let renderEnd = Date()
        let pts = CMTime(value: frameIndex, timescale: Int32(fps))
        frameIndex += 1
        VTCompressionSessionEncodeFrame(
            session,
            imageBuffer: pixelBuffer,
            presentationTimeStamp: pts,
            duration: CMTime(value: 1, timescale: Int32(fps)),
            frameProperties: nil,
            sourceFrameRefcon: nil,
            infoFlagsOut: nil
        )
        let encodeEnd = Date()
        renderSeconds += renderEnd.timeIntervalSince(renderStart)
        encodeSeconds += encodeEnd.timeIntervalSince(renderEnd)
        encodedFrames += 1
    }

    func finish() {
        VTCompressionSessionCompleteFrames(session, untilPresentationTimeStamp: .invalid)
        usleep(200_000)
        if encodedFrames > 0 {
            fputs(String(
                format: "avg render %.2f ms, encode call %.2f ms\n",
                renderSeconds * 1000 / Double(encodedFrames),
                encodeSeconds * 1000 / Double(encodedFrames)
            ), stderr)
        }
    }

    fileprivate func handle(_ sampleBuffer: CMSampleBuffer) {
        guard let format = CMSampleBufferGetFormatDescription(sampleBuffer) else { return }
        let attachments = CMSampleBufferGetSampleAttachmentsArray(
            sampleBuffer,
            createIfNecessary: false
        ) as? [[CFString: Any]]
        let notSync = attachments?.first?[kCMSampleAttachmentKey_NotSync] as? Bool ?? false
        let keyframe = !notSync

        var data = Data()
        let startCode: [UInt8] = [0, 0, 0, 1]

        if keyframe {
            var spsPointer: UnsafePointer<UInt8>?
            var spsSize = 0
            var ppsPointer: UnsafePointer<UInt8>?
            var ppsSize = 0
            var parameterSetCount = 0
            var headerLength: Int32 = 4
            CMVideoFormatDescriptionGetH264ParameterSetAtIndex(
                format,
                parameterSetIndex: 0,
                parameterSetPointerOut: &spsPointer,
                parameterSetSizeOut: &spsSize,
                parameterSetCountOut: &parameterSetCount,
                nalUnitHeaderLengthOut: &headerLength
            )
            CMVideoFormatDescriptionGetH264ParameterSetAtIndex(
                format,
                parameterSetIndex: 1,
                parameterSetPointerOut: &ppsPointer,
                parameterSetSizeOut: &ppsSize,
                parameterSetCountOut: &parameterSetCount,
                nalUnitHeaderLengthOut: &headerLength
            )
            if let spsPointer, spsSize > 0 {
                data.append(contentsOf: startCode)
                data.append(spsPointer, count: spsSize)
            }
            if let ppsPointer, ppsSize > 0 {
                data.append(contentsOf: startCode)
                data.append(ppsPointer, count: ppsSize)
            }
        }

        guard let block = CMSampleBufferGetDataBuffer(sampleBuffer) else { return }
        var totalLength = 0
        var dataPointer: UnsafeMutablePointer<Int8>?
        let status = CMBlockBufferGetDataPointer(
            block,
            atOffset: 0,
            lengthAtOffsetOut: nil,
            totalLengthOut: &totalLength,
            dataPointerOut: &dataPointer
        )
        guard status == noErr, let dataPointer else { return }
        let bytes = UnsafeRawPointer(dataPointer).assumingMemoryBound(to: UInt8.self)
        var offset = 0
        while offset + 4 <= totalLength {
            let length = (Int(bytes[offset]) << 24) |
                (Int(bytes[offset + 1]) << 16) |
                (Int(bytes[offset + 2]) << 8) |
                Int(bytes[offset + 3])
            offset += 4
            guard length > 0, offset + length <= totalLength else { break }
            data.append(contentsOf: startCode)
            data.append(bytes + offset, count: length)
            offset += length
        }

        var framed = Data()
        var bigEndianLength = UInt32(data.count).bigEndian
        framed.append(Data(bytes: &bigEndianLength, count: 4))
        framed.append(data)
        lock.lock()
        FileHandle.standardOutput.write(framed)
        lock.unlock()
    }
}

@main
struct DuoScreenHelper {
    static func main() async {
        pthread_set_qos_class_self_np(QOS_CLASS_USER_INTERACTIVE, 0)
        let args = CommandLine.arguments
        guard let udid = argument("--udid", in: args),
              let nativeWidth = intArgument("--width", in: args),
              let nativeHeight = intArgument("--height", in: args) else {
            fputs("usage: duo-screen-helper --udid <udid> --width <px> --height <px> [--fps 60] [--rotation 0|90|180|270] [--h264] [--frames N] [--output dir]\n", stderr)
            exit(2)
        }
        let h264 = args.contains("--h264")
        let maxSpeed = args.contains("--max-speed")
        let fps = max(1, min(h264 ? 60 : 30, intArgument("--fps", in: args) ?? (h264 ? 60 : 10)))
        let frames = intArgument("--frames", in: args)
        let output = argument("--output", in: args)
        let quality = Double(argument("--quality", in: args) ?? "0.7") ?? 0.7
        let rotation = intArgument("--rotation", in: args) ?? 0
        let scale = min(1.0, max(0.1, Double(argument("--scale", in: args) ?? "1") ?? 1))
        let bitrate = intArgument("--bitrate", in: args) ?? 4_000_000

        do {
            let configuration = FBSimulatorControlConfiguration(
                deviceSetPath: nil,
                logger: nil,
                reporter: nil
            )
            let control = try FBSimulatorControl.withConfiguration(configuration)
            guard let simulator = control.set.simulator(withUDID: udid) else {
                fputs("simulator not found\n", stderr)
                exit(3)
            }
            guard let io = simulator.device.io else {
                fputs("simulator IO is unavailable\n", stderr)
                exit(4)
            }
            var surface: IOSurface?
            let deadline = Date().addingTimeInterval(8)
            while surface == nil && Date() < deadline {
                surface = findSurface(io: io, width: nativeWidth, height: nativeHeight)
                if surface == nil { usleep(100_000) }
            }
            guard let surface else {
                fputs("no surface for \(nativeWidth)x\(nativeHeight)\n", stderr)
                exit(5)
            }

            if let output {
                try? FileManager.default.createDirectory(
                    atPath: output,
                    withIntermediateDirectories: true
                )
            }

            if h264 {
                let rotatedWidth = (rotation == 90 || rotation == 270) ? nativeHeight : nativeWidth
                let rotatedHeight = (rotation == 90 || rotation == 270) ? nativeWidth : nativeHeight
                let width = max(2, (Int(Double(rotatedWidth) * scale) / 2) * 2)
                let height = max(2, (Int(Double(rotatedHeight) * scale) / 2) * 2)
                let encoder = try H264Encoder(
                    width: width,
                    height: height,
                    fps: fps,
                    bitrate: bitrate,
                    rotation: rotation
                )
                var count = 0
                let frameDuration = 1.0 / Double(fps)
                var nextFrame = Date()
                var firstFrame: Date?
                var lastFrame: Date?
                while true {
                    encoder.encode(surface: surface)
                    let now = Date()
                    if firstFrame == nil { firstFrame = now }
                    lastFrame = now
                    count += 1
                    if let frames, count >= frames { break }
                    if !maxSpeed {
                        nextFrame = nextFrame.addingTimeInterval(frameDuration)
                        if nextFrame.timeIntervalSinceNow < -frameDuration {
                            nextFrame = Date().addingTimeInterval(frameDuration)
                        }
                        waitUntil(nextFrame)
                    }
                }
                encoder.finish()
                if let firstFrame, let lastFrame, count > 1 {
                    let span = lastFrame.timeIntervalSince(firstFrame)
                    fputs(String(
                        format: "cadence %.1f fps over %.2f s\n",
                        Double(count - 1) / span,
                        span
                    ), stderr)
                }
                fputs("encoded \(count) frames at \(width)x\(height)\n", stderr)
                return
            }

            var count = 0
            let frameDuration = 1.0 / Double(fps)
            while true {
                let start = Date()
                if let jpeg = encodeJPEG(surface, quality: quality, rotation: rotation) {
                    if let output {
                        let path = "\(output)/frame-\(String(format: "%04d", count)).jpg"
                        try? jpeg.write(to: URL(fileURLWithPath: path))
                    } else {
                        FileHandle.standardOutput.write(jpeg)
                    }
                    count += 1
                    if let frames, count >= frames { break }
                }
                let remaining = frameDuration - Date().timeIntervalSince(start)
                if remaining > 0 {
                    usleep(useconds_t(remaining * 1_000_000))
                }
            }
            fputs("wrote \(count) frames\n", stderr)
        } catch {
            fputs("duo-screen-helper failed: \(error)\n", stderr)
            exit(1)
        }
    }
}
