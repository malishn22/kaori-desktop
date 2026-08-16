type Props = {
  width?: number;
  className?: string;
};

// Ported from kaori-app's src/components/ui/primitives/Underline.tsx — a hand-drawn-
// style squiggle under page titles, instead of a straight CSS border-bottom. Uses
// currentColor + a text-* className (rather than mobile's useTheme()-sourced hex prop)
// to match how color is threaded through everywhere else in this codebase.
export function Underline({ width = 60, className = 'text-amber' }: Props) {
  return (
    <svg width={width} height={6} viewBox={`0 0 ${width} 6`} className={className}>
      <path
        d={`M2 4 Q${width / 2} 0 ${width - 2} 4`}
        stroke="currentColor"
        strokeWidth="1.6"
        fill="none"
        strokeLinecap="round"
        opacity={0.7}
      />
    </svg>
  );
}
