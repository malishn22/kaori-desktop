import type { Folder, Note, Routine, Task } from 'kaori-core';
import { useDraft } from '../hooks/useDraft';
import { useEntryState } from '../hooks/useEntryState';
import { EntryEditor } from './EntryEditor';
import { FolderSelect } from './FolderSelect';
import { KindSymbol } from './KindSymbol';
import { ReminderTimePicker } from './ReminderTimePicker';
import type { EntryActions } from './entryMenus';
import { WeekdaySelector } from './routines/WeekdaySelector';
import { DueDatePicker } from './tasks/DueDatePicker';

// The editors that take the place of an entry's row, see entries.tsx.

type Shared = { line: number | null; folders: Folder[]; actions: EntryActions };

export function NoteEdit({ note, line, folders, actions }: Shared & { note: Note }) {
  const { finish } = useEntryState();
  const { draft, update, ...editor } = useDraft({
    stored: { text: note.text, folder: note.folder },
    isValid: (d) => d.text.trim() !== '',
    onSave: (_, changes) => actions.updateNote(note.id, changes),
    onDone: (byKeyboard) => finish(note.id, byKeyboard),
  });

  return (
    <EntryEditor
      {...editor}
      bullet={<KindSymbol kind={note.kind ?? 'note'} />}
      text={draft.text}
      onTextChange={(text) => update({ text })}
      placeholder="write something…"
      line={line}
    >
      <FolderSelect folders={folders} value={draft.folder} onChange={(folder) => update({ folder })} />
    </EntryEditor>
  );
}

type TaskDraft = { title: string; folder: string | null; dueDate: string | null; reminderTime: string | null };

export function TaskEdit({ task, line, folders, actions }: Shared & { task: Task }) {
  const { finish } = useEntryState();
  const { draft, update, ...editor } = useDraft<TaskDraft>({
    stored: {
      title: task.title,
      folder: task.folder,
      dueDate: task.dueDate,
      reminderTime: task.reminderAt ? isoToHHMM(task.reminderAt) : null,
    },
    isValid: (d) => d.title.trim() !== '',
    onSave: (d, { reminderTime, ...changes }) => {
      // The reminder is stored as a moment, so it moves along with the day.
      const moved = reminderTime !== undefined || changes.dueDate !== undefined;
      const reminderAt = combineReminderAt(d.dueDate, d.reminderTime);
      return actions.updateTask(task.id, { ...changes, ...(moved && { reminderAt }) });
    },
    onDone: (byKeyboard) => finish(task.id, byKeyboard),
  });

  return (
    <EntryEditor
      {...editor}
      bullet={<KindSymbol kind="action" />}
      text={draft.title}
      onTextChange={(title) => update({ title })}
      placeholder="what needs doing…"
      line={line}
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
  );
}

type RoutineEditProps = {
  /** Left out to make a new one. */
  routine?: Routine;
  line?: number | null;
  actions: EntryActions;
  onClose?: () => void;
};

export function RoutineEdit({ routine, line = null, actions, onClose }: RoutineEditProps) {
  const { finish } = useEntryState();
  const { draft, update, ...editor } = useDraft<Pick<Routine, 'title' | 'daysOfWeek' | 'reminderTime'>>({
    stored: {
      title: routine?.title ?? '',
      daysOfWeek: routine?.daysOfWeek ?? [],
      reminderTime: routine?.reminderTime ?? null,
    },
    isValid: (d) => d.title.trim() !== '' && d.daysOfWeek.length > 0,
    onSave: (d, changes) =>
      routine
        ? actions.updateRoutine(routine.id, changes)
        : actions.addRoutine(d.title, d.daysOfWeek, d.reminderTime),
    onDone: (byKeyboard) => {
      if (routine) finish(routine.id, byKeyboard);
      onClose?.();
    },
  });
  const days = draft.daysOfWeek;

  return (
    <EntryEditor
      {...editor}
      bullet={<span className="size-1.5 rounded-full bg-ink4" />}
      text={draft.title}
      onTextChange={(title) => update({ title })}
      placeholder="what do you want to keep doing…"
      line={line}
    >
      <WeekdaySelector
        selected={days}
        onToggle={(day) =>
          update({ daysOfWeek: days.includes(day) ? days.filter((d) => d !== day) : [...days, day].sort() })
        }
        onSetAll={(daysOfWeek) => update({ daysOfWeek })}
      />
      <ReminderTimePicker value={draft.reminderTime} onChange={(reminderTime) => update({ reminderTime })} />
    </EntryEditor>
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
