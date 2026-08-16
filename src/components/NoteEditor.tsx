import { forwardRef, useEffect, useImperativeHandle, useRef } from 'react';
import {
  insertCheckboxAtCursor,
  insertDottedAtCursor,
  insertNumberedAtCursor,
  wrapStrikethrough,
} from 'kaori-core';

export type NoteEditorHandle = {
  insertCheckbox: () => void;
  insertDotted: () => void;
  insertNumbered: () => void;
  wrapStrikethrough: () => void;
};

type Props = {
  draft: string;
  onDraftChange: (next: string) => void;
  placeholder?: string;
  autoFocus?: boolean;
};

// Pure edit-mode subcomponent — just the textarea + toolbar-driven markup insertion.
// Mirrors kaori-app's TextContent.tsx (its TextContentHandle imperative-ref pattern),
// minus dictation. The one piece with no RN equivalent: a browser <textarea> doesn't
// reposition its own caret after an external value swap the way RN's TextInput does, so
// cursor restoration here is explicit (see the effect below).
export const NoteEditor = forwardRef<NoteEditorHandle, Props>(function NoteEditor(
  { draft, onDraftChange, placeholder, autoFocus },
  ref,
) {
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const selectionRef = useRef({ start: draft.length, end: draft.length });
  const pendingSelectionRef = useRef<{ start: number; end: number } | null>(null);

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
    }),
    [draft, onDraftChange],
  );

  function trackSelection(el: HTMLTextAreaElement) {
    selectionRef.current = { start: el.selectionStart, end: el.selectionEnd };
  }

  return (
    <textarea
      ref={textareaRef}
      autoFocus={autoFocus}
      value={draft}
      onChange={(e) => {
        onDraftChange(e.target.value);
        trackSelection(e.target);
      }}
      onSelect={(e) => trackSelection(e.currentTarget)}
      placeholder={placeholder}
      className="flex-1 resize-none bg-transparent px-6 py-5 text-[20px] leading-[28px] tracking-[0.1px] text-ink outline-none placeholder:text-ink4"
    />
  );
});
