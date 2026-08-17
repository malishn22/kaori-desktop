import type { Dispatch } from 'react';
import type {
  CanvasElement,
  ContainerElement,
  ElementKind,
  ElementStyle,
  ReorderMode,
  SceneAction,
  SceneState,
  TextElement,
} from 'kaori-core';
import {
  ARROW_ROUTES,
  DASH_STYLES,
  FONT_SIZES,
  TEXT_ALIGNS,
  VERTICAL_ALIGNS,
  boundTextOf,
  containerOf,
  dashArrayFor,
  isContainer,
  layoutBoundText,
  layoutText,
  reorder,
  stylePatchFor,
  styleFieldsFor,
} from 'kaori-core';
import { OptionPanel, PanelButton, PanelGroup, PanelSegment, PanelSwatch } from './OptionPanel';
import { FILL_TOKENS, STROKE_TOKENS, STROKE_WIDTHS } from './colors';
import { measurerFor } from './measureText';
import {
  BringForwardIcon,
  BringToFrontIcon,
  SendBackwardIcon,
  SendToBackIcon,
} from './toolIcons';
import { TrashIcon } from '../../assets/icons';

type Props = {
  state: SceneState;
  dispatch: Dispatch<SceneAction>;
};

type StyleKey = keyof ElementStyle;

// Every element kind that is also a tool. `image` is deliberately absent: it's inserted
// by an action, never armed as a mode.
const ELEMENT_TOOLS = ['rect', 'ellipse', 'line', 'arrow', 'draw', 'text'] as const;

// Fields that belong to a text element rather than the shape around it. When a labelled
// shape is selected the panel shows both sets, and these are the ones routed to the
// label — otherwise picking a stroke color would recolor the label along with the border.
const TEXT_FIELDS: StyleKey[] = ['fontSize', 'fontFamily', 'align', 'verticalAlign'];

// Ordered front-to-back so the row reads top-of-the-stack on the left. The shortcut is in
// the tooltip because these four are the least self-evident controls in the panel.
const LAYER_OPS: { mode: ReorderMode; label: string; Icon: typeof BringForwardIcon }[] = [
  { mode: 'front', label: 'bring to front (⌘])', Icon: BringToFrontIcon },
  { mode: 'forward', label: 'bring forward (])', Icon: BringForwardIcon },
  { mode: 'backward', label: 'send backward ([)', Icon: SendBackwardIcon },
  { mode: 'back', label: 'send to back (⌘[)', Icon: SendToBackIcon },
];

function isElementTool(tool: SceneState['tool']): tool is (typeof ELEMENT_TOOLS)[number] {
  return (ELEMENT_TOOLS as readonly string[]).includes(tool);
}

// Would this op actually move anything? Answered by running the real reorder and
// comparing, rather than reimplementing "is it already at the end" — the group logic
// (a shape and its label count as one unit) would be easy to get subtly wrong twice.
function canReorder(
  elements: SceneState['elements'],
  ids: string[],
  mode: ReorderMode,
): boolean {
  if (ids.length === 0) return false;
  const next = reorder(elements, ids, mode);
  return next.some((el, i) => el !== elements[i]);
}

// Which shape controls to show. Mixed selections show the *intersection* of their kinds'
// fields, so a control can never edit something it doesn't apply to.
function shapeFields(kinds: ElementKind[]): StyleKey[] {
  if (kinds.length === 0) return [];
  const [first, ...rest] = kinds;
  let fields = styleFieldsFor(first);
  for (const kind of rest) {
    const next = styleFieldsFor(kind);
    fields = fields.filter((f) => next.includes(f));
  }
  return fields;
}

