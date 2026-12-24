import { createHash } from 'node:crypto';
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
        const page = bundle['index.html'];
        if (mode === 'android' || page?.type !== 'asset') return;
        const publicFiles = ['manifest.webmanifest', 'icon.svg', 'icon-192.png', 'icon-512.png', 'apple-touch-icon.png'];
        const assets = ['/', ...publicFiles.map(path => '/' + path), ...Object.keys(bundle)
          .filter(path => path.startsWith('assets/') && !path.endsWith('.map')).sort().map(path => '/' + path)];
        const template = readFileSync(resolve('web/sw.js'), 'utf8');
        const version = createHash('sha256').update(template).update(page.source).update(JSON.stringify(assets));
        for (const path of publicFiles) version.update(readFileSync(resolve('web/public', path)));
        const source = template.replace('__APP_SHELL__', JSON.stringify(assets))
          .replace('__CACHE_VERSION__', JSON.stringify(version.digest('hex').slice(0, 16)));
        writeFileSync(resolve(options.dir, 'sw.js'), source);
      },
    },
  ],
  build: { outDir: 'dist', emptyOutDir: true },
}));
