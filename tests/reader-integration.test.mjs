import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { parseHTML } from 'linkedom';
import { articleIdFromPath, articlePath } from '../src/article-route.mjs';
import { inspectPage } from '../src/capture-page.mjs';
import { getManifest, listLibrary, saveCapture } from '../src/server/library.mjs';
import { localStorage } from '../scripts/local-storage.mjs';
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

test('article links include the publication and title and resolve by ID', async () => {
  const id = 'a-' + '1'.repeat(32);
  const base = '/articles/' + id;
  const path = articlePath({ id, publication: 'Café & Review', title: 'The Harbor / 東京?' });
  assert.equal(path, base + '/cafe-review/the-harbor-%E6%9D%B1%E4%BA%AC');
  assert.equal(articlePath({ id, publication: 'Unknown publication', title: '…' }), base + '/unknown-publication/untitled');
  assert.equal(articleIdFromPath('/publications/' + id), undefined);

  const env = { ASSETS: { fetch(request) {
    assert.equal(new URL(request.url).pathname, '/');
    return new Response('Reader shell');
  } } };
  for (const link of [path, base, base + '/renamed-publication/old.title']) {
    assert.equal(articleIdFromPath(link), id);
    const response = await worker.fetch(new Request(site + link), env, {});
    assert.equal(await response.text(), 'Reader shell');
  }
});

