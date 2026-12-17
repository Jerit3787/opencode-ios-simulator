import Foundation
import CoreGraphics
import FBSimulatorControl
import FBControlCore
import CoreSimulator
import Darwin
import XPC

func number(_ value: Any?) -> Double? {
    if let number = value as? NSNumber { return number.doubleValue }
    if let number = value as? Double { return number }
    if let number = value as? Int { return Double(number) }
    return nil
}

func emit(_ object: [String: Any]) {
    guard let data = try? JSONSerialization.data(withJSONObject: object, options: []),
          let line = String(data: data, encoding: .utf8) else {
        return
    }
    print(line)
    fflush(stdout)
}

func button(named name: String) -> FBSimulatorHIDButton? {
    switch name {
    case "home": return .homeButton
    case "lock": return .lock
    case "siri": return .siri
    case "side-button": return .sideButton
    case "apple-pay": return .applePay
    default: return nil
    }
}

private func dtuhidVolume(_ simulator: FBSimulator, usage: UInt64) throws {
    let service = "com.apple.coredevice.feature.remote.hid.digitizer"
    var lookupError: NSError?
    let port = simulator.device.lookup(service, error: &lookupError)
    guard port != 0 else {
        throw lookupError ?? NSError(domain: "ios-sim-hid", code: 30, userInfo: [NSLocalizedDescriptionKey: "couldn't look up the dtuhid service"])
    }

    typealias EndpointFromPort = @convention(c) (mach_port_t, UInt64, UInt64) -> Unmanaged<AnyObject>?
    typealias ConnectionFromEndpoint = @convention(c) (xpc_object_t) -> Unmanaged<AnyObject>?
    typealias EnableSim2Host = @convention(c) (xpc_connection_t) -> Void
    guard let handle = dlopen(nil, RTLD_NOW) else {
        throw NSError(domain: "ios-sim-hid", code: 31, userInfo: [NSLocalizedDescriptionKey: "couldn't open the XPC runtime"])
    }
    defer { dlclose(handle) }
    func symbol<T>(_ name: String, as type: T.Type) -> T? {
        guard let pointer = dlsym(handle, name) else { return nil }
        return unsafeBitCast(pointer, to: type)
    }
    guard let endpointFromPort = symbol("xpc_endpoint_create_mach_port_4sim", as: EndpointFromPort.self),
          let connectionFromEndpoint = symbol("xpc_connection_create_from_endpoint", as: ConnectionFromEndpoint.self),
          let enableSim2Host = symbol("xpc_connection_enable_sim2host_4sim", as: EnableSim2Host.self) else {
        throw NSError(domain: "ios-sim-hid", code: 32, userInfo: [NSLocalizedDescriptionKey: "the XPC simulator symbols are unavailable"])
    }
    guard let endpoint = endpointFromPort(port, 0, 0)?.takeRetainedValue() as? xpc_object_t,
          let connection = connectionFromEndpoint(endpoint)?.takeRetainedValue() as? xpc_connection_t else {
        throw NSError(domain: "ios-sim-hid", code: 33, userInfo: [NSLocalizedDescriptionKey: "couldn't make the dtuhid connection"])
    }
    enableSim2Host(connection)
    xpc_connection_set_event_handler(connection) { _ in }
    xpc_connection_resume(connection)

    let probe = xpc_dictionary_create(nil, nil, 0)
    xpc_dictionary_set_string(probe, "messageType", "IndigoKeyboardButtonEvent")
    xpc_dictionary_set_bool(probe, "isBarrier", true)
    xpc_dictionary_set_string(probe, "featureIdentifier", service)
    let probePayload = xpc_dictionary_create(nil, nil, 0)
    xpc_dictionary_set_uint64(probePayload, "usageCode", 0)
    xpc_dictionary_set_uint64(probePayload, "state", 2)
    xpc_dictionary_set_value(probe, "payload", probePayload)
    let probeReply = xpc_connection_send_message_with_reply_sync(connection, probe)
    if xpc_get_type(probeReply) == XPC_TYPE_ERROR {
        throw NSError(domain: "ios-sim-hid", code: 34, userInfo: [NSLocalizedDescriptionKey: "dtuhidd didn't answer"])
    }
    usleep(100_000)

    let message = xpc_dictionary_create(nil, nil, 0)
    xpc_dictionary_set_string(message, "messageType", "IndigoButtonEvent")
    xpc_dictionary_set_bool(message, "isBarrier", false)
    xpc_dictionary_set_string(message, "featureIdentifier", service)
    let payload = xpc_dictionary_create(nil, nil, 0)
    xpc_dictionary_set_uint64(payload, "usagePage", 0x0C)
    xpc_dictionary_set_uint64(payload, "usageCode", usage)
    xpc_dictionary_set_uint64(payload, "state", 1)
    xpc_dictionary_set_value(message, "payload", payload)
    xpc_connection_send_message(connection, message)

    let release = xpc_dictionary_create(nil, nil, 0)
    xpc_dictionary_set_string(release, "messageType", "IndigoButtonEvent")
    xpc_dictionary_set_bool(release, "isBarrier", false)
    xpc_dictionary_set_string(release, "featureIdentifier", service)
    let releasePayload = xpc_dictionary_create(nil, nil, 0)
    xpc_dictionary_set_uint64(releasePayload, "usagePage", 0x0C)
    xpc_dictionary_set_uint64(releasePayload, "usageCode", usage)
    xpc_dictionary_set_uint64(releasePayload, "state", 2)
    xpc_dictionary_set_value(release, "payload", releasePayload)
    xpc_connection_send_message(connection, release)

    usleep(120_000)
    xpc_connection_cancel(connection)
}

