import { forwardRef, useEffect, useImperativeHandle, useRef } from 'react';
import {
  insertCheckboxAtCursor,
  insertDottedAtCursor,
  insertNumberedAtCursor,
  wrapStrikethrough,
  replaceRange,
} from 'kaori-core';

export type NoteEditorHandle = {
  insertCheckbox: () => void;
  insertDotted: () => void;
  insertNumbered: () => void;
  wrapStrikethrough: () => void;
  beginDictation: () => void;
  updateDictation: (transcript: string, isFinal: boolean) => void;
};

type Props = {
  draft: string;
  onDraftChange: (next: string) => void;
  placeholder?: string;
  /** Where the cursor starts. At the end if left out. */
  initialCaret?: number;
};

// Pure edit-mode subcomponent — just the textarea + toolbar-driven markup insertion.
// Mirrors kaori-app's TextContent.tsx (its TextContentHandle imperative-ref pattern),
// minus dictation. The one piece with no RN equivalent: a browser <textarea> doesn't
// reposition its own caret after an external value swap the way RN's TextInput does, so
// cursor restoration here is explicit (see the effect below).
export const NoteEditor = forwardRef<NoteEditorHandle, Props>(function NoteEditor(
  { draft, onDraftChange, placeholder, initialCaret },
  ref,
) {
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const selectionRef = useRef({ start: draft.length, end: draft.length });
  const pendingSelectionRef = useRef<{ start: number; end: number } | null>(null);
  // The dictation "anchor": the replaceable region an in-progress utterance currently
  // occupies. null when not dictating. Mirrors kaori-app's TextContent.tsx exactly.
  const dictationRef = useRef<{ start: number; length: number } | null>(null);

  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    const caret = initialCaret ?? el.value.length;
    selectionRef.current = { start: caret, end: caret };
    el.focus();
    el.setSelectionRange(caret, caret);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only when it opens
  }, []);

  // Applies a pending cursor/selection position after React has committed the new
  // `draft` value to the DOM textarea — doing this synchronously in the click handler
  // would apply it against the stale (pre-update) DOM text and get clamped/misplaced.
  useEffect(() => {
    const pending = pendingSelectionRef.current;
    if (pending && textareaRef.current) {
      textareaRef.current.setSelectionRange(pending.start, pending.end);
      textareaRef.current.focus();
      pendingSelectionRef.current = null;
    }
  }, [draft]);

  useImperativeHandle(
    ref,
    () => ({
      insertCheckbox: () => {
        const { newText, newCursorPos } = insertCheckboxAtCursor(draft, selectionRef.current.start);
        pendingSelectionRef.current = { start: newCursorPos, end: newCursorPos };
        onDraftChange(newText);
      },
      insertDotted: () => {
        const { newText, newCursorPos } = insertDottedAtCursor(draft, selectionRef.current.start);
        pendingSelectionRef.current = { start: newCursorPos, end: newCursorPos };
        onDraftChange(newText);
      },
      insertNumbered: () => {
        const { newText, newCursorPos } = insertNumberedAtCursor(draft, selectionRef.current.start);
        pendingSelectionRef.current = { start: newCursorPos, end: newCursorPos };
        onDraftChange(newText);
      },
      wrapStrikethrough: () => {
        const { start, end } = selectionRef.current;
        const { newText, newStart, newEnd } = wrapStrikethrough(draft, start, end);
        pendingSelectionRef.current = { start: newStart, end: newEnd };
        onDraftChange(newText);
      },
      beginDictation: () => {
        dictationRef.current = { start: selectionRef.current.start, length: 0 };
      },
      // Ported from kaori-app's TextContent.tsx verbatim, minus its direct
      // selectionRef write — this component already restores the caret via
      // pendingSelectionRef + the post-commit effect above (see insertCheckbox etc.),
      // so updateDictation uses that same indirection instead of a new mechanism.
      updateDictation: (transcript: string, isFinal: boolean) => {
        const anchor = dictationRef.current;
        if (!anchor) return;

        // Our own source of truth for boundary spacing — ignore whatever
        // leading/trailing whitespace the recognizer's own transcript has.
        const cleanTranscript = transcript.trim();

        let { start } = anchor;
        let text = draft;

        // Starting a fresh utterance (nothing replaceable yet) — insert exactly one
        // separating space if the text immediately before the cursor needs it, then
        // treat that space as already-committed rather than part of the replaceable
        // region.
        if (anchor.length === 0 && cleanTranscript.length > 0) {
          const prevChar = text[start - 1];
          if (prevChar && !/\s/.test(prevChar)) {
            text = text.slice(0, start) + ' ' + text.slice(start);
            start += 1;
          }
        }

        const { newText, newCursorPos } = replaceRange(text, start, start + anchor.length, cleanTranscript);

        dictationRef.current = isFinal ? { start: newCursorPos, length: 0 } : { start, length: cleanTranscript.length };
        pendingSelectionRef.current = { start: newCursorPos, end: newCursorPos };
        onDraftChange(newText);
      },
    }),
    [draft, onDraftChange],
  );

  function trackSelection(el: HTMLTextAreaElement) {
    selectionRef.current = { start: el.selectionStart, end: el.selectionEnd };
  }

  return (
    <textarea
      ref={textareaRef}
      value={draft}
      onChange={(e) => {
        onDraftChange(e.target.value);
        trackSelection(e.target);
      }}
      onSelect={(e) => trackSelection(e.currentTarget)}
      placeholder={placeholder}
      className="w-full max-w-[768px] flex-1 resize-none bg-transparent px-6 py-5 text-[20px] leading-[28px] tracking-[0.1px] text-ink outline-none placeholder:text-ink4"
    />
  );
});
