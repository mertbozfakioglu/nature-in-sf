import CoreHaptics
import UIKit

/// Haptics for pulling plants.
///
/// While a plant is held: a low continuous rumble that swells, overlaid with
/// root-snap ticks that come faster toward the end. Larger plants rumble
/// stronger and deeper, with denser ticks. When the plant comes free: a sharp
/// pop, a short thud, and a little crumble of soil.
final class Haptics {
    private var engine: CHHapticEngine?
    private var holdPlayer: CHHapticAdvancedPatternPlayer?
    private var popPlayer: CHHapticPatternPlayer?
    private let supported = CHHapticEngine.capabilitiesForHardware().supportsHaptics
    private let selection = UISelectionFeedbackGenerator()

    init() { start() }

    private func start() {
        guard supported else { return }
        do {
            let e = try CHHapticEngine()
            e.playsHapticsOnly = true
            e.isAutoShutdownEnabled = true
            e.resetHandler = { [weak self] in try? self?.engine?.start() }
            try e.start()
            engine = e
        } catch {
            engine = nil
        }
    }

    func restart() {
        guard supported else { return }
        if let engine { try? engine.start() } else { start() }
    }

    func hold(duration: Double, strength: Double) {
        stop()
        guard let engine, duration > 0.05 else { return }
        let s = min(1, max(0, strength))
        var events: [CHHapticEvent] = [
            CHHapticEvent(eventType: .hapticContinuous, parameters: [
                CHHapticEventParameter(parameterID: .hapticIntensity, value: 1),
                CHHapticEventParameter(parameterID: .hapticSharpness, value: Float(0.45 - 0.3 * s))
            ], relativeTime: 0, duration: duration)
        ]
        // Root-snap ticks, accelerating as the plant gives way.
        var t = 0.06
        while t < duration - 0.03 {
            let p = t / duration
            let intensity = min(1, 0.18 + 0.2 * s + (0.3 + 0.4 * s) * p)
            events.append(CHHapticEvent(eventType: .hapticTransient, parameters: [
                CHHapticEventParameter(parameterID: .hapticIntensity, value: Float(intensity)),
                CHHapticEventParameter(parameterID: .hapticSharpness, value: Float(0.3 + 0.45 * p))
            ], relativeTime: t))
            t += max(0.045, (0.24 - 0.11 * s) * (1 - 0.6 * p))
        }
        // The rumble swells from a murmur to a strain.
        let start = Float(0.08 + 0.2 * s), peak = Float(min(1, 0.3 + 0.55 * s))
        let swell = CHHapticParameterCurve(parameterID: .hapticIntensityControl, controlPoints: [
            CHHapticParameterCurve.ControlPoint(relativeTime: 0, value: start),
            CHHapticParameterCurve.ControlPoint(relativeTime: duration * 0.6, value: (start + peak) / 2),
            CHHapticParameterCurve.ControlPoint(relativeTime: duration, value: peak)
        ], relativeTime: 0)
        do {
            let pattern = try CHHapticPattern(events: events, parameterCurves: [swell])
            try engine.start()
            let player = try engine.makeAdvancedPlayer(with: pattern)
            try player.start(atTime: CHHapticTimeImmediate)
            holdPlayer = player
        } catch {
            holdPlayer = nil
        }
    }

    func stop() {
        try? holdPlayer?.stop(atTime: CHHapticTimeImmediate)
        holdPlayer = nil
    }

    func pop(strength: Double) {
        stop()
        let s = min(1, max(0, strength))
        guard let engine else {
            UIImpactFeedbackGenerator(style: s > 0.5 ? .heavy : .medium).impactOccurred(intensity: 0.6 + 0.4 * s)
            return
        }
        var events: [CHHapticEvent] = [
            CHHapticEvent(eventType: .hapticTransient, parameters: [
                CHHapticEventParameter(parameterID: .hapticIntensity, value: Float(0.6 + 0.4 * s)),
                CHHapticEventParameter(parameterID: .hapticSharpness, value: Float(0.75 - 0.35 * s))
            ], relativeTime: 0),
            CHHapticEvent(eventType: .hapticContinuous, parameters: [
                CHHapticEventParameter(parameterID: .hapticIntensity, value: Float(0.35 + 0.4 * s)),
                CHHapticEventParameter(parameterID: .hapticSharpness, value: 0.15),
                CHHapticEventParameter(parameterID: .decayTime, value: 0.1),
                CHHapticEventParameter(parameterID: .sustained, value: 0)
            ], relativeTime: 0.01, duration: 0.1 + 0.15 * s)
        ]
        // Soil crumbling off the roots.
        let crumbs = 2 + Int(4 * s)
        for i in 0..<crumbs {
            events.append(CHHapticEvent(eventType: .hapticTransient, parameters: [
                CHHapticEventParameter(parameterID: .hapticIntensity, value: Float(0.12 + 0.18 * s * Double.random(in: 0.5...1))),
                CHHapticEventParameter(parameterID: .hapticSharpness, value: Float.random(in: 0.5...0.9))
            ], relativeTime: 0.16 + Double(i) * Double.random(in: 0.04...0.08)))
        }
        do {
            let pattern = try CHHapticPattern(events: events, parameters: [])
            try engine.start()
            let player = try engine.makePlayer(with: pattern)
            try player.start(atTime: CHHapticTimeImmediate)
            popPlayer = player
        } catch {
            popPlayer = nil
        }
    }

    func tap() {
        selection.selectionChanged()
    }
}
