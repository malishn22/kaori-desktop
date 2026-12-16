type Props = {
  value: boolean;
  onChange: (value: boolean) => void;
  label?: string;
};

// No toggle-style control exists anywhere else in kaori-desktop yet (this is its first
// use, on the notifications row) — built as its own primitive since other toggle-shaped
// settings are a plausible near-future addition.
//
// The thumb's horizontal position is explicit (left-0.5 + translate-x-4), not left to
// the browser's implicit "static position" fallback for an unposition-anchored absolute
// child — that fallback is inconsistent enough across engines that the thumb rendered
// overlapping/poking out past the track's rounded edge. Track height/width (24×40) and
// thumb size (20px) are chosen so the 2px inset is exact on both sides in both states,
// no edge-case math. Also dropped the border and switched the "on" track fill from a
// too-subtle bg-amber/20 (reads as a muddy near-black tint against this app's dark
// background, not as clearly "lit") to bg-amber/40 for real contrast.
export function ToggleSwitch({ value, onChange, label }: Props) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={value}
      aria-label={label}
      onClick={() => onChange(!value)}
      className={`relative h-6 w-10 shrink-0 rounded-full transition-colors ${value ? 'bg-amber/40' : 'bg-paper2'}`}
    >
      <span
        className={`absolute top-0.5 left-0.5 size-5 rounded-full transition-transform ${
          value ? 'translate-x-4 bg-amber' : 'translate-x-0 bg-ink4'
        }`}
      />
    </button>
  );
}
