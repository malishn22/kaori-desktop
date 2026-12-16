import type { ReactNode } from 'react';
import type { Folder, Note, Routine, Task } from 'kaori-core';
import {
  DAY_LABELS,
  WEEK_ORDER,
  computeDisplayStrings,
  dateKey,
  formatTimeOfDay,
  toggleCheckboxLine,
} from 'kaori-core';
import { CheckIcon } from '../assets/icons';
import { useEntryState } from '../hooks/useEntryState';
import { Clamp } from './Clamp';
import { EntryRow } from './EntryRow';
import { FolderTag } from './FolderTag';
import { FormattedView } from './FormattedView';
import { KindSymbol } from './KindSymbol';
import { NoteEdit, RoutineEdit, TaskEdit } from './entryEditors';
import { noteMenu, routineMenu, taskMenu, type EntryActions } from './entryMenus';

type Shared = {
  folders: Folder[];
  actions: EntryActions;
  /** Left out on the folder's own page. */
  showFolder?: boolean;
  /** Move these entries, e.g. all selected ones, to a folder, or out of theirs. */
  onMove: (ids: string[], folder: string | null) => void;
};

type TextProps = { text: string; links?: Record<string, string>; onToggle?: (line: number) => void };

const DOT = <span>·</span>;

function Text({ text, links, onToggle }: TextProps) {
  if (!text.trim()) return <p className="text-[15px] leading-[22px] text-ink4">empty</p>;
  return (
    <Clamp>
      <FormattedView text={text} links={links} onCheckboxToggle={onToggle} />
    </Clamp>
  );
}

/** Dragging a selected entry drags all that are selected. */
function useDragged(id: string, onMove: Shared['onMove']) {
  const { selected, clear } = useEntryState();
  const ids = selected.has(id) ? [...selected] : [id];
  return {
    count: ids.length,
    onDrop: (folder: string | null) => {
      onMove(ids, folder);
      clear();
    },
  };
}

export function NoteItem({ note, folders, actions, showFolder = true, onMove }: Shared & { note: Note }) {
  const { editing } = useEntryState();
  const dragged = useDragged(note.id, onMove);
  const kind = note.kind ?? 'note';
  if (editing?.id === note.id) {
    return (
      <li>
        <NoteEdit note={note} line={editing.line} folders={folders} actions={actions} />
      </li>
    );
  }
  const folder = showFolder && folders.find((f) => f.id === note.folder);
  // Not the stored strings: the phone writes "today" there.
  const { date, time } = computeDisplayStrings(note.createdAt);

  return (
    <EntryRow
      id={note.id}
      bullet={<KindSymbol kind={kind} />}
      meta={
        <>
          <span className="shrink-0">
            {date} · {time}
          </span>
          {folder && DOT}
          {folder && <FolderTag folder={folder} />}
        </>
      }
      menu={noteMenu(note, folders, actions)}
      pinned={note.pinned}
      onPin={(pinned) => actions.pinNote(note.id, pinned)}
      dragged={{ kind, text: note.text, ...dragged }}
      onDelete={() => actions.archiveNote(note.id)}
    >
      <Text
        text={note.text}
        links={note.links}
        onToggle={(line) => actions.updateNote(note.id, { text: toggleCheckboxLine(note.text, line) })}
      />
    </EntryRow>
  );
}

export function TaskItem({ task, folders, actions, showFolder = true, onMove }: Shared & { task: Task }) {
  const { editing } = useEntryState();
  const dragged = useDragged(task.id, onMove);
  if (editing?.id === task.id) {
    return (
      <li>
        <TaskEdit task={task} line={editing.line} folders={folders} actions={actions} />
      </li>
    );
  }
  const folder = showFolder && folders.find((f) => f.id === task.folder);
  const finish = () => actions.toggleTask(task);

  return (
    <EntryRow
      id={task.id}
      bullet={<KindSymbol kind="action" />}
      meta={
        (task.dueDate || folder) && (
          <>
            {task.dueDate && <span className="shrink-0">due {shortDate(task.dueDate)}</span>}
            {task.dueDate && task.reminderAt && <span className="shrink-0 text-amber">{clock(task.reminderAt)}</span>}
            {task.dueDate && folder && DOT}
            {folder && <FolderTag folder={folder} />}
          </>
        )
      }
      menu={taskMenu(task, folders, actions)}
      pinned={task.pinned}
      onPin={(pinned) => actions.pinTask(task.id, pinned)}
      end={<CheckCircle label="mark done" checked={false} onClick={finish} />}
      dragged={{ kind: 'action', text: task.title, ...dragged }}
      onSpace={finish}
      onDelete={() => actions.archiveTask(task.id)}
    >
      <Text
        text={task.title}
        links={task.links}
        onToggle={(line) => actions.updateTask(task.id, { title: toggleCheckboxLine(task.title, line) })}
      />
    </EntryRow>
  );
}

