import { useRef, useState, type ReactNode } from 'react';
import type { Canvas, Note, Task, Routine, Folder } from 'kaori-core';
import { PreviewText } from '../PreviewText';
import { Underline } from '../Underline';
import { ChevronIcon } from '../../assets/icons';

type Props = {
  notes: Note[];
  tasks: Task[];
  routines: Routine[];
  folders: Folder[];
  canvases: Canvas[];
  onRestoreNote: (id: string) => void | Promise<void>;
  onRestoreTask: (id: string) => void | Promise<void>;
  onRestoreRoutine: (id: string) => void | Promise<void>;
  onRestoreFolder: (id: string) => void | Promise<void>;
  onRestoreCanvas: (id: string) => void | Promise<void>;
  onBack: () => void;
};

// Desktop has a fifth category mobile doesn't: canvases are desktop-only for now.
const PAGES = ['notes', 'tasks', 'routines', 'folders', 'canvas'] as const;

// Ports kaori-app's app/archived.tsx: restore-only (no permanent delete, matches mobile
// exactly), one category per page via a real horizontally-swiped/scrolled carousel (CSS
// scroll-snap — trackpad swipe and two-finger scroll both work natively) with a row of
// dots above it that double as click targets, mirroring mobile's PagedSections exactly
// rather than the click-only page switcher this had before. Own lightweight row
// rendering rather than reusing NoteList/TaskList/RoutineList/FolderList — those are
// wired for edit/pin/reorder interactions this view has no use for, and forcing a
// "restore mode" flag through four unrelated list components for this one narrow view
// isn't worth it.
export function ArchivedView({
  notes,
  tasks,
  routines,
  folders,
  canvases,
  onRestoreNote,
  onRestoreTask,
  onRestoreRoutine,
  onRestoreFolder,
  onRestoreCanvas,
  onBack,
}: Props) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const [activeIndex, setActiveIndex] = useState(0);

  function handleScroll() {
    const el = scrollRef.current;
    if (!el) return;
    setActiveIndex(Math.round(el.scrollLeft / el.clientWidth));
  }

  function goToPage(index: number) {
    const el = scrollRef.current;
    if (!el) return;
    el.scrollTo({ left: index * el.clientWidth, behavior: 'smooth' });
  }

  const archivedNotes = notes.filter((n) => n.archived);
  const archivedTasks = tasks.filter((t) => t.archived);
  const archivedRoutines = routines.filter((r) => r.archived);
  const archivedFolders = folders.filter((f) => f.archived);
  const archivedCanvases = canvases.filter((c) => c.archived);

  return (
    <div className="flex h-full flex-col bg-bg text-ink">
      <header className="flex items-center border-b border-line px-6 py-4">
        <button
          onClick={onBack}
          aria-label="back"
          className="flex size-8 items-center justify-center rounded-lg text-ink3 transition-colors hover:bg-paper hover:text-ink active:opacity-70"
        >
          <ChevronIcon size={18} className="rotate-180" />
        </button>
        <div className="ml-4">
          <h1 className="text-lg font-kalam font-bold text-cream">archived</h1>
          <Underline width={48} className="mt-1 text-amber" />
        </div>
      </header>

      <div className="flex items-center justify-center gap-1.5 py-3">
        {PAGES.map((p, i) => (
          <button
            key={p}
            type="button"
            onClick={() => goToPage(i)}
            aria-label={`${p} page`}
            className="size-1.5 rounded-full transition-opacity hover:opacity-70"
            style={{
              backgroundColor: activeIndex === i ? 'var(--color-cream)' : 'var(--color-ink4)',
              opacity: activeIndex === i ? 1 : 0.35,
            }}
          />
        ))}
      </div>

      <div
        ref={scrollRef}
        onScroll={handleScroll}
        className="flex flex-1 overflow-x-auto overflow-y-hidden"
        style={{ scrollSnapType: 'x mandatory' }}
      >
        <ArchivedPage>
          <ArchivedGroup label="notes" empty="no archived notes">
            {archivedNotes.map((n) => (
              <ArchivedRow key={n.id} onRestore={() => onRestoreNote(n.id)}>
                {n.text.trim() ? (
                  <PreviewText text={n.text} links={n.links} maxLines={1} className="text-sm text-ink" />
                ) : (
                  <p className="text-sm text-ink4">empty note</p>
                )}
              </ArchivedRow>
            ))}
          </ArchivedGroup>
        </ArchivedPage>

        <ArchivedPage>
          <ArchivedGroup label="tasks" empty="no archived tasks">
            {archivedTasks.map((t) => (
              <ArchivedRow key={t.id} onRestore={() => onRestoreTask(t.id)}>
                <p className="text-sm text-ink">{t.title || 'untitled task'}</p>
              </ArchivedRow>
            ))}
          </ArchivedGroup>
        </ArchivedPage>

        <ArchivedPage>
          <ArchivedGroup label="routines" empty="no archived routines">
            {archivedRoutines.map((r) => (
              <ArchivedRow key={r.id} onRestore={() => onRestoreRoutine(r.id)}>
                <p className="text-sm text-ink">{r.title || 'untitled routine'}</p>
              </ArchivedRow>
            ))}
          </ArchivedGroup>
        </ArchivedPage>

        <ArchivedPage>
          <ArchivedGroup label="folders" empty="no archived folders">
            {archivedFolders.map((f) => (
              <ArchivedRow key={f.id} onRestore={() => onRestoreFolder(f.id)}>
                <p className="text-sm text-ink">{f.name}</p>
              </ArchivedRow>
            ))}
          </ArchivedGroup>
        </ArchivedPage>

        <ArchivedPage>
          <ArchivedGroup label="canvas" empty="no archived canvases">
            {archivedCanvases.map((c) => (
              <ArchivedRow key={c.id} onRestore={() => onRestoreCanvas(c.id)}>
                <p className="text-sm text-ink">{c.title || 'untitled'}</p>
              </ArchivedRow>
            ))}
          </ArchivedGroup>
        </ArchivedPage>
      </div>
    </div>
  );
}

function ArchivedPage({ children }: { children: ReactNode }) {
  return (
    <div className="w-full shrink-0 overflow-y-auto px-6 pb-6" style={{ scrollSnapAlign: 'start' }}>
      {children}
    </div>
  );
}

function ArchivedGroup({ label, empty, children }: { label: string; empty: string; children: ReactNode[] }) {
  return (
    <section>
      {/* kaori-app's SectionTitle (used for these same "notes"/"tasks"/... labels inside
          each archived page) is set in the Kalam display font, not a small uppercase
          sans label — matches the page's own "archived" title treatment. */}
      <h2 className="text-lg font-kalam font-bold text-ink">{label}</h2>
      <Underline width={38} className="mb-3 mt-1 text-amber" />
      {children.length === 0 ? (
        <p className="pt-4 text-center text-sm text-ink4">{empty}</p>
      ) : (
        <div className="divide-y divide-line rounded-2xl border border-line">{children}</div>
      )}
    </section>
  );
}

function ArchivedRow({ children, onRestore }: { children: ReactNode; onRestore: () => void }) {
  return (
    <div className="flex items-center justify-between gap-3 px-4 py-3.5">
      <div className="min-w-0 flex-1">{children}</div>
      <button type="button" onClick={onRestore} className="shrink-0 text-xs text-ink3 hover:text-ink">
        restore
      </button>
    </div>
  );
}
