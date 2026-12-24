type Palette = { accent: string; tint: string };

const defaultPalette = { accent: '#115515', tint: '#d6f4d2' };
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

function hasReadableContrast({ accent, tint }: Palette) {
  return contrast(accent, '#f8f7f3') >= 4.5
    && contrast('#282839', tint) >= 4.5
    && contrast(accent, tint) >= 4.5;
}

export function readPalette(): Palette {
  try {
    const stored = JSON.parse(localStorage.getItem(storageKey) ?? 'null');
    const hex = /^#[0-9a-f]{6}$/i;
    if (typeof stored?.accent === 'string' && typeof stored?.tint === 'string'
      && hex.test(stored.accent) && hex.test(stored.tint) && hasReadableContrast(stored)) return stored;
  } catch {}
  return defaultPalette;
}

export function applyPalette(palette: Palette) {
  document.documentElement.style.setProperty('--accent', palette.accent);
  document.documentElement.style.setProperty('--tint', palette.tint);
}
