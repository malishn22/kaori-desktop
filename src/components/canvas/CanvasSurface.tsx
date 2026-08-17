import { useCallback, useEffect, useRef, useState } from 'react';
import type { Dispatch } from 'react';
import type { CanvasTool, SceneAction, SceneState } from 'kaori-core';
import {
  anchorOn,
  bindingDirFor,
  bindingGap,
  endpointPositions,
  hitTestTopmost,
  isContainer,
  rotationFrameOf,
  screenToScene,
  visibleElements,
} from 'kaori-core';
import { ElementView } from './ElementView';
import { SelectionFrame } from './SelectionFrame';
import { TextOverlay } from './TextOverlay';
import { useBoundTextReflow } from './useBoundTextReflow';

type Props = {
  state: SceneState;
  dispatch: Dispatch<SceneAction>;
};

const CURSOR: Record<string, string> = {
  select: 'default',
  hand: 'grab',
  text: 'text',
};

// Letters are the bindings shown on the toolbar; digits 1-8 are aliases in toolbar
// order, so the row is reachable without learning eight mnemonics.
const TOOL_KEYS: Record<string, CanvasTool> = {
  v: 'select',
  h: 'hand',
  r: 'rect',
  o: 'ellipse',
  l: 'line',
  a: 'arrow',
  d: 'draw',
  t: 'text',
  1: 'select',
  2: 'hand',
  3: 'rect',
  4: 'ellipse',
  5: 'line',
  6: 'arrow',
  7: 'draw',
  8: 'text',
};

// Dot-grid spacing in scene units, doubled/halved until a tile lands in a comfortable
// screen-pixel range — a fixed scene spacing turns into either a solid wash at low zoom
// or four visible dots at high zoom.
function gridStep(zoom: number): number {
  let step = 28;
  while (step * zoom < 18) step *= 2;
  while (step * zoom > 56) step /= 2;
  return step;
}

