import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { defineConfig } from 'vite';
import { cloudflare } from '@cloudflare/vite-plugin';
import { octane } from '@octanejs/vite-plugin';
import { uiDev } from './scripts/ui-dev.mjs';

const cloudBuild = process.env.ERICFEED_CLOUD_BUILD === '1';

export default defineConfig(({ command, mode }) => ({
  publicDir: 'web/public',
  server: {
    host: '127.0.0.1',
    port: mode === 'production-api' ? 5174 : 5173,
    strictPort: true,
    cors: false,
    fs: {
      deny: ['.env', '.env.*', '.dev.vars*', '*.{crt,pem,key,p12,pfx,cer,der}', '.npmrc', '.yarnrc.yml',
        '**/.git/**', '**/.ericfeed/**', '**/.cloudflare/**', '**/.cf/**',
        ...(command === 'serve' && process.env.ERICFEED_DATA ? [resolve(process.env.ERICFEED_DATA) + '/**'] : [])],
    },
  },
  plugins: [
    octane(),
    ...(cloudBuild ? [cloudflare()] : []),
    uiDev(mode === 'production-api'),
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
}));
