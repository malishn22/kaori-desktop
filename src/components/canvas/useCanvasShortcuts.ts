import { useEffect, useState } from 'react';
import type { Dispatch } from 'react';
import type { CanvasTool, SceneAction } from 'kaori-core';

// Letters are the bindings shown on the toolbar; digits are aliases in toolbar order, so
// the row is reachable without learning ten mnemonics.
const TOOL_KEYS: Record<string, CanvasTool> = {
  v: 'select',
  h: 'hand',
  r: 'rect',
  o: 'ellipse',
  l: 'line',
  a: 'arrow',
  d: 'draw',
  t: 'text',
  e: 'eraser',
  f: 'frame',
  1: 'select',
  2: 'hand',
  3: 'rect',
  4: 'ellipse',
  5: 'line',
  6: 'arrow',
  7: 'draw',
  8: 'text',
  9: 'eraser',
  0: 'frame',
};

// Keyboard for the canvas: tool selection, undo/redo, delete, layering, and space-to-pan.
// Returns whether space is currently held, since that turns the cursor into a grab hand
// and makes a left-drag pan.
export function useCanvasShortcuts(
  dispatch: Dispatch<SceneAction>,
  onPickImage: () => void,
): boolean {
  const [spaceHeld, setSpaceHeld] = useState(false);

  useEffect(() => {
    // Skipped entirely while a text overlay or the title field has focus — otherwise
    // typing a "d" into a text box would swap to the draw tool.
    function isTyping() {
      const el = document.activeElement;
      return el instanceof HTMLTextAreaElement || el instanceof HTMLInputElement;
    }

    function onKeyDown(e: KeyboardEvent) {
      if (isTyping()) return;

      if (e.code === 'Space') {
        e.preventDefault();
        setSpaceHeld(true);
        return;
      }
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        dispatch({ type: e.shiftKey ? 'REDO' : 'UNDO' });
        return;
      }
      // Layering: brackets step one level, with the modifier jumping all the way.
      if (e.key === ']' || e.key === '[') {
        e.preventDefault();
        const toEnd = e.metaKey || e.ctrlKey;
        const mode = e.key === ']' ? (toEnd ? 'front' : 'forward') : toEnd ? 'back' : 'backward';
        dispatch({ type: 'REORDER', mode });
        return;
      }
      if (e.metaKey || e.ctrlKey || e.altKey) return;

      if (e.key === 'Delete' || e.key === 'Backspace') {
        e.preventDefault();
        dispatch({ type: 'DELETE_SELECTED' });
        return;
      }
      if (e.key === 'Escape') {
        dispatch({ type: 'SELECT', ids: [] });
        return;
      }
      if (e.key.toLowerCase() === 'i') {
        e.preventDefault();
        onPickImage();
        return;
      }

      const next = TOOL_KEYS[e.key.toLowerCase()];
      if (next) dispatch({ type: 'SET_TOOL', tool: next });
    }

    function onKeyUp(e: KeyboardEvent) {
      if (e.code === 'Space') setSpaceHeld(false);
    }

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, [dispatch, onPickImage]);

  return spaceHeld;
}
