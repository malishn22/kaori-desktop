import { useEffect, useRef, type ReactNode, type RefObject } from 'react';
import { useDictation } from '../hooks/useDictation';
import { shortcutLabel } from '../hooks/useShortcuts';
import { FormatToolbar } from './FormatToolbar';
import { NoteEditor, type NoteEditorHandle } from './NoteEditor';

type Props = {
  cardRef: RefObject<HTMLDivElement | null>;
  bullet: ReactNode;
  text: string;
  onTextChange: (text: string) => void;
  placeholder: string;
  /** The line the cursor starts on. At the end of the text if null. */
  line: number | null;
  valid: boolean;
  confirming: boolean;
  save: () => void;
  cancel: () => void;
  /** More to set, e.g. the folder. */
  children?: ReactNode;
};

// An entry being edited, in the place of its row. Only there while editing, so however editing
// ends, dictation ends with it.
export function EntryEditor({
  cardRef,
  bullet,
  text,
  onTextChange,
  placeholder,
  line,
  valid,
  confirming,
  save,
  cancel,
  children,
}: Props) {
  const editorRef = useRef<NoteEditorHandle>(null);
  const dictation = useDictation({
    onTranscript: (transcript, isFinal) => editorRef.current?.updateDictation(transcript, isFinal),
  });
  // Through a ref: the cleanup would otherwise see the dictation of the first render.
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

  return (
    <div ref={cardRef} className="relative bg-paper/60 px-6 py-3 shadow-[inset_2px_0_0_var(--color-amber)]">
      <div className="flex gap-3">
        <span className="flex h-[22px] w-4 shrink-0 items-center justify-center">{bullet}</span>
        <NoteEditor
          ref={editorRef}
          draft={text}
          onDraftChange={onTextChange}
          placeholder={placeholder}
          initialCaret={endOfLine(text, line)}
        />
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-2 pl-7">
        {children}
        <FormatToolbar
          onCheckbox={() => editorRef.current?.insertCheckbox()}
          onDotted={() => editorRef.current?.insertDotted()}
          onNumbered={() => editorRef.current?.insertNumbered()}
          onStrikethrough={() => editorRef.current?.wrapStrikethrough()}
          isListening={dictation.isListening}
          onMicToggle={handleMicToggle}
          isMicAvailable={dictation.isAvailable}
        />
        <div className="ml-auto flex items-center gap-1 text-sm">
          <button
            type="button"
            onClick={cancel}
            title="cancel (Esc)"
            className={`rounded-lg px-2.5 py-1 hover:bg-paper2 ${confirming ? '' : 'text-ink3 hover:text-ink'}`}
            style={confirming ? { color: '#c97060' } : undefined}
          >
            {confirming ? 'again to discard' : 'cancel'}
          </button>
          <button
            type="button"
            onClick={save}
            disabled={!valid}
            title={`save (${shortcutLabel('S')})`}
            className="rounded-lg bg-amber px-3 py-1 text-bg hover:opacity-90 disabled:opacity-40"
          >
            save
          </button>
        </div>
      </div>
    </div>
  );
}

function endOfLine(text: string, line: number | null): number {
  if (line === null) return text.length;
  return text
    .split('\n')
    .slice(0, line + 1)
    .join('\n').length;
}
