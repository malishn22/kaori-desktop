import { useEffect, useRef, useState } from 'react';
import { BULLET_CHIPS, keyLines, useComposerState, type ComposerConfig } from '../composer';
import { useSignifiers } from '../signifiers';

export type Page = 'daily' | 'monthly' | 'future' | 'index';

const TABS: { page: Page; label: string }[] = [
  { page: 'daily', label: 'Daily' },
  { page: 'monthly', label: 'Monthly' },
  { page: 'future', label: 'Future' },
  { page: 'index', label: 'Index' },
];

// One bar at the bottom: the tabs, and a + that swaps them for the composer of the page on
// screen. Sending keeps the composer open for the next bullet; Esc or touching the page closes
// it.
export function BottomBar({ page, onChange }: { page: Page; onChange: (p: Page) => void }) {
  const { config, open, setOpen } = useComposerState();

  return (
    <div
      className="border-t border-line bg-bar"
      style={{ paddingBottom: 'var(--safe-bottom)' }}
    >
      {open && config ? (
        <Composer config={config} close={() => setOpen(false)} />
      ) : (
        <nav className="column flex items-center gap-1 px-3 py-2">
          {TABS.map((t) => (
            <button
              key={t.page}
              type="button"
              onClick={() => onChange(t.page)}
              aria-current={t.page === page ? 'page' : undefined}
              className={`flex-1 rounded-md py-1.5 text-center text-[13px] xl:text-[14px] ${
                t.page === page ? 'text-ink' : 'text-ink4 hover:text-ink3'
              }`}
            >
              {t.label}
            </button>
          ))}
          {config && (
            <button
              type="button"
              aria-label="add"
              onClick={() => setOpen(true)}
              className="ml-2 flex size-9 shrink-0 items-center justify-center rounded-full bg-accent text-xl leading-none text-on-accent active:opacity-80"
            >
              +
            </button>
          )}
        </nav>
      )}
    </div>
  );
}

function Composer({ config, close }: { config: ComposerConfig; close: () => void }) {
  const chips = config.chips ?? BULLET_CHIPS;
  const bullets = !config.chips;
  const [chip, setChip] = useState(chips[0].id);
  const [text, setText] = useState('');
  const ref = useRef<HTMLTextAreaElement>(null);
  const { signifiers } = useSignifiers();

  useEffect(() => {
    ref.current?.focus();
  }, []);
  // A page with different chips (e.g. the index) starts from its own first chip.
  useEffect(() => {
    setChip(chips[0].id);
  }, [chips]);

  async function send() {
    if (!text.trim()) return;
    const body = bullets ? keyLines(text, chip, signifiers.map((s) => s.symbol)) : text.trim();
    if (await config.submit(body, chip)) {
      setText('');
      ref.current?.focus();
    }
  }

  return (
    <div className="column px-3 pb-3 pt-2.5">
      <div className="mb-2 flex items-center gap-1">
        {chips.map((c) => (
          <button
            key={c.id}
            type="button"
            onClick={() => {
              setChip(c.id);
              ref.current?.focus();
            }}
            className={`rounded-full px-2.5 py-1 text-[12px] ${
              chip === c.id ? 'bg-field text-ink' : 'text-ink4 hover:text-ink3'
            }`}
          >
            {c.label}
          </button>
        ))}
        <button
          type="button"
          aria-label="close"
          onClick={close}
          className="ml-auto rounded-full px-2 py-1 text-[13px] text-ink4 hover:text-ink3"
        >
          ✕
        </button>
      </div>
      <div className="flex items-end gap-2">
        {config.extra}
        <textarea
          ref={ref}
          rows={1}
          value={text}
          placeholder={config.placeholder}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault();
              void send();
            }
            if (e.key === 'Escape') close();
          }}
          className="max-h-40 min-h-9 flex-1 resize-none rounded-2xl bg-field px-3.5 py-2 text-[14px] text-ink outline-none placeholder:text-ink4"
          style={{ fieldSizing: 'content' } as React.CSSProperties}
        />
        <button
          type="button"
          aria-label="send"
          onClick={() => void send()}
          className="flex size-9 shrink-0 items-center justify-center rounded-full bg-accent text-[15px] text-on-accent active:opacity-80"
        >
          ↑
        </button>
      </div>
    </div>
  );
}
