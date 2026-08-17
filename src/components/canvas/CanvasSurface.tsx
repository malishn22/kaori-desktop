import { useRef, useState } from 'react';
import type { Dispatch } from 'react';
import type { SceneAction, SceneState } from 'kaori-core';
import { isFrame, sceneToScreen } from 'kaori-core';
import { OverlayLayer } from './OverlayLayer';
import { SceneLayer } from './SceneLayer';
import { TextOverlay } from './TextOverlay';
import { useBoundTextReflow } from './useBoundTextReflow';
import { useCanvasPointer, useSceneCoords } from './useCanvasPointer';
import { useCanvasShortcuts } from './useCanvasShortcuts';
import { useImageInsert } from './useImageInsert';
import { useImageUrls } from './images';

export type CanvasSurfaceHandle = { pickImage: () => void };

type Props = {
  state: SceneState;
  dispatch: Dispatch<SceneAction>;
  handleRef?: { current: CanvasSurfaceHandle | null };
};

const CURSOR: Record<string, string> = {
  select: 'default',
  hand: 'grab',
  text: 'text',
};

// The interactive surface. Input handling lives in the hooks and drawing in the two
// layers; what's left here is composing them and the DOM overlays that can't be SVG —
// the text editor, the frame rename field, the drop border, and the error toast.
export function CanvasSurface({ state, dispatch, handleRef }: Props) {
  const svgRef = useRef<SVGSVGElement>(null);
  const [renamingFrame, setRenamingFrame] = useState<string | null>(null);

  const { viewport, tool } = state;

  useBoundTextReflow(state, dispatch);
  const imageUrls = useImageUrls(state.elements);

  // Shared by the drop target and the pointer handlers, which is why it is its own hook
  // rather than something one of them owns and lends to the other.
  const toScene = useSceneCoords(svgRef, viewport);
  const images = useImageInsert(dispatch, state.style, viewport, svgRef, toScene);
  const spaceHeld = useCanvasShortcuts(dispatch, images.pickImage);
  const pointer = useCanvasPointer({
    state,
    dispatch,
    svgRef,
    spaceHeld,
    toScene,
  });

  if (handleRef) handleRef.current = { pickImage: images.pickImage };

  // Ids the in-flight eraser sweep has touched. A label follows its container, so a
  // labelled shape fades as one object rather than losing its border and keeping its text.
  const erasing = (() => {
    if (state.drag?.kind !== 'erase') return new Set<string>();
    const ids = new Set(state.drag.ids);
    for (const el of state.elements) {
      if (el.kind === 'text' && el.containerId && ids.has(el.containerId)) ids.add(el.id);
    }
    return ids;
  })();

  const renamingCandidate = renamingFrame
    ? state.elements.find((el) => el.id === renamingFrame)
    : undefined;
  const renamingFrameEl =
    renamingCandidate && isFrame(renamingCandidate) ? renamingCandidate : null;

  const cursor = pointer.isPanning || spaceHeld ? 'grabbing' : (CURSOR[tool] ?? 'crosshair');

  // Renders as a bare layer, not its own box: CanvasEditor owns the positioned container
  // so the toolbar overlay and this surface share one coordinate frame.
  return (
    <>
      <svg
        ref={svgRef}
        // select-none stops the browser running a native text selection across the SVG
        // while you drag — without it, dragging past a <text> element highlights its
        // glyphs in the OS selection color, which looks like a rendering bug.
        className="absolute inset-0 size-full select-none"
        style={{ touchAction: 'none', cursor }}
        {...pointer.handlers}
        {...images.dropHandlers}
      >
        <SceneLayer
          state={state}
          erasing={erasing}
          imageUrls={imageUrls}
          onRenameFrame={setRenamingFrame}
        />
        <OverlayLayer state={state} />
      </svg>

      {images.dropActive && (
        <div className="pointer-events-none absolute inset-2 rounded-button border-2 border-dashed border-amber" />
      )}
      {images.error && (
        <button
          onClick={images.clearError}
          className="absolute bottom-3 right-3 rounded-button border border-line bg-paper px-3 py-2 text-xs text-ink3"
          style={{ boxShadow: 'var(--shadow-popup)' }}
        >
          {images.error} — dismiss
        </button>
      )}

      {/* Renaming happens in a real DOM input laid over the canvas, for the same reason
          text editing does: caret, selection and IME all come free. */}
      {renamingFrameEl && (
        <input
          autoFocus
          defaultValue={renamingFrameEl.name}
          onBlur={(e) => {
            const name = e.target.value.trim();
            if (name) dispatch({ type: 'RENAME_FRAME', id: renamingFrameEl.id, name });
            setRenamingFrame(null);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') e.currentTarget.blur();
            if (e.key === 'Escape') setRenamingFrame(null);
            e.stopPropagation();
          }}
          className="absolute rounded border border-line bg-paper px-1 text-xs text-ink outline-none"
          style={{
            left: sceneToScreen(viewport, renamingFrameEl.x, renamingFrameEl.y).x,
            top: sceneToScreen(viewport, renamingFrameEl.x, renamingFrameEl.y).y - 24,
            minWidth: 120,
          }}
        />
      )}

      <input {...images.inputProps} />

      {state.textEdit && <TextOverlay state={state} dispatch={dispatch} />}
    </>
  );
}
