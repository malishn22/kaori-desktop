import type { ColorToken } from 'kaori-core';

// Scenes store theme tokens, not hex. Resolving them to `var(--color-*)` rather than to
// concrete values is what makes an existing drawing re-color when the tone/accent
// changes: useSettings rewrites those same custom properties on <html>, and every SVG
// node referencing them repaints with no work from us.
export function cssColor(token: ColorToken): string {
  return token.startsWith('custom:') ? token.slice('custom:'.length) : `var(--color-${token})`;
}

// The stroke palette offered in the toolbar. Restricted to theme tokens on purpose —
// picking an arbitrary color would produce a canvas that clashes with every tone but the
// one it was drawn in.
export const STROKE_TOKENS: ColorToken[] = ['ink', 'ink3', 'amber', 'cream'];

// Fills include a null "no fill" option, which is also the default: an outlined shape
// lets you click through to whatever sits inside it (see hitTest in kaori-core).
export const FILL_TOKENS: (ColorToken | null)[] = [null, 'paper2', 'ink4', 'amber'];

export const STROKE_WIDTHS = [1, 2, 4, 8];
