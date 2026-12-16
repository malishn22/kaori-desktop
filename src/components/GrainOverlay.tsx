// Ported from kaori-app's src/components/ui/primitives/GrainOverlay.tsx — a real tiled
// texture image (public/textures/grain.png, the same file mobile bundles), not a CSS
// filter. Composited at 4% opacity, absolutely positioned to cover the parent, which
// must itself be `relative overflow-hidden` for this to clip correctly.
export function GrainOverlay() {
  return (
    <div
      className="pointer-events-none absolute inset-0 opacity-[0.04]"
      style={{ backgroundImage: "url('/textures/grain.png')", backgroundRepeat: 'repeat' }}
    />
  );
}
