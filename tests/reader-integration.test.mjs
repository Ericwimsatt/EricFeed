import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { parseHTML } from 'linkedom';
import { inspectPage } from '../src/capture-page.mjs';
import { initProfile, localStorage } from '../scripts/local-storage.mjs';
import worker from '../src/server/worker.mjs';

const site = 'http://127.0.0.1:4173';
const content = '<p onclick="alert(1)">' +
  'The early train carried our passengers inland. '.repeat(12) + '</p><script>window.bad = true</script><p>' +
  'We took the ferry across the quiet harbor. '.repeat(12) + '</p><p>And so we finally reached home.</p>';
const article = (name, url, title, requestId, body = content) => ({
  schemaVersion: 1, requestId, pageUrl: url,
  article: { title, publisherUrl: url, publication: { name, websiteUrl: new URL(url).origin, platform: 'website' } },
  content: { html: body, userConfirmedComplete: true },
});

test('a signed-in library saves complete copies, keeps previews out, and syncs progress', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'ericfeed-test-'));
  const env = { ...localStorage(dir), LOCAL_ONLY: true };
  await initProfile(env);
  try {
    const fetch = (path, opts) => worker.fetch(new Request(site + path, opts), env, { waitUntil() {} });
    assert.equal((await fetch('/api/library')).status, 401);
    const login = await fetch('/auth/local', { method: 'POST', headers: { Origin: site } });
    const cookie = login.headers.get('set-cookie').split(';')[0];
    const request = (path, payload) => fetch('/api/' + path, {
      ...(payload === undefined ? {} : { method: 'POST', body: JSON.stringify(payload) }),
      headers: { Cookie: cookie, Origin: site, 'Content-Type': 'application/json' },
    });
    const first = article('Travel Review', 'https://example.com/a', 'The Crossing', 'first');
    const saved = await (await request('capture', first)).json();
    assert.equal(saved.status, 'ready_to_download');
    const repeated = await (await request('capture', first)).json();
    assert.equal(repeated.articleId, saved.articleId);
    const preview = await (await request('capture', article('Second Review', 'https://example.org/b', 'Preview', 'second',
      content + '<p>Subscribe to read this post.</p>'))).json();
    assert.equal(preview.status, 'needs_capture');
    const { items } = await (await request('library')).json();
    assert.equal(items.length, 2);
    assert.deepEqual(new Set(items.map(item => item.publication)), new Set(['Travel Review', 'Second Review']));
    const chapter = items.find(item => item.id === saved.articleId);
    assert.match(chapter.publication_id, /^p-/);
    assert.equal(chapter.publication_website, 'https://example.com');
    const path = 'copies/' + chapter.id + '/' + chapter.version;
    const manifest = await (await request(path + '/manifest.json')).json();
    const body = await (await request(path + '/article.html')).text();
    assert.match(body, /finally reached home\.<\/p>$/);
    assert.doesNotMatch(body, /<script|onclick|window.bad/);
    assert.equal(manifest.copyVersion, chapter.version);
    assert.equal((await fetch('/api/' + path + '/article.html')).status, 401);
    const stamp = Date.now();
    const progress = { version: chapter.version, fraction: 0.43, blockId: 'block-2', updatedAt: stamp, finished: false };
    assert.equal((await request('progress/' + chapter.id, progress)).status, 200);
    await request('progress/' + chapter.id, { ...progress, fraction: 0, updatedAt: stamp - 1 });
    const tracked = (await (await request('library')).json()).items.find(item => item.id === saved.articleId);
    assert.equal(tracked.fraction, 0.43);
    assert.equal(tracked.block_id, 'block-2');
    const finishedAt = stamp - 60_000;
    assert.equal((await request('progress/' + chapter.id, { ...progress, finished: true, finishedAt })).status, 200);
    await request('progress/' + chapter.id, { ...progress, updatedAt: stamp + 1 });
    const finished = (await (await request('library')).json()).items.find(item => item.id === saved.articleId);
    assert.equal(finished.finished_at, finishedAt);
    const pair = await (await request('pairing-code', {})).json();
    const one = await (await fetch('/api/pair', { method: 'POST', body: JSON.stringify(pair) })).json();
    assert.match(one.token, /^[a-f0-9]{64}$/);
    assert.equal((await fetch('/api/pair', { method: 'POST', body: JSON.stringify(pair) })).status, 401);
    assert.equal((await fetch('/api/library', { headers: { Authorization: 'Bearer ' + one.token } })).status, 403);
  } finally {
    await rm(dir, { force: true, recursive: true });
  }
});

test('FT publication discovery excludes site navigation and keeps headline links', () => {
  const url = 'https://www.ft.com/content/f27f4db9-2e28-4cd5-ac78-ee364b0d7e69';
  const markup = '<html><head><title>Alphaville</title></head><body><nav><a href="' + url +
    '">A navigation story</a></nav><div role="main"><a class="js-teaser-heading-link" href="' + url +
    '">The Alphaville story title</a></div></body></html>';
  const { document } = parseHTML(markup);
  const result = inspectPage('publication', { document, location: new URL('https://www.ft.com/alphaville') });
  assert.deepEqual(result.links, [{ url, title: 'The Alphaville story title' }]);
});

test('TIME capture starts with the story and keeps its figures', () => {
  const opening = 'The early train carried our passengers inland. '.repeat(12).trim();
  const { document } = parseHTML(`<html><head><title>A Crossing</title></head><body><main>
    <section aria-labelledby="intro-section"><h1 id="intro-section">A Crossing</h1>
      <a href="/preferences">Add TIME on Google</a><dialog><p>Personalized Content</p></dialog>
    </section>
    <article><div data-ad-wrapper><span>Advertisement</span></div>
      <div data-testid="paragraph-content"><p>${opening}</p></div>
      <div data-testid="paragraph-content"><h2>The crossing</h2>
        <figure><img src="/cover.jpg" alt="A ferry"></figure>
        <p>We took the ferry across the quiet harbor.</p><p>And so we finally reached home.</p>
      </div>
    </article>
  </main></body></html>`);
  const result = inspectPage('article', { document, location: new URL('https://time.com/article/a-crossing/') });

  assert.equal(result.article.title, 'A Crossing');
  assert.equal(result.stats.paragraphs, 3);
  assert.ok(result.content.html.trimStart().startsWith('<p>' + opening + '</p>'));
  assert.match(result.content.html, /<h2>The crossing<\/h2>\s*<figure><img src="https:\/\/time\.com\/cover\.jpg"/);
  assert.doesNotMatch(result.content.html, /Advertisement|Personalized Content|Add TIME on Google/);
});
