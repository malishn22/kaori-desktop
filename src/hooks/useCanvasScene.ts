import { useCallback, useEffect, useReducer, useRef, useState } from 'react';
import type { CanvasScene } from 'kaori-core';
import { emptyScene, initialSceneState, sceneOf, sceneReducer } from 'kaori-core';
import { sqliteCanvasSceneStore } from '../storage/sqliteCanvasSceneStore';

const SAVE_DEBOUNCE_MS = 600;

// Owns one canvas's scene: load it, run kaori-core's reducer over it, and write it back
// on a debounce. The reducer itself is entirely platform-agnostic — everything this hook
// adds is the I/O around it.
export function useCanvasScene(canvasId: string, onSaved?: (id: string) => void) {
  const [state, dispatch] = useReducer(sceneReducer, undefined, () => initialSceneState());
  const [loaded, setLoaded] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  // The scene as of the last successful write. Compared by serialized identity so pure
  // selection changes (which aren't part of a scene) never trigger a save.
  const savedRef = useRef<string>('');
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pendingRef = useRef<CanvasScene | null>(null);
  const onSavedRef = useRef(onSaved);
  onSavedRef.current = onSaved;

  const write = useCallback(
    async (id: string, scene: CanvasScene) => {
      try {
        await sqliteCanvasSceneStore.put(id, scene);
        savedRef.current = JSON.stringify(scene);
        pendingRef.current = null;
        setSaveError(null);
        onSavedRef.current?.(id);
      } catch (err) {
        // Surfaced in the editor's header rather than swallowed — a silently dropped
        // write here loses the drawing itself.
        setSaveError(err instanceof Error ? err.message : 'could not save');
      }
    },
    [],
  );

  useEffect(() => {
    let cancelled = false;
    setLoaded(false);
    sqliteCanvasSceneStore.get(canvasId).then((scene) => {
      if (cancelled) return;
      const next = scene ?? emptyScene();
      dispatch({ type: 'LOAD', scene: next });
      savedRef.current = JSON.stringify(next);
      setLoaded(true);
    });
    return () => {
      cancelled = true;
    };
  }, [canvasId]);

  useEffect(() => {
    if (!loaded) return;
    const scene = sceneOf(state);
    if (JSON.stringify(scene) === savedRef.current) return;
    pendingRef.current = scene;
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => {
      timerRef.current = null;
      void write(canvasId, scene);
    }, SAVE_DEBOUNCE_MS);
  }, [state, loaded, canvasId, write]);

  // Flush on unmount — closing the editor (or switching sidebar sections) mid-debounce
  // would otherwise drop the last few seconds of work.
  useEffect(() => {
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
      const pending = pendingRef.current;
      if (pending) void sqliteCanvasSceneStore.put(canvasId, pending);
    };
  }, [canvasId]);

  return { state, dispatch, loaded, saveError };
}
