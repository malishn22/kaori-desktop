import { useState } from 'react';
import type { Folder, Note, NoteKind } from 'kaori-core';
import { toggleCheckboxLine } from 'kaori-core';
import { useDraft } from '../hooks/useDraft';
import { DetailHeader } from './DetailHeader';
import { EntryEditor, endOfLine } from './EntryEditor';
import { FolderSelect } from './FolderSelect';
import { FormattedView } from './FormattedView';
import { KindSelector } from './KindSelector';
import { noteMenu, type EntryActions } from './entryMenus';

const PLACEHOLDERS: Record<NoteKind, string> = {
  note: "what's on your mind…",
  experience: 'what happened…',
  mood: 'how do you feel…',
};

type Draft = { text: string; folder: string | null; kind: NoteKind };

type Props = {
  note: Note | null; // null = a new note
  /** For a new note: the folder and kind to start with, and text already typed. */
  start: { folder?: string | null; kind?: NoteKind; text?: string };
  folders: Folder[];
  actions: EntryActions;
  onClose: () => void;
  onCreate: (draft: Draft) => Promise<void>;
  /** Offered on a folder's page: make the new entry an action instead. */
  onSwitchToAction?: (text: string, folder: string | null) => void;
};

export function NoteDetail({ note, start, folders, actions, onClose, onCreate, onSwitchToAction }: Props) {
  const [caret, setCaret] = useState<number>();
  const { draft, update, editing, valid, confirming, edit, save, cancel, discard } = useDraft<Draft>({
    isNew: note === null,
    stored: {
      text: note?.text ?? '',
      folder: note ? note.folder : (start.folder ?? null),
      kind: (note ? note.kind : start.kind) ?? 'note',
    },
    typed: start.text ? { text: start.text } : undefined,
    isValid: (d) => d.text.trim() !== '',
    onSave: (d, changes) => (note ? actions.updateNote(note.id, changes) : onCreate(d)),
    onClose,
  });
  const kind = note ? (note.kind ?? 'note') : draft.kind;
  const folderId = editing ? draft.folder : note?.folder;

  function startEditing(line: number | null) {
    setCaret(endOfLine(note?.text ?? '', line));
    edit();
  }

  return (
    <div className="flex h-full flex-col bg-bg text-ink">
      <DetailHeader
        kind={kind}
        label={note ? kind : `new ${kind}`}
        folder={folders.find((f) => f.id === folderId)}
        editing={editing}
        confirming={confirming}
        onBack={onClose}
        onCancel={cancel}
        onEdit={() => startEditing(null)}
        menu={note ? noteMenu(note, folders, actions) : []}
      />
      {note && !editing ? (
        <div className="flex-1 overflow-y-auto">
          <div className="max-w-[768px] px-6 py-5">
            <FormattedView
              text={note.text}
              links={note.links}
              onCheckboxToggle={(line) => actions.updateNote(note.id, { text: toggleCheckboxLine(note.text, line) })}
              onEdit={startEditing}
            />
            <p className="mt-4 text-sm text-ink3">{wordCount(note.text)} words</p>
          </div>
        </div>
      ) : (
        <EntryEditor
          text={draft.text}
          onTextChange={(text) => update({ text })}
          placeholder={PLACEHOLDERS[kind]}
          initialCaret={caret}
          valid={valid}
          onSave={save}
          top={
            !note && (
              <KindSelector
                selected={draft.kind}
                withAction={onSwitchToAction !== undefined}
                onSelect={(next) => {
                  if (next !== 'action') {
                    update({ kind: next });
                  } else {
                    discard();
                    onSwitchToAction?.(draft.text, draft.folder);
                  }
                }}
              />
            )
          }
        >
          <FolderSelect folders={folders} value={draft.folder} onChange={(folder) => update({ folder })} />
        </EntryEditor>
      )}
    </div>
  );
}

function wordCount(text: string): number {
  return text.trim().split(/\s+/).filter(Boolean).length;
}
