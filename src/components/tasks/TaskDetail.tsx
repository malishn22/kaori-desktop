import { useState } from 'react';
import type { Folder, NoteKind, Task } from 'kaori-core';
import { toggleCheckboxLine } from 'kaori-core';
import { useDraft } from '../../hooks/useDraft';
import { DetailHeader } from '../DetailHeader';
import { EntryEditor, endOfLine } from '../EntryEditor';
import { FolderSelect } from '../FolderSelect';
import { FormattedView } from '../FormattedView';
import { KindSelector } from '../KindSelector';
import { ReminderTimePicker } from '../ReminderTimePicker';
import { taskMenu, type EntryActions } from '../entryMenus';
import { DueDatePicker } from './DueDatePicker';

type Draft = { title: string; folder: string | null; dueDate: string | null; reminderTime: string | null };
type NewTask = { title: string; folder: string | null; dueDate: string | null; reminderAt: string | null };

type Props = {
  task: Task | null; // null = a new action
  /** For a new action: the folder to start with, and text already typed. */
  start: { folder?: string | null; text?: string };
  folders: Folder[];
  actions: EntryActions;
  onClose: () => void;
  onCreate: (task: NewTask) => Promise<void>;
  /** Offered on a folder's page: make the new entry a note, experience or mood instead. */
  onSwitchToNote?: (kind: NoteKind, text: string, folder: string | null) => void;
};

// Task.title uses the same markup as Note.text, so it is shown and edited the same way.
export function TaskDetail({ task, start, folders, actions, onClose, onCreate, onSwitchToNote }: Props) {
  const [caret, setCaret] = useState<number>();
  const { draft, update, editing, valid, confirming, edit, save, cancel, discard } = useDraft<Draft>({
    isNew: task === null,
    stored: {
      title: task?.title ?? '',
      folder: task ? task.folder : (start.folder ?? null),
      dueDate: task?.dueDate ?? null,
      reminderTime: task?.reminderAt ? isoToHHMM(task.reminderAt) : null,
    },
    typed: start.text ? { title: start.text } : undefined,
    isValid: (d) => d.title.trim() !== '',
    onSave: async (d, { reminderTime, ...changes }) => {
      const reminderAt = combineReminderAt(d.dueDate, d.reminderTime);
      if (!task) {
        await onCreate({ title: d.title, folder: d.folder, dueDate: d.dueDate, reminderAt });
        return;
      }
      // The reminder is stored as a moment, so it moves along with the day.
      const moved = reminderTime !== undefined || changes.dueDate !== undefined;
      await actions.updateTask(task.id, { ...changes, ...(moved && { reminderAt }) });
    },
    onClose,
  });
  const folderId = editing ? draft.folder : task?.folder;

  function startEditing(line: number | null) {
    setCaret(endOfLine(task?.title ?? '', line));
    edit();
  }

  return (
    <div className="flex h-full flex-col bg-bg text-ink">
      <DetailHeader
        kind="action"
        label={task ? 'action' : 'new action'}
        folder={folders.find((f) => f.id === folderId)}
        editing={editing}
        confirming={confirming}
        onBack={onClose}
        onCancel={cancel}
        onEdit={() => startEditing(null)}
        menu={task ? taskMenu(task, folders, actions) : []}
      />
      {task && !editing ? (
        <div className="flex-1 overflow-y-auto">
          <div className="max-w-[768px] px-6 py-5">
            <button
              type="button"
              onClick={() => actions.toggleTask(task)}
              className="mb-4 flex items-center gap-2 text-sm text-ink3 hover:text-ink"
            >
              <span className="size-5 rounded-full border-[1.5px] border-line2" />
              mark done
            </button>
            <FormattedView
              text={task.title}
              links={task.links}
              onCheckboxToggle={(line) => actions.updateTask(task.id, { title: toggleCheckboxLine(task.title, line) })}
              onEdit={startEditing}
            />
            {(task.dueDate || task.reminderAt) && (
              <p className="mt-4 text-sm text-ink3">
                {task.dueDate &&
                  `due ${new Date(task.dueDate).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}`}
                {task.dueDate && task.reminderAt && <span className="mx-1.5 opacity-40">·</span>}
                {task.reminderAt && <span className="text-amber">{formatReminderTime(task.reminderAt)}</span>}
              </p>
            )}
          </div>
        </div>
      ) : (
        <EntryEditor
          text={draft.title}
          onTextChange={(title) => update({ title })}
          placeholder="what needs doing…"
          initialCaret={caret}
          valid={valid}
          onSave={save}
          top={
            !task &&
            onSwitchToNote && (
              <KindSelector
                selected="action"
                withAction
                onSelect={(kind) => {
                  if (kind === 'action') return;
                  discard();
                  onSwitchToNote(kind, draft.title, draft.folder);
                }}
              />
            )
          }
        >
          <DueDatePicker
            value={draft.dueDate ? new Date(draft.dueDate) : null}
            onChange={(date) => update({ dueDate: date?.toISOString() ?? null })}
          />
          {draft.dueDate && (
            <ReminderTimePicker value={draft.reminderTime} onChange={(reminderTime) => update({ reminderTime })} />
          )}
          <FolderSelect folders={folders} value={draft.folder} onChange={(folder) => update({ folder })} />
        </EntryEditor>
      )}
    </div>
  );
}

function combineReminderAt(dueDate: string | null, time: string | null): string | null {
  if (!dueDate || !time) return null;
  const [h, m] = time.split(':').map(Number);
  const d = new Date(dueDate);
  d.setHours(h, m, 0, 0);
  return d.toISOString();
}

function isoToHHMM(iso: string): string {
  const d = new Date(iso);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

function formatReminderTime(iso: string): string {
  const d = new Date(iso);
  const hours = d.getHours();
  const ampm = hours >= 12 ? 'PM' : 'AM';
  const displayHour = hours % 12 === 0 ? 12 : hours % 12;
  const displayMin = String(d.getMinutes()).padStart(2, '0');
  return `${displayHour}:${displayMin} ${ampm}`;
}
