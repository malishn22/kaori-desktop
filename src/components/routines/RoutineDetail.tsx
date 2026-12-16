import { useEffect, useRef, useState } from 'react';
import type { Routine } from 'kaori-core';
import { toggleCheckboxLine, dateKey } from 'kaori-core';
import { NoteEditor, type NoteEditorHandle } from '../NoteEditor';
import { FormatToolbar } from '../FormatToolbar';
import { FormattedView } from '../FormattedView';
import { WeekdaySelector } from './WeekdaySelector';
import { ReminderTimePicker } from '../ReminderTimePicker';
import { DetailMenu } from '../DetailMenu';
import { BarButton } from '../BarButton';
import { ChevronIcon, EditIcon, CheckIcon } from '../../assets/icons';
import { useDictation } from '../../hooks/useDictation';
import { useHoldSync } from '../../hooks/useSync';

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
  onPin: (id: string, pinned: boolean) => void | Promise<void>;
  onArchive: (id: string, archived: boolean) => void | Promise<void>;
};

export function RoutineDetail({
  routine,
  onBack,
  onCreate,
  onSave,
  onToggleDone,
  onDelete,
  onPin,
  onArchive,
}: Props) {
  const isNew = routine === null;
  const [mode, setMode] = useState<'view' | 'edit'>(isNew ? 'edit' : 'view');
  useHoldSync(mode === 'edit' && !isNew);
  const [draftTitle, setDraftTitle] = useState(routine?.title ?? '');
  const [draftDays, setDraftDays] = useState<number[]>(routine?.daysOfWeek ?? []);
  const [draftReminderTime, setDraftReminderTime] = useState<string | null>(routine?.reminderTime ?? null);
  const editorRef = useRef<NoteEditorHandle>(null);
  const dictation = useDictation({
    onTranscript: (transcript, isFinal) => editorRef.current?.updateDictation(transcript, isFinal),
  });
  // Safety net for unmounts that don't go through handleBack/handleSave below (e.g. the
  // user switches sidebar sections mid-dictation, unmounting this screen directly) —
  // read via a ref since an effect's cleanup with an empty dep array only ever sees the
  // dictation object from the very first render otherwise.
  const dictationRef = useRef(dictation);
  dictationRef.current = dictation;
  useEffect(() => {
    return () => {
      if (dictationRef.current.isListening) dictationRef.current.stop();
    };
  }, []);

  const canSave = draftTitle.trim().length > 0 && draftDays.length > 0;

  function handleMicToggle() {
    if (dictation.isListening) {
      dictation.stop();
    } else {
      editorRef.current?.beginDictation();
      dictation.start();
    }
  }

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
    // Leaving edit mode without stopping left a still-running background dictation
    // session bleeding its transcript into whatever got opened/created next.
    if (dictation.isListening) dictation.stop();
    if (isNew) {
      await onCreate(draftTitle, draftDays, draftReminderTime);
    } else {
      await onSave(routine.id, { title: draftTitle, daysOfWeek: draftDays, reminderTime: draftReminderTime });
      setMode('view');
    }
  }

  function handleBack() {
    // Same leak as handleSave above — pressing back while dictating an existing routine
    // just flips mode to 'view' without unmounting, so the session must be stopped
    // explicitly rather than relying on the unmount safety net.
    if (dictation.isListening) dictation.stop();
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
    <div className="relative flex h-full flex-col bg-bg text-ink">
      <header className="flex items-center justify-between border-b border-line px-6 py-4">
        <button
          onClick={handleBack}
          aria-label="back"
          className="flex size-8 items-center justify-center rounded-lg text-ink3 transition-colors hover:bg-paper hover:text-ink active:opacity-70"
        >
          <ChevronIcon size={18} className="rotate-180" />
        </button>
        <div className="flex items-center gap-2">
          {!isNew && mode === 'view' && (
            <>
              <button
                onClick={handleEditClick}
                aria-label="edit"
                className="flex size-8 items-center justify-center rounded-lg text-ink3 transition-colors hover:bg-paper hover:text-ink active:opacity-70"
              >
                <EditIcon size={18} />
              </button>
              <DetailMenu
                items={[
                  {
                    label: routine.active ? 'pause routine' : 'resume routine',
                    onClick: () => onSave(routine.id, { active: !routine.active }),
                  },
                  { label: routine.pinned ? 'unpin' : 'pin', onClick: () => onPin(routine.id, !routine.pinned) },
                  ...(routine.reminderTime
                    ? [{ label: 'mute reminder', onClick: () => onSave(routine.id, { reminderTime: null }) }]
                    : []),
                  {
                    label: routine.archived ? 'unarchive' : 'archive',
                    onClick: () => onArchive(routine.id, !routine.archived),
                  },
                  { label: 'delete', confirmLabel: 'tap again to confirm', onClick: () => onDelete(routine.id) },
                ]}
              />
            </>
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
        </>
      )}

      {mode === 'edit' && (
        <>
          <FormatToolbar
            onCheckbox={() => editorRef.current?.insertCheckbox()}
            onDotted={() => editorRef.current?.insertDotted()}
            onNumbered={() => editorRef.current?.insertNumbered()}
            onStrikethrough={() => editorRef.current?.wrapStrikethrough()}
            isListening={dictation.isListening}
            onMicToggle={handleMicToggle}
            isMicAvailable={dictation.isAvailable}
          />
          <div className="flex items-end justify-between gap-3 border-t border-line px-6 py-4">
            <div className="flex flex-1 flex-col gap-3">
              <WeekdaySelector selected={draftDays} onToggle={toggleDraftDay} onSetAll={setDraftDays} />
              <ReminderTimePicker value={draftReminderTime} onChange={setDraftReminderTime} />
            </div>
            <BarButton onClick={handleSave} icon={<CheckIcon size={22} />} disabled={!canSave} label="save" />
          </div>
        </>
      )}
    </div>
  );
}
