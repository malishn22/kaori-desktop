import { invoke } from '@tauri-apps/api/core';

// Thin invoke() wrapper, same shape as native/notifications.ts. All three commands are
// backed by src-tauri/src/dictation/mod.rs — see there for the macOS-only Swift-shim
// implementation and the inert stub on other platforms (request_dictation_auth resolves
// false, start_dictation rejects, so useDictation.ts's start() never gets past the auth
// check on non-macOS).

export async function requestDictationAuth(): Promise<boolean> {
  return invoke<boolean>('request_dictation_auth');
}

export async function startDictation(locale?: string): Promise<void> {
  await invoke('start_dictation', { locale });
}

export async function stopDictation(): Promise<void> {
  await invoke('stop_dictation');
}
