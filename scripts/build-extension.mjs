import { cp, mkdir, rm } from 'node:fs/promises';
const output = new URL('../dist-extension/', import.meta.url);
await rm(output, { recursive: true, force: true });
await cp(new URL('../extension/', import.meta.url), output, { recursive: true });
await mkdir(new URL('homepage/assets/', output), { recursive: true });
for (const [source, destination] of [
  ['designs/app-theme.css','app-theme.css'],
  ['designs/homepage/assets/dm-sans.woff2','homepage/assets/dm-sans.woff2'],
  ['designs/homepage/assets/instrument-serif.woff2','homepage/assets/instrument-serif.woff2'],
  ['designs/homepage/assets/DM-Sans-OFL.txt','homepage/assets/DM-Sans-OFL.txt'],
  ['designs/homepage/assets/Instrument-Serif-OFL.txt','homepage/assets/Instrument-Serif-OFL.txt'],
  ['src/capture-page.mjs','capture-page.mjs'],
  ['web/public/icon.svg','icon.svg'],
]) await cp(new URL('../' + source, import.meta.url), new URL(destination, output));
