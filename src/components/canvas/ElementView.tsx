import { memo } from 'react';
import type {
  CanvasElement,
  ColorToken,
  FrameElement,
  ImageElement,
  RotationFrame,
} from 'kaori-core';
import { TEXT_LINE_HEIGHT, arrowHeadFor, dashArrayFor, isStrokeElement, pathDFor } from 'kaori-core';
import { cssColor } from './colors';
import { fontString } from './measureText';

// One committed element. Memoized on the element object itself — the reducer never
// mutates, so reference equality is enough to skip every untouched element when a single
// shape moves.
export const ElementView = memo(function ElementView({
  el,
  frame,
  imageUrl,
  strokeOverride,
}: {
  el: CanvasElement;
  frame?: RotationFrame | null;
  imageUrl?: string;
  // Set for a label sitting on a light fill, where its own near-white stroke would be
  // unreadable. Decided by core from the container's fill *token*, so this stays a token and
  // still resolves through the CSS variables — no concrete palette needed here.
  strokeOverride?: ColorToken | null;
}) {
  // Rotation is applied as one wrapping transform rather than baked into each shape's
  // coordinates, so every geometry calculation underneath stays axis-aligned. A bound
  // label gets its container's frame, which is what makes the pair spin as one object.
  if (frame) {
    return (
      <g transform={`rotate(${(frame.angle * 180) / Math.PI} ${frame.cx} ${frame.cy})`}>
        <ElementView el={el} imageUrl={imageUrl} strokeOverride={strokeOverride} />
      </g>
    );
  }
  return <UnrotatedElement el={el} imageUrl={imageUrl} strokeOverride={strokeOverride} />;
});

const UnrotatedElement = function UnrotatedElement({
  el,
  imageUrl,
  strokeOverride,
}: {
  el: CanvasElement;
  imageUrl?: string;
  strokeOverride?: ColorToken | null;
}) {
  if (el.kind === 'image') {
    // No url yet means the bytes are still coming back from SQLite. A faint placeholder
    // holds the space rather than the element popping in — and it's also what a genuinely
    // missing file looks like, which beats an invisible hole you can still select.
    if (!imageUrl) {
      return (
        <rect
          x={el.x}
          y={el.y}
          width={el.w}
          height={el.h}
          fill="var(--color-paper2)"
          stroke="var(--color-line2)"
          strokeWidth={1}
          opacity={el.opacity}
        />
      );
    }
    return (
      <image
        href={imageUrl}
        x={el.x}
        y={el.y}
        width={el.w}
        height={el.h}
        opacity={el.opacity}
        // The element's own box is authoritative — it was created from the natural aspect
        // ratio and resizes aspect-locked, so letting SVG re-fit would fight that.
        preserveAspectRatio="none"
      />
    );
  }
  if (el.kind === 'frame') {
    // Chrome, not artwork: a fixed muted border and a name above the top-left corner, so
    // the region reads as a boundary rather than competing with the work inside it.
    return (
      <g opacity={el.opacity}>
        <rect
          x={el.x}
          y={el.y}
          width={el.w}
          height={el.h}
          rx={2}
          fill="none"
          stroke="var(--color-line2)"
          strokeWidth={1.5}
        />
      </g>
    );
  }
  return <ShapeElement el={el} strokeOverride={strokeOverride} />;
};

// Images are handled above and excluded here, which is what lets the text branch at the
// bottom narrow cleanly to TextElement.
const ShapeElement = function ShapeElement({
  el,
  strokeOverride,
}: {
  el: Exclude<CanvasElement, ImageElement | FrameElement>;
  strokeOverride?: ColorToken | null;
}) {
  const stroke = cssColor(strokeOverride ?? el.stroke);
  const fill = el.fill === null ? 'none' : cssColor(el.fill);
  // undefined for solid, so the attribute is omitted entirely rather than set to "none".
  const dashArray = dashArrayFor(el.dash, el.strokeWidth);

  if (isStrokeElement(el)) {
    // arrowHeadFor aims along the *routed* last segment, so an elbow's head points down
    // its final axis-aligned run rather than back at where the arrow started.
    const head = arrowHeadFor(el);
    return (
      // Points are stored local to the element's origin, so one translate places both
      // the shaft and its head — no per-point arithmetic at render time.
      <g transform={`translate(${el.x} ${el.y})`} opacity={el.opacity}>
        <path
          d={pathDFor(el)}
          fill="none"
          stroke={stroke}
          strokeWidth={el.strokeWidth}
          strokeDasharray={dashArray}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        {head && (
          // The head is never dashed even when the shaft is — a broken-up arrowhead
          // stops reading as an arrowhead.
          <path
            d={head}
            fill="none"
            stroke={stroke}
            strokeWidth={el.strokeWidth}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        )}
      </g>
    );
  }

  if (el.kind === 'rect') {
    return (
      <rect
        x={el.x}
        y={el.y}
        width={el.w}
        height={el.h}
        rx={el.radius}
        fill={fill}
        stroke={stroke}
        strokeWidth={el.strokeWidth}
        strokeDasharray={dashArray}
        // Required for the dotted style: its dasharray uses zero-length segments, which
        // paint as round dots under a round cap and as literally nothing under the
        // default butt cap — the border would vanish outright.
        strokeLinecap="round"
        opacity={el.opacity}
      />
    );
  }

  if (el.kind === 'ellipse') {
    return (
      <ellipse
        cx={el.x + el.w / 2}
        cy={el.y + el.h / 2}
        rx={el.w / 2}
        ry={el.h / 2}
        fill={fill}
        stroke={stroke}
        strokeWidth={el.strokeWidth}
        strokeDasharray={dashArray}
        strokeLinecap="round"
        opacity={el.opacity}
      />
    );
  }

  // Text. `lines` is the cached wrap result from kaori-core's layoutText — SVG <text>
  // does no wrapping of its own, so each line is an explicitly positioned tspan.
  const lineHeight = el.fontSize * TEXT_LINE_HEIGHT;
  // Centered text anchors on the box's midline; left-aligned anchors on its left edge.
  // Both use the element's own bounds, so alignment shifts the glyphs within the box
  // rather than moving the box.
  const centered = el.align === 'center';
  const anchorX = centered ? el.x + el.w / 2 : el.x;
  return (
    <text
      x={anchorX}
      y={el.y}
      fill={stroke}
      opacity={el.opacity}
      style={{ font: fontString(el), whiteSpace: 'pre' }}
      textAnchor={centered ? 'middle' : 'start'}
      // Baseline sits ~0.8 of a line below the box top, which lines the rendered glyphs
      // up with the textarea overlay that replaces them during editing.
      dominantBaseline="auto"
    >
      {el.lines.map((line, i) => (
        <tspan key={i} x={anchorX} y={el.y + lineHeight * (i + 0.8)}>
          {line === '' ? ' ' : line}
        </tspan>
      ))}
    </text>
  );
};
