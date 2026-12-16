import { useEffect, useRef, useState } from 'react';
import type { Note } from 'kaori-core';
import { toggleCheckboxLine } from 'kaori-core';
import { NoteEditor, type NoteEditorHandle } from './NoteEditor';
import { FormatToolbar } from './FormatToolbar';
import { FormattedView } from './FormattedView';
import { DetailMenu } from './DetailMenu';
import { BarButton } from './BarButton';
import { ChevronIcon, EditIcon, CheckIcon } from '../assets/icons';
import { useDictation } from '../hooks/useDictation';

type Props = {
  note: Note | null; // null = creating a new note
  onBack: () => void;
  onCreate: (text: string) => void | Promise<void>;
  onSave: (id: string, text: string) => void | Promise<void>;
  onDelete: (id: string) => void | Promise<void>;
  onPin: (id: string, pinned: boolean) => void | Promise<void>;
  onArchive: (id: string, archived: boolean) => void | Promise<void>;
};

// Screen-level component: owns the view/edit toggle (mirrors kaori-app's `editing`
// state in app/note/[id].tsx). New notes open straight into edit mode; existing notes
// open in view mode (rendered formatting, checkboxes tappable) with an edit button.
export function NoteDetail({ note, onBack, onCreate, onSave, onDelete, onPin, onArchive }: Props) {
  const isNew = note === null;
  const [mode, setMode] = useState<'view' | 'edit'>(isNew ? 'edit' : 'view');
  const [draft, setDraft] = useState(note?.text ?? '');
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
    setDraft(note!.text);
    setMode('edit');
  }

  async function handleSave() {
    if (!draft.trim()) return;
    // Leaving edit mode without stopping left a still-running background dictation
    // session bleeding its transcript into whatever got opened/created next.
    if (dictation.isListening) dictation.stop();
    if (isNew) {
      await onCreate(draft);
    } else {
      await onSave(note.id, draft);
      setMode('view');
    }
  }

  function handleBack() {
    // Same leak as handleSave above — pressing back while dictating an existing note
    // just flips mode to 'view' without unmounting, so the session must be stopped
    // explicitly rather than relying on the unmount safety net.
    if (dictation.isListening) dictation.stop();
    if (isNew) {
      onBack();
    } else if (mode === 'edit') {
      setMode('view'); // cancel edit, discard draft
    } else {
      onBack();
    }
  }

  async function handleCheckboxToggle(lineIndex: number) {
    if (isNew) return;
    await onSave(note.id, toggleCheckboxLine(note.text, lineIndex));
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
                  { label: note.pinned ? 'unpin' : 'pin', onClick: () => onPin(note.id, !note.pinned) },
                  { label: note.archived ? 'unarchive' : 'archive', onClick: () => onArchive(note.id, !note.archived) },
                  { label: 'delete', confirmLabel: 'tap again to confirm', onClick: () => onDelete(note.id) },
                ]}
              />
            </>
          )}
        </div>
      </header>

      {mode === 'view' && !isNew ? (
        <div className="flex-1 overflow-y-auto px-6 py-5">
          <FormattedView text={note.text} links={note.links} onCheckboxToggle={handleCheckboxToggle} />
          <p className="mt-4 text-sm text-ink3">{wordCount(note.text)} words</p>
        </div>
      ) : (
        <NoteEditor
          ref={editorRef}
          draft={draft}
          onDraftChange={setDraft}
          placeholder="start typing…"
          autoFocus
        />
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
          />
          {/* Note has no due-date/reminder/folder metadata row like Task/Routine do —
              this row exists purely to give the save button the same consistent home
              (border-t px-6 py-4, right-aligned) across all three detail screens. */}
          <div className="flex items-center justify-end border-t border-line px-6 py-4">
            <BarButton onClick={handleSave} icon={<CheckIcon size={22} />} disabled={!draft.trim()} label="save" />
          </div>
        </>
      )}
    </div>
  );
}

function wordCount(text: string): number {
  return text.trim().split(/\s+/).filter(Boolean).length;
}