export function CanvasSurface({ state, dispatch }: Props) {
  const svgRef = useRef<SVGSVGElement>(null);
  const panRef = useRef<{ x: number; y: number } | null>(null);
  const [spaceHeld, setSpaceHeld] = useState(false);

  const { viewport, tool } = state;
  // Grab radius in scene units — a fixed screen-pixel radius divided by zoom, so a
  // hairline stays clickable when zoomed out. Mirrors the reducer's own tolerance.
  const tolerance = 6 / viewport.zoom;

  useBoundTextReflow(state, dispatch);

  const toScene = useCallback(
    (clientX: number, clientY: number) => {
      const rect = svgRef.current?.getBoundingClientRect();
      if (!rect) return { x: 0, y: 0 };
      return screenToScene(viewport, clientX - rect.left, clientY - rect.top);
    },
    [viewport],
  );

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
  }, [dispatch]);

  // Space-to-pan, plus tool and edit shortcuts. Skipped entirely while a text overlay
  // has focus, or typing a "d" into a text box would swap to the draw tool.
  useEffect(() => {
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
  }, [dispatch]);

  function handlePointerDown(e: React.PointerEvent<SVGSVGElement>) {
    // Capture on the <svg> itself, not e.target: a drag that starts on a child <path>
    // and leaves the window must keep delivering moves to this handler.
    svgRef.current?.setPointerCapture(e.pointerId);

    // Panning is handled here rather than in the reducer: it consumes *screen* deltas,
    // and routing it through scene coordinates would feed the transform back into the
    // very mapping used to compute it.
    const wantsPan = tool === 'hand' || spaceHeld || e.button === 1;
    if (wantsPan) {
      panRef.current = { x: e.clientX, y: e.clientY };
      return;
    }
    if (e.button !== 0) return;

    // Clicking away from an open text box commits it, and that click does nothing else.
    // The blur is forced rather than left to the browser: the <svg> isn't focusable, so
    // a plain mousedown on it doesn't reliably move focus off the textarea.
    if (state.textEdit) {
      if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
      return;
    }

    // Suppressing the default focus change for the text tool specifically: without this,
    // mousedown's default action pulls focus to the document immediately after the new
    // text box has focused itself. Left on for every other tool, so the double-click
    // that enters text from the select tool still reaches dblclick.
    if (tool === 'text') e.preventDefault();

    const point = toScene(e.clientX, e.clientY);

    // The text tool aimed at a shape puts the text *inside* it rather than dropping a
    // free label on top of it.
    if (tool === 'text') {
      const target = hitTestTopmost(state.elements, point, tolerance);
      if (target && isContainer(target)) {
        dispatch({ type: 'BEGIN_CONTAINER_TEXT', containerId: target.id });
        return;
      }
    }

    dispatch({ type: 'POINTER_DOWN', point, additive: e.shiftKey });
  }

  function handlePointerMove(e: React.PointerEvent<SVGSVGElement>) {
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

  function handlePointerUp(e: React.PointerEvent<SVGSVGElement>) {
    svgRef.current?.releasePointerCapture?.(e.pointerId);
    if (panRef.current) {
      panRef.current = null;
      return;
    }
    dispatch({ type: 'POINTER_UP' });
  }

  // Double-click enters text: on an existing text element it edits it, on empty canvas
  // it drops a new one — the same affordance every drawing app trains for.
  function handleDoubleClick(e: React.PointerEvent<SVGSVGElement>) {
    if (tool !== 'select') return;
    const point = toScene(e.clientX, e.clientY);
    const hit = hitTestTopmost(state.elements, point, tolerance);
    // A shape opens its label — creating one on the first double-click. Note that
    // hitTestTopmost never returns bound text, so double-clicking a label reaches the
    // shape it belongs to and lands here, which is what edits it.
    if (hit && isContainer(hit)) {
      dispatch({ type: 'BEGIN_CONTAINER_TEXT', containerId: hit.id });
      return;
    }
    if (hit && hit.kind === 'text') {
      dispatch({ type: 'BEGIN_TEXT_EDIT', id: hit.id });
      return;
    }
    if (!hit) {
      dispatch({ type: 'SET_TOOL', tool: 'text' });
      dispatch({ type: 'POINTER_DOWN', point });
    }
  }

  const step = gridStep(viewport.zoom);
  const tile = step * viewport.zoom;
  const editingId = state.textEdit?.id ?? null;
  const rendered = visibleElements(state).filter((el) => el.id !== editingId);
  // The element being text-edited is excluded from both: its <text> is replaced by the
  // textarea overlay, and its w/h stay at the creation values until COMMIT_TEXT — so an
  // outline drawn now would be a caret-sized box stranded beside the text you're typing.
  const selected = state.elements.filter(
    (el) => state.selectedIds.includes(el.id) && el.id !== editingId,
  );
  const cursor = panRef.current || spaceHeld ? 'grabbing' : (CURSOR[tool] ?? 'crosshair');
  const bindingTarget = state.bindingHint
    ? (state.elements.find((el) => el.id === state.bindingHint) ?? null)
    : null;

  // Where the end will actually land if released now. Shown because the attachment point
  // is chosen by *where* you drop — without a preview you'd only find out afterwards.
  const bindingPreview = (() => {
    const drag = state.drag;
    if (!bindingTarget || !isContainer(bindingTarget)) return null;
    if (drag?.kind !== 'endpoint') return null;
    const arrow = state.elements.find((el) => el.id === drag.id);
    if (!arrow || arrow.kind !== 'arrow') return null;
    const ends = endpointPositions(arrow);
    const held = ends[drag.index].point;
    const other = ends[drag.index === 0 ? 1 : 0].point;
    return anchorOn(bindingTarget, bindingDirFor(bindingTarget, held), other, bindingGap(arrow));
  })();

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
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        onDoubleClick={handleDoubleClick}
      >
        <defs>
          {/* Drawn in screen space and offset by the viewport, so the grid slides under
              the content while panning instead of scaling into a moiré at low zoom. */}
          <pattern
            id="canvas-dots"
            width={tile}
            height={tile}
            patternUnits="userSpaceOnUse"
            patternTransform={`translate(${-viewport.x * viewport.zoom} ${-viewport.y * viewport.zoom})`}
          >
            <circle cx={1} cy={1} r={1} fill="var(--color-line2)" />
          </pattern>
        </defs>
        {/* Explicit 100% attributes rather than a Tailwind size class — SVG geometry
            properties via CSS are patchier than the presentation attributes. */}
        <rect width="100%" height="100%" fill="url(#canvas-dots)" />

        <g transform={`scale(${viewport.zoom}) translate(${-viewport.x} ${-viewport.y})`}>
          {rendered.map((el) => (
            <ElementView key={el.id} el={el} frame={rotationFrameOf(el, state.elements)} />
          ))}
          {/* The shape an in-flight arrow end would attach to. Drawn under the selection
              chrome so it reads as a property of the target, not of the arrow. */}
          {bindingTarget && (
            <rect
              x={bindingTarget.x - 4 / viewport.zoom}
              y={bindingTarget.y - 4 / viewport.zoom}
              width={bindingTarget.w + 8 / viewport.zoom}
              height={bindingTarget.h + 8 / viewport.zoom}
              transform={`rotate(${((bindingTarget.angle ?? 0) * 180) / Math.PI} ${bindingTarget.x + bindingTarget.w / 2} ${bindingTarget.y + bindingTarget.h / 2})`}
              fill="none"
              stroke="var(--color-amber)"
              strokeWidth={2 / viewport.zoom}
              opacity={0.7}
              pointerEvents="none"
            />
          )}
          {bindingPreview && (
            <circle
              cx={bindingPreview.x}
              cy={bindingPreview.y}
              r={5 / viewport.zoom}
              fill="var(--color-amber)"
              pointerEvents="none"
            />
          )}
          {selected.map((el) => (
            <SelectionFrame
              key={`sel-${el.id}`}
              el={el}
              zoom={viewport.zoom}
              interactive={selected.length === 1 && !state.textEdit}
            />
          ))}
        </g>
      </svg>

      {state.textEdit && <TextOverlay state={state} dispatch={dispatch} />}
    </>
  );
}

