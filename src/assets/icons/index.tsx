import type { ComponentType, SVGProps } from 'react';
import CircleSvg from './circle.svg?react';
import DotLineSvg from './dotline.svg?react';
import NumberedListSvg from './numberedlist.svg?react';
import StrikethroughSvg from './strikethrough.svg?react';
import CheckSvg from './check.svg?react';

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
