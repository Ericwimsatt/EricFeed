import { importArticle, sources, startImport } from './importer.mjs';
import { getManifest, listLibrary, moveFavoriteToTop, prepare, putFavorite, putProgress, saveCapture } from './library.mjs';
import { articleIdFromPath } from '../article-route.mjs';

const json = (value, status = 200) => Response.json(value, { status, headers: { 'Cache-Control': 'no-store' } });
async function input(request, limit = 4_000_000) {
  const reader = request.body?.getReader();
  if (!reader) throw new TypeError('Missing request body');
  const decoder = new TextDecoder();
  let bytes = 0;
  let body = '';
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    bytes += value.length;
    if (bytes > limit) {
      await reader.cancel();
      throw new TypeError('Request body is too large');
    }
    body += decoder.decode(value, { stream: true });
  }
  return JSON.parse(body + decoder.decode());
}

export async function handleRequest(request, env, ctx) {
  const url = new URL(request.url);
  const { pathname } = url;
  const post = request.method === 'POST';
  if ((request.method === 'GET' || request.method === 'HEAD') && (articleIdFromPath(pathname)
    || /^\/(?:continue-reading|favorites|recently-added|reading-history|publications\/[^/]+)$/.test(pathname))) {
    return env.ASSETS.fetch(new Request(new URL('/', url), request));
  }
  if (!pathname.startsWith('/api/')) return env.ASSETS.fetch(request);
  const origin = request.headers.get('origin');
  const extensionSave = /^chrome-extension:\/\/[a-p]{32}$/.test(origin ?? '')
    && ['/api/capture', '/api/publication'].includes(pathname);
  if (post && origin && origin !== url.origin && !extensionSave) return json({ error: 'Invalid request origin' }, 403);
  if (pathname === '/api/library' && !post) return json({ items: await listLibrary(env) });
  if (pathname === '/api/capture' && post) {
    const capture = await input(request);
    const publicationCapture = capture.captureMode === 'publication';
    return json(await saveCapture(env, capture, {
      reason: capture.reason,
      favorite: capture.captureMode === 'article',
      evidence: publicationCapture ? 'validated_full_text_source' : undefined,
      publicationCapture,
    }));
  }
  if (pathname === '/api/import' && post) {
    const { links } = await input(request, 32_000);
    if (!Array.isArray(links) || !links.length || links.length > 40) throw new TypeError('Enter 1–40 URLs');
    const results = [];
    for (const url of links) {
      try { results.push(await importArticle(env, { url })); }
      catch { results.push({ status: 'failed', reasonCode: 'invalid_url' }); }
    }
    return json({ results });
  }
  if (pathname === '/api/publication' && post) {
    const { links, publication, requestId } = await input(request, 150_000);
    if (!Array.isArray(links) || !links.length || links.length > 40 || typeof requestId !== 'string') throw new TypeError('No usable publication links');
    const results = [];
    for (const [index, item] of links.entries()) {
      results.push(await importArticle(env, { ...item, publication, requestId: requestId + ':' + index }, { allowFetch: false }));
    }
    return json({ results });
  }
  if (pathname === '/api/sources') {
    if (post) {
      const { sourceId, enabled } = await input(request, 2048);
      if (!sources.some(source => source.id === sourceId) || typeof enabled !== 'boolean') throw new TypeError('Invalid source');
      await prepare(env, `INSERT INTO feed_sources (source_id,enabled) VALUES (?,?)
        ON CONFLICT(source_id) DO UPDATE SET enabled=excluded.enabled`, sourceId, Number(enabled)).run();
    }
    const { results } = await prepare(env, 'SELECT source_id,enabled FROM feed_sources').all();
    return json({ sources: sources.map(source => ({ ...source, enabled: results.find(row => row.source_id === source.id)?.enabled !== 0 })) });
  }
  if (pathname === '/api/import-run') {
    if (post) return json({ id: await startImport(env, ctx) }, 202);
    const run = await prepare(env, 'SELECT * FROM import_runs ORDER BY created_at DESC LIMIT 1').first();
    return json({ run });
  }
  const copy = pathname.match(/^\/api\/copies\/(a-[a-f0-9]{32})\/(\d+)\/(manifest\.json|article\.html|images\/image-\d+\.[a-z]+)$/);
  if (copy && !post) {
    const [, id, version, path] = copy;
    const saved = await getManifest(env, id, Number(version));
    if (saved) {
      if (path === 'manifest.json') return json(saved.manifest);
      const file = [saved.manifest.body, ...saved.manifest.images].find(asset => asset.path === path);
      const object = file && await env.COPIES.get(saved.prefix + file.path);
      if (object) return new Response(object.body, { headers: {
        'Content-Type': file.mediaType, 'Cache-Control': 'private, no-store',
        'X-Content-Type-Options': 'nosniff', 'Content-Security-Policy': "default-src 'none'; sandbox",
      } });
    }
  }
  const favorite = pathname.match(/^\/api\/favorites\/(a-[a-f0-9]{32})(\/move-to-top)?$/);
  if (favorite && post) {
    if (favorite[2]) {
      if (await moveFavoriteToTop(env, favorite[1])) return json({ favorite: true });
    } else {
      const { favorite: enabled } = await input(request, 2048);
      if (await putFavorite(env, favorite[1], enabled)) return json({ favorite: enabled });
    }
  }
  const progress = pathname.match(/^\/api\/progress\/(a-[a-f0-9]{32})$/);
  if (progress && post) {
    await putProgress(env, progress[1], await input(request, 4096));
    return json({ saved: true });
  }
  return json({ error: 'Not found' }, 404);
}

export default {
  async fetch(request, env, ctx) {
    try {
      return await handleRequest(request, env, ctx);
    } catch (error) {
      if (error instanceof SyntaxError || error instanceof TypeError) return json({ error: error.message }, 400);
      console.error(JSON.stringify({ event: 'request_error', message: error.message }));
      return json({ error: 'feeder could not complete this request.' }, 500);
    }
  },
  async scheduled(event, env, ctx) {
    const hour = new Intl.DateTimeFormat('en-US', { timeZone: 'America/Los_Angeles', hour: 'numeric', hourCycle: 'h23' })
      .format(new Date(event.scheduledTime));
    if (hour !== '04') return;
    await startImport(env, ctx);
  },
};
