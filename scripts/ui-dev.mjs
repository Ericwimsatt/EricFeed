import { requestFromNode, sendResponse } from './http.mjs';

const productionOrigin = 'https://feeder.gingernet.net';
const productionRead = /^\/api\/(?:session|library|sources|import-run|copies\/a-[a-f0-9]{32}\/\d+\/(?:manifest\.json|article\.html|images\/image-\d+\.[a-z]+))$/;
const error = (message, status) => Response.json({ error: message }, { status, headers: { 'Cache-Control': 'no-store' } });

async function readProduction(request, path, session, logger) {
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    return error('Production library access is read-only in UI dev.', 405);
  }
  if (!productionRead.test(path)) return error('This API route is unavailable in production UI dev.', 404);

  const upstream = await fetch(productionOrigin + path, {
    method: request.method,
    headers: { Cookie: 'reader_session=' + session },
    redirect: 'error',
    signal: AbortSignal.timeout(15_000),
  });
  const headers = new Headers({ 'Cache-Control': 'no-store', 'Cross-Origin-Resource-Policy': 'same-origin' });
  for (const name of ['content-type', 'content-security-policy', 'x-content-type-options']) {
    if (upstream.headers.has(name)) headers.set(name, upstream.headers.get(name));
  }
  if (path === '/api/session' && request.method === 'GET' && upstream.ok) {
    const { profile } = await upstream.json();
    if (!profile) logger.warnOnce('Production session expired. Sign in to feeder and restart with a fresh reader_session.');
    return Response.json({ profile }, { headers });
  }
  return new Response(upstream.body, { status: upstream.status, headers });
}

export function uiDev(production) {
  return {
    name: 'ericfeed-ui-dev',
    apply: 'serve',
    async configureServer(server) {
      const { host, port, strictPort } = server.config.server;
      if (host !== '127.0.0.1' || !strictPort) throw new Error('Use the loopback host and a fixed port for EricFeed UI dev.');
      const origin = 'http://' + host + ':' + port;
      const session = process.env.ERICFEED_PRODUCTION_SESSION;
      let handle;
      if (production) {
        if (!/^[a-f0-9]{64}$/.test(session ?? '')) {
          throw new Error('Set ERICFEED_PRODUCTION_SESSION to your feeder reader_session cookie value. See README.md.');
        }
        handle = (request, path) => readProduction(request, path, session, server.config.logger);
      } else {
        const [{ default: worker }, { initProfile, localStorage }] = await Promise.all([
          import('../src/server/worker.mjs'),
          import('./local-storage.mjs'),
        ]);
        const env = { ...localStorage(process.env.ERICFEED_DATA ?? '.ericfeed/ui-dev'), LOCAL_ONLY: true };
        await initProfile(env);
        handle = request => worker.fetch(requestFromNode(origin, request), env, { waitUntil: work => work.catch(console.error) });
      }

      server.middlewares.use(async (request, response, next) => {
        const path = request.url.split('?')[0];
        if (!path.startsWith('/api/') && !path.startsWith('/auth/')) return next();
        const { host: requestHost, origin: requestOrigin, 'sec-fetch-site': site } = request.headers;
        if (requestHost !== host + ':' + port || (requestOrigin && requestOrigin !== origin)
            || (site && site !== 'same-origin' && site !== 'none')) {
          return sendResponse(error('Invalid request origin.', 403), response);
        }
        try {
          await sendResponse(await handle(request, path), response);
        } catch {
          if (response.headersSent) response.destroy();
          else await sendResponse(error('The library backend is unavailable.', 502), response);
        }
      });
    },
  };
}
