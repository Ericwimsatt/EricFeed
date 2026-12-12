export type Palette = { accent: string; tint: string };

export const palettes = [
  { name: 'Evergreen', accent: '#115515', tint: '#d6f4d2' },
  { name: 'Terracotta', accent: '#8a4433', tint: '#f4e3d9' },
  { name: 'Ink Blue', accent: '#285574', tint: '#e2edf5' },
  { name: 'Original', accent: '#414a80', tint: '#eeeff4' },
];

const defaultPalette = palettes[0];
const storageKey = 'ericfeed-appearance';

function luminance(hex: string) {
  const rgb = [1, 3, 5].map(offset => {
    const channel = Number.parseInt(hex.slice(offset, offset + 2), 16) / 255;
    return channel <= .04045 ? channel / 12.92 : ((channel + .055) / 1.055) ** 2.4;
  });
  return .2126 * rgb[0] + .7152 * rgb[1] + .0722 * rgb[2];
}

function contrast(first: string, second: string) {
  const a = luminance(first) + .05;
  const b = luminance(second) + .05;
  return Math.max(a, b) / Math.min(a, b);
}

export function paletteIssue({ accent, tint }: Palette) {
  if (contrast(accent, '#f8f7f3') < 4.5) return 'Choose a darker accent for readable links and buttons.';
  if (contrast('#282839', tint) < 4.5 || contrast(accent, tint) < 4.5) {
    return 'Choose a lighter highlight or a darker accent for readable text on the highlight.';
  }
  return '';
}

export function readPalette(): Palette {
  try {
    const stored = JSON.parse(localStorage.getItem(storageKey) ?? 'null');
    const hex = /^#[0-9a-f]{6}$/i;
    if (typeof stored?.accent === 'string' && typeof stored?.tint === 'string'
      && hex.test(stored.accent) && hex.test(stored.tint) && !paletteIssue(stored)) return stored;
  } catch {}
  return defaultPalette;
}

export function applyPalette(palette: Palette, target = document.documentElement) {
  target.style.setProperty('--accent', palette.accent);
  target.style.setProperty('--tint', palette.tint);
}

export function savePalette(palette: Palette) {
  localStorage.setItem(storageKey, JSON.stringify(palette));
  applyPalette(palette);
}
