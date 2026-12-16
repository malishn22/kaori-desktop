import { useRef, useState, type ReactNode, type RefObject } from 'react';
import { NOTE_KINDS, type NoteKind } from 'kaori-core';
import { shortcutLabel } from '../hooks/useShortcuts';
import { GrowingTextarea } from './GrowingTextarea';
import { KindSymbol } from './KindSymbol';
import { MenuItems } from './MenuItems';
import { Popover } from './Popover';
import { DueDatePicker } from './tasks/DueDatePicker';

// What was typed but not added yet, so that a look at another page doesn't lose it.
const unfinished = { note: '', action: '' };

type InputRef = RefObject<HTMLTextAreaElement | null>;
type LineProps = {
  type: keyof typeof unfinished;
  inputRef: InputRef;
  bullet: ReactNode;
  placeholder: string;
  shortcut: string;
  onAdd: (text: string) => Promise<unknown>;
  /** Shown once something is typed. */
  children?: ReactNode;
};

// The line at the top of a column. Enter adds the entry and leaves the line ready for the next one.
function QuickAdd({ type, inputRef, bullet, placeholder, shortcut, onAdd, children }: LineProps) {
  const [text, setText] = useState(unfinished[type]);

  function change(next: string) {
    unfinished[type] = next;
    setText(next);
  }

  function add() {
    const added = text.trim();
    if (!added) return;
    change('');
    // Given back if it could not be stored.
    onAdd(added).catch((e) => {
      console.error('[Kaori] could not add:', e);
      if (!unfinished[type]) change(added);
    });
  }

  return (
    <div className="flex shrink-0 gap-3 border-b border-line px-6 py-3 focus-within:bg-paper/60">
      <span className="flex h-[22px] w-4 shrink-0 items-center justify-center">{bullet}</span>
      <GrowingTextarea
        ref={inputRef}
        value={text}
        onChange={(e) => change(e.target.value)}
        onKeyDown={(e) => {
          if (e.nativeEvent.isComposing) return;
          if (e.key === 'Enter' && !e.shiftKey) {
            e.preventDefault();
            add();
          } else if (e.key === 'Escape') {
            e.preventDefault();
            e.currentTarget.blur();
          }
        }}
        placeholder={placeholder}
        aria-label={placeholder}
        title={`${shortcut}. Enter adds it, Shift+Enter makes a new line.`}
        className="min-w-0 flex-1"
      />
      {text.trim() && children}
    </div>
  );
}

type AddNoteProps = {
  inputRef: InputRef;
  kind: NoteKind;
  onKindChange: (kind: NoteKind) => void;
  onAdd: (text: string) => Promise<unknown>;
};

const ADD_LABELS: Record<NoteKind, string> = {
  note: 'add a note',
  experience: 'add an experience',
  mood: 'add a mood',
};

export function AddNote({ inputRef, kind, onKindChange, onAdd }: AddNoteProps) {
  const [choosing, setChoosing] = useState(false);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const close = () => setChoosing(false);

  return (
    <QuickAdd
      type="note"
      inputRef={inputRef}
      placeholder={ADD_LABELS[kind]}
      shortcut={shortcutLabel('N')}
      onAdd={onAdd}
      bullet={
        <>
          <button
            ref={buttonRef}
            type="button"
            aria-label="kind"
            title="note, experience or mood"
            onClick={() => setChoosing(!choosing)}
            className="-m-1 flex rounded-md p-1 hover:bg-paper2"
          >
            <KindSymbol kind={kind} />
          </button>
          {choosing && (
            <Popover anchor={buttonRef} onClose={close} className="w-40">
              <MenuItems
                close={close}
                items={NOTE_KINDS.map((option) => ({
                  label: option,
                  icon: <KindSymbol kind={option} />,
                  onClick: () => {
                    onKindChange(option);
                    inputRef.current?.focus();
                  },
                }))}
              />
            </Popover>
          )}
        </>
      }
    />
  );
}

type AddActionProps = { inputRef: InputRef; onAdd: (text: string, dueDate: string | null) => Promise<unknown> };

export function AddAction({ inputRef, onAdd }: AddActionProps) {
  const [dueDate, setDueDate] = useState<string | null>(null);

  return (
    <QuickAdd
      type="action"
      inputRef={inputRef}
      bullet={<KindSymbol kind="action" />}
      placeholder="add an action"
      shortcut={shortcutLabel('Shift+N')}
      onAdd={(text) => {
        setDueDate(null);
        return onAdd(text, dueDate);
      }}
    >
      <DueDatePicker
        value={dueDate ? new Date(dueDate) : null}
        onChange={(date) => {
          setDueDate(date?.toISOString() ?? null);
          inputRef.current?.focus();
        }}
      />
    </QuickAdd>
  );
}
