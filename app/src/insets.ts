// Safe areas on Android. The app draws edge to edge (behind the status and navigation bars),
// and Android's WebView does not reliably report `env(safe-area-inset-*)` for those bars, so
// MainActivity.kt hands the insets over itself: `KaoriInsets.get()` on load, then a call to
// `__kaoriInsets` on every change (rotation, the keyboard opening — the bottom one is 0 while
// it is up, since the WebView then ends above it). They become `--inset-*` CSS variables,
// which `--safe-*` in index.css combines with `env()`. Off Android nothing is set.

type Insets = { top: number; right: number; bottom: number; left: number };

declare global {
  interface Window {
    KaoriInsets?: { get(): string };
    __kaoriInsets?: (insets: Insets) => void;
  }
}

function apply(insets: Insets) {
  const root = document.documentElement.style;
  for (const side of ['top', 'right', 'bottom', 'left'] as const) {
    root.setProperty(`--inset-${side}`, `${insets[side]}px`);
  }
}

window.__kaoriInsets = apply;
try {
  const now = window.KaoriInsets?.get();
  if (now) apply(JSON.parse(now) as Insets);
} catch {
  // Not on Android, or no insets yet: the next push sets them.
}

export {};
