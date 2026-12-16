import { useEffect, useRef, type ReactNode } from 'react';
import { CheckIcon } from '../assets/icons';
import { useDictation } from '../hooks/useDictation';
import { shortcutLabel } from '../hooks/useShortcuts';
import { BarButton } from './BarButton';
import { FormatToolbar } from './FormatToolbar';
import { NoteEditor, type NoteEditorHandle } from './NoteEditor';

type Props = {
  text: string;
  onTextChange: (text: string) => void;
  placeholder: string;
  initialCaret?: number;
  valid: boolean;
  onSave: () => void;
  /** Over the text, e.g. the choice of kind. */
  top?: ReactNode;
  /** In the bar with the save button, e.g. the folder. */
  children?: ReactNode;
};

// The text being edited with its toolbar, for every type of entry. Only there while editing, so
// however editing ends, dictation ends with it.
export function EntryEditor({ text, onTextChange, placeholder, initialCaret, valid, onSave, top, children }: Props) {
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
    <>
      {top && <div className="px-6 pt-5">{top}</div>}
      <NoteEditor
        ref={editorRef}
        draft={text}
        onDraftChange={onTextChange}
        placeholder={placeholder}
        initialCaret={initialCaret}
      />
      <FormatToolbar
        onCheckbox={() => editorRef.current?.insertCheckbox()}
        onDotted={() => editorRef.current?.insertDotted()}
        onNumbered={() => editorRef.current?.insertNumbered()}
        onStrikethrough={() => editorRef.current?.wrapStrikethrough()}
        isListening={dictation.isListening}
        onMicToggle={handleMicToggle}
        isMicAvailable={dictation.isAvailable}
      />
      {/* `relative`: the date and time pickers open over this bar. */}
      <div className="relative flex items-center justify-between gap-3 border-t border-line px-6 py-4">
        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-3">{children}</div>
        <BarButton
          onClick={onSave}
          icon={<CheckIcon size={22} />}
          disabled={!valid}
          label="save"
          title={`save (${shortcutLabel('S')})`}
        />
      </div>
    </>
  );
}

/** The end of a line, as the place for the cursor after a click on that line. */
export function endOfLine(text: string, line: number | null): number | undefined {
  if (line === null) return undefined;
  return text
    .split('\n')
    .slice(0, line + 1)
    .join('\n').length;
}
