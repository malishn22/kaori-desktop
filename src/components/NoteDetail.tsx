import { useEffect, useRef, useState } from 'react';
import type { Folder, Note, NoteKind } from 'kaori-core';
import { KIND_COLORS, toggleCheckboxLine } from 'kaori-core';
import { FolderSelect } from './FolderSelect';
import { KindSelector } from './KindSelector';
import { KindSymbol } from './KindSymbol';
import { NoteEditor, type NoteEditorHandle } from './NoteEditor';
import { FormatToolbar } from './FormatToolbar';
import { FormattedView } from './FormattedView';
import { DetailMenu } from './DetailMenu';
import { BarButton } from './BarButton';
import { ChevronIcon, EditIcon, CheckIcon } from '../assets/icons';
import { useDictation } from '../hooks/useDictation';
import { useHoldSync } from '../hooks/useSync';

const PLACEHOLDERS: Record<NoteKind, string> = {
  note: "what's on your mind…",
  experience: 'what happened…',
  mood: 'how do you feel…',
};

type Props = {
  note: Note | null; // null = creating a new note
  folders: Folder[];
  onBack: () => void;
  onCreate: (text: string, folderId: string | null, kind: NoteKind) => void | Promise<void>;
  onSave: (id: string, patch: Partial<Pick<Note, 'text' | 'folder' | 'kind'>>) => void | Promise<void>;
  onDelete: (id: string) => void | Promise<void>;
  onPin: (id: string, pinned: boolean) => void | Promise<void>;
  onArchive: (id: string, archived: boolean) => void | Promise<void>;
  onConvert: (note: Note) => void | Promise<void>;
};

// Screen-level component: owns the view/edit toggle (mirrors kaori-app's `editing`
// state in app/note/[id].tsx). New notes open straight into edit mode; existing notes
// open in view mode (rendered formatting, checkboxes tappable) with an edit button.
export function NoteDetail({
  note,
  folders,
  onBack,
  onCreate,
  onSave,
  onDelete,
  onPin,
  onArchive,
  onConvert,
}: Props) {
  const isNew = note === null;
  const [mode, setMode] = useState<'view' | 'edit'>(isNew ? 'edit' : 'view');
  useHoldSync(mode === 'edit' && !isNew);
  const [draft, setDraft] = useState(note?.text ?? '');
  const [draftFolderId, setDraftFolderId] = useState<string | null>(note?.folder ?? null);
  const [draftKind, setDraftKind] = useState<NoteKind>('note'); // new notes only
  const kind = note?.kind ?? 'note';
  const folder = folders.find((f) => f.id === note?.folder);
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
    setDraftFolderId(note!.folder);
    setMode('edit');
  }

  async function handleSave() {
    if (!draft.trim()) return;
    // Leaving edit mode without stopping left a still-running background dictation
    // session bleeding its transcript into whatever got opened/created next.
    if (dictation.isListening) dictation.stop();
    if (isNew) {
      await onCreate(draft, draftFolderId, draftKind);
    } else {
      await onSave(note.id, { text: draft, folder: draftFolderId });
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
    await onSave(note.id, { text: toggleCheckboxLine(note.text, lineIndex) });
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
                  {
                    label: 'change kind',
                    expand: (close) => (
                      <KindSelector
                        selected={kind}
                        onSelect={(next) => {
                          onSave(note.id, { kind: next });
                          close();
                        }}
                      />
                    ),
                  },
                  { label: note.pinned ? 'unpin' : 'pin', onClick: () => onPin(note.id, !note.pinned) },
                  {
                    label: note.archived ? 'unarchive' : 'archive',
                    onClick: () => onArchive(note.id, !note.archived),
                  },
                  { label: 'convert to action', onClick: () => onConvert(note) },
                  { label: 'delete', confirmLabel: 'tap again to confirm', onClick: () => onDelete(note.id) },
                ]}
              />
            </>
          )}
        </div>
      </header>

      {mode === 'view' && !isNew ? (
        <div className="flex-1 overflow-y-auto px-6 py-5">
          <div className="mb-3 flex items-center gap-2 text-[13px]">
            <KindSymbol kind={kind} />
            <span style={{ color: KIND_COLORS[kind] }}>{kind}</span>
            {folder && (
              <span className="flex items-center gap-1.5 text-ink3">
                <span className="opacity-40">·</span>
                <span className="size-[7px] rounded-full" style={{ backgroundColor: folder.color }} />
                {folder.name}
              </span>
            )}
          </div>
          <FormattedView text={note.text} links={note.links} onCheckboxToggle={handleCheckboxToggle} />
          <p className="mt-4 text-sm text-ink3">{wordCount(note.text)} words</p>
        </div>
      ) : (
        <>
          {isNew && (
            <div className="px-6 pt-5">
              <KindSelector selected={draftKind} onSelect={setDraftKind} />
            </div>
          )}
          <NoteEditor
            ref={editorRef}
            draft={draft}
            onDraftChange={setDraft}
            placeholder={PLACEHOLDERS[isNew ? draftKind : kind]}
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
          <div className="flex items-center justify-between gap-3 border-t border-line px-6 py-4">
            <div>
              <FolderSelect folders={folders} value={draftFolderId} onChange={setDraftFolderId} />
            </div>
            <BarButton
              onClick={handleSave}
              icon={<CheckIcon size={22} />}
              disabled={!draft.trim()}
              label="save"
            />
          </div>
        </>
      )}
    </div>
  );
}

function wordCount(text: string): number {
  return text.trim().split(/\s+/).filter(Boolean).length;
}
