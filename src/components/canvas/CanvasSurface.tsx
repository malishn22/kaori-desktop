import { useCallback, useEffect, useRef, useState } from 'react';
import type { Dispatch } from 'react';
import type { CanvasElement, CanvasTool, SceneAction, SceneState } from 'kaori-core';
import {
  anchorOn,
  bindingDirFor,
  bindingGap,
  endpointPositions,
  hitTestTopmost,
  isContainer,
  isFrame,
  normalizeRect,
  rotationFrameOf,
  sceneToScreen,
  screenToScene,
  visibleElements,
} from 'kaori-core';
import { ElementView } from './ElementView';
import { SelectionFrame } from './SelectionFrame';
import { TextOverlay } from './TextOverlay';
import { useBoundTextReflow } from './useBoundTextReflow';
import { insertImage, isImageFile, useImageUrls } from './images';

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

// Dot-grid spacing in scene units, doubled/halved until a tile lands in a comfortable
// screen-pixel range — a fixed scene spacing turns into either a solid wash at low zoom
// or four visible dots at high zoom.
function gridStep(zoom: number): number {
  let step = 28;
  while (step * zoom < 18) step *= 2;
  while (step * zoom > 56) step /= 2;
  return step;
}

export function CanvasSurface({ state, dispatch, handleRef }: Props) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const panRef = useRef<{ x: number; y: number } | null>(null);
  const [spaceHeld, setSpaceHeld] = useState(false);
  const [dropActive, setDropActive] = useState(false);
  const [imageError, setImageError] = useState<string | null>(null);
  const [renamingFrame, setRenamingFrame] = useState<string | null>(null);

  const { viewport, tool } = state;
  // Grab radius in scene units — a fixed screen-pixel radius divided by zoom, so a
  // hairline stays clickable when zoomed out. Mirrors the reducer's own tolerance.
  const tolerance = 6 / viewport.zoom;

  useBoundTextReflow(state, dispatch);
  const imageUrls = useImageUrls(state.elements);

  // Shared by all three ways an image arrives — the toolbar picker, a file dropped from
  // Finder, and a paste. Each supplies a drop point; the rest is identical.
  const addImage = useCallback(
    async (file: File, at: { x: number; y: number }) => {
      try {
        const element = await insertImage(file, at, state.style);
        dispatch({ type: 'ADD_ELEMENT', element });
      } catch (err) {
        // Surfaced rather than swallowed: a dropped file that silently does nothing is
        // indistinguishable from a broken drop target.
        setImageError(err instanceof Error ? err.message : 'could not read that image');
      }
    },
    [dispatch, state.style],
  );

  // Tauri's own drag-drop handling is disabled in tauri.conf.json, which is what lets the
  // webview receive these HTML events at all.
  function handleDrop(e: React.DragEvent) {
    e.preventDefault();
    setDropActive(false);
    const file = Array.from(e.dataTransfer.files).find(isImageFile);
    if (file) void addImage(file, toScene(e.clientX, e.clientY));
  }

  useEffect(() => {
    function onPaste(e: ClipboardEvent) {
      // Not while typing — the textarea overlay owns paste when it has focus.
      if (document.activeElement instanceof HTMLTextAreaElement) return;
      if (document.activeElement instanceof HTMLInputElement) return;
      const file = Array.from(e.clipboardData?.files ?? []).find(isImageFile);
      if (!file) return;
      e.preventDefault();
      // Pasted images land in the middle of what you're looking at — there's no pointer
      // position associated with a keyboard paste.
      const rect = svgRef.current?.getBoundingClientRect();
      const center = rect
        ? screenToScene(viewport, rect.width / 2, rect.height / 2)
        : { x: viewport.x, y: viewport.y };
      void addImage(file, center);
    }
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, [addImage, viewport]);

  // A plain <input type=file> rather than Tauri's dialog plugin: the webview's own picker
  // hands back a File with the bytes already readable, where the native dialog returns a
  // path that would then need the fs plugin to read.
  const pickImage = useCallback(() => fileInputRef.current?.click(), []);
  if (handleRef) handleRef.current = { pickImage };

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
      if (e.key.toLowerCase() === 'i') {
        e.preventDefault();
        fileInputRef.current?.click();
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
  const visible = visibleElements(state).filter((el) => el.id !== editingId);
  const frames = visible.filter(isFrame);
  const rendered = visible.filter((el) => !isFrame(el));
  // The element being text-edited is excluded from both: its <text> is replaced by the
  // textarea overlay, and its w/h stay at the creation values until COMMIT_TEXT — so an
  // outline drawn now would be a caret-sized box stranded beside the text you're typing.
  const selected = state.elements.filter(
    (el) => state.selectedIds.includes(el.id) && el.id !== editingId,
  );
  const cursor = panRef.current || spaceHeld ? 'grabbing' : (CURSOR[tool] ?? 'crosshair');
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

  // Narrowed via find-then-guard rather than inside the predicate: a type guard in a
  // find() callback doesn't narrow the result.
  const renamingCandidate = renamingFrame
    ? state.elements.find((el) => el.id === renamingFrame)
    : undefined;
  const renamingFrameEl =
    renamingCandidate && isFrame(renamingCandidate) ? renamingCandidate : null;

  const marquee =
    state.drag?.kind === 'marquee'
      ? normalizeRect(state.drag.start, state.drag.current)
      : null;
  const bindingTarget = state.bindingHint
    ? (state.elements.find((el) => el.id === state.bindingHint) ?? null)
    : null;

  // Where the end will actually land if released now. Shown because the attachment point
  // is chosen by *where* you drop — without a preview you'd only find out afterwards.
  const bindingPreview = (() => {
    const drag = state.drag;
    if (!bindingTarget || !isContainer(bindingTarget)) return null;

    // Two ways an arrow end can be in flight: re-pointing an existing one, or drawing a
    // new one. The draft lives outside `elements` until release, hence the two lookups.
    let arrow: CanvasElement | null = null;
    let heldIndex = 1;
    if (drag?.kind === 'endpoint') {
      arrow = state.elements.find((el) => el.id === drag.id) ?? null;
      heldIndex = drag.index;
    } else if (drag?.kind === 'create') {
      arrow = state.draft;
      heldIndex = 1; // a freshly drawn arrow is always held by its far end
    }
    if (!arrow || arrow.kind !== 'arrow') return null;

    const ends = endpointPositions(arrow);
    const held = ends[heldIndex].point;
    const other = ends[heldIndex === 0 ? 1 : 0].point;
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
        onDragOver={(e) => {
          // Both the preventDefault and the dropEffect are required for the browser to
          // treat this as a valid drop target at all.
          e.preventDefault();
          e.dataTransfer.dropEffect = 'copy';
          if (!dropActive) setDropActive(true);
        }}
        onDragLeave={() => setDropActive(false)}
        onDrop={handleDrop}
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
          {/* One clip region per frame. Children reference it so content that overruns
              the frame is cut off at its edge rather than spilling across the canvas. */}
          <defs>
            {frames.map((f) => (
              <clipPath key={`clip-${f.id}`} id={`frame-clip-${f.id}`}>
                <rect x={f.x} y={f.y} width={f.w} height={f.h} />
              </clipPath>
            ))}
          </defs>

          {/* Frames are drawn before everything else so a region always sits behind the
              work it holds, whatever the array order says. */}
          {frames.map((f) => (
            <g key={f.id} opacity={erasing.has(f.id) ? 0.25 : 1}>
              <ElementView el={f} frame={rotationFrameOf(f, state.elements)} />
              <text
                x={f.x}
                y={f.y - 6 / viewport.zoom}
                fill="var(--color-ink3)"
                style={{ font: `${12 / viewport.zoom}px Geist, sans-serif` }}
                onDoubleClick={(e) => {
                  e.stopPropagation();
                  setRenamingFrame(f.id);
                }}
                className="cursor-text select-none"
              >
                {f.name}
              </text>
            </g>
          ))}

          {rendered.map((el) => (
            <g
              key={el.id}
              opacity={erasing.has(el.id) ? 0.25 : 1}
              clipPath={el.frameId ? `url(#frame-clip-${el.frameId})` : undefined}
            >
              {/* Faded rather than removed while the eraser is down: you can see what
                  the sweep has caught and back out by undoing one step, instead of
                  discovering it after the fact. */}
              <ElementView
                el={el}
                frame={rotationFrameOf(el, state.elements)}
                imageUrl={el.kind === 'image' ? imageUrls.get(el.fileId) : undefined}
              />
            </g>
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
          {marquee && (
            <rect
              x={marquee.x}
              y={marquee.y}
              width={marquee.w}
              height={marquee.h}
              fill="var(--color-amber)"
              fillOpacity={0.08}
              stroke="var(--color-amber)"
              strokeWidth={1 / viewport.zoom}
              strokeDasharray={`${4 / viewport.zoom} ${3 / viewport.zoom}`}
              pointerEvents="none"
            />
          )}
          {selected.map((el) => (
            <SelectionFrame
              key={`sel-${el.id}`}
              el={el}
              zoom={viewport.zoom}
              // Outlines only while a band is in flight: the selection is changing every
              // frame, and handles you can't grab mid-drag would just be noise.
              interactive={selected.length === 1 && !state.textEdit && !marquee}
            />
          ))}
        </g>
      </svg>

      {dropActive && (
        <div className="pointer-events-none absolute inset-2 rounded-button border-2 border-dashed border-amber" />
      )}
      {imageError && (
        <button
          onClick={() => setImageError(null)}
          className="absolute bottom-3 right-3 rounded-button border border-line bg-paper px-3 py-2 text-xs text-ink3"
          style={{ boxShadow: 'var(--shadow-popup)' }}
        >
          {imageError} — dismiss
        </button>
      )}

      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          const rect = svgRef.current?.getBoundingClientRect();
          if (file && rect) {
            void addImage(file, screenToScene(viewport, rect.width / 2, rect.height / 2));
          }
          // Reset, or picking the same file twice in a row fires no change event.
          e.target.value = '';
        }}
      />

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

      {state.textEdit && <TextOverlay state={state} dispatch={dispatch} />}
    </>
  );
}