@main
struct HIDHelper {
    static func main() async {
        let args = CommandLine.arguments
        guard args.count >= 3, args[1] == "--udid" else {
            fputs("usage: ios-sim-hid --udid <udid>\n", stderr)
            exit(2)
        }
        let udid = args[2]

        do {
            let configuration = FBSimulatorControlConfiguration(
                deviceSetPath: nil,
                logger: nil,
                reporter: nil
            )
            let control = try FBSimulatorControl.withConfiguration(configuration)
            guard let simulator = control.set.simulator(withUDID: udid) else {
                emit(["ready": false, "error": "simulator not found"])
                exit(3)
            }

            let hid = try FBSimulatorHID(for: simulator, transport: .dtuhid)
            var touching = false

            emit(["ready": true, "transport": "\(hid.transportType)", "liveTouch": true])

            while let line = readLine(strippingNewline: true) {
                guard let data = line.data(using: .utf8),
                      let raw = try? JSONSerialization.jsonObject(with: data),
                      let object = raw as? [String: Any] else {
                    emit(["id": 0, "error": "invalid JSON"])
                    continue
                }

                let id = object["id"] as? Int ?? 0
                let op = object["op"] as? String ?? ""

                do {
                    switch op {
                    case "ping":
                        break

                    case "screenshot":
                        let format: FBScreenshotFormat =
                            (object["format"] as? String) == "png" ? .png : .jpeg
                        let data = try await simulator.takeScreenshot(format: format)
                        emit([
                            "id": id,
                            "ok": true,
                            "image": data.base64EncodedString(),
                            "bytes": data.count,
                        ])
                        continue

                    case "tap":
                        guard let x = number(object["x"]), let y = number(object["y"]) else {
                            throw NSError(domain: "ios-sim-hid", code: 1, userInfo: [NSLocalizedDescriptionKey: "tap needs x and y"])
                        }
                        if let hold = number(object["duration"]), hold > 0 {
                            try await FBSimulatorHIDEvent.tapAt(x: x, y: y, duration: hold).sendAsync(on: hid)
                        } else {
                            try await FBSimulatorHIDEvent.tapAt(x: x, y: y).sendAsync(on: hid)
                        }

                    case "swipe":
                        guard let x1 = number(object["x1"]),
                              let y1 = number(object["y1"]),
                              let x2 = number(object["x2"]),
                              let y2 = number(object["y2"]) else {
                            throw NSError(domain: "ios-sim-hid", code: 2, userInfo: [NSLocalizedDescriptionKey: "swipe needs x1, y1, x2 and y2"])
                        }
                        let duration = number(object["duration"]) ?? 0.3
                        try await FBSimulatorHIDEvent.swipe(
                            x1,
                            yStart: y1,
                            xEnd: x2,
                            yEnd: y2,
                            delta: DEFAULT_SWIPE_DELTA,
                            duration: duration
                        ).sendAsync(on: hid)

                    case "touch":
                        guard let x = number(object["x"]), let y = number(object["y"]) else {
                            throw NSError(domain: "ios-sim-hid", code: 3, userInfo: [NSLocalizedDescriptionKey: "touch needs x and y"])
                        }
                        let direction: FBSimulatorHIDDirection = (object["phase"] as? String) == "down" ? .down : .up
                        try await FBSimulatorHIDEvent.touch(direction: direction, x: x, y: y).sendAsync(on: hid)

                    case "touchDown":
                        guard let x = number(object["x"]), let y = number(object["y"]) else {
                            throw NSError(domain: "ios-sim-hid", code: 8, userInfo: [NSLocalizedDescriptionKey: "touchDown needs x and y"])
                        }
                        if touching {
                            try await FBSimulatorHIDEvent.touch(direction: .up, x: x, y: y).sendAsync(on: hid)
                            touching = false
                        }
                        try await FBSimulatorHIDEvent.touch(direction: .down, x: x, y: y).sendAsync(on: hid)
                        touching = true

                    case "touchMove":
                        guard touching else {
                            throw NSError(domain: "ios-sim-hid", code: 10, userInfo: [NSLocalizedDescriptionKey: "no active touch"])
                        }
                        guard let x = number(object["x"]), let y = number(object["y"]) else {
                            throw NSError(domain: "ios-sim-hid", code: 11, userInfo: [NSLocalizedDescriptionKey: "touchMove needs x and y"])
                        }
                        try await FBSimulatorHIDEvent.touch(direction: .down, x: x, y: y).sendAsync(on: hid)

                    case "touchUp":
                        if !touching {
                            break
                        }
                        var x = 0.0
                        var y = 0.0
                        if let value = number(object["x"]), let other = number(object["y"]) {
                            x = value
                            y = other
                        }
                        try await FBSimulatorHIDEvent.touch(direction: .up, x: x, y: y).sendAsync(on: hid)
                        touching = false

                    case "touchPath", "touch2Path":
                        let twoFinger = op == "touch2Path"
                        guard let samples = object["points"] as? [[String: Any]], samples.count >= 2 else {
                            throw NSError(domain: "ios-sim-hid", code: 16, userInfo: [NSLocalizedDescriptionKey: "\(op) needs points"])
                        }
                        var totalDelay = 0.0
                        for (index, sample) in samples.enumerated() {
                            let delay = min(max(number(sample["dt_ms"]) ?? 0, 0), 1000)
                            if index > 0 {
                                totalDelay += delay
                                if totalDelay > 30_000 {
                                    throw NSError(domain: "ios-sim-hid", code: 17, userInfo: [NSLocalizedDescriptionKey: "touch path is longer than 30 seconds"])
                                }
                                if delay > 0 {
                                    try await Task.sleep(nanoseconds: UInt64(delay) * 1_000_000)
                                }
                            }
                            let direction: FBSimulatorHIDDirection =
                                index == 0 ? .down : (index == samples.count - 1 ? .up : .down)
                            if twoFinger {
                                guard let x1 = number(sample["x1"]),
                                      let y1 = number(sample["y1"]),
                                      let x2 = number(sample["x2"]),
                                      let y2 = number(sample["y2"]) else {
                                    throw NSError(domain: "ios-sim-hid", code: 18, userInfo: [NSLocalizedDescriptionKey: "touch2Path needs x1, y1, x2 and y2"])
                                }
                                try await FBSimulatorHIDEvent.twoFingerTouch(
                                    direction: direction,
                                    finger1: CGPoint(x: x1, y: y1),
                                    finger2: CGPoint(x: x2, y: y2)
                                ).sendAsync(on: hid)
                            } else {
                                guard let x = number(sample["x"]), let y = number(sample["y"]) else {
                                    throw NSError(domain: "ios-sim-hid", code: 19, userInfo: [NSLocalizedDescriptionKey: "touchPath needs x and y"])
                                }
                                try await FBSimulatorHIDEvent.touch(
                                    direction: direction,
                                    x: x,
                                    y: y
                                ).sendAsync(on: hid)
                            }
                        }
                        touching = false

                    case "button":
                        guard let name = object["button"] as? String, let value = button(named: name) else {
                            throw NSError(domain: "ios-sim-hid", code: 4, userInfo: [NSLocalizedDescriptionKey: "unknown button"])
                        }
                        try await FBSimulatorHIDEvent.shortButtonPress(value).sendAsync(on: hid)

                    case "key":
                        guard let keycode = number(object["keycode"]) else {
                            throw NSError(domain: "ios-sim-hid", code: 5, userInfo: [NSLocalizedDescriptionKey: "key needs keycode"])
                        }
                        try await FBSimulatorHIDEvent.composite([
                            .keyboard(direction: .down, keyCode: UInt32(keycode)),
                            .delay(0.02),
                            .keyboard(direction: .up, keyCode: UInt32(keycode)),
                        ]).sendAsync(on: hid)

                    case "keyCombo":
                        guard let keycode = number(object["keycode"]) else {
                            throw NSError(domain: "ios-sim-hid", code: 5, userInfo: [NSLocalizedDescriptionKey: "keyCombo needs keycode"])
                        }
                        let modifiers = (object["modifiers"] as? [NSNumber] ?? []).map { UInt32(truncating: $0) }
                        var events = modifiers.map {
                            FBSimulatorHIDEvent.keyboard(direction: .down, keyCode: $0)
                        }
                        events.append(.keyboard(direction: .down, keyCode: UInt32(keycode)))
                        events.append(.keyboard(direction: .up, keyCode: UInt32(keycode)))
                        events.append(contentsOf: modifiers.reversed().map {
                            FBSimulatorHIDEvent.keyboard(direction: .up, keyCode: $0)
                        })
                        try await FBSimulatorHIDEvent.composite(events).sendAsync(on: hid)

                    case "posture":
                        let readback = try await FBSimulatorHingeNative.read(for: simulator)
                        let sample = readback.sample
                        emit([
                            "id": id,
                            "ok": true,
                            "degrees": sample.sensedDegrees,
                            "mechanical": sample.mechanicalDegrees,
                            "minimum": sample.minimumDegrees,
                            "maximum": sample.maximumDegrees,
                            "capability": readback.capability.hinge.rawValue,
                        ])
                        continue

                    case "setPosture":
                        guard let degrees = number(object["degrees"]) else {
                            throw NSError(domain: "ios-sim-hid", code: 24, userInfo: [NSLocalizedDescriptionKey: "setPosture needs degrees"])
                        }
                        let readback = try await FBSimulatorHingeNative.read(for: simulator)
                        let request = try FBSimulatorHingeRequest(
                            degrees: degrees,
                            expectedBootIdentity: readback.bootIdentity
                        )
                        let receipt = try await FBSimulatorHingeNative
                            .operation(for: simulator)
                            .set(request)
                        emit([
                            "id": id,
                            "ok": true,
                            "degrees": receipt.matchingSamples.last?.sensedDegrees ?? degrees,
                            "mechanical": receipt.matchingSamples.last?.mechanicalDegrees ?? degrees,
                            "minimum": receipt.matchingSamples.last?.minimumDegrees ?? 0,
                            "maximum": receipt.matchingSamples.last?.maximumDegrees ?? 180,
                            "already": receipt.wasAlreadyWithinTolerance,
                        ])
                        continue

                    case "orientation":
                        guard let name = object["orientation"] as? String else {
                            throw NSError(domain: "ios-sim-hid", code: 22, userInfo: [NSLocalizedDescriptionKey: "orientation needs a name"])
                        }
                        let value: FBSimulatorHIDDeviceOrientation
                        switch name {
                        case "portrait": value = .portrait
                        case "portraitUpsideDown": value = .portraitUpsideDown
                        case "landscapeLeft": value = .landscapeLeft
                        case "landscapeRight": value = .landscapeRight
                        default: throw NSError(domain: "ios-sim-hid", code: 23, userInfo: [NSLocalizedDescriptionKey: "unknown orientation"])
                        }
                        try await FBSimulatorHIDEvent.deviceOrientation(value).sendAsync(on: hid)

                    case "volume":
                        guard let direction = object["direction"] as? String,
                              direction == "up" || direction == "down" else {
                            throw NSError(domain: "ios-sim-hid", code: 19, userInfo: [NSLocalizedDescriptionKey: "volume needs up or down"])
                        }
                        try dtuhidVolume(simulator, usage: direction == "up" ? 0xE9 : 0xEA)

                    case "keyboard":
                        guard let enabled = object["enabled"] as? Bool else {
                            throw NSError(domain: "ios-sim-hid", code: 12, userInfo: [NSLocalizedDescriptionKey: "keyboard needs enabled"])
                        }
                        try simulator.device.setHardwareKeyboardEnabled(enabled, keyboardType: 0)

                    case "slowAnimations":
                        guard let enabled = object["enabled"] as? Bool else {
                            throw NSError(domain: "ios-sim-hid", code: 14, userInfo: [NSLocalizedDescriptionKey: "slowAnimations needs enabled"])
                        }
                        if !simulator.device.setCADebugOption("slow-animations", enabled: enabled) {
                            throw NSError(domain: "ios-sim-hid", code: 15, userInfo: [NSLocalizedDescriptionKey: "couldn't change slow animations"])
                        }

                    default:
                        throw NSError(domain: "ios-sim-hid", code: 6, userInfo: [NSLocalizedDescriptionKey: "unknown op \(op)"])
                    }

                    emit(["id": id, "ok": true])
                } catch {
                    emit(["id": id, "error": "\(error)"])
                }
            }

            if touching {
                try? await FBSimulatorHIDEvent.touch(direction: .up, x: 0, y: 0).sendAsync(on: hid)
            }
            hid.disconnect()
        } catch {
            emit(["ready": false, "error": "\(error)"])
            exit(1)
        }
    }
}
