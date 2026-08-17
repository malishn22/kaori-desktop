import type { ComponentType, SVGProps } from 'react';
import CircleSvg from './circle.svg?react';
import DotLineSvg from './dotline.svg?react';
import NumberedListSvg from './numberedlist.svg?react';
import StrikethroughSvg from './strikethrough.svg?react';
import CheckSvg from './check.svg?react';
import TaskSvg from './task.svg?react';
import FolderSvg from './folder.svg?react';
import RepeatSvg from './repeat.svg?react';
import GearSvg from './gear.svg?react';
import TrashSvg from './trash.svg?react';
import PenSvg from './pen.svg?react';
import ChevSvg from './chev.svg?react';
import PlusSvg from './plus.svg?react';
import MicSvg from './mic.svg?react';
import MoreSvg from './more.svg?react';

// Mirrors kaori-app's assets/icons/index.tsx icon(SvgComponent, defaultSize) factory,
// adapted for DOM SVG: instead of react-native-svg's special `color` prop, these accept
// a `className` — the SVGs use stroke/fill="currentColor" so a Tailwind text-* class
// (e.g. `text-amber`) on the wrapper resolves it, same visual result, idiomatic here.
type IconProps = { size?: number; className?: string };

function icon(Svg: ComponentType<SVGProps<SVGSVGElement>>, defaultSize: number) {
  return function Icon({ size = defaultSize, className }: IconProps) {
    return <Svg width={size} height={size} className={className} />;
  };
}

export const CircleIcon = icon(CircleSvg, 18);
export const DotLineIcon = icon(DotLineSvg, 20);
export const NumberedListIcon = icon(NumberedListSvg, 20);
export const StrikethroughIcon = icon(StrikethroughSvg, 16);
export const CheckIcon = icon(CheckSvg, 16);
export const TaskIcon = icon(TaskSvg, 20);
export const FolderIcon = icon(FolderSvg, 20);
export const RoutineIcon = icon(RepeatSvg, 20);
export const SettingsIcon = icon(GearSvg, 20);
export const TrashIcon = icon(TrashSvg, 18);
export const EditIcon = icon(PenSvg, 18);
export const ChevronIcon = icon(ChevSvg, 18);
export const PlusIcon = icon(PlusSvg, 18);
export const MicIcon = icon(MicSvg, 20);
export const MoreIcon = icon(MoreSvg, 20);

// Also hand-written rather than file-backed: the sidebar's canvas entry needs a glyph
// that reads as "drawing surface" (a framed sheet with a stroke across it), and there's
// no existing .svg in this folder close enough to reuse. Same currentColor convention as
// the factory-built icons above.
export function CanvasIcon({ size = 20, className }: { size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" className={className}>
      <g fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round">
        <rect x={3.5} y={4.5} width={17} height={15} rx={2.5} />
        <path d="M7 15c1.6-4 3-5.5 4-4s-.5 5 1 5.5 2.5-2.5 3-4.5" />
      </g>
    </svg>
  );
}

// Not built through the icon() factory like the others above — needs a `filled` prop
// (solid amber when pinned vs. outline otherwise), mirroring kaori-app's
// assets/icons/index.tsx BookmarkIcon which takes an explicit fill instead of deriving
// it from currentColor alone.
export function BookmarkIcon({
  size = 16,
  className,
  filled = false,
}: {
  size?: number;
  className?: string;
  filled?: boolean;
}) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" className={className}>
      <path
        d="M6 4h12v17l-6-4-6 4V4z"
        fill={filled ? 'currentColor' : 'none'}
        stroke="currentColor"
        strokeWidth={1.4}
        strokeLinejoin="round"
      />
    </svg>
  );
}
