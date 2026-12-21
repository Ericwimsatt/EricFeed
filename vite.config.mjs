import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { defineConfig } from 'vite';
import { cloudflare } from '@cloudflare/vite-plugin';
import { octane } from '@octanejs/vite-plugin';

const cloudBuild = process.env.ERICFEED_CLOUD_BUILD === '1';

export default defineConfig({
  publicDir: 'web/public',
  plugins: [
    octane(),
    ...(cloudBuild ? [cloudflare()] : []),
    {
      name: 'offline-library-shell',
      apply: 'build',
      writeBundle(options, bundle) {
        if (!bundle['index.html']) return;
        const assets = ['/', '/manifest.webmanifest', '/icon.svg', '/icon-192.png', '/icon-512.png',
          '/apple-touch-icon.png', ...Object.keys(bundle).map(path => '/' + path)];
        const shell = readFileSync(resolve('web/sw.js'), 'utf8').replace('__APP_SHELL__', JSON.stringify(assets));
        writeFileSync(resolve(options.dir, 'sw.js'), shell);
      },
    },
  ],
  build: { outDir: 'dist', emptyOutDir: true },
});
