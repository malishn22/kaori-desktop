import { useMemo, type MouseEvent, type ReactNode } from 'react';
import { openUrl } from '@tauri-apps/plugin-opener';
import { parseNoteText, getDomain, type FormattedLine, type FormattedSegment } from 'kaori-core';
import { CheckIcon } from '../assets/icons';

type Props = {
  text: string;
  links?: Record<string, string>;
  onCheckboxToggle?: (lineIndex: number) => void;
  /** A click on the text, but not on a link or a checkbox, and not to select text. */
  onEdit?: (lineIndex: number | null) => void;
};

// Ported from kaori-app's FormattedText.tsx "detail mode" (per-line row rendering,
// interactive checkboxes) — the numberOfLines preview-mode branch isn't ported, list
// previews stay raw text per the plan. Pixel spec (INDICATOR_SLOT=18,
// BULLET_INDENT_STEP=20, dot sizes, etc.) matches the source exactly.
const INDICATOR_SLOT = 18;
const BULLET_INDENT_STEP = 20;

export function FormattedView({ text, links = {}, onCheckboxToggle, onEdit }: Props) {
  const lines = useMemo(() => parseNoteText(text), [text]);
  let seq = 0;

  function handleClick(e: MouseEvent) {
    const target = e.target as HTMLElement;
    if (target.closest('button') || window.getSelection()?.toString()) return;
    const line = target.closest<HTMLElement>('[data-line]');
    onEdit?.(line ? Number(line.dataset.line) : null);
  }

  return (
    <div
      onClick={onEdit && handleClick}
      className={`break-words text-[20px] leading-[28px] tracking-[0.1px] text-ink ${
        onEdit ? 'cursor-text' : ''
      }`}
    >
      {lines.map((line, lineIdx) => {
        if (line.type === 'numbered') seq++;
        else seq = 0;
        return (
          <LineRow
            key={lineIdx}
            line={line}
            lineIdx={lineIdx}
            seq={seq}
            links={links}
            onCheckboxToggle={onCheckboxToggle}
          />
        );
      })}
    </div>
  );
}

function renderSegments(
  segments: FormattedSegment[],
  links: Record<string, string>,
  dim: boolean,
): ReactNode {
  return segments.map((seg, i) => {
    if (seg.type === 'strikethrough') {
      return (
        <span key={i} className="line-through">
          {seg.value}
        </span>
      );
    }
    if (seg.type === 'url') {
      const label = links[seg.value] || getDomain(seg.value);
      return (
        <button
          key={i}
          type="button"
          onClick={() => openUrl(seg.value)}
          className={`text-amber underline ${dim ? 'opacity-45' : ''}`}
        >
          {label}
        </button>
      );
    }
    return seg.value;
  });
}

function LineRow({
  line,
  lineIdx,
  seq,
  links,
  onCheckboxToggle,
}: {
  line: FormattedLine;
  lineIdx: number;
  seq: number;
  links: Record<string, string>;
  onCheckboxToggle?: (lineIndex: number) => void;
}) {
  if (line.type === 'checkbox') {
    return (
      <div data-line={lineIdx} className="mb-0.5 flex items-start">
        <button
          type="button"
          onClick={() => onCheckboxToggle?.(lineIdx)}
          className="mr-2 mt-[5px] flex shrink-0 items-center justify-center rounded-full border-[1.5px]"
          style={{
            width: INDICATOR_SLOT,
            height: INDICATOR_SLOT,
            borderColor: line.checked ? 'var(--color-amber)' : 'var(--color-line2)',
            backgroundColor: line.checked ? 'var(--color-amber)' : 'transparent',
          }}
        >
          {line.checked && <CheckIcon size={10} className="text-paper" />}
        </button>
        <span className={line.checked ? 'flex-1 opacity-45' : 'flex-1'}>
          {renderSegments(line.segments, links, line.checked)}
        </span>
      </div>
    );
  }

  if (line.type === 'dotted') {
    return (
      <div
        data-line={lineIdx}
        className="mb-0.5 flex items-start"
        style={{ marginLeft: (line.level - 1) * BULLET_INDENT_STEP }}
      >
        <div
          className="mr-2 mt-[5px] flex shrink-0 items-center justify-center"
          style={{ width: INDICATOR_SLOT, height: INDICATOR_SLOT }}
        >
          <DotGlyph level={line.level} />
        </div>
        <span className="flex-1">{renderSegments(line.segments, links, false)}</span>
      </div>
    );
  }

  if (line.type === 'numbered') {
    return (
      <div data-line={lineIdx} className="mb-0.5 flex items-start">
        <div
          className="mr-2 mt-[5px] flex shrink-0 items-center justify-center"
          style={{ width: INDICATOR_SLOT, height: INDICATOR_SLOT }}
        >
          <span className="text-[14.4px] leading-[18px] text-ink3">{seq}.</span>
        </div>
        <span className="flex-1">{renderSegments(line.segments, links, false)}</span>
      </div>
    );
  }

  // Plain line
  return <div data-line={lineIdx}>{renderSegments(line.segments, links, false)}</div>;
}

function DotGlyph({ level }: { level: number }) {
  if (level === 2) {
    return <div className="size-[6px] rounded-full border-[1.5px] border-ink3" />;
  }
  if (level >= 3) {
    return <div className="size-[4px] bg-ink3" />;
  }
  return <div className="size-[6px] rounded-full bg-ink3" />;
}
