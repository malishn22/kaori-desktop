import type { SceneState } from 'kaori-core';
import { isFrame, labelStrokeFor, rotationFrameOf, visibleElements } from 'kaori-core';
import { ElementView } from './ElementView';

// Everything that is part of the drawing: the dot grid, frames and their clip regions,
// and the elements themselves. Selection chrome and in-flight feedback live in
// OverlayLayer, so this layer renders only what a finished canvas contains.

// Dot-grid spacing in scene units, doubled/halved until a tile lands in a comfortable
// screen-pixel range — a fixed scene spacing turns into either a solid wash at low zoom
// or four visible dots at high zoom.
function gridStep(zoom: number): number {
  let step = 28;
  while (step * zoom < 18) step *= 2;
  while (step * zoom > 56) step /= 2;
  return step;
}

export function SceneLayer({
  state,
  erasing,
  imageUrls,
  onRenameFrame,
}: {
  state: SceneState;
  // Ids the in-flight eraser sweep has touched, faded as a preview.
  erasing: Set<string>;
  imageUrls: Map<string, string>;
  onRenameFrame: (id: string) => void;
}) {
  const { viewport } = state;
  const tile = gridStep(viewport.zoom) * viewport.zoom;

  const editingId = state.textEdit?.id ?? null;
  const visible = visibleElements(state).filter((el) => el.id !== editingId);
  const frames = visible.filter(isFrame);
  const elements = visible.filter((el) => !isFrame(el));

  return (
    <>
      <defs>
        {/* Drawn in screen space and offset by the viewport, so the grid slides under the
            content while panning instead of scaling into a moiré at low zoom. */}
        <pattern
          id="canvas-dots"
          width={tile}
          height={tile}
          patternUnits="userSpaceOnUse"
          patternTransform={`translate(${-viewport.x * viewport.zoom} ${-viewport.y * viewport.zoom})`}
        >
          <circle cx={1} cy={1} r={1} fill="var(--color-line2)" />
        </pattern>

        {/* One clip region per frame. Children reference it so content that overruns the
            frame is cut off at its edge rather than spilling across the canvas. */}
        {frames.map((f) => (
          <clipPath key={`clip-${f.id}`} id={`frame-clip-${f.id}`}>
            <rect x={f.x} y={f.y} width={f.w} height={f.h} />
          </clipPath>
        ))}
      </defs>

      {/* Explicit 100% attributes rather than a Tailwind size class — SVG geometry
          properties via CSS are patchier than the presentation attributes. */}
      <rect width="100%" height="100%" fill="url(#canvas-dots)" />

      <g transform={`scale(${viewport.zoom}) translate(${-viewport.x} ${-viewport.y})`}>
        {/* Frames are drawn before everything else so a region always sits behind the work
            it holds, whatever the array order says. */}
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
                onRenameFrame(f.id);
              }}
              className="cursor-text select-none"
            >
              {f.name}
            </text>
          </g>
        ))}

        {elements.map((el) => (
          <g
            key={el.id}
            // Faded rather than removed while the eraser is down: you can see what the
            // sweep has caught and back out, instead of discovering it after the fact.
            opacity={erasing.has(el.id) ? 0.25 : 1}
            clipPath={el.frameId ? `url(#frame-clip-${el.frameId})` : undefined}
          >
            <ElementView
              el={el}
              frame={rotationFrameOf(el, state.elements)}
              imageUrl={el.kind === 'image' ? imageUrls.get(el.fileId) : undefined}
              strokeOverride={labelStrokeFor(el, state.elements)}
            />
          </g>
        ))}
      </g>
    </>
  );
}
