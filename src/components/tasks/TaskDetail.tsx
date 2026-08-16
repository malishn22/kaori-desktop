import { useRef, useState } from 'react';
import type { Task, Folder } from 'kaori-core';
import { toggleCheckboxLine } from 'kaori-core';
import { NoteEditor, type NoteEditorHandle } from '../NoteEditor';
import { FormatToolbar } from '../FormatToolbar';
import { FormattedView } from '../FormattedView';
import { DueDatePicker } from './DueDatePicker';
import { ReminderTimePicker } from '../ReminderTimePicker';

type Props = {
  task: Task | null; // null = creating a new task
  folders: Folder[];
  onBack: () => void;
  onCreate: (
    title: string,
    dueDate: string | null,
    folderId: string | null,
    reminderAt: string | null,
  ) => void | Promise<void>;
  onSave: (
    id: string,
    patch: Partial<Pick<Task, 'title' | 'dueDate' | 'reminderAt' | 'folder'>>,
  ) => void | Promise<void>;
  onToggleDone: (id: string, currentlyDone: boolean) => void | Promise<void>;
  onDelete: (id: string) => void | Promise<void>;
};

// Same view/edit shell as NoteDetail; title editing reuses NoteEditor/FormatToolbar/
// FormattedView unchanged — Task.title uses the identical checkbox/bullet/numbered/
// strikethrough markup system as Note.text.
export function TaskDetail({ task, folders, onBack, onCreate, onSave, onToggleDone, onDelete }: Props) {
  const isNew = task === null;
  const [mode, setMode] = useState<'view' | 'edit'>(isNew ? 'edit' : 'view');
  const [draftTitle, setDraftTitle] = useState(task?.title ?? '');
  const [draftDueDate, setDraftDueDate] = useState<Date | null>(
    task?.dueDate ? new Date(task.dueDate) : null,
  );
  const [draftReminderTime, setDraftReminderTime] = useState<string | null>(
    task?.reminderAt ? isoToHHMM(task.reminderAt) : null,
  );
  const [draftFolderId, setDraftFolderId] = useState<string | null>(task?.folder ?? null);
  const editorRef = useRef<NoteEditorHandle>(null);

  function handleEditClick() {
    setDraftTitle(task!.title);
    setDraftDueDate(task!.dueDate ? new Date(task!.dueDate) : null);
    setDraftReminderTime(task!.reminderAt ? isoToHHMM(task!.reminderAt) : null);
    setDraftFolderId(task!.folder);
    setMode('edit');
  }

  function combineReminderAt(): string | null {
    if (!draftReminderTime || !draftDueDate) return null;
    const [h, m] = draftReminderTime.split(':').map(Number);
    const d = new Date(draftDueDate);
    d.setHours(h, m, 0, 0);
    return d.toISOString();
  }

  async function handleSave() {
    if (!draftTitle.trim()) return;
    const dueDate = draftDueDate ? draftDueDate.toISOString() : null;
    const reminderAt = combineReminderAt();
    if (isNew) {
      await onCreate(draftTitle, dueDate, draftFolderId, reminderAt);
    } else {
      await onSave(task.id, { title: draftTitle, dueDate, reminderAt, folder: draftFolderId });
      setMode('view');
    }
  }

  function handleBack() {
    if (isNew) onBack();
    else if (mode === 'edit') setMode('view'); // cancel edit, discard draft
    else onBack();
  }

  async function handleCheckboxToggle(lineIndex: number) {
    if (isNew) return;
    await onSave(task.id, { title: toggleCheckboxLine(task.title, lineIndex) });
  }

  return (
    <div className="flex h-full flex-col bg-bg text-ink">
      <header className="flex items-center justify-between border-b border-line px-6 py-4">
        <button onClick={handleBack} className="text-sm text-ink3 hover:text-ink">
          ‹ back
        </button>
        <div className="flex items-center gap-4">
          {!isNew && mode === 'view' && (
            <button onClick={() => onDelete(task.id)} className="text-sm text-ink3 hover:text-ink">
              delete
            </button>
          )}
          {mode === 'view' ? (
            <button
              onClick={handleEditClick}
              className="rounded-lg bg-amber px-3 py-1.5 text-sm font-medium text-bg hover:opacity-90"
            >
              edit
            </button>
          ) : (
            <button
              onClick={handleSave}
              disabled={!draftTitle.trim()}
              className="rounded-lg bg-amber px-3 py-1.5 text-sm font-medium text-bg hover:opacity-90 disabled:opacity-40"
            >
              save
            </button>
          )}
        </div>
      </header>

      {mode === 'view' && !isNew ? (
        <div className="flex-1 overflow-y-auto px-6 py-5">
          <button
            onClick={() => onToggleDone(task.id, task.done)}
            className="mb-4 flex items-center gap-2 text-sm text-ink3 hover:text-ink"
          >
            <span
              className={`flex size-5 items-center justify-center rounded-full border-[1.5px] ${
                task.done ? 'border-amber bg-amber' : 'border-line2'
              }`}
            />
            {task.done ? 'done' : 'mark done'}
          </button>
          <FormattedView text={task.title} links={task.links} onCheckboxToggle={handleCheckboxToggle} />
          {task.dueDate && (
            <p className="mt-4 text-sm text-ink3">
              due {new Date(task.dueDate).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}
            </p>
          )}
        </div>
      ) : (
        <>
          <NoteEditor
            ref={editorRef}
            draft={draftTitle}
            onDraftChange={setDraftTitle}
            placeholder="task title…"
            autoFocus
          />
          <div className="flex flex-wrap items-center gap-3 border-t border-line px-6 py-4">
            <DueDatePicker value={draftDueDate} onChange={setDraftDueDate} />
            {draftDueDate && <ReminderTimePicker value={draftReminderTime} onChange={setDraftReminderTime} />}
            {folders.length > 0 && (
              <select
                value={draftFolderId ?? ''}
                onChange={(e) => setDraftFolderId(e.target.value || null)}
                className="rounded-lg border border-line2 bg-transparent px-3 py-1.5 text-sm text-ink"
              >
                <option value="">no folder</option>
                {folders.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.name}
                  </option>
                ))}
              </select>
            )}
          </div>
        </>
      )}

      {mode === 'edit' && (
        <FormatToolbar
          onCheckbox={() => editorRef.current?.insertCheckbox()}
          onDotted={() => editorRef.current?.insertDotted()}
          onNumbered={() => editorRef.current?.insertNumbered()}
          onStrikethrough={() => editorRef.current?.wrapStrikethrough()}
        />
      )}
    </div>
  );
}

function isoToHHMM(iso: string): string {
  const d = new Date(iso);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}