test('the shared library saves complete copies, keeps previews out, and syncs progress', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'ericfeed-test-'));
  const env = localStorage(dir);
  try {
    const fetch = (path, opts) => worker.fetch(new Request(site + path, opts), env, { waitUntil() {} });
    assert.deepEqual(await (await fetch('/api/library')).json(), { items: [] });
    const request = (path, payload) => fetch('/api/' + path, {
      ...(payload === undefined ? {} : { method: 'POST', body: JSON.stringify(payload) }),
      headers: { Origin: site, 'Content-Type': 'application/json' },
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
    assert.equal(chapter.is_favorite, 0);
    assert.match(chapter.publication_id, /^p-/);
    assert.equal(chapter.publication_website, 'https://example.com');
    const path = 'copies/' + chapter.id + '/' + chapter.version;
    const manifest = await (await request(path + '/manifest.json')).json();
    const body = await (await request(path + '/article.html')).text();
    assert.match(body, /finally reached home\.<\/p>$/);
    assert.doesNotMatch(body, /<script|onclick|window.bad/);
    assert.equal(manifest.copyVersion, chapter.version);
    assert.equal((await fetch('/api/' + path + '/article.html')).status, 200);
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
    const headers = { Origin: 'chrome-extension://' + 'a'.repeat(32), 'Content-Type': 'application/json' };
    assert.equal((await fetch('/api/session')).status, 404);
    assert.equal((await fetch('/api/extension/session', { method: 'POST' })).status, 404);
    assert.equal((await fetch('/api/capture', { method: 'POST', headers: { Origin: 'https://example.net' } })).status, 403);
    const automaticallySaved = await saveCapture(env,
      article('Travel Review', 'https://example.com/c', 'From Chrome', 'automatic'), { origin: 'automatic' });
    const favoriteStatus = async id => (await (await request('library')).json()).items.find(item => item.id === id).is_favorite;
    assert.equal(await favoriteStatus(automaticallySaved.articleId), 0);
    const captureFromExtension = payload => fetch('/api/capture', { method: 'POST', headers, body: JSON.stringify(payload) });
    const publicationEssay = article('Travel Review', 'https://example.com/publication-essay', 'A publication essay', 'publication-text');
    const queued = await fetch('/api/publication', { method: 'POST', headers, body: JSON.stringify({
      links: [{ url: publicationEssay.pageUrl, title: publicationEssay.article.title }],
      publication: publicationEssay.article.publication, requestId: 'publication-list',
    }) });
    const { results: [queuedEssay] } = await queued.json();
    assert.equal(queuedEssay.status, 'needs_capture');
    const batchCapture = { ...publicationEssay, captureMode: 'publication', content: { html: content } };
    const savedEssay = await (await captureFromExtension(batchCapture)).json();
    assert.equal(savedEssay.articleId, queuedEssay.articleId);
    assert.equal(savedEssay.status, 'ready_to_download');
    assert.equal(await favoriteStatus(savedEssay.articleId), 0);
    t.mock.method(globalThis, 'fetch', async url => {
      if (url.pathname === '/missing.png') return new Response(null, { status: 404 });
      assert.equal(url.href, 'https://images.ft.com/chart.png');
      const image = new Uint8Array(32);
      image.set([137, 80, 78, 71]);
      return new Response(image, { headers: { 'Content-Type': 'image/png' } });
    });
    const withImages = await (await captureFromExtension({ ...batchCapture, requestId: 'publication-images', content: {
      html: content + '<figure><img src="https://images.ft.com/chart.png" alt="Chart"></figure>' +
        '<img src="https://images.ft.com/missing.png" alt="Unavailable">',
      coverUrl: 'https://images.ft.com/chart.png',
    } })).json();
    assert.equal(withImages.articleId, savedEssay.articleId);
    assert.equal(withImages.imageCount, 1);
    const upgraded = (await (await request('library')).json()).items.find(item => item.id === savedEssay.articleId);
    const upgradedPath = 'copies/' + upgraded.id + '/' + upgraded.version;
    assert.equal((await (await request(upgradedPath + '/manifest.json')).json()).coverPath, 'images/image-1.png');
    const upgradedBody = await (await request(upgradedPath + '/article.html')).text();
    assert.match(upgradedBody, /src="images\/image-1\.png"/);
    assert.doesNotMatch(upgradedBody, /Unavailable/);
    const retained = await (await captureFromExtension({ ...batchCapture, requestId: 'publication-image-retry' })).json();
    assert.equal(retained.imageCount, 1);
    const previewEssay = await (await captureFromExtension({ ...batchCapture, requestId: 'publication-preview',
      content: { html: content + '<p>Subscribe to read this post.</p>' }, pageUrl: 'https://example.com/publication-preview',
      article: { ...batchCapture.article, publisherUrl: 'https://example.com/publication-preview' },
    })).json();
    assert.equal(previewEssay.status, 'needs_capture');
    const full = { ...article('Travel Review', 'https://example.com/c', 'From Chrome', 'extension'), captureMode: 'article' };
    const extensionSave = await captureFromExtension(full);
    assert.equal(extensionSave.status, 200);
    const { articleId: extensionId } = await extensionSave.json();
    assert.equal(extensionId, automaticallySaved.articleId);
    assert.equal(await favoriteStatus(extensionId), 1);
    const recent = {
      ...article('Travel Review', 'https://example.com/recent', 'Saved for later', 'extension-recent'),
      captureMode: 'recent',
    };
    const recentSave = await captureFromExtension(recent);
    assert.equal(recentSave.status, 200);
    const recentArticle = await recentSave.json();
    assert.equal(recentArticle.status, 'ready_to_download');
    assert.equal(await favoriteStatus(recentArticle.articleId), 0);
    await captureFromExtension({ ...full, requestId: 'extension-resave', captureMode: 'recent' });
    assert.equal(await favoriteStatus(extensionId), 1);
    const favoritePath = 'favorites/' + extensionId;
    assert.equal((await request(favoritePath, { favorite: 'false' })).status, 400);
    assert.equal((await request(favoritePath, { favorite: false })).status, 200);
    assert.equal((await captureFromExtension(full)).status, 200);
    assert.equal(await favoriteStatus(extensionId), 0);
    assert.equal((await request(favoritePath, { favorite: true })).status, 200);
    assert.equal(await favoriteStatus(extensionId), 1);
    const firstFavoritePath = 'favorites/' + chapter.id;
    assert.equal((await request(firstFavoritePath + '/move-to-top', {})).status, 404);
    assert.equal((await request(firstFavoritePath, { favorite: true })).status, 200);
    const beforeMove = (await (await request('library')).json()).items;
    const byId = (items, id) => items.find(item => item.id === id);
    assert.ok(byId(beforeMove, chapter.id).favorited_at > byId(beforeMove, extensionId).favorited_at);
    assert.equal((await request(favoritePath + '/move-to-top', {})).status, 200);
    const afterMove = (await (await request('library')).json()).items;
    assert.deepEqual(afterMove.map(item => [item.id, item.added_at]), beforeMove.map(item => [item.id, item.added_at]));
    assert.ok(byId(afterMove, extensionId).favorited_at > byId(afterMove, chapter.id).favorited_at);
    assert.equal((await request(firstFavoritePath, { favorite: false })).status, 200);
    assert.equal(byId((await (await request('library')).json()).items, chapter.id).favorited_at, null);
    const link = article('Travel Review', 'https://example.com/link', 'Link only', 'extension-link');
    const otherExtension = await fetch('/api/capture', {
      method: 'POST',
      headers: { ...headers, Origin: 'chrome-extension://' + 'b'.repeat(32) },
      body: JSON.stringify({ ...link, content: undefined, captureMode: 'article' }),
    });
    assert.equal(otherExtension.status, 200);
    const { articleId: linkId } = await otherExtension.json();
    assert.equal(await favoriteStatus(linkId), 0);
    const sharedItems = (await (await fetch('/api/library')).json()).items;
    assert.ok(sharedItems.some(item => item.id === extensionId));
    assert.ok(sharedItems.some(item => item.id === linkId));

    const newsletter = {
      ...article('FT Alphaville', 'https://ftav.substack.com/p/example', 'A newsletter', 'newsletter',
        content + '<figure><img src="https://images.ft.com/missing.png" alt="Missing chart"></figure>' +
        '<p>Send tips to <a href="mailto:tips@example.com">tips@example.com</a></p>'),
      captureMode: 'article',
    };
    const automaticNewsletter = await (await captureFromExtension({
      ...newsletter, requestId: 'publication-newsletter', captureMode: 'publication',
      content: { html: newsletter.content.html },
    })).json();
    assert.equal(automaticNewsletter.reasonCode, 'unconfirmed_ending');

    const savedNewsletter = await (await captureFromExtension(newsletter)).json();
    assert.equal(savedNewsletter.articleId, automaticNewsletter.articleId);
    assert.equal(savedNewsletter.status, 'ready_to_download');
    const savedIssue = (await (await request('library')).json()).items.find(item => item.id === savedNewsletter.articleId);
    assert.equal(savedIssue.is_favorite, 1);
    const issueBody = await (await request('copies/' + savedIssue.id + '/' + savedIssue.version + '/article.html')).text();
    assert.match(issueBody, /tips@example\.com<\/a><\/p>$/);
    assert.doesNotMatch(issueBody, /Missing chart/);
  } finally {
    await rm(dir, { force: true, recursive: true });
  }
});

