import { useState } from 'react';
import type { Note } from 'kaori-core';

type Props = {
  note: Note | null; // null = creating a new note
  onBack: () => void;
  onCreate: (text: string) => void | Promise<void>;
  onSave: (id: string, text: string) => void | Promise<void>;
  onDelete: (id: string) => void | Promise<void>;
};

// Plain textarea — kaori-app's checkbox/bullet/strikethrough markup parser
// (src/utils/noteFormat.ts) is deliberately not ported in this v1 walking skeleton.
export function NoteEditor({ note, onBack, onCreate, onSave, onDelete }: Props) {
  const [text, setText] = useState(note?.text ?? '');
  const isNew = note === null;

  async function handleSave() {
    if (!text.trim()) return;
    if (isNew) {
      await onCreate(text);
    } else {
      await onSave(note.id, text);
    }
  }

  return (
    <div className="flex h-screen flex-col bg-bg text-ink">
      <header className="flex items-center justify-between border-b border-line px-6 py-4">
        <button onClick={onBack} className="text-sm text-ink3 hover:text-ink">
          ‹ back
        </button>
        <div className="flex items-center gap-4">
          {!isNew && (
            <button onClick={() => onDelete(note.id)} className="text-sm text-ink3 hover:text-ink">
              delete
            </button>
          )}
          <button
            onClick={handleSave}
            disabled={!text.trim()}
            className="rounded-lg bg-amber px-3 py-1.5 text-sm font-medium text-bg hover:opacity-90 disabled:opacity-40"
          >
            save
          </button>
        </div>
      </header>

      <textarea
        autoFocus
        value={text}
        onChange={(e) => setText(e.target.value)}
        placeholder="start typing…"
        className="flex-1 resize-none bg-transparent px-6 py-5 text-[15px] leading-relaxed text-ink outline-none placeholder:text-ink4"
      />
    </div>
  );
}