export function RoutineItem({ routine, actions }: { routine: Routine; actions: EntryActions }) {
  const { editing } = useEntryState();
  if (editing?.id === routine.id) {
    return (
      <li>
        <RoutineEdit routine={routine} line={editing.line} actions={actions} />
      </li>
    );
  }
  const done = !!routine.completions[dateKey()];
  const toggle = () => actions.toggleRoutineDone(routine.id, routine.completions);

  return (
    <EntryRow
      id={routine.id}
      bullet={<span className={`size-1.5 rounded-full ${done ? 'bg-amber' : 'bg-ink4'}`} />}
      meta={<RoutineDays routine={routine} />}
      menu={routineMenu(routine, actions)}
      pinned={routine.pinned}
      onPin={(pinned) => actions.pinRoutine(routine.id, pinned)}
      end={<CheckCircle label="done today" checked={done} onClick={toggle} />}
      dimmed={!routine.active}
      onSpace={toggle}
      onDelete={() => actions.archiveRoutine(routine.id)}
    >
      <Text
        text={routine.title}
        links={routine.links}
        onToggle={(line) => actions.updateRoutine(routine.id, { title: toggleCheckboxLine(routine.title, line) })}
      />
    </EntryRow>
  );
}

type ArchivedProps = {
  id: string;
  bullet: ReactNode;
  text: string;
  links?: Record<string, string>;
  meta?: ReactNode;
  onRestore: () => void;
  onDelete: () => void;
};

/** An entry or folder in the archive: to read, restore or delete. */
export function ArchivedItem({ id, bullet, text, links, meta, onRestore, onDelete }: ArchivedProps) {
  return (
    <EntryRow
      id={id}
      readOnly
      bullet={bullet}
      meta={meta}
      menu={[
        { label: 'restore', onClick: onRestore },
        { label: 'copy text', onClick: () => void navigator.clipboard.writeText(text) },
        { label: 'delete', confirmLabel: 'click again to confirm', onClick: onDelete },
      ]}
      end={
        <button type="button" onClick={onRestore} className="pl-1 text-xs leading-[22px] text-ink3 hover:text-amber">
          restore
        </button>
      }
    >
      <Text text={text} links={links} />
    </EntryRow>
  );
}

export function RoutineDays({ routine }: { routine: Routine }) {
  return (
    <>
      <span className="flex gap-1">
        {WEEK_ORDER.map((day) => (
          <span
            key={day}
            className={`flex size-3.5 items-center justify-center rounded-full text-[9px] leading-none ${
              routine.daysOfWeek.includes(day) ? 'bg-amber/15 text-amber' : 'text-ink4'
            }`}
          >
            {DAY_LABELS[day]}
          </span>
        ))}
      </span>
      {routine.reminderTime && <span className="ml-1">{formatTimeOfDay(routine.reminderTime)}</span>}
      {!routine.active && <span className="ml-1">paused</span>}
    </>
  );
}

function CheckCircle({ label, checked, onClick }: { label: string; checked: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      aria-pressed={checked}
      onClick={onClick}
      className="group/check flex h-[22px] items-center pl-1.5"
    >
      <span
        className={`flex size-[18px] items-center justify-center rounded-full border-[1.5px] transition-colors ${
          checked
            ? 'border-amber bg-amber text-bg'
            : 'border-line2 text-transparent group-hover/check:border-amber group-hover/check:text-amber'
        }`}
      >
        <CheckIcon size={10} className="stroke-[2.5]" />
      </span>
    </button>
  );
}

const shortDate = (iso: string) => new Date(iso).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
const clock = (iso: string) => {
  const d = new Date(iso);
  return formatTimeOfDay(`${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`);
};
