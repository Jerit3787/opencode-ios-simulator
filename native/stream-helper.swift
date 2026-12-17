import Foundation
import FBControlCore
import FBSimulatorControl

final class StdoutConsumer: NSObject, FBDataConsumer {
    func consumeData(_ data: Data) {
        FileHandle.standardOutput.write(data)
    }

    func consumeEndOfFile() {}
}

/// The renderer receives one framed message per encoded access unit, matching
/// Claude's whole-NAL IPC chunks. A raw byte pipe can split or coalesce NALs,
/// which would either corrupt a frame or add a frame of latency.
final class FramedStdoutConsumer: NSObject, FBDataConsumer {
    private let lock = NSLock()

    func consumeData(_ data: Data) {
        lock.lock()
        defer { lock.unlock() }
        let prefix = withUnsafeBytes(of: UInt32(data.count).bigEndian) { Data($0) }
        FileHandle.standardOutput.write(prefix + data)
    }

    func consumeEndOfFile() {}
}

func argument(_ name: String, in args: [String]) -> String? {
    guard let index = args.firstIndex(of: name), index + 1 < args.count else { return nil }
    return args[index + 1]
}

@main
struct StreamHelper {
    static func main() async {
        let args = CommandLine.arguments
        guard let udid = argument("--udid", in: args) else {
            fputs("usage: ios-sim-stream --udid <udid> [--fps 30] [--scale 0.5] [--bitrate 4000000] [--keyframe 30] [--format annexb|fmp4]\n", stderr)
            exit(2)
        }
        let fps = Double(argument("--fps", in: args) ?? "30") ?? 30
        let scale = min(max(Double(argument("--scale", in: args) ?? "0.5") ?? 0.5, 0.25), 1)
        let bitrate = min(max(Double(argument("--bitrate", in: args) ?? "4000000") ?? 4_000_000, 1_000_000), 12_000_000)
        let format = argument("--format", in: args) ?? "annexb"
        let keyFrameSeconds = max(1, Double(argument("--keyframe", in: args) ?? "30") ?? 30)
        let transport: FBVideoStreamTransport = format == "fmp4" ? .fmp4 : .annexB

        do {
            let configuration = FBSimulatorControlConfiguration(
                deviceSetPath: nil,
                logger: nil,
                reporter: nil
            )
            let control = try FBSimulatorControl.withConfiguration(configuration)
            fputs("control ready\n", stderr)
            guard let simulator = control.set.simulator(withUDID: udid) else {
                fputs("simulator not found\n", stderr)
                exit(3)
            }

            let video = FBVideoStreamConfiguration(
                format: FBVideoStreamFormat.compressedVideo(withCodec: .h264, transport: transport),
                framesPerSecond: NSNumber(value: fps),
                rateControl: FBVideoStreamRateControl.bitrate(NSNumber(value: bitrate)),
                scaleFactor: NSNumber(value: scale),
                keyFrameRate: NSNumber(value: keyFrameSeconds)
            )
            fputs("simulator ready\n", stderr)
            let stream = try await simulator.createStream(configuration: video)
            fputs("stream created\n", stderr)
            let consumer: FBDataConsumer
            if transport == .annexB {
                consumer = FramedStdoutConsumer()
            } else {
                consumer = FBFileWriter.syncWriter(withFileDescriptor: STDOUT_FILENO, closeOnEndOfFile: false)
            }
            try await stream.startStreamingAsync(consumer)
            fputs("streaming started\n", stderr)

            while true {
                try await Task.sleep(nanoseconds: 60_000_000_000)
            }
        } catch {
            fputs("stream error: \(error)\n", stderr)
            exit(1)
        }
    }
}
