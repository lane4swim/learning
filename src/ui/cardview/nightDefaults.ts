// D-77: in night mode, a card whose own CSS leaves it light (the stock note types of §8.7 set a
// white background and black text) takes the app's colours; a deck that styles its night mode
// keeps its own. Decided from the colours the card root actually computes to, so night rules
// written with custom properties, `body.nightMode` or `.card.nightMode` all count.

/** The class that applies the app's night colours to the card root (see shadowCss.ts). */
export const NIGHT_DEFAULT_CLASS = 'recall-night-default';

export interface Rgba {
  r: number;
  g: number;
  b: number;
  a: number;
}

/** A computed `rgb()`/`rgba()` colour (comma or space syntax); anything else is null. */
export function parseCssColor(value: string): Rgba | null {
  const match = /^rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)(?:\s*[,/]\s*([\d.]+%?))?\s*\)$/i.exec(value.trim());
  if (!match) return null;
  const alpha = match[4];
  const a = alpha === undefined ? 1 : alpha.endsWith('%') ? Number(alpha.slice(0, -1)) / 100 : Number(alpha);
  return { r: Number(match[1]), g: Number(match[2]), b: Number(match[3]), a };
}

function luminance({ r, g, b }: Rgba): number {
  const lin = (c: number) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}

/** True when a night-mode card would stay light: an opaque light background, or dark text on none. */
export function needsNightDefaults(background: string, color: string): boolean {
  const bg = parseCssColor(background);
  const fg = parseCssColor(color);
  if (bg && bg.a >= 0.5) return luminance(bg) > 0.4;
  if (bg && fg) return luminance(fg) < 0.2;
  return false;
}

/** Adds or removes NIGHT_DEFAULT_CLASS on the card root after its styles are attached. */
export function applyNightDefaults(root: HTMLElement, nightMode: boolean): void {
  root.classList.remove(NIGHT_DEFAULT_CLASS);
  if (!nightMode) return;
  const view = root.ownerDocument.defaultView;
  if (!view) return;
  const style = view.getComputedStyle(root);
  if (needsNightDefaults(style.backgroundColor, style.color)) root.classList.add(NIGHT_DEFAULT_CLASS);
}
