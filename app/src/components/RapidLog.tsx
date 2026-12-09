import { useRef, useState } from 'react';
import type { Kind } from '../api';

const ORDER: Kind[] = ['task', 'event', 'note'];
const GLYPH: Record<Kind, string> = { task: '•', event: '○', note: '–' };
// The rapid-log key the core's parser reads (crates/core/src/parse.rs). A task has none.
const KEY: Record<Kind, string> = { task: '', event: 'o ', note: '- ' };

// The always-there input at the bottom of the day. Type and press Enter. The bullet button
// picks the kind for phones (tap to cycle); on a keyboard the same keys can be typed inline:
// `- ` note, `o ` event, `x ` done, `* ` priority, `! ` idea. Pasting several lines logs
// them all, indentation becoming nesting.
export function RapidLog({
  onLog,
  placeholder,
  extra,
}: {
  onLog: (text: string) => Promise<boolean>;
  /** Where the bullet will go, e.g. "december's tasks". */
  placeholder?: string;
  /** A control shown before the input (the future log's month picker). */
  extra?: React.ReactNode;
}) {
  const [kind, setKind] = useState<Kind>('task');
  const [text, setText] = useState('');
  const ref = useRef<HTMLTextAreaElement>(null);

  async function submit() {
    if (!text.trim()) return;
    // The chosen kind applies to lines that don't spell out their own key.
    const lines = text
      .split('\n')
      .map((line) => {
        const indent = line.match(/^\s*/)![0];
        const body = line.slice(indent.length);
        // Signifiers come first (`* - idea`), so look for a typed key after them.
        const signifiers = body.match(/^(?:[*!] )*/)![0];
        const rest = body.slice(signifiers.length);
        if (!rest || /^[-ox] /.test(rest)) return line;
        return indent + signifiers + KEY[kind] + rest;
      })
      .join('\n');
    if (await onLog(lines)) {
      setText('');
      ref.current?.focus();
    }
  }

  return (
    <div className="flex items-end gap-2 border-t border-line bg-bg px-4 py-3">
      {extra}
      <button
        type="button"
        onClick={() => setKind(ORDER[(ORDER.indexOf(kind) + 1) % ORDER.length])}
        aria-label={`bullet type: ${kind} (tap to change)`}
        title={`${kind} — tap to change`}
        className="flex size-10 shrink-0 items-center justify-center rounded-full border border-line2 bg-paper text-xl text-amber active:opacity-70"
      >
        {GLYPH[kind]}
      </button>
      <textarea
        ref={ref}
        rows={1}
        value={text}
        placeholder={placeholder ? `${kind} → ${placeholder}` : `log a ${kind}…`}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && !e.shiftKey) {
            e.preventDefault();
            void submit();
          }
        }}
        className="max-h-40 min-h-10 flex-1 resize-none rounded-2xl border border-line2 bg-paper px-4 py-2 text-[15px] text-ink outline-none placeholder:text-ink4 focus:border-amber/40"
        style={{ fieldSizing: 'content' } as React.CSSProperties}
      />
    </div>
  );
}
