// Layout pieces every page shares: the header with prev/next, section titles, the error line.

export function PageHeader({
  title,
  subtitle,
  onPrev,
  onNext,
  action,
}: {
  title: string;
  subtitle?: string | null;
  onPrev?: () => void;
  onNext?: () => void;
  /** A control in the right-hand slot when there is no "next". */
  action?: React.ReactNode;
}) {
  const nav = 'flex size-9 items-center justify-center rounded-full text-xl text-ink3 hover:bg-paper hover:text-ink';
  return (
    <header
      className="flex items-center gap-2 border-b border-line px-5 pb-3"
      style={{ paddingTop: 'max(env(safe-area-inset-top), 16px)' }}
    >
      {onPrev ? (
        <button type="button" aria-label="previous" onClick={onPrev} className={nav}>
          ‹
        </button>
      ) : (
        <span className="size-9" />
      )}
      <div className="min-w-0 flex-1 text-center">
        <h1 className="truncate font-kalam text-2xl font-bold text-cream">{title}</h1>
        <p className="h-4 text-xs text-ink4">{subtitle ?? ''}</p>
      </div>
      {onNext ? (
        <button type="button" aria-label="next" onClick={onNext} className={nav}>
          ›
        </button>
      ) : (
        (action ?? <span className="size-9" />)
      )}
    </header>
  );
}

export function SectionTitle({ children }: { children: React.ReactNode }) {
  return <h2 className="mb-1 mt-2 px-2 font-kalam text-lg font-bold text-ink2">{children}</h2>;
}

export function SmallTitle({ children }: { children: React.ReactNode }) {
  return <h3 className="mb-1 px-2 text-xs uppercase tracking-wider text-ink4">{children}</h3>;
}

export function Carried({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="mb-4">
      <SmallTitle>{title}</SmallTitle>
      <div className="rounded-xl border border-line bg-bg2/60 py-1">{children}</div>
    </section>
  );
}

export function Empty({ children }: { children: React.ReactNode }) {
  return <p className="mt-10 text-center font-kalam text-lg text-ink4">{children}</p>;
}

export function ErrorLine({ error, onClose }: { error: string | null; onClose: () => void }) {
  if (!error) return null;
  return (
    <div
      role="alert"
      onClick={onClose}
      className="mx-4 mb-2 rounded-lg border border-red-400/30 bg-red-400/10 px-3 py-2 text-sm text-red-200"
    >
      {error}
    </div>
  );
}

export function BackTo({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="mx-auto mt-2 block rounded-full border border-line2 px-3 py-1 text-xs text-ink3 hover:text-ink"
    >
      {label}
    </button>
  );
}
