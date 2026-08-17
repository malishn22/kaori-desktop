import { useCallback, useEffect, useRef, useState } from 'react';
import type { Dispatch, RefObject } from 'react';
import type { ElementStyle, Point, SceneAction, Viewport } from 'kaori-core';
import { screenToScene } from 'kaori-core';
import { insertImage, isImageFile } from './images';

// The three ways an image arrives — the toolbar picker, a file dropped from Finder, and a
// paste. They differ only in where the image lands; everything after that is identical,
// so they share one insert path.
export function useImageInsert(
  dispatch: Dispatch<SceneAction>,
  style: ElementStyle,
  viewport: Viewport,
  surfaceRef: RefObject<SVGSVGElement | null>,
  toScene: (clientX: number, clientY: number) => Point,
) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [dropActive, setDropActive] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const addImage = useCallback(
    async (file: File, at: Point) => {
      try {
        dispatch({ type: 'ADD_ELEMENT', element: await insertImage(file, at, style) });
      } catch (err) {
        // Surfaced rather than swallowed: a dropped file that silently does nothing is
        // indistinguishable from a broken drop target.
        setError(err instanceof Error ? err.message : 'could not read that image');
      }
    },
    [dispatch, style],
  );

  // The middle of what you're looking at. Used by the picker and by paste, neither of
  // which has a pointer position to land on.
  const viewCentre = useCallback((): Point => {
    const rect = surfaceRef.current?.getBoundingClientRect();
    return rect
      ? screenToScene(viewport, rect.width / 2, rect.height / 2)
      : { x: viewport.x, y: viewport.y };
  }, [surfaceRef, viewport]);

  useEffect(() => {
    function onPaste(e: ClipboardEvent) {
      // Not while typing — the textarea overlay owns paste when it has focus.
      if (document.activeElement instanceof HTMLTextAreaElement) return;
      if (document.activeElement instanceof HTMLInputElement) return;
      const file = Array.from(e.clipboardData?.files ?? []).find(isImageFile);
      if (!file) return;
      e.preventDefault();
      void addImage(file, viewCentre());
    }
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, [addImage, viewCentre]);

  // A plain <input type=file> rather than Tauri's dialog plugin: the webview's own picker
  // hands back a File with the bytes already readable, where the native dialog returns a
  // path that would then need the fs plugin to read.
  const pickImage = useCallback(() => fileInputRef.current?.click(), []);

  // Tauri's own drag-drop handling is disabled in tauri.conf.json, which is what lets the
  // webview receive these HTML events at all.
  const dropHandlers = {
    onDragOver: (e: React.DragEvent) => {
      // Both the preventDefault and the dropEffect are required for the browser to treat
      // this as a valid drop target at all.
      e.preventDefault();
      e.dataTransfer.dropEffect = 'copy';
      if (!dropActive) setDropActive(true);
    },
    onDragLeave: () => setDropActive(false),
    onDrop: (e: React.DragEvent) => {
      e.preventDefault();
      setDropActive(false);
      const file = Array.from(e.dataTransfer.files).find(isImageFile);
      if (file) void addImage(file, toScene(e.clientX, e.clientY));
    },
  };

  const inputProps = {
    ref: fileInputRef,
    type: 'file' as const,
    accept: 'image/*',
    className: 'hidden',
    onChange: (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      if (file) void addImage(file, viewCentre());
      // Reset, or picking the same file twice in a row fires no change event.
      e.target.value = '';
    },
  };

  return { pickImage, dropHandlers, inputProps, dropActive, error, clearError: () => setError(null) };
}
