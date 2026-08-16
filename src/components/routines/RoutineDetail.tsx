import { useRef, useState } from 'react';
import type { Routine } from 'kaori-core';
import { toggleCheckboxLine, dateKey } from 'kaori-core';
import { NoteEditor, type NoteEditorHandle } from '../NoteEditor';
import { FormatToolbar } from '../FormatToolbar';
import { FormattedView } from '../FormattedView';
import { WeekdaySelector } from './WeekdaySelector';
import { ReminderTimePicker } from '../ReminderTimePicker';

type Props = {
  routine: Routine | null; // null = creating a new routine
  onBack: () => void;
  onCreate: (title: string, daysOfWeek: number[], reminderTime: string | null) => void | Promise<void>;
  onSave: (
    id: string,
    patch: Partial<Pick<Routine, 'title' | 'daysOfWeek' | 'reminderTime' | 'active'>>,
  ) => void | Promise<void>;
  onToggleDone: (id: string, currentCompletions: Record<string, boolean>) => void | Promise<void>;
  onDelete: (id: string) => void | Promise<void>;
};

export function RoutineDetail({ routine, onBack, onCreate, onSave, onToggleDone, onDelete }: Props) {
  const isNew = routine === null;
  const [mode, setMode] = useState<'view' | 'edit'>(isNew ? 'edit' : 'view');
  const [draftTitle, setDraftTitle] = useState(routine?.title ?? '');
  const [draftDays, setDraftDays] = useState<number[]>(routine?.daysOfWeek ?? []);
  const [draftReminderTime, setDraftReminderTime] = useState<string | null>(routine?.reminderTime ?? null);
  const editorRef = useRef<NoteEditorHandle>(null);

  const canSave = draftTitle.trim().length > 0 && draftDays.length > 0;

  function handleEditClick() {
    setDraftTitle(routine!.title);
    setDraftDays(routine!.daysOfWeek);
    setDraftReminderTime(routine!.reminderTime);
    setMode('edit');
  }

  function toggleDraftDay(day: number) {
    setDraftDays((prev) => (prev.includes(day) ? prev.filter((d) => d !== day) : [...prev, day].sort()));
  }

  async function handleSave() {
    if (!canSave) return;
    if (isNew) {
      await onCreate(draftTitle, draftDays, draftReminderTime);
    } else {
      await onSave(routine.id, { title: draftTitle, daysOfWeek: draftDays, reminderTime: draftReminderTime });
      setMode('view');
    }
  }

  function handleBack() {
    if (isNew) onBack();
    else if (mode === 'edit') setMode('view');
    else onBack();
  }

  async function handleCheckboxToggle(lineIndex: number) {
    if (isNew) return;
    await onSave(routine.id, { title: toggleCheckboxLine(routine.title, lineIndex) });
  }

  const doneToday = !isNew && !!routine.completions[dateKey()];

  return (
    <div className="flex h-full flex-col bg-bg text-ink">
      <header className="flex items-center justify-between border-b border-line px-6 py-4">
        <button onClick={handleBack} className="text-sm text-ink3 hover:text-ink">
          ‹ back
        </button>
        <div className="flex items-center gap-4">
          {!isNew && mode === 'view' && (
            <>
              <button
                onClick={() => onSave(routine.id, { active: !routine.active })}
                className="text-sm text-ink3 hover:text-ink"
              >
                {routine.active ? 'pause' : 'resume'}
              </button>
              <button onClick={() => onDelete(routine.id)} className="text-sm text-ink3 hover:text-ink">
                delete
              </button>
            </>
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
              disabled={!canSave}
              className="rounded-lg bg-amber px-3 py-1.5 text-sm font-medium text-bg hover:opacity-90 disabled:opacity-40"
            >
              save
            </button>
          )}
        </div>
      </header>

      {mode === 'view' && !isNew ? (
        <div className="flex-1 overflow-y-auto px-6 py-5">
          {!routine.active && (
            <p className="mb-3 inline-block rounded-lg bg-ink4/10 px-2.5 py-1 text-xs text-ink3">paused</p>
          )}
          <button
            onClick={() => onToggleDone(routine.id, routine.completions)}
            className="mb-4 flex items-center gap-2 text-sm text-ink3 hover:text-ink"
          >
            <span
              className={`flex size-5 items-center justify-center rounded-full border-[1.5px] ${
                doneToday ? 'border-amber bg-amber' : 'border-line2'
              }`}
            />
            {doneToday ? 'done today' : 'mark done today'}
          </button>
          <FormattedView text={routine.title} links={routine.links} onCheckboxToggle={handleCheckboxToggle} />
          {routine.reminderTime && <p className="mt-4 text-sm text-ink3">{routine.reminderTime}</p>}
        </div>
      ) : (
        <>
          <NoteEditor
            ref={editorRef}
            draft={draftTitle}
            onDraftChange={setDraftTitle}
            placeholder="routine title…"
            autoFocus
          />
          <div className="flex flex-col gap-3 border-t border-line px-6 py-4">
            <WeekdaySelector selected={draftDays} onToggle={toggleDraftDay} onSetAll={setDraftDays} />
            <ReminderTimePicker value={draftReminderTime} onChange={setDraftReminderTime} />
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
