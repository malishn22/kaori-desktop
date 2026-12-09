export type Page = 'daily' | 'monthly' | 'future' | 'index';

const TABS: { page: Page; label: string; glyph: string }[] = [
  { page: 'daily', label: 'daily', glyph: '•' },
  { page: 'monthly', label: 'monthly', glyph: '▦' },
  { page: 'future', label: 'future', glyph: '›' },
  { page: 'index', label: 'index', glyph: '¶' },
];

// Bottom navigation between the journal's logs and the index. Bottom rather than a sidebar
// so the same layout works one-handed on the phone and on desktop.
export function TabBar({ page, onChange }: { page: Page; onChange: (p: Page) => void }) {
  return (
    <nav
      className="flex border-t border-line bg-bg2"
      style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}
    >
      {TABS.map((t) => {
        const active = t.page === page;
        return (
          <button
            key={t.page}
            type="button"
            onClick={() => onChange(t.page)}
            aria-current={active ? 'page' : undefined}
            className={`flex flex-1 flex-col items-center gap-0.5 py-2 text-xs transition-colors ${
              active ? 'text-amber' : 'text-ink4 hover:text-ink2'
            }`}
          >
            <span className="text-base leading-none">{t.glyph}</span>
            {t.label}
          </button>
        );
      })}
    </nav>
  );
}
