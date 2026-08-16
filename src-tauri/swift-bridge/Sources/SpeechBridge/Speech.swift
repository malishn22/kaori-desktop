import Foundation
import Speech
import AVFoundation

// C ABI for live streaming dictation, hand-rolled instead of using a crate — no
// published Rust wrapper composes SFSpeechRecognizer + AVAudioEngine into *live*
// (as opposed to file/batch) recognition. `@_cdecl` functions below are called
// directly from Rust; everything else in this file is private implementation.
//
// Two independent permission surfaces are exposed (mic via AVCaptureDevice, speech via
// SFSpeechRecognizer) since granting one never implies the other, and omitting the
// NSSpeechRecognitionUsageDescription Info.plist key crashes rather than just denies —
// both must be requested and both keys must exist in the bundled Info.plist.

// MARK: - C ABI types

// Pushed once per recognizer update. `transcript` is a transient, Swift-owned,
// NUL-terminated UTF-8 buffer valid only for the duration of this call — the trampoline
// on the Rust side must copy it into an owned Rust String before returning. No
// sp_string_free counterpart exists because nothing in this API ever hands Rust an
// owned string to free — this push-based, copy-on-receipt design avoids that class of
// use-after-free/double-free entirely, unlike the token/context handles below which do
// need explicit lifetime management (see teardown()).
public typealias SPStreamCallback = @convention(c) (
    UnsafeMutableRawPointer?,   // context — the Rust-owned opaque handle passed to sp_live_recognition_start
    UnsafePointer<CChar>?,      // transcript
    Bool                        // isFinal
) -> Void

// Called exactly once per session, when Swift is done with the Rust-owned `context` —
// lets Rust drop whatever it allocated (e.g. an Arc::into_raw'd callback context)
// without leaking it or freeing it prematurely while a callback could still fire.
public typealias SPContextRefCallback = @convention(c) (UnsafeMutableRawPointer?) -> Void

// MARK: - Auth (speech)

@_cdecl("sp_authorization_status")
public func sp_authorization_status() -> Int32 {
    authStatusCode(SFSpeechRecognizer.authorizationStatus())
}

@_cdecl("sp_request_authorization")
public func sp_request_authorization() -> Int32 {
    let semaphore = DispatchSemaphore(value: 0)
    SFSpeechRecognizer.requestAuthorization { _ in semaphore.signal() }
    _ = semaphore.wait(timeout: .now() + .seconds(30))
    return sp_authorization_status() // re-check rather than trust the callback's own status param
}

private func authStatusCode(_ status: SFSpeechRecognizerAuthorizationStatus) -> Int32 {
    switch status {
    case .notDetermined: return 0
    case .denied: return 1
    case .restricted: return 2
    case .authorized: return 3
    @unknown default: return -1
    }
}

// MARK: - Auth (microphone)

@_cdecl("sp_mic_authorization_status")
public func sp_mic_authorization_status() -> Int32 {
    micStatusCode(AVCaptureDevice.authorizationStatus(for: .audio))
}

@_cdecl("sp_request_mic_authorization")
public func sp_request_mic_authorization() -> Int32 {
    let semaphore = DispatchSemaphore(value: 0)
    AVCaptureDevice.requestAccess(for: .audio) { _ in semaphore.signal() }
    _ = semaphore.wait(timeout: .now() + .seconds(30))
    return sp_mic_authorization_status()
}

private func micStatusCode(_ status: AVAuthorizationStatus) -> Int32 {
    switch status {
    case .notDetermined: return 0
    case .denied: return 1
    case .restricted: return 2
    case .authorized: return 3
    @unknown default: return -1
    }
}

// MARK: - Live streaming recognition

private final class LiveSession {
    let audioEngine = AVAudioEngine()
    let request = SFSpeechAudioBufferRecognitionRequest()
    var task: SFSpeechRecognitionTask?
    let context: UnsafeMutableRawPointer?
    let callback: SPStreamCallback
    let release: SPContextRefCallback

    init(context: UnsafeMutableRawPointer?, callback: SPStreamCallback, release: SPContextRefCallback) {
        self.context = context
        self.callback = callback
        self.release = release
    }
}

// Keyed by the same opaque pointer handed back to Rust as the session token (see
// sp_live_recognition_start) — obtained via Unmanaged.passRetained so the pointer
// identity stays valid and ARC-independent for the token's whole lifetime, which is
// exactly the span Rust may hold and pass it back in. All access is serialized through
// sessionQueue: the recognitionTask completion closure below is NOT guaranteed by
// Speech.framework to run on any particular thread (unlike, say, UIKit callbacks), so a
// bare global dictionary would otherwise be a real data race between that closure and
// the @_cdecl entry points Rust calls from its own thread.
private let sessionQueue = DispatchQueue(label: "com.kaori.desktop.speechbridge.sessions")
private var liveSessions: [UnsafeMutableRawPointer: LiveSession] = [:]

