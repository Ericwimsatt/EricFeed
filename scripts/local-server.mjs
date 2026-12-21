import { createServer } from 'node:http';
import { createReadStream } from 'node:fs';
import { readFile, stat } from 'node:fs/promises';
import { Readable } from 'node:stream';
import { resolve, extname, sep } from 'node:path';
import worker from '../src/server/worker.mjs';
import { initProfile, localStorage } from './local-storage.mjs';
import { requestFromNode, sendResponse } from './http.mjs';

const root = resolve('dist');
const env = localStorage(process.env.ERICFEED_DATA);
const types = {
  '.html': 'text/html; charset=UTF-8', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2',
  '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.svg': 'image/svg+xml', '.png': 'image/png',
};
env.LOCAL_ONLY = true;
env.ASSETS = {
  async fetch(request) {
    const pathname = decodeURIComponent(new URL(request.url).pathname);
    if (pathname === '/_capture-source') return new Response(
      await readFile(new URL('../src/capture-page.mjs', import.meta.url)), { headers: { 'Content-Type': 'text/plain' } });
    const file = resolve(root, pathname === '/' ? 'index.html' : '.' + pathname);
    if (!file.startsWith(root + sep) || !(await stat(file).catch(() => null))?.isFile()) return new Response('Build the web app with npm run build.', { status: 404 });
    return new Response(Readable.toWeb(createReadStream(file)), { headers: {
      'Content-Type': types[extname(file)] ?? 'application/octet-stream',
      'X-Content-Type-Options': 'nosniff',
    } });
  },
};
await initProfile(env);
const port = Number(process.env.PORT ?? 4173);
const origin = 'http://127.0.0.1:' + port;
createServer(async (incoming, outgoing) => {
  try {
    if (![new URL(origin).host, 'localhost:' + port].includes(incoming.headers.host)) {
      outgoing.writeHead(403).end();
      return;
    }
    const request = requestFromNode(origin, incoming);
    const response = await worker.fetch(request, env, { waitUntil: work => work.catch(console.error) });
    await sendResponse(response, outgoing);
  } catch (error) {
    console.error(error.message);
    if (outgoing.headersSent || outgoing.destroyed) outgoing.destroy();
    else outgoing.writeHead(500).end();
  }
}).listen(port, '127.0.0.1', () => console.log('EricFeed at ' + origin));
