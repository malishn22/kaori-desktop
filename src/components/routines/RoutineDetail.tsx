import { useState } from 'react';
import type { Routine } from 'kaori-core';
import { dateKey, toggleCheckboxLine } from 'kaori-core';
import { useDraft } from '../../hooks/useDraft';
import { DetailHeader } from '../DetailHeader';
import { EntryEditor, endOfLine } from '../EntryEditor';
import { FormattedView } from '../FormattedView';
import { ReminderTimePicker } from '../ReminderTimePicker';
import { routineMenu, type EntryActions } from '../entryMenus';
import { WeekdaySelector } from './WeekdaySelector';

type Draft = Pick<Routine, 'title' | 'daysOfWeek' | 'reminderTime'>;

type Props = {
  routine: Routine | null; // null = a new routine
  actions: EntryActions;
  onClose: () => void;
  onCreate: (draft: Draft) => Promise<void>;
};

export function RoutineDetail({ routine, actions, onClose, onCreate }: Props) {
  const [caret, setCaret] = useState<number>();
  const { draft, update, editing, valid, confirming, edit, save, cancel } = useDraft<Draft>({
    isNew: routine === null,
    stored: {
      title: routine?.title ?? '',
      daysOfWeek: routine?.daysOfWeek ?? [],
      reminderTime: routine?.reminderTime ?? null,
    },
    isValid: (d) => d.title.trim() !== '' && d.daysOfWeek.length > 0,
    onSave: (d, changes) => (routine ? actions.updateRoutine(routine.id, changes) : onCreate(d)),
    onClose,
  });
  const doneToday = !!routine?.completions[dateKey()];

  function startEditing(line: number | null) {
    setCaret(endOfLine(routine?.title ?? '', line));
    edit();
  }

  function toggleDay(day: number) {
    const days = draft.daysOfWeek;
    update({ daysOfWeek: days.includes(day) ? days.filter((d) => d !== day) : [...days, day].sort() });
  }

  return (
    <div className="flex h-full flex-col bg-bg text-ink">
      <DetailHeader
        label={routine ? 'routine' : 'new routine'}
        editing={editing}
        confirming={confirming}
        onBack={onClose}
        onCancel={cancel}
        onEdit={() => startEditing(null)}
        menu={routine ? routineMenu(routine, actions) : []}
      />
      {routine && !editing ? (
        <div className="flex-1 overflow-y-auto">
          <div className="max-w-[768px] px-6 py-5">
            {!routine.active && (
              <p className="mb-3 inline-block rounded-lg bg-ink4/10 px-2.5 py-1 text-xs text-ink3">paused</p>
            )}
            <button
              type="button"
              onClick={() => actions.toggleRoutineDone(routine.id, routine.completions)}
              className="mb-4 flex items-center gap-2 text-sm text-ink3 hover:text-ink"
            >
              <span
                className={`size-5 rounded-full border-[1.5px] ${doneToday ? 'border-amber bg-amber' : 'border-line2'}`}
              />
              {doneToday ? 'done today' : 'mark done today'}
            </button>
            <FormattedView
              text={routine.title}
              links={routine.links}
              onCheckboxToggle={(line) =>
                actions.updateRoutine(routine.id, { title: toggleCheckboxLine(routine.title, line) })
              }
              onEdit={startEditing}
            />
            {routine.reminderTime && <p className="mt-4 text-sm text-ink3">{routine.reminderTime}</p>}
          </div>
        </div>
      ) : (
        <EntryEditor
          text={draft.title}
          onTextChange={(title) => update({ title })}
          placeholder="routine title…"
          initialCaret={caret}
          valid={valid}
          onSave={save}
        >
          <div className="flex flex-col items-start gap-3">
            <WeekdaySelector
              selected={draft.daysOfWeek}
              onToggle={toggleDay}
              onSetAll={(daysOfWeek) => update({ daysOfWeek })}
            />
            <ReminderTimePicker value={draft.reminderTime} onChange={(reminderTime) => update({ reminderTime })} />
          </div>
        </EntryEditor>
      )}
    </div>
  );
}