export function StylePanel({ state, dispatch }: Props) {
  const selected = state.elements.filter((el) => state.selectedIds.includes(el.id));
  const kinds = selected.length
    ? [...new Set(selected.map((el) => el.kind))]
    : isElementTool(state.tool)
      ? [state.tool]
      : [];

  // A shape's label is never selectable on its own — hit-testing skips bound text — so
  // selecting the shape is how you reach its text controls. Only for a single selection:
  // showing font controls for a mixed bag of shapes would be guessing which label they
  // mean.
  const container: ContainerElement | null =
    selected.length === 1 && isContainer(selected[0]) ? selected[0] : null;
  const label = container ? boundTextOf(state.elements, container.id) : null;
  const freeText = selected.length === 1 && selected[0].kind === 'text' ? selected[0] : null;
  const textTarget: TextElement | null = label ?? freeText;

  // While a text edit is open, the color swatches recolor the *text* rather than the
  // shape around it. Without this a label inside a shape would have no reachable color
  // control at all — selecting the shape targets its border, and the label can't be
  // selected on its own.
  const editingText = state.textEdit
    ? ((state.elements.find(
        (el) => el.id === state.textEdit?.id && el.kind === 'text',
      ) as TextElement | undefined) ?? null)
    : null;

  const fields = new Set<StyleKey>(shapeFields(kinds));
  if (label) for (const f of styleFieldsFor('text')) fields.add(f);
  // Alignment needs a box to align within. Standalone text auto-grows to its longest
  // line, so both controls would be no-ops there — they appear only for text inside a
  // shape, which is the case where the shape supplies the box.
  if (!label) {
    fields.delete('align');
    fields.delete('verticalAlign');
  }

  const showLayers = selected.length > 0;
  if (fields.size === 0 && !showLayers) return null;

  // Current values: from the selection when there is one (what you're editing), otherwise
  // from the defaults (what you're about to draw). Text fields read from the label.
  const source: ElementStyle = {
    ...state.style,
    ...(selected.length ? pickStyle(selected[0]) : {}),
    ...(textTarget ? pickTextStyle(textTarget) : {}),
    // Mid-edit, the swatches should show the text's color, since that's what they'd set.
    ...(editingText ? { stroke: editingText.stroke } : {}),
  };

  function apply(patch: Partial<ElementStyle>) {
    dispatch({ type: 'SET_STYLE', patch });

    const keys = Object.keys(patch) as StyleKey[];
    const isTextChange =
      keys.some((k) => TEXT_FIELDS.includes(k)) || (editingText !== null && keys.includes('stroke'));
    const target = editingText ?? textTarget;
    const targets: CanvasElement[] = isTextChange ? (target ? [target] : []) : selected;
    if (targets.length === 0) return;

    const patches: Record<string, Partial<CanvasElement>> = {};
    for (const el of targets) {
      const narrowed = stylePatchFor(el, patch);
      if (Object.keys(narrowed).length === 0) continue;

      if (el.kind !== 'text') {
        // Safe by construction: stylePatchFor only returns keys this kind declares, but
        // TS can't see that through the CanvasElement union.
        patches[el.id] = narrowed as Partial<CanvasElement>;
        continue;
      }

      // Font size and alignment change the element's geometry, so the text is re-measured
      // here — the reducer has no measurer, which is why UPDATE_ELEMENTS takes finished
      // patches rather than a style change.
      const next = { ...el, ...narrowed } as TextElement;
      const owner = containerOf(state.elements, el.id);
      if (owner) {
        const laid = layoutBoundText(
          owner,
          next.text,
          next.fontSize,
          next.align,
          next.verticalAlign ?? 'middle',
          measurerFor(next),
        );
        patches[el.id] = {
          ...narrowed,
          lines: laid.lines,
          x: laid.x,
          y: laid.y,
          w: laid.w,
          h: laid.h,
        } as Partial<CanvasElement>;
        // A larger font can outgrow the shape, so the container moves in the same patch
        // and the whole change stays one undo step.
        if (laid.containerHeight !== owner.h) {
          patches[owner.id] = { h: laid.containerHeight } as Partial<CanvasElement>;
        }
      } else {
        const laid = layoutText(next.text, 0, next.fontSize, measurerFor(next));
        patches[el.id] = {
          ...narrowed,
          lines: laid.lines,
          w: laid.w,
          h: laid.h,
        } as Partial<CanvasElement>;
      }
    }
    dispatch({ type: 'UPDATE_ELEMENTS', patches });
  }

  const colorLabel =
    editingText || (kinds.length === 1 && kinds[0] === 'text') ? 'text color' : 'stroke';

  return (
    <OptionPanel className="absolute left-3 top-1/2 -translate-y-1/2 p-2">
      {fields.has('stroke') && (
        <PanelGroup label={colorLabel}>
          {STROKE_TOKENS.map((token) => (
            <PanelSwatch
              key={token}
              token={token}
              active={source.stroke === token}
              onClick={() => apply({ stroke: token })}
            />
          ))}
        </PanelGroup>
      )}

      {fields.has('fill') && (
        <PanelGroup label="fill">
          {FILL_TOKENS.map((token) => (
            <PanelSwatch
              key={token ?? 'none'}
              token={token}
              active={source.fill === token}
              onClick={() => apply({ fill: token })}
            />
          ))}
        </PanelGroup>
      )}

      {fields.has('strokeWidth') && (
        <PanelGroup label="width">
          <PanelSegment
            options={STROKE_WIDTHS}
            value={source.strokeWidth}
            onSelect={(width) => apply({ strokeWidth: width })}
            labelFor={(width) => `stroke width ${width}`}
            render={(width, active) => (
              <span
                className="block w-4 rounded-full"
                style={{
                  height: Math.min(width, 6),
                  background: active ? 'var(--color-amber)' : 'var(--color-ink3)',
                }}
              />
            )}
          />
        </PanelGroup>
      )}

      {fields.has('dash') && (
        <PanelGroup label={kinds.every((k) => k === 'rect' || k === 'ellipse') ? 'border' : 'line'}>
          <PanelSegment
            options={DASH_STYLES}
            value={source.dash}
            onSelect={(dash) => apply({ dash })}
            labelFor={(dash) => dash}
            render={(dash, active) => (
              <svg width={20} height={8} viewBox="0 0 20 8" aria-hidden>
                <line
                  x1={1}
                  y1={4}
                  x2={19}
                  y2={4}
                  stroke={active ? 'var(--color-amber)' : 'var(--color-ink3)'}
                  strokeWidth={2}
                  strokeLinecap="round"
                  strokeDasharray={dashArrayFor(dash, 2)}
                />
              </svg>
            )}
          />
        </PanelGroup>
      )}

      {fields.has('route') && (
        <PanelGroup label="arrow">
          <PanelSegment
            options={ARROW_ROUTES}
            value={source.route}
            onSelect={(route) => apply({ route })}
            labelFor={(route) => `${route} arrow`}
            render={(route, active) => (
              <svg width={20} height={14} viewBox="0 0 20 14" aria-hidden>
                <path
                  // The glyph is the route itself: a diagonal run, or a right-angle one.
                  d={route === 'straight' ? 'M2 12L15 3' : 'M2 12H9V4H15'}
                  fill="none"
                  stroke={active ? 'var(--color-amber)' : 'var(--color-ink3)'}
                  strokeWidth={1.5}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
                <path
                  d={route === 'straight' ? 'M11 3h4v4' : 'M13 2l2.5 2L13 6'}
                  fill="none"
                  stroke={active ? 'var(--color-amber)' : 'var(--color-ink3)'}
                  strokeWidth={1.5}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            )}
          />
        </PanelGroup>
      )}

      {fields.has('fontSize') && (
        <PanelGroup label="size">
          <PanelSegment
            options={FONT_SIZES}
            value={FONT_SIZES.find((s) => s.value === source.fontSize) ?? FONT_SIZES[1]}
            onSelect={(size) => apply({ fontSize: size.value })}
            labelFor={(size) => `font size ${size.label}`}
            render={(size) => <span className="text-[11px] font-medium">{size.label}</span>}
          />
        </PanelGroup>
      )}

      {fields.has('align') && (
        <PanelGroup label="align">
          <PanelSegment
            options={TEXT_ALIGNS}
            value={source.align}
            onSelect={(align) => apply({ align })}
            labelFor={(align) => `align ${align}`}
            render={(align, active) => (
              <span className="flex w-4 flex-col gap-[3px]">
                {[1, 0.6, 0.85].map((w, i) => (
                  <span
                    key={i}
                    className="block h-px"
                    style={{
                      width: `${w * 100}%`,
                      alignSelf: align === 'center' ? 'center' : 'flex-start',
                      background: active ? 'var(--color-amber)' : 'var(--color-ink3)',
                    }}
                  />
                ))}
              </span>
            )}
          />
        </PanelGroup>
      )}

      {fields.has('verticalAlign') && (
        <PanelGroup label="position">
          <PanelSegment
            options={VERTICAL_ALIGNS}
            value={source.verticalAlign}
            onSelect={(verticalAlign) => apply({ verticalAlign })}
            labelFor={(v) => `align ${v}`}
            render={(v, active) => (
              <span className="flex h-4 w-4 flex-col justify-center">
                <span
                  className="block h-[3px] w-full rounded-sm"
                  style={{
                    marginTop: v === 'top' ? 0 : 'auto',
                    marginBottom: v === 'bottom' ? 0 : 'auto',
                    background: active ? 'var(--color-amber)' : 'var(--color-ink3)',
                  }}
                />
              </span>
            )}
          />
        </PanelGroup>
      )}

      {showLayers && (
        <PanelGroup label="layer">
          {LAYER_OPS.map(({ mode, label: opLabel, Icon }) => (
            <PanelButton
              key={mode}
              onClick={() => dispatch({ type: 'REORDER', mode })}
              label={opLabel}
              // Greyed out when the selection is already at that end of the stack. The
              // op is a no-op there by design (it doesn't even take an undo step), and a
              // live button that visibly does nothing reads as broken.
              disabled={!canReorder(state.elements, state.selectedIds, mode)}
            >
              <Icon size={15} />
            </PanelButton>
          ))}
        </PanelGroup>
      )}

      {selected.length > 0 && (
        <button
          onClick={() => dispatch({ type: 'DELETE_SELECTED' })}
          className="mt-2 flex w-full items-center justify-center gap-1.5 rounded py-1 text-xs text-ink3 transition-colors hover:bg-paper2 hover:text-ink"
        >
          <TrashIcon size={14} />
          delete
        </button>
      )}
    </OptionPanel>
  );
}

// The style-shaped subset of a concrete element, used to show the selection's current
// values in the controls. Reads through the union with a widened view rather than
// branching per kind — absent fields fall back to the defaults.
function pickStyle(el: CanvasElement): Partial<ElementStyle> {
  return {
    stroke: el.stroke,
    fill: el.fill,
    strokeWidth: el.strokeWidth,
    dash: el.dash ?? 'solid',
    ...(el.kind === 'arrow' ? { route: el.route ?? 'straight' } : {}),
  };
}

function pickTextStyle(el: TextElement): Partial<ElementStyle> {
  return {
    fontSize: el.fontSize,
    fontFamily: el.fontFamily,
    align: el.align,
    verticalAlign: el.verticalAlign ?? 'middle',
  };
}