test('capture falls back to the visible story when a publisher selector only finds a teaser', () => {
  const location = new URL('https://example.org/story');
  const story = '<div role="article" class="newsletter-story">' + content +
    '<figure><img src="/chart.png"><figcaption>Chart caption</figcaption></figure></div>';
  const inspect = body => inspectPage('article', {
    document: parseHTML('<html><head><title>The Crossing</title></head><body>' + body + '</body></html>').document,
    location,
  });
  const result = inspect('<div role="main"><div class="article-content">A short teaser</div>' +
    '<article hidden>' + content + '</article>' + story + '<div class="comments">A reader’s reply</div></div>');
  assert.match(result.content.html, /finally reached home/);
  assert.match(result.content.html, /https:\/\/example\.org\/chart\.png/);
  assert.doesNotMatch(result.content.html, /teaser|reply|window.bad/);
  assert.equal(result.stats.paragraphs, 3);
  assert.equal(inspect('<main>' + story + '<p>Subscribe to read the full article.</p></main>').reason, 'publisher_preview');
  assert.equal(inspect('<main>' + '<article><p>A short teaser.</p></article>'.repeat(30) + '</main>').reason, 'insufficient_body');
  assert.ok(inspect('<h1>The Crossing</h1><div>' + content + '</div>').content);
});

