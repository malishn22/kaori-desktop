import { Fragment, useMemo, type ReactNode } from 'react';
import { flattenPreviewLines, getDomain, type FormattedSegment } from 'kaori-core';

type Props = {
  text: string;
  links?: Record<string, string>;
  maxLines?: number;
  className?: string;
};

// List-row preview: renders checkbox/bullet/numbered glyph prefixes (not raw markup)
// clamped to a fixed number of lines via CSS, mirroring kaori-app's FormattedText
// numberOfLines preview mode. Always used inside a clickable list-row <button> (see
// NoteList.tsx etc.), so — unlike FormattedView.tsx's renderSegments — url/strikethrough
// segments render styled but NON-interactive here: nesting a clickable link inside
// another button breaks click semantics / isn't valid HTML.
export function PreviewText({ text, links = {}, maxLines = 2, className }: Props) {
  const lines = useMemo(() => flattenPreviewLines(text), [text]);

  return (
    <p
      className={`overflow-hidden ${className ?? ''}`}
      style={{ display: '-webkit-box', WebkitLineClamp: maxLines, WebkitBoxOrient: 'vertical' }}
    >
      {lines.map((line, i) => (
        <Fragment key={i}>
          {i > 0 && <br />}
          {line.prefix}
          {renderPreviewSegments(line.segments, links)}
        </Fragment>
      ))}
    </p>
  );
}

function renderPreviewSegments(segments: FormattedSegment[], links: Record<string, string>): ReactNode {
  return segments.map((seg, i) => {
    if (seg.type === 'strikethrough') {
      return (
        <span key={i} className="line-through">
          {seg.value}
        </span>
      );
    }
    if (seg.type === 'url') {
      return (
        <span key={i} className="text-amber underline">
          {links[seg.value] || getDomain(seg.value)}
        </span>
      );
    }
    return seg.value;
  });
}
