import { useEffect } from 'react';
import type { Dispatch } from 'react';
import type { CanvasElement, SceneAction, SceneState } from 'kaori-core';
import { containerOf, isBoundText, layoutBoundText } from 'kaori-core';
import { measurerFor } from './measureText';

// Keeps every label consistent with the shape it lives in. A container can change size
// from several directions — a resize drag, an aspect-locked corner, an undo — and in each
// case the label has to re-wrap at the new inner width and re-center. Rather than hooking
// each of those call sites, this watches the elements and reconciles whatever has drifted.
//
// The patches go through UPDATE_ELEMENTS_SILENT: during a resize drag this fires on every
// pointer move, and an undo entry per frame would bury the drag it belongs to. The drag's
// own POINTER_UP still records exactly one, from a snapshot taken before any of this.
export function useBoundTextReflow(state: SceneState, dispatch: Dispatch<SceneAction>) {
  const { elements, textEdit } = state;

  useEffect(() => {
    // While a label is being typed, TextOverlay owns its layout — two writers reconciling
    // the same element against different drafts would fight each frame.
    if (textEdit) return;

    const patches: Record<string, Partial<CanvasElement>> = {};
    for (const el of elements) {
      if (!isBoundText(el)) continue;
      const container = containerOf(elements, el.id);
      if (!container) continue;

      const laid = layoutBoundText(
        container,
        el.text,
        el.fontSize,
        el.align,
        el.verticalAlign ?? 'middle',
        measurerFor(el),
      );
      // Sub-pixel differences are noise from float arithmetic, not real drift — comparing
      // exactly would make this dispatch forever.
      const same =
        Math.abs(laid.x - el.x) < 0.01 &&
        Math.abs(laid.y - el.y) < 0.01 &&
        Math.abs(laid.w - el.w) < 0.01 &&
        laid.lines.length === el.lines.length;
      if (same) continue;

      patches[el.id] = {
        x: laid.x,
        y: laid.y,
        w: laid.w,
        h: laid.h,
        lines: laid.lines,
      } as Partial<CanvasElement>;
    }

    if (Object.keys(patches).length > 0) {
      dispatch({ type: 'UPDATE_ELEMENTS_SILENT', patches });
    }
  }, [elements, textEdit, dispatch]);
}