test('capture recognizes a free subscription gate after otherwise readable article prose', () => {
  const location = new URL('https://journal.example/p/the-crossing?utm_campaign=post_embed');
  const article = '<article class="newsletter-post"><div class="body markup">' + content + '</div></article>';
  const canonical = '<link rel="canonical" href="https://journal.example/p/the-crossing">';
  const inspect = afterArticle => inspectPage('article', {
    location,
    document: parseHTML('<html><head><title>The Crossing</title>' + canonical + '</head><body><main>' +
      article + afterArticle + '</main></body></html>').document,
  });
  const gate = '<section><h2>Subscribe for free to <span>continue reading</span></h2>' +
    '<form><input type="email"><button>Subscribe</button></form></section>';
  const preview = inspect(gate);
  assert.ok(preview.stats.words >= 90);
  assert.equal(preview.reason, 'publisher_preview');
  assert.equal(preview.content, undefined);
  assert.equal(preview.article.publisherUrl, 'https://journal.example/p/the-crossing');

  const complete = inspect('<div hidden>' + gate + '</div><h2>Subscribe for free to get new posts</h2>');
  assert.match(complete.content.html, /finally reached home/);
  assert.equal(complete.article.publisherUrl, preview.article.publisherUrl);
});

test('an explicit partial save is readable until a full copy replaces it in place', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'ericfeed-partial-'));
  const env = localStorage(dir);
  try {
    const url = 'https://example.com/essays/crossing';
    const { document } = parseHTML('<html><head><title>The Crossing</title></head><body><main><article>' +
      '<p>The early train carried our passengers inland.</p><p class="masked">Hidden continuation.</p>' +
      '<p hidden>Hidden paragraph.</p><h2>Sign in to continue reading</h2></article></main></body></html>');
    const preview = inspectPage('article', {
      document, location: new URL(url),
      getComputedStyle: node => ({ display: node.matches('.masked') ? 'none' : 'block' }),
    });
    assert.equal(preview.reason, 'publisher_preview');
    assert.equal(preview.content, undefined);
    assert.equal(preview.partialContent.html, '<p>The early train carried our passengers inland.</p>');

    const fetch = (path, options) => worker.fetch(new Request(site + '/api/' + path, options), env, {});
    const save = async payload => {
      const response = await fetch('capture', {
        method: 'POST',
        headers: { Origin: 'chrome-extension://' + 'a'.repeat(32), 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      assert.equal(response.status, 200);
      return response.json();
    };
    const { partialContent, ...metadata } = preview;
    const partial = { ...metadata, requestId: 'partial', captureMode: 'article',
      content: { ...partialContent, partial: true } };
    const link = await save({ ...metadata, requestId: 'preview-link', captureMode: 'recent' });
    assert.equal(link.status, 'needs_capture');
    const saved = await save(partial);
    assert.equal(saved.articleId, link.articleId);
    assert.equal(saved.status, 'ready_to_download');
    assert.equal(saved.partial, true);
    assert.deepEqual(await save(partial), saved);
    const readBody = async item => (await fetch('copies/' + item.id + '/' + item.version + '/article.html')).text();
    const [before] = await listLibrary(env);
    assert.equal(before.is_partial, 1);
    assert.equal(before.is_favorite, 1);
    assert.match(await readBody(before), /^<p id="block-1">The early train carried our passengers inland.<\/p>$/);

    const full = { ...metadata, requestId: 'full', captureMode: 'publication',
      content: { html: content } };
    const upgraded = await save(full);
    assert.equal(upgraded.articleId, saved.articleId);
    assert.equal(upgraded.status, 'ready_to_download');
    assert.equal(upgraded.partial, undefined);
    const [after] = await listLibrary(env);
    assert.equal(after.is_partial, 0);
    assert.equal(after.is_favorite, 1);
    assert.equal(after.added_at, before.added_at);
    assert.ok(after.version > before.version);
    assert.match(await readBody(after), /finally reached home/);
    assert.equal((await save({ ...partial, requestId: 'later-preview' })).partial, undefined);
    assert.deepEqual((await listLibrary(env)).map(item => [item.id, item.version, item.is_partial]),
      [[after.id, after.version, 0]]);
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

test('FT article capture preserves the essay and images inside the article body', () => {
  const url = 'https://www.ft.com/content/f27f4db9-2e28-4cd5-ac78-ee364b0d7e69';
  const { document } = parseHTML(`<html><head><title>An FT essay</title>
    <meta property="og:image" content="https://www.ft.com/cover.jpg"></head>
    <body><main><div class="article-content"><article id="article-body" class="n-content-body">${content}
      <figure><img src="/chart.png"><figcaption>Chart caption</figcaption></figure>
    </article><ul><li>Follow the topics in this article</li></ul></div></main></body></html>`);
  const saved = inspectPage('article', { document, location: new URL(url) });
  assert.match(saved.content.html, /finally reached home/);
  assert.match(saved.content.html, /<img src="https:\/\/www\.ft\.com\/chart\.png"/);
  assert.doesNotMatch(saved.content.html, /Follow the topics/);
  assert.equal(saved.content.coverUrl, 'https://www.ft.com/cover.jpg');
});

test('flattened archive capture saves the cover and inline figures in their original positions', async t => {
  const publisherUrl = 'https://www.theatlantic.com/family/archive/2026/12/a-crossing/123456/';
  const pageUrl = 'https://archive.is/lWOHz';
  const coverUrl = 'https://cdn.theatlantic.com/media/cover.jpg';
  const chartUrl = 'https://archive.is/lWOHz/chart.avif';
  const style = 'font-size:28px;padding-left:50px;padding-right:50px';
  const { document } = parseHTML(`<html><head><title>A Crossing</title>
    <link rel="canonical" href="https://archive.is/2026.12.17/${publisherUrl}">
    <meta property="og:image" content="/lWOHz/scr.png"></head><body>
    <div id="CONTENT"><nav><img src="/logo.png"></nav><article><h1>A Crossing</h1>
      <header><figure><picture><img id="article-lead-image" src="/lWOHz/lead.avif"
        currentsourceurl="${coverUrl}" alt="A ferry"></picture><figcaption>Cover credit</figcaption></figure></header>
      <div><picture><img src="/lWOHz/player-thumbnail.avif"></picture></div>
      <section id="article-body">
        <div style="${style}">${'The early train carried our passengers inland. '.repeat(8)}</div>
        <figure><img src="/lWOHz/chart.avif" alt="A chart"><figcaption>Chart caption</figcaption></figure>
        <div style="${style}">${'We took the ferry across the quiet harbor. '.repeat(8)}</div>
        <div style="${style}">We finally reached home without further delay.</div>
        <div hidden><figure><img src="/lWOHz/hidden.avif"></figure></div>
      </section>
    </article></div></body></html>`);
  const capture = inspectPage('article', { document, location: new URL(pageUrl) });
  assert.equal(capture.article.publisherUrl, publisherUrl);
  assert.equal(capture.stats.paragraphs, 3);
  assert.equal(capture.content.coverUrl, coverUrl);
  assert.match(capture.content.html, /^<figure><img [^>]+alt="A ferry"><figcaption>Cover credit<\/figcaption><\/figure>/);
  assert.match(capture.content.html, /inland\. <\/p><figure>.*Chart caption.*<\/figure><p>We took/);
  assert.doesNotMatch(capture.content.html, /player-thumbnail|hidden\.avif|scr\.png|logo\.png/);

  const dir = await mkdtemp(join(tmpdir(), 'ericfeed-archive-test-'));
  t.after(() => rm(dir, { force: true, recursive: true }));
  const env = localStorage(dir);
  const previous = await saveCapture(env, article('The Atlantic', publisherUrl, 'A Crossing', 'without-images'));
  const fetched = [];
  const saved = await saveCapture(env, {
    ...capture, requestId: 'with-images', content: { ...capture.content, userConfirmedComplete: true },
  }, { loadImage: async url => {
    fetched.push(url);
    const bytes = new Uint8Array(32);
    bytes.set(Buffer.from(url === coverUrl ? [255, 216, 255] : '0000ftypavif'));
    return { bytes, type: url === coverUrl ? 'image/jpeg' : 'image/avif' };
  } });
  assert.equal(saved.articleId, previous.articleId);
  assert.deepEqual(fetched, [coverUrl, chartUrl]);
  const [item] = await listLibrary(env);
  const { manifest } = await getManifest(env, item.id, item.version);
  assert.equal(manifest.coverPath, 'images/image-1.jpg');
  assert.deepEqual(manifest.images.map(image => image.path), ['images/image-1.jpg', 'images/image-2.avif']);
});

test('shared article capture finds metadata covers and responsive figures on other publishers', () => {
  const { document } = parseHTML(`<html><head><title>A Crossing</title>
    <script type="application/ld+json">{"@type":"Article","image":{"contentUrl":"/cover.jpg"}}</script>
    </head><body><article>${content}
    <figure><picture><source data-srcset="/small.jpg?crop=2,3 360w, /large.jpg?crop=2,3 720w">
      <img src="/placeholder.gif" alt="A ferry"></picture><figcaption>Photo credit</figcaption></figure>
    </article></body></html>`);
  const result = inspectPage('article', { document, location: new URL('https://example.org/a-crossing/') });
  assert.equal(result.content.coverUrl, 'https://example.org/cover.jpg');
  assert.match(result.content.html, /src="https:\/\/example\.org\/large\.jpg\?crop=2,3" alt="A ferry"/);
});

test('TIME capture starts with the story and keeps its figures', () => {
  const opening = 'The early train carried our passengers inland. '.repeat(12).trim();
  const { document } = parseHTML(`<html><head><title>A Crossing</title></head><body><main>
    <section aria-labelledby="intro-section"><h1 id="intro-section">A Crossing</h1>
      <a href="/preferences">Add TIME on Google</a><dialog><p>Personalized Content</p></dialog>
    </section>
    <article class="group-has-[[data-testid=marfeel-article-header-newsletter-wrapper]_section]/header-newsletter:pt-8">
      <div class="newsletter-signup"><p>Sign up for The Brief</p></div>
      <div data-ad-wrapper><span>Advertisement</span></div>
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
  assert.equal(result.stats.tail, 'And so we finally reached home.');
  assert.doesNotMatch(result.content.html, /Advertisement|Personalized Content|Add TIME on Google|Sign up for The Brief/);
});

test('Substack reader capture resolves the newsletter and repairs an earlier save in place', async () => {
  const pageUrl = 'https://substack.com/home/post/p-123456';
  const publisherUrl = 'https://example.substack.com/p/the-crossing';
  const { document } = parseHTML(`<html><head><title>(1) The Crossing - Travel Review</title>
    <link rel="canonical" href="${pageUrl}"><meta property="og:title" content="The Crossing">
    </head><body><article class="newsletter-post">
    <a href="https://example.substack.com">Travel Review</a>
    <a href="${publisherUrl}" aria-label="The Crossing">The Crossing and its subtitle</a>
    <div class="body markup">${content}</div></article></body></html>`);
  const capture = inspectPage('article', { document, location: new URL(pageUrl) });
  assert.equal(capture.article.publisherUrl, publisherUrl);
  assert.deepEqual(capture.article.publication, {
    name: 'Travel Review', websiteUrl: 'https://example.substack.com', platform: 'substack',
  });
  assert.ok(capture.content);

  const dir = await mkdtemp(join(tmpdir(), 'ericfeed-test-'));
  try {
    const env = localStorage(dir);
    const original = article('substack.com', pageUrl, 'The Crossing', 'reader-original');
    original.article.publication.platform = 'substack';
    const saved = await saveCapture(env, original);
    const [before] = await listLibrary(env);
    const repaired = await saveCapture(env, { ...capture, content: undefined, requestId: 'reader-repair' });
    assert.equal(repaired.articleId, saved.articleId);
    const items = await listLibrary(env);
    assert.equal(items.length, 1);
    assert.equal(items[0].publication, 'Travel Review');
    assert.equal(items[0].url, publisherUrl);
    assert.equal(items[0].version, before.version);
  } finally {
    await rm(dir, { force: true, recursive: true });
  }
});
