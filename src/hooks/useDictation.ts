import { useEffect, useRef, useState } from 'react';
import { listen } from '@tauri-apps/api/event';
import { requestDictationAuth, startDictation, stopDictation } from '../native/dictation';

// The native side is macOS-only (src-tauri/src/dictation/mod.rs).
const IS_AVAILABLE = navigator.userAgent.includes('Mac');

type DictationEvent = { transcript: string; isFinal: boolean; isError: boolean };

type Options = {
  onTranscript: (transcript: string, isFinal: boolean) => void;
};

// Mirrors kaori-app's useSpeechToText.ts contract 1:1 (isListening/isAvailable/start/
// stop), backed by native/dictation.ts + the Swift-shim Rust commands instead of
// expo-speech-recognition. `stoppedByUserRef` is the same trick: distinguishes the user
// explicitly stopping from the native session ending on its own (e.g. a silence
// timeout), so an unsolicited end resumes immediately instead of silently dropping the
// user out of dictation mid-thought.
export function useDictation({ onTranscript }: Options) {
  const [isListening, setIsListening] = useState(false);
  const stoppedByUserRef = useRef(false);
  const onTranscriptRef = useRef(onTranscript);
  onTranscriptRef.current = onTranscript;

  useEffect(() => {
    const unlisten = listen<DictationEvent>('dictation-transcript', ({ payload }) => {
      if (!payload.isError) onTranscriptRef.current(payload.transcript, payload.isFinal);

      if (payload.isFinal) {
        if (stoppedByUserRef.current) {
          setIsListening(false);
          return;
        }
        // Unsolicited end (silence timeout) or a recognition error — resume
        // immediately so a pause never drops the user out of dictation. If the resume
        // itself fails (e.g. the mic was unplugged), give up and surface it as stopped.
        startDictation().catch(() => setIsListening(false));
      }
    });
    return () => {
      unlisten.then((f) => f());
    };
  }, []);

  async function start() {
    const granted = await requestDictationAuth();
    if (!granted) return;
    stoppedByUserRef.current = false;
    setIsListening(true);
    await startDictation();
  }

  function stop() {
    stoppedByUserRef.current = true;
    // Set optimistically rather than waiting for the native isFinal event to confirm
    // it: unlike expo-speech-recognition's well-tested 'end' event on mobile, our
    // hand-rolled Swift shim isn't guaranteed to redeliver a completion callback
    // promptly after endAudio() when there's no new speech since the last partial
    // result — waiting on it left isListening stuck true, so every click after the
    // first stop() kept calling stop() again instead of start() ("can't start it
    // again"). The user's own stop click is authoritative for UI purposes regardless of
    // when (or whether) the native layer confirms; any transcript that does still
    // trickle in afterward is harmless — it's just merged, not treated as a restart
    // signal, since stoppedByUserRef is already true by the time it arrives.
    setIsListening(false);
    stopDictation();
  }

  return { isListening, isAvailable: IS_AVAILABLE, start, stop };
}
