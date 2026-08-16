import type { ReactNode } from 'react';
import type { Note, Task, Routine, Folder } from 'kaori-core';
import { PreviewText } from '../PreviewText';
import { Underline } from '../Underline';
import { ChevronIcon } from '../../assets/icons';

type Props = {
  notes: Note[];
  tasks: Task[];
  routines: Routine[];
  folders: Folder[];
  onRestoreNote: (id: string) => void | Promise<void>;
  onRestoreTask: (id: string) => void | Promise<void>;
  onRestoreRoutine: (id: string) => void | Promise<void>;
  onRestoreFolder: (id: string) => void | Promise<void>;
  onBack: () => void;
};

// Ports kaori-app's app/archived.tsx: restore-only (no permanent delete, matches mobile
// exactly), grouped by entity type. Own lightweight row rendering rather than reusing
// NoteList/TaskList/RoutineList/FolderList — those are wired for edit/pin/reorder
// interactions this view has no use for, and forcing a "restore mode" flag through four
// unrelated list components for this one narrow view isn't worth it.
export function ArchivedView({
  notes,
  tasks,
  routines,
  folders,
  onRestoreNote,
  onRestoreTask,
  onRestoreRoutine,
  onRestoreFolder,
  onBack,
}: Props) {
  const archivedNotes = notes.filter((n) => n.archived);
  const archivedTasks = tasks.filter((t) => t.archived);
  const archivedRoutines = routines.filter((r) => r.archived);
  const archivedFolders = folders.filter((f) => f.archived);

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
          <p className="text-xs uppercase tracking-wide text-ink4">hidden items</p>
          <h1 className="text-lg font-kalam font-bold text-cream">archived</h1>
          <Underline width={48} className="mt-1 text-amber" />
        </div>
      </header>

      <div className="flex-1 overflow-y-auto px-6 py-6">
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

        <ArchivedGroup label="tasks" empty="no archived tasks">
          {archivedTasks.map((t) => (
            <ArchivedRow key={t.id} onRestore={() => onRestoreTask(t.id)}>
              <p className="text-sm text-ink">{t.title || 'untitled task'}</p>
            </ArchivedRow>
          ))}
        </ArchivedGroup>

        <ArchivedGroup label="routines" empty="no archived routines">
          {archivedRoutines.map((r) => (
            <ArchivedRow key={r.id} onRestore={() => onRestoreRoutine(r.id)}>
              <p className="text-sm text-ink">{r.title || 'untitled routine'}</p>
            </ArchivedRow>
          ))}
        </ArchivedGroup>

        <ArchivedGroup label="folders" empty="no archived folders">
          {archivedFolders.map((f) => (
            <ArchivedRow key={f.id} onRestore={() => onRestoreFolder(f.id)}>
              <p className="text-sm text-ink">{f.name}</p>
            </ArchivedRow>
          ))}
        </ArchivedGroup>
      </div>
    </div>
  );
}

function ArchivedGroup({ label, empty, children }: { label: string; empty: string; children: ReactNode[] }) {
  return (
    <section className="mb-8">
      <h2 className="mb-3 text-xs uppercase tracking-wide text-ink4">{label}</h2>
      {children.length === 0 ? (
        <p className="text-sm text-ink4">{empty}</p>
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
