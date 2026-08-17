import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { Dispatch } from 'react';
import type { SceneAction, SceneState, TextElement } from 'kaori-core';
import {
  TEXT_LINE_HEIGHT,
  containerOf,
  editingElement,
  labelStrokeFor,
  layoutBoundTextFor,
  layoutText,
  sceneToScreen,
} from 'kaori-core';
import { cssColor } from './colors';
import { fontString, measurerFor, onFontsReady } from './measureText';

type Props = {
  state: SceneState;
  dispatch: Dispatch<SceneAction>;
};

// A real DOM <textarea> laid over the SVG, rather than a <foreignObject> inside it:
// foreignObject under a transform has long-standing bugs in the macOS WebView Tauri
// runs on, and a plain textarea gets caret, selection, IME, and the OS spellchecker for
// free. Positioned in screen space and scaled by zoom so its glyphs land exactly where
// the committed <text> will draw them.
export function TextOverlay({ state, dispatch }: Props) {
  const el = editingElement(state);
  const ref = useRef<HTMLTextAreaElement>(null);
  const [draft, setDraft] = useState('');
  // Re-render once webfonts land: anything laid out against the fallback face wraps and
  // sizes wrong, and Kalam/Geist both load with font-display: swap.
  const [, setFontTick] = useState(0);

  useEffect(() => {
    if (el && el.kind === 'text') setDraft(el.text);
  }, [el?.id]); // eslint-disable-line react-hooks/exhaustive-deps -- reset only when the edited element changes, not on every keystroke

  useEffect(() => onFontsReady(() => setFontTick((n) => n + 1)), []);

  // The shape's height when this edit began — the baseline every live layout is measured
  // against, so the box grows and shrinks with the text instead of only ratcheting up.
  // Keyed by element id so re-entering a different label re-captures it.
  const baseRef = useRef<{ id: string; h: number } | null>(null);
  const editedContainerId = el?.kind === 'text' ? (el.containerId ?? null) : null;
  const editedContainerHeight = editedContainerId
    ? (state.elements.find((c) => c.id === editedContainerId)?.h ?? null)
    : null;
  if (el && editedContainerHeight !== null && baseRef.current?.id !== el.id) {
    baseRef.current = { id: el.id, h: editedContainerHeight };
  }

  // Resize the shape as the text is typed, rather than waiting for the commit — without
  // this the text visibly spills past the border for the whole edit and the box only
  // catches up once you click away. Computed here, above the early return, because it has
  // to feed a hook; the dispatch itself must be an effect rather than inline, since the
  // reducer lives in a parent (useCanvasScene) and updating it mid-render is a no.
  const editedContainer = el?.kind === 'text' ? containerOf(state.elements, el.id) : null;
  const grownHeight =
    editedContainer && el?.kind === 'text' && baseRef.current
      ? layoutBoundTextFor(
          { ...editedContainer, h: baseRef.current.h },
          { ...el, text: draft },
          measurerFor(el),
        ).containerHeight
      : null;

  useEffect(() => {
    if (!editedContainer || grownHeight === null) return;
    if (grownHeight === editedContainer.h) return;
    dispatch({
      type: 'UPDATE_ELEMENTS_SILENT',
      patches: { [editedContainer.id]: { h: grownHeight } },
    });
  }, [editedContainer, grownHeight, dispatch]);

  // Focus on the next frame, not synchronously. This effect runs inside React's flush of
  // the pointerdown that created the box — the browser then applies that mousedown's
  // default action, which moves focus to the document and blurs us straight back out.
  // The resulting blur commits an empty string, which deletes the element: the box
  // vanishes before a single keystroke lands. Deferring puts the focus after that.
  useLayoutEffect(() => {
    if (!el) return;
    const frame = requestAnimationFrame(() => {
      ref.current?.focus();
      ref.current?.select();
    });
    return () => cancelAnimationFrame(frame);
  }, [el?.id]); // eslint-disable-line react-hooks/exhaustive-deps -- refocus only when a different element enters edit mode

  if (!el || el.kind !== 'text') return null;
  const text = el as TextElement;
  const container = containerOf(state.elements, text.id);

  // Bound text is laid out against its shape: wrapped at the inner width and shifted for
  // vertical alignment, with the shape growing if the text outruns it. Free text keeps
  // the original behavior — maxWidth 0 means "don't wrap", so the box auto-grows to its
  // longest line and only breaks where the typist pressed Enter.
  function layoutFor(value: string) {
    if (!container) return null;
    return layoutBoundTextFor(
      // Measured against the height the shape had when this edit opened, not its current
      // one. The live-growth effect below mutates that height as you type, so laying out
      // against it would ratchet: the box could grow but never shrink back when you
      // delete a line.
      { ...container, h: baseRef.current?.h ?? container.h },
      { ...text, text: value },
      measurerFor(text),
    );
  }

  function commit(value: string) {
    const bound = layoutFor(value);
    if (bound && container) {
      dispatch({
        type: 'COMMIT_TEXT',
        text: value,
        lines: bound.lines,
        w: bound.w,
        h: bound.h,
        x: bound.x,
        y: bound.y,
        container: { id: container.id, h: bound.containerHeight },
      });
      return;
    }
    const layout = layoutText(value, 0, text.fontSize, measurerFor(text));
    dispatch({
      type: 'COMMIT_TEXT',
      text: value,
      lines: layout.lines,
      w: layout.w,
      h: layout.h,
    });
  }

  // Recomputed from the live draft on every keystroke, so a bound block stays vertically
  // aligned (and the box stays where it will end up) as lines are added and removed.
  const live = layoutFor(draft);
  const measure = measurerFor(text);
  const lines = live ? live.lines : draft.split('\n');
  const widest = lines.reduce((max, line) => Math.max(max, measure(line)), 0);
  const screen = sceneToScreen(state.viewport, live ? live.x : text.x, live ? live.y : text.y);

  return (
    <textarea
      ref={ref}
      value={draft}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={() => commit(draft)}
      onKeyDown={(e) => {
        // Escape discards a brand-new box entirely and reverts an edited one; Enter is
        // reserved for newlines, so cmd+Enter is the explicit "done".
        if (e.key === 'Escape') {
          e.preventDefault();
          dispatch({ type: 'CANCEL_TEXT' });
        } else if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
          e.preventDefault();
          commit(draft);
        }
        e.stopPropagation();
      }}
      spellCheck={false}
      className="absolute resize-none border-none bg-transparent p-0 outline-none"
      style={{
        left: screen.x,
        top: screen.y,
        transform: `scale(${state.viewport.zoom})`,
        transformOrigin: '0 0',
        font: fontString(text),
        lineHeight: TEXT_LINE_HEIGHT,
        // The same substitution the committed text uses, so the colour doesn't jump on commit.
        color: cssColor(labelStrokeFor(text, state.elements) ?? text.stroke),
        caretColor: 'var(--color-amber)',
        // Matches ElementView's textAnchor so the glyphs don't jump when the edit commits.
        textAlign: text.align === 'center' ? 'center' : 'left',
        // Bound text is fixed to the shape's inner width and wraps inside it; free text
        // sizes to its longest line and never wraps on its own.
        width: live ? live.w : Math.max(widest + text.fontSize * 0.6, text.fontSize * 2),
        height: lines.length * text.fontSize * TEXT_LINE_HEIGHT,
        overflow: 'hidden',
        whiteSpace: live ? 'pre-wrap' : 'pre',
        wordBreak: live ? 'break-word' : 'normal',
      }}
    />
  );
}
