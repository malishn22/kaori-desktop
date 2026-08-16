import { useRef, useState } from 'react';
import type { Note } from 'kaori-core';
import { toggleCheckboxLine } from 'kaori-core';
import { NoteEditor, type NoteEditorHandle } from './NoteEditor';
import { FormatToolbar } from './FormatToolbar';
import { FormattedView } from './FormattedView';

type Props = {
  note: Note | null; // null = creating a new note
  onBack: () => void;
  onCreate: (text: string) => void | Promise<void>;
  onSave: (id: string, text: string) => void | Promise<void>;
  onDelete: (id: string) => void | Promise<void>;
};

// Screen-level component: owns the view/edit toggle (mirrors kaori-app's `editing`
// state in app/note/[id].tsx). New notes open straight into edit mode; existing notes
// open in view mode (rendered formatting, checkboxes tappable) with an edit button.
export function NoteDetail({ note, onBack, onCreate, onSave, onDelete }: Props) {
  const isNew = note === null;
  const [mode, setMode] = useState<'view' | 'edit'>(isNew ? 'edit' : 'view');
  const [draft, setDraft] = useState(note?.text ?? '');
  const editorRef = useRef<NoteEditorHandle>(null);

  function handleEditClick() {
    setDraft(note!.text);
    setMode('edit');
  }

  async function handleSave() {
    if (!draft.trim()) return;
    if (isNew) {
      await onCreate(draft);
    } else {
      await onSave(note.id, draft);
      setMode('view');
    }
  }

  function handleBack() {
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
    <div className="flex h-screen flex-col bg-bg text-ink">
      <header className="flex items-center justify-between border-b border-line px-6 py-4">
        <button onClick={handleBack} className="text-sm text-ink3 hover:text-ink">
          ‹ back
        </button>
        <div className="flex items-center gap-4">
          {!isNew && mode === 'view' && (
            <button onClick={() => onDelete(note.id)} className="text-sm text-ink3 hover:text-ink">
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
              disabled={!draft.trim()}
              className="rounded-lg bg-amber px-3 py-1.5 text-sm font-medium text-bg hover:opacity-90 disabled:opacity-40"
            >
              save
            </button>
          )}
        </div>
      </header>

      {mode === 'view' && !isNew ? (
        <div className="flex-1 overflow-y-auto px-6 py-5">
          <FormattedView text={note.text} links={note.links} onCheckboxToggle={handleCheckboxToggle} />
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
