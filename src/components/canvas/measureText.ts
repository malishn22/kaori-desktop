import type { MeasureText, TextElement } from 'kaori-core';

// Exact text measurement via an offscreen 2D context. This is the injected `measure`
// that kaori-core's wrapText/layoutText take — the wrapping algorithm is shared, only
// the measurement is platform-specific (mobile estimates from a width table instead,
// since RN has no synchronous measure API).

let ctx: CanvasRenderingContext2D | null = null;
const cache = new Map<string, number>();

function context(): CanvasRenderingContext2D | null {
  if (!ctx) {
    ctx = document.createElement('canvas').getContext('2d');
  }
  return ctx;
}

export function fontString(el: Pick<TextElement, 'fontSize' | 'fontFamily'>): string {
  // Matches how the app renders text elsewhere: Kalam is only ever used bold
  // (`font-kalam font-bold`), so measuring it at 400 would come up short on every line.
  return el.fontFamily === 'hand'
    ? `700 ${el.fontSize}px Kalam, cursive`
    : `${el.fontSize}px Geist, sans-serif`;
}

export function measurerFor(el: Pick<TextElement, 'fontSize' | 'fontFamily'>): MeasureText {
  const font = fontString(el);
  return (text: string) => {
    const key = `${font}|${text}`;
    const hit = cache.get(key);
    if (hit !== undefined) return hit;
    const c = context();
    if (!c) {
      // No 2D context (shouldn't happen in the WebView, but the API is nullable) —
      // fall back to a crude per-character estimate so text still wraps somewhere
      // sensible rather than running off to infinity.
      return text.length * el.fontSize * 0.5;
    }
    c.font = font;
    const width = c.measureText(text).width;
    cache.set(key, width);
    return width;
  };
}

// Kalam and Geist are loaded with font-display: swap, so anything measured before they
// arrive is silently measured against the fallback face — text committed during those
// first frames would wrap at the wrong width. Callers re-run their layout when this
// fires.
let fontsReady = typeof document === 'undefined' || document.fonts?.status === 'loaded';

export function areFontsReady(): boolean {
  return fontsReady;
}

export function onFontsReady(callback: () => void): () => void {
  if (fontsReady) return () => {};
  let active = true;
  void document.fonts.ready.then(() => {
    fontsReady = true;
    cache.clear();
    if (active) callback();
  });
  return () => {
    active = false;
  };
}
