import { useCallback, useEffect, useRef } from 'react';
import type { Dispatch, RefObject } from 'react';
import type { Point, SceneAction, SceneState } from 'kaori-core';
import { hitTestTopmost, hitToleranceAt, isContainer, screenToScene } from 'kaori-core';

// Client coordinates to scene coordinates. Its own hook because both the pointer handlers
// and the image drop target need it, and threading it through one of them would make the
// two depend on each other.
export function useSceneCoords(
  svgRef: RefObject<SVGSVGElement | null>,
  viewport: SceneState['viewport'],
) {
  return useCallback(
    (clientX: number, clientY: number): Point => {
      const rect = svgRef.current?.getBoundingClientRect();
      if (!rect) return { x: 0, y: 0 };
      return screenToScene(viewport, clientX - rect.left, clientY - rect.top);
    },
    [svgRef, viewport],
  );
}

// Turns raw pointer and wheel events into scene-space actions. Everything that decides
// *what* a gesture does lives in the core reducer; this only translates coordinates and
// owns the one gesture the reducer deliberately doesn't — panning, which consumes screen
// deltas and would feed back on itself if routed through scene coordinates.
export function useCanvasPointer({
  state,
  dispatch,
  svgRef,
  spaceHeld,
  toScene,
}: {
  state: SceneState;
  dispatch: Dispatch<SceneAction>;
  svgRef: RefObject<SVGSVGElement | null>;
  spaceHeld: boolean;
  toScene: (clientX: number, clientY: number) => Point;
}) {
  const panRef = useRef<{ x: number; y: number } | null>(null);
  const { viewport, tool } = state;

  // Wheel is bound by hand rather than through onWheel: React attaches wheel listeners
  // passively, and without preventDefault the Tauri WebView page-zooms on ctrl+wheel and
  // rubber-bands on trackpad pans.
  useEffect(() => {
    const svg = svgRef.current;
    if (!svg) return;
    function onWheel(e: WheelEvent) {
      e.preventDefault();
      const rect = svg!.getBoundingClientRect();
      const screen = { x: e.clientX - rect.left, y: e.clientY - rect.top };
      if (e.ctrlKey || e.metaKey) {
        // Trackpad pinch and cmd+wheel both arrive as ctrlKey wheel events.
        dispatch({ type: 'ZOOM_AT', screen, factor: Math.exp(-e.deltaY * 0.01) });
      } else {
        dispatch({ type: 'PAN_BY_SCREEN', dx: e.deltaX, dy: e.deltaY });
      }
    }
    svg.addEventListener('wheel', onWheel, { passive: false });
    return () => svg.removeEventListener('wheel', onWheel);
  }, [dispatch, svgRef]);

  function onPointerDown(e: React.PointerEvent<SVGSVGElement>) {
    // Capture on the <svg> itself, not e.target: a drag that starts on a child <path> and
    // leaves the window must keep delivering moves to this handler.
    svgRef.current?.setPointerCapture(e.pointerId);

    // Panning is handled here rather than in the reducer: it consumes *screen* deltas, and
    // routing it through scene coordinates would feed the transform back into the very
    // mapping used to compute it.
    if (tool === 'hand' || spaceHeld || e.button === 1) {
      panRef.current = { x: e.clientX, y: e.clientY };
      return;
    }
    if (e.button !== 0) return;

    // Clicking away from an open text box commits it, and that click does nothing else.
    // The blur is forced rather than left to the browser: the <svg> isn't focusable, so a
    // plain mousedown on it doesn't reliably move focus off the textarea.
    if (state.textEdit) {
      if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
      return;
    }

    // Suppressing the default focus change for the text tool specifically: without this,
    // mousedown's default action pulls focus to the document immediately after the new
    // text box has focused itself. Left on for every other tool, so the double-click that
    // enters text from the select tool still reaches dblclick.
    if (tool === 'text') e.preventDefault();

    const point = toScene(e.clientX, e.clientY);

    // The text tool aimed at a shape puts the text *inside* it rather than dropping a
    // free label on top of it.
    if (tool === 'text') {
      const target = hitTestTopmost(state.elements, point, hitToleranceAt(viewport.zoom));
      if (target && isContainer(target)) {
        dispatch({ type: 'BEGIN_CONTAINER_TEXT', containerId: target.id });
        return;
      }
    }

    dispatch({ type: 'POINTER_DOWN', point, additive: e.shiftKey });
  }

  function onPointerMove(e: React.PointerEvent<SVGSVGElement>) {
    if (panRef.current) {
      const dx = e.clientX - panRef.current.x;
      const dy = e.clientY - panRef.current.y;
      panRef.current = { x: e.clientX, y: e.clientY };
      // Negated so the content tracks the pointer rather than moving against it.
      dispatch({ type: 'PAN_BY_SCREEN', dx: -dx, dy: -dy });
      return;
    }
    if (!state.drag) return;
    // shift means aspect-lock while resizing and 15° snapping while rotating.
    dispatch({ type: 'POINTER_MOVE', point: toScene(e.clientX, e.clientY), additive: e.shiftKey });
  }

  function onPointerUp(e: React.PointerEvent<SVGSVGElement>) {
    svgRef.current?.releasePointerCapture?.(e.pointerId);
    if (panRef.current) {
      panRef.current = null;
      return;
    }
    dispatch({ type: 'POINTER_UP' });
  }

  // Double-click enters text: on a shape it opens that shape's label, on existing text it
  // edits it, and on empty canvas it drops a new one — the affordance every drawing app
  // trains for.
  function onDoubleClick(e: React.PointerEvent<SVGSVGElement>) {
    if (tool !== 'select') return;
    const point = toScene(e.clientX, e.clientY);
    const hit = hitTestTopmost(state.elements, point, hitToleranceAt(viewport.zoom));

    // hitTestTopmost never returns bound text, so double-clicking a label reaches the
    // shape it belongs to and lands here, which is what edits it.
    if (hit && isContainer(hit)) {
      dispatch({ type: 'BEGIN_CONTAINER_TEXT', containerId: hit.id });
      return;
    }
    if (hit?.kind === 'text') {
      dispatch({ type: 'BEGIN_TEXT_EDIT', id: hit.id });
      return;
    }
    if (!hit) {
      dispatch({ type: 'SET_TOOL', tool: 'text' });
      dispatch({ type: 'POINTER_DOWN', point });
    }
  }

  return {
    isPanning: panRef.current !== null,
    handlers: { onPointerDown, onPointerMove, onPointerUp, onPointerCancel: onPointerUp, onDoubleClick },
  };
}