// Idempotent by construction (removeValue returns nil on a second call) — safe to call
// from both an explicit stop and, separately, a task's own completion closure when it
// finalizes unprompted (silence timeout). The reference this was adapted from only tore
// down on explicit stop, which leaked a live, mic-capturing AVAudioEngine on every
// silence-timeout auto-restart. Must run on sessionQueue.
private func teardown(token: UnsafeMutableRawPointer) {
    guard let session = liveSessions.removeValue(forKey: token) else { return }
    session.audioEngine.stop()
    session.audioEngine.inputNode.removeTap(onBus: 0)
    session.request.endAudio()
    session.release(session.context)
    Unmanaged<LiveSession>.fromOpaque(token).release()
}

@_cdecl("sp_live_recognition_start")
public func sp_live_recognition_start(
    _ context: UnsafeMutableRawPointer?,
    _ callback: SPStreamCallback,
    _ release: SPContextRefCallback,
    _ localeIdentifier: UnsafePointer<CChar>?
) -> UnsafeMutableRawPointer? {
    sessionQueue.sync {
        let locale = localeIdentifier.map { Locale(identifier: String(cString: $0)) } ?? Locale.current
        guard let recognizer = SFSpeechRecognizer(locale: locale), recognizer.isAvailable else {
            release(context)
            return nil
        }

        let session = LiveSession(context: context, callback: callback, release: release)
        session.request.shouldReportPartialResults = true

        let token = Unmanaged.passRetained(session).toOpaque()

        let inputNode = session.audioEngine.inputNode
        let recordingFormat = inputNode.outputFormat(forBus: 0)
        inputNode.installTap(onBus: 0, bufferSize: 1024, format: recordingFormat) { buffer, _ in
            session.request.append(buffer)
        }

        session.audioEngine.prepare()
        do {
            try session.audioEngine.start()
        } catch {
            inputNode.removeTap(onBus: 0)
            Unmanaged<LiveSession>.fromOpaque(token).release()
            release(context)
            return nil
        }

        session.task = recognizer.recognitionTask(with: session.request) { result, error in
            sessionQueue.async {
                // Session may already be gone (explicit stop raced this callback) —
                // liveSessions[token] being nil here just means teardown() already ran;
                // silently drop the stale result/error instead of re-delivering it.
                guard liveSessions[token] != nil else { return }

                if let result = result {
                    result.bestTranscription.formattedString.withCString { cStr in
                        session.callback(session.context, cStr, result.isFinal)
                    }
                    if result.isFinal {
                        teardown(token: token)
                    }
                }
                if let error = error {
                    // Tagged with an "error: " prefix rather than a separate bool param
                    // so the ABI stays a single string-plus-isFinal shape; the Rust
                    // trampoline strips/detects this prefix and reports it as a distinct
                    // is_error field instead of forwarding it as if it were transcribed
                    // speech (naively, an error like "Recognition request was canceled"
                    // would otherwise get inserted into the user's note text).
                    let message = "error: \(error.localizedDescription)"
                    message.withCString { cStr in
                        session.callback(session.context, cStr, true)
                    }
                    teardown(token: token)
                }
            }
        }

        liveSessions[token] = session
        return token
    }
}

@_cdecl("sp_live_recognition_stop")
public func sp_live_recognition_stop(_ token: UnsafeMutableRawPointer?) {
    guard let token = token else { return }
    sessionQueue.sync {
        guard let session = liveSessions[token] else { return }
        // Stop capture and signal end-of-audio right away — this is what actually
        // releases the mic (turns off the OS mic indicator) immediately on explicit
        // stop, rather than waiting for the recognizer to notice. Deliberately does NOT
        // call teardown() here: the in-flight recognition task still owes one last
        // `isFinal` result once it sees endAudio(), and that result's own completion
        // closure calls teardown(token:) itself (idempotently) — trying to tear down
        // eagerly here as well would either double up harmlessly or, worse, race the
        // callback that's about to fire. Calling audioEngine.stop()/removeTap() again
        // from within that later teardown() is a documented no-op on an already-stopped
        // engine/already-removed tap.
        session.audioEngine.stop()
        session.audioEngine.inputNode.removeTap(onBus: 0)
        session.request.endAudio()
    }
}

// Soft variant of stop — signals end-of-audio without silencing the mic or stopping the
// engine, letting a caller flush a final result while still capturing (kept for ABI
// completeness; not currently invoked by the Rust wrapper, which only ever needs the
// hard stop above).
@_cdecl("sp_live_recognition_end_audio")
public func sp_live_recognition_end_audio(_ token: UnsafeMutableRawPointer?) {
    guard let token = token else { return }
    sessionQueue.sync {
        liveSessions[token]?.request.endAudio()
    }
}
