import type { CanvasElement, SceneState } from 'kaori-core';
import {
  anchorOn,
  bindingDirFor,
  bindingGap,
  endpointPositions,
  isContainer,
  normalizeRect,
} from 'kaori-core';
import { SelectionFrame } from './SelectionFrame';

// Everything drawn *about* the drawing rather than part of it: the selection band, the
// snap highlight and its preview dot, and the selection chrome. All of it is transient —
// none of it exists in a saved scene.
export function OverlayLayer({ state }: { state: SceneState }) {
  const { viewport } = state;

  const marquee =
    state.drag?.kind === 'marquee' ? normalizeRect(state.drag.start, state.drag.current) : null;

  const bindingTarget = state.bindingHint
    ? (state.elements.find((el) => el.id === state.bindingHint) ?? null)
    : null;

  const editingId = state.textEdit?.id ?? null;
  // The element being text-edited is excluded: its <text> is replaced by the textarea
  // overlay and its w/h stay at the creation values until COMMIT_TEXT, so an outline drawn
  // now would be a caret-sized box stranded beside the text you're typing.
  const selected = state.elements.filter(
    (el) => state.selectedIds.includes(el.id) && el.id !== editingId,
  );

  return (
    <g transform={`scale(${viewport.zoom}) translate(${-viewport.x} ${-viewport.y})`}>
      {bindingTarget && <BindingHighlight el={bindingTarget} zoom={viewport.zoom} />}
      {bindingTarget && <BindingPreview state={state} target={bindingTarget} />}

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
          // Outlines only while a band is in flight or a text edit is open: the selection
          // is changing every frame, and handles you can't grab mid-drag are just noise.
          interactive={selected.length === 1 && !state.textEdit && !marquee}
        />
      ))}
    </g>
  );
}

// The shape an in-flight arrow end would attach to. Drawn under the selection chrome so it
// reads as a property of the target, not of the arrow.
function BindingHighlight({ el, zoom }: { el: CanvasElement; zoom: number }) {
  const pad = 4 / zoom;
  return (
    <rect
      x={el.x - pad}
      y={el.y - pad}
      width={el.w + pad * 2}
      height={el.h + pad * 2}
      transform={`rotate(${((el.angle ?? 0) * 180) / Math.PI} ${el.x + el.w / 2} ${el.y + el.h / 2})`}
      fill="none"
      stroke="var(--color-amber)"
      strokeWidth={2 / zoom}
      opacity={0.7}
      pointerEvents="none"
    />
  );
}

// Where the end will actually land if released now. Shown because the attachment point is
// chosen by *where* you drop — without a preview you'd only find out afterwards.
function BindingPreview({ state, target }: { state: SceneState; target: CanvasElement }) {
  const drag = state.drag;
  if (!isContainer(target)) return null;

  // Two ways an arrow end can be in flight: re-pointing an existing one, or drawing a new
  // one. The draft lives outside `elements` until release, hence the two lookups.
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
  const at = anchorOn(target, bindingDirFor(target, held), other, bindingGap(arrow));

  return (
    <circle
      cx={at.x}
      cy={at.y}
      r={5 / state.viewport.zoom}
      fill="var(--color-amber)"
      pointerEvents="none"
    />
  );
}
