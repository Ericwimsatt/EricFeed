import { authRoute, checkOrigin, googleReady, identity, pairExtension, pairingCode } from './auth.mjs';
import { importArticle, sources, startImport } from './importer.mjs';
import { getManifest, listLibrary, prepare, putProgress, saveCapture } from './library.mjs';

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
  if (pathname.startsWith('/auth/')) return authRoute(request, env);
  if ((request.method === 'GET' || request.method === 'HEAD') && (/^\/(?:continue-reading|recently-added|reading-history|publications\/[^/]+)$/.test(pathname))) {
    return env.ASSETS.fetch(new Request(new URL('/', url), request));
  }
  if (!pathname.startsWith('/api/')) return env.ASSETS.fetch(request);
  if (pathname === '/api/session' && !post) {
    const user = await identity(request, env);
    return json({ profile: user?.profile, google: googleReady(env), local: Boolean(env.LOCAL_ONLY) });
  }
  if (pathname === '/api/pair' && post) {
    const { code } = await input(request, 2048);
    const token = await pairExtension(env, code);
    return token ? json({ token }) : json({ error: 'Pairing code expired or already used.' }, 401);
  }
  const user = await identity(request, env);
  if (!user) return json({ error: 'Sign in to EricFeed.' }, 401);
  if (post && !user.extension && !checkOrigin(request)) return json({ error: 'Invalid request origin' }, 403);
  if (user.extension && !['/api/capture','/api/publication','/api/session'].includes(pathname)) return json({ error: 'Extension token only saves articles' }, 403);
  const { profile } = user;
  if (pathname === '/api/pairing-code' && post) return json({ code: await pairingCode(env, profile) });
  if (pathname === '/api/library' && !post) return json({ items: await listLibrary(env, profile) });
  if (pathname === '/api/capture' && post) {
    const capture = await input(request);
    return json(await saveCapture(env, profile, capture, { reason: capture.reason }));
  }
  if (pathname === '/api/import' && post) {
    const { links } = await input(request, 32_000);
    if (!Array.isArray(links) || !links.length || links.length > 40) throw new TypeError('Enter 1–40 URLs');
    const results = [];
    for (const url of links) {
      try { results.push(await importArticle(env, profile, { url })); }
      catch { results.push({ status: 'failed', reasonCode: 'invalid_url' }); }
    }
    return json({ results });
  }
  if (pathname === '/api/publication' && post) {
    const { links, publication, requestId } = await input(request, 150_000);
    if (!Array.isArray(links) || !links.length || links.length > 40 || typeof requestId !== 'string') throw new TypeError('No usable publication links');
    const results = [];
    for (const [index, item] of links.entries()) {
      results.push(await importArticle(env, profile, { ...item, publication, requestId: requestId + ':' + index }, { allowFetch: false }));
    }
    return json({ results });
  }
  if (pathname === '/api/sources') {
    if (post) {
      const { sourceId, enabled } = await input(request, 2048);
      if (!sources.some(source => source.id === sourceId) || typeof enabled !== 'boolean') throw new TypeError('Invalid source');
      await prepare(env, `INSERT INTO feed_sources (profile_id,source_id,enabled) VALUES (?,?,?)
        ON CONFLICT(profile_id,source_id) DO UPDATE SET enabled=excluded.enabled`, profile, sourceId, Number(enabled)).run();
    }
    const { results } = await prepare(env, 'SELECT source_id,enabled FROM feed_sources WHERE profile_id=?', profile).all();
    return json({ sources: sources.map(source => ({ ...source, enabled: results.find(row => row.source_id === source.id)?.enabled !== 0 })) });
  }
  if (pathname === '/api/import-run') {
    if (post) return json({ id: await startImport(env, profile, ctx) }, 202);
    const run = await prepare(env, 'SELECT * FROM import_runs WHERE profile_id=? ORDER BY created_at DESC LIMIT 1', profile).first();
    return json({ run });
  }
  const copy = pathname.match(/^\/api\/copies\/(a-[a-f0-9]{32})\/(\d+)\/(manifest\.json|article\.html|images\/image-\d+\.[a-z]+)$/);
  if (copy && !post) {
    const [, id, version, path] = copy;
    const saved = await getManifest(env, profile, id, Number(version));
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
  const progress = pathname.match(/^\/api\/progress\/(a-[a-f0-9]{32})$/);
  if (progress && post) {
    await putProgress(env, profile, progress[1], await input(request, 4096));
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
      return json({ error: 'EricFeed could not complete this request.' }, 500);
    }
  },
  async scheduled(event, env, ctx) {
    const hour = new Intl.DateTimeFormat('en-US', { timeZone: 'America/Los_Angeles', hour: 'numeric', hourCycle: 'h23' })
      .format(new Date(event.scheduledTime));
    if (hour !== '04') return;
    const owner = await prepare(env, 'SELECT id FROM profiles WHERE id=?', 'owner').first();
    if (owner) await startImport(env, owner.id, ctx);
  },
};
