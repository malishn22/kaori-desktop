import type { ComponentType, Dispatch } from 'react';
import type { CanvasTool, SceneAction, SceneState } from 'kaori-core';
import { MAX_ZOOM, MIN_ZOOM } from 'kaori-core';
import {
  ArrowIcon,
  CursorIcon,
  EllipseIcon,
  EraserIcon,
  FrameIcon,
  HandIcon,
  ImageIcon,
  LineIcon,
  RedoIcon,
  ScribbleIcon,
  SquareIcon,
  TextIcon,
  UndoIcon,
} from './toolIcons';
import { OptionPanel, PanelButton } from './OptionPanel';
import { StylePanel } from './StylePanel';

type IconType = ComponentType<{ size?: number; className?: string }>;

const TOOLS: { tool: CanvasTool; label: string; key: string; Icon: IconType }[] = [
  { tool: 'select', label: 'select', key: 'V', Icon: CursorIcon },
  { tool: 'hand', label: 'pan', key: 'H', Icon: HandIcon },
  { tool: 'rect', label: 'rectangle', key: 'R', Icon: SquareIcon },
  { tool: 'ellipse', label: 'ellipse', key: 'O', Icon: EllipseIcon },
  { tool: 'line', label: 'line', key: 'L', Icon: LineIcon },
  { tool: 'arrow', label: 'arrow', key: 'A', Icon: ArrowIcon },
  { tool: 'draw', label: 'draw', key: 'D', Icon: ScribbleIcon },
  { tool: 'text', label: 'text', key: 'T', Icon: TextIcon },
  { tool: 'eraser', label: 'eraser', key: 'E', Icon: EraserIcon },
  { tool: 'frame', label: 'frame', key: 'F', Icon: FrameIcon },
];

type Props = {
  state: SceneState;
  dispatch: Dispatch<SceneAction>;
  size: { w: number; h: number };
  onPickImage: () => void;
};

// Floating panels over the surface rather than a bottom bar like the note/task editors:
// the drawing area is the content here, and a fixed bar would either shrink the canvas
// or put the tools a long pointer trip from the work. Everything wears OptionPanel;
// which style controls appear is StylePanel's business, not this component's.
export function CanvasToolbar({ state, dispatch, size, onPickImage }: Props) {
  const { viewport } = state;

  function zoomBy(factor: number) {
    dispatch({ type: 'ZOOM_AT', screen: { x: size.w / 2, y: size.h / 2 }, factor });
  }

  return (
    <>
      <div className="pointer-events-none absolute inset-x-0 top-3 flex justify-center">
        <OptionPanel className="pointer-events-auto flex items-center gap-0.5">
          {TOOLS.map(({ tool, label, key, Icon }) => (
            <button
              key={tool}
              onClick={() => dispatch({ type: 'SET_TOOL', tool })}
              title={`${label} (${key})`}
              aria-label={label}
              aria-pressed={state.tool === tool}
              className={`relative flex size-9 items-center justify-center rounded-lg transition-colors ${
                state.tool === tool
                  ? 'bg-paper2 text-amber'
                  : 'text-ink3 hover:bg-paper2 hover:text-ink'
              }`}
            >
              <Icon size={18} />
              {/* The binding, shown rather than hidden in a title tooltip — a shortcut
                  nobody can see is a shortcut nobody learns. */}
              <span
                aria-hidden
                className={`pointer-events-none absolute bottom-0.5 right-1 text-[9px] leading-none ${
                  state.tool === tool ? 'text-amber' : 'text-ink4'
                }`}
              >
                {key}
              </span>
            </button>
          ))}

          {/* An action, not a tool: there's nothing to arm, since choosing a file *is*
              the gesture. It never shows a pressed state, and it sits last so the digit
              shortcuts still line up with the tools. */}
          <button
            onClick={onPickImage}
            title="insert image (I)"
            aria-label="insert image"
            className="relative flex size-9 items-center justify-center rounded-lg text-ink3 transition-colors hover:bg-paper2 hover:text-ink"
          >
            <ImageIcon size={18} />
            <span
              aria-hidden
              className="pointer-events-none absolute bottom-0.5 right-1 text-[9px] leading-none text-ink4"
            >
              I
            </span>
          </button>
        </OptionPanel>
      </div>

      <StylePanel state={state} dispatch={dispatch} />

      <div className="absolute bottom-3 left-3 flex items-center gap-1">
        <OptionPanel className="flex items-center gap-0.5">
          <PanelButton
            onClick={() => zoomBy(1 / 1.2)}
            label="zoom out"
            disabled={viewport.zoom <= MIN_ZOOM}
          >
            −
          </PanelButton>
          <button
            onClick={() => dispatch({ type: 'SET_VIEWPORT', viewport: { ...viewport, zoom: 1 } })}
            title="reset zoom"
            className="min-w-12 px-1 text-xs tabular-nums text-ink3 transition-colors hover:text-ink"
          >
            {Math.round(viewport.zoom * 100)}%
          </button>
          <PanelButton
            onClick={() => zoomBy(1.2)}
            label="zoom in"
            disabled={viewport.zoom >= MAX_ZOOM}
          >
            +
          </PanelButton>
        </OptionPanel>
        <OptionPanel className="flex items-center gap-0.5">
          <PanelButton
            onClick={() => dispatch({ type: 'UNDO' })}
            label="undo"
            disabled={state.history.past.length === 0}
          >
            <UndoIcon size={15} />
          </PanelButton>
          <PanelButton
            onClick={() => dispatch({ type: 'REDO' })}
            label="redo"
            disabled={state.history.future.length === 0}
          >
            <RedoIcon size={15} />
          </PanelButton>
        </OptionPanel>
      </div>
    </>
  );
}
