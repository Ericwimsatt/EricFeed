import { encoder, prepare, sha256 } from './library.mjs';

const randomToken = () => Array.from(crypto.getRandomValues(new Uint8Array(32)), byte => byte.toString(16).padStart(2, '0')).join('');
const cookie = (request, name) => request.headers.get('cookie')?.split(/;\s*/).find(item => item.startsWith(name + '='))?.slice(name.length + 1);
function setCookie(request, name, value, ttl) {
  return name + '=' + value + '; Path=/; HttpOnly; SameSite=Lax; Max-Age=' + ttl +
    (new URL(request.url).protocol === 'https:' ? '; Secure' : '');
}
function redirect(request, to, cookies = []) {
  const headers = new Headers({ Location: to, 'Cache-Control': 'no-store' });
  cookies.forEach(value => headers.append('Set-Cookie', value));
  return new Response(null, { status: 303, headers });
}
async function issue(env, profile, purpose, ttl) {
  const token = randomToken();
  await prepare(env, 'INSERT INTO sessions(token_hash,profile_id,purpose,expires_at) VALUES (?,?,?,?)',
    await sha256(encoder.encode(token)), profile, purpose, Date.now() + ttl * 1000).run();
  return token;
}
async function claim(env, token, purpose, consume = false) {
  if (!/^[a-f0-9]{64}$/.test(token ?? '')) return null;
  return prepare(env, consume
    ? 'DELETE FROM sessions WHERE token_hash=? AND purpose=? AND expires_at>? RETURNING profile_id'
    : 'SELECT profile_id FROM sessions WHERE token_hash=? AND purpose=? AND expires_at>?',
  await sha256(encoder.encode(token)), purpose, Date.now()).first();
}
export async function identity(request, env) {
  const auth = request.headers.get('authorization');
  if (auth?.startsWith('Bearer ')) {
    const found = await claim(env, auth.slice(7), 'extension');
    return found && { profile: found.profile_id, extension: true };
  }
  const found = await claim(env, cookie(request, 'reader_session'), 'web');
  return found && { profile: found.profile_id, extension: false };
}
export const googleReady = env => Boolean(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET && env.GOOGLE_ALLOWED_EMAIL);
export function checkOrigin(request) {
  return request.headers.get('origin') === new URL(request.url).origin
    || (request.headers.get('sec-fetch-site') === 'same-origin' && !request.headers.has('origin'));
}

export async function authRoute(request, env) {
  const url = new URL(request.url);
  const callback = url.origin + '/auth/google/callback';
  const ttl = 30 * 24 * 60 * 60;
  if (url.pathname === '/auth/google' && request.method === 'GET' && googleReady(env)) {
    const state = randomToken();
    const verifier = randomToken();
    const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', encoder.encode(verifier)));
    const challenge = btoa(String.fromCharCode(...digest)).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');
    const authorize = new URL('https://accounts.google.com/o/oauth2/v2/auth');
    authorize.search = new URLSearchParams({ client_id: env.GOOGLE_CLIENT_ID, redirect_uri: callback,
      response_type: 'code', scope: 'openid email', state, code_challenge: challenge, code_challenge_method: 'S256',
      prompt: 'select_account' });
    return redirect(request, authorize.href, [setCookie(request, 'reader_oauth', state + '.' + verifier, 600)]);
  }
  if (url.pathname === '/auth/google/callback' && request.method === 'GET' && googleReady(env)) {
    const [state, verifier] = (cookie(request, 'reader_oauth') ?? '').split('.');
    const fail = () => redirect(request, '/?login=failed', [setCookie(request, 'reader_oauth', '', 0)]);
    const code = url.searchParams.get('code');
    if (!state || !verifier || state !== url.searchParams.get('state') || !code) return fail();
    const response = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST', body: new URLSearchParams({ client_id: env.GOOGLE_CLIENT_ID, client_secret: env.GOOGLE_CLIENT_SECRET,
        code, code_verifier: verifier, grant_type: 'authorization_code', redirect_uri: callback }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok) return fail();
    const { access_token: accessToken } = await response.json();
    if (typeof accessToken !== 'string') return fail();
    const user = await fetch('https://openidconnect.googleapis.com/v1/userinfo', {
      headers: { Authorization: 'Bearer ' + accessToken }, signal: AbortSignal.timeout(10_000),
    });
    if (!user.ok) return fail();
    const profile = await user.json();
    if (!profile.email_verified || profile.email?.toLowerCase() !== env.GOOGLE_ALLOWED_EMAIL.toLowerCase() ||
        typeof profile.sub !== 'string' || !profile.sub) return fail();
    await prepare(env, 'INSERT OR IGNORE INTO profiles(id,google_subject,created_at) VALUES (?,?,?)', 'owner', profile.sub, Date.now()).run();
    const owner = await prepare(env, 'SELECT google_subject FROM profiles WHERE id=?', 'owner').first();
    if (owner?.google_subject !== profile.sub) return fail();
    return redirect(request, '/', [
      setCookie(request, 'reader_oauth', '', 0), setCookie(request, 'reader_session', await issue(env, 'owner', 'web', ttl), ttl),
    ]);
  }
  if (url.pathname === '/auth/local' && request.method === 'POST' && env.LOCAL_ONLY && checkOrigin(request)) {
    return redirect(request, '/', [setCookie(request, 'reader_session', await issue(env, 'owner', 'web', ttl), ttl)]);
  }
  if (url.pathname === '/auth/logout' && request.method === 'POST' && checkOrigin(request)) {
    await claim(env, cookie(request, 'reader_session'), 'web', true);
    return redirect(request, '/', [setCookie(request, 'reader_session', '', 0)]);
  }
  return new Response('Sign-in unavailable', { status: 404 });
}

export const pairingCode = (env, profile) => issue(env, profile, 'pairing', 300);
export async function pairExtension(env, code) {
  const found = await claim(env, code, 'pairing', true);
  return found && issue(env, found.profile_id, 'extension', 30 * 24 * 60 * 60);
}
