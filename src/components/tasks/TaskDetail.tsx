import { useEffect, useRef, useState } from 'react';
import type { Task, Folder } from 'kaori-core';
import { KIND_COLORS, toggleCheckboxLine } from 'kaori-core';
import { FolderSelect } from '../FolderSelect';
import { KindSymbol } from '../KindSymbol';
import { NoteEditor, type NoteEditorHandle } from '../NoteEditor';
import { FormatToolbar } from '../FormatToolbar';
import { FormattedView } from '../FormattedView';
import { DueDatePicker } from './DueDatePicker';
import { ReminderTimePicker } from '../ReminderTimePicker';
import { DetailMenu } from '../DetailMenu';
import { BarButton } from '../BarButton';
import { ChevronIcon, EditIcon, CheckIcon } from '../../assets/icons';
import { useDictation } from '../../hooks/useDictation';
import { useHoldSync } from '../../hooks/useSync';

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
  onPin: (id: string, pinned: boolean) => void | Promise<void>;
  onArchive: (id: string, archived: boolean) => void | Promise<void>;
  onConvert: (task: Task) => void | Promise<void>;
};

// Same view/edit shell as NoteDetail; title editing reuses NoteEditor/FormatToolbar/
// FormattedView unchanged — Task.title uses the identical checkbox/bullet/numbered/
// strikethrough markup system as Note.text.
export function TaskDetail({
  task,
  folders,
  onBack,
  onCreate,
  onSave,
  onToggleDone,
  onDelete,
  onPin,
  onArchive,
  onConvert,
}: Props) {
  const isNew = task === null;
  const [mode, setMode] = useState<'view' | 'edit'>(isNew ? 'edit' : 'view');
  useHoldSync(mode === 'edit' && !isNew);
  const [draftTitle, setDraftTitle] = useState(task?.title ?? '');
  const [draftDueDate, setDraftDueDate] = useState<Date | null>(
    task?.dueDate ? new Date(task.dueDate) : null,
  );
  const [draftReminderTime, setDraftReminderTime] = useState<string | null>(
    task?.reminderAt ? isoToHHMM(task.reminderAt) : null,
  );
  const [draftFolderId, setDraftFolderId] = useState<string | null>(task?.folder ?? null);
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

  function handleMicToggle() {
    if (dictation.isListening) {
      dictation.stop();
    } else {
      editorRef.current?.beginDictation();
      dictation.start();
    }
  }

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
    // Leaving edit mode without stopping left a still-running background dictation
    // session bleeding its transcript into whatever got opened/created next.
    if (dictation.isListening) dictation.stop();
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
    // Same leak as handleSave above — pressing back while dictating an existing task
    // just flips mode to 'view' without unmounting, so the session must be stopped
    // explicitly rather than relying on the unmount safety net.
    if (dictation.isListening) dictation.stop();
    if (isNew) onBack();
    else if (mode === 'edit') setMode('view'); // cancel edit, discard draft
    else onBack();
  }

  async function handleCheckboxToggle(lineIndex: number) {
    if (isNew) return;
    await onSave(task.id, { title: toggleCheckboxLine(task.title, lineIndex) });
  }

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
                  { label: task.pinned ? 'unpin' : 'pin', onClick: () => onPin(task.id, !task.pinned) },
                  ...(task.reminderAt
                    ? [{ label: 'mute reminder', onClick: () => onSave(task.id, { reminderAt: null }) }]
                    : []),
                  { label: task.archived ? 'unarchive' : 'archive', onClick: () => onArchive(task.id, !task.archived) },
                  { label: 'convert to note', onClick: () => onConvert(task) },
                  { label: 'delete', confirmLabel: 'tap again to confirm', onClick: () => onDelete(task.id) },
                ]}
              />
            </>
          )}
        </div>
      </header>

      {mode === 'view' && !isNew ? (
        <div className="flex-1 overflow-y-auto px-6 py-5">
          <div className="mb-3 flex items-center gap-2 text-[13px]">
            <KindSymbol kind="action" />
            <span style={{ color: KIND_COLORS.action }}>action</span>
          </div>
          {task.done && (
            <p
              className="mb-3 inline-block rounded-lg px-2.5 py-1 text-xs text-amber"
              style={{ backgroundColor: 'color-mix(in srgb, var(--color-amber) 13%, transparent)' }}
            >
              completed
            </p>
          )}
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
          {(task.dueDate || (task.reminderAt && !task.done)) && (
            <p className="mt-4 text-sm text-ink3">
              {task.dueDate &&
                `due ${new Date(task.dueDate).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}`}
              {task.dueDate && task.reminderAt && !task.done && <span className="mx-1.5 opacity-40">·</span>}
              {task.reminderAt && !task.done && <span className="text-amber">{formatReminderTime(task.reminderAt)}</span>}
            </p>
          )}
        </div>
      ) : (
        <>
          <NoteEditor
            ref={editorRef}
            draft={draftTitle}
            onDraftChange={setDraftTitle}
            placeholder="what needs doing…"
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
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line px-6 py-4">
            <div className="flex flex-wrap items-center gap-3">
              <DueDatePicker value={draftDueDate} onChange={setDraftDueDate} />
              {draftDueDate && <ReminderTimePicker value={draftReminderTime} onChange={setDraftReminderTime} />}
              <FolderSelect folders={folders} value={draftFolderId} onChange={setDraftFolderId} />
            </div>
            <BarButton onClick={handleSave} icon={<CheckIcon size={22} />} disabled={!draftTitle.trim()} label="save" />
          </div>
        </>
      )}
    </div>
  );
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
