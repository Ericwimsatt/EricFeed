import sanitizeHtml from 'sanitize-html';
import { parseHTML } from 'linkedom';
import { parseBrowserCapture, readingCopyPrefix } from '../article-contract.ts';

const archiveHosts = new Set(['archive.is', 'archive.ph', 'archive.today', 'archive.li', 'archive.vn', 'archive.md', 'archive.fo']);
export const isArchive = value => archiveHosts.has(new URL(value).hostname.replace(/^www\./, ''));
export const encoder = new TextEncoder();
export const sha256 = async bytes => [...new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))]
  .map(byte => byte.toString(16).padStart(2, '0')).join('');

export function cleanUrl(value) {
  const url = new URL(value);
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) throw new TypeError('Invalid web URL');
  url.hash = '';
  for (const key of [...url.searchParams.keys()]) {
    if (/^utm_|^(fbclid|gclid|hide_intro_popup|selection)$/i.test(key)) url.searchParams.delete(key);
  }
  return url.href;
}

export const prepare = (env, sql, ...args) => env.DB.prepare(sql).bind(...args);
const first = (env, sql, ...args) => prepare(env, sql, ...args).first();
const nextFavoriteTime = `MAX(?, COALESCE(
  (SELECT MAX(favorited_at) + 1 FROM library_entries WHERE is_favorite=1), 0))`;

export const previewMarker = /(?:continue reading (?:with|by|this|to)|unlock (?:this|the full) (?:article|post)|subscribe (?:to read|to unlock|for full)|already a subscriber\?|this post is for (?:paid )?subscribers|you.ve reached your article limit|checking your browser|verify (?:that )?you are human|enable javascript and cookies to continue)/i;

const imageTypes = {
  'image/jpeg': ['jpg', b => b[0] === 255 && b[1] === 216 && b[2] === 255],
  'image/png': ['png', b => b[0] === 137 && b[1] === 80 && b[2] === 78 && b[3] === 71],
  'image/gif': ['gif', b => String.fromCharCode(...b.slice(0, 6)).match(/^GIF8[79]a$/)],
  'image/webp': ['webp', b => String.fromCharCode(...b.slice(8, 12)) === 'WEBP'],
  'image/avif': ['avif', b => String.fromCharCode(...b.slice(4, 12)) === 'ftypavif'],
};
const initialHosts = ['theatlantic.com', 'ft.com', 'substack.com', 'newyorker.com', 'harpers.org', 'time.com',
  'theamericanscholar.org', 'yalereview.org', 'nytimes.com', 'personalcanon.com', 'espn.com'];
const imageHosts = ['cloudfront.net', 'amazonaws.com', 'cloudinary.com', 'akamaized.net', 'wordpress.com', 'wp.com',
  'condenastdigital.com', 'condenast.com', 'substackcdn.com', 'pbs.substack.com', 'pbs.twimg.com', 'ctfassets.net', 'nyt.com', 'ftcdn.net',
  'imgix.net', 'cdninstagram.com', 'prismic.io', 'webflow.com', 'website-files.com', 'gravatar.com', 'imgix.com',
  'imagedelivery.net', 'i.scdn.co', 'staticflickr.com', 'theatlantic.com', 'googleusercontent.com', 'espncdn.com'];
const sameDomain = (host, root) => host === root || host.endsWith('.' + root);

export async function boundedFetch(value, { assets = false, limit = 6_000_000, signal } = {}) {
  let url = new URL(value);
  for (let step = 0; step < 4; step++) {
    const hosts = [...initialHosts, ...archiveHosts, ...(assets ? imageHosts : [])];
    if (url.protocol !== 'https:' || url.port || url.username || url.password ||
        !hosts.some(host => sameDomain(url.hostname, host))) {
      throw Object.assign(new Error('unsupported_host'), { hostname: url.hostname });
    }
    const timeout = AbortSignal.timeout(12_000);
    const response = await fetch(url, { redirect: 'manual', signal: signal ? AbortSignal.any([signal, timeout]) : timeout });
    if ([301, 302, 303, 307, 308].includes(response.status) && response.headers.has('location')) {
      url = new URL(response.headers.get('location'), url);
      continue;
    }
    if (!response.ok) throw new Error('http_' + response.status);
    if (Number(response.headers.get('content-length')) > limit) throw new Error('response_too_large');
    const reader = response.body.getReader();
    const chunks = [];
    let size = 0;
    for (;;) {
      const { done, value: chunk } = await reader.read();
      if (done) break;
      size += chunk.length;
      if (size > limit) {
        await reader.cancel();
        throw new Error('response_too_large');
      }
      chunks.push(chunk);
    }
    const bytes = new Uint8Array(size);
    let offset = 0;
    for (const chunk of chunks) {
      bytes.set(chunk, offset);
      offset += chunk.length;
    }
    return { bytes, url: url.href, type: response.headers.get('content-type')?.split(';')[0] };
  }
  throw new Error('too_many_redirects');
}

const tags = ['p','h2','h3','h4','h5','blockquote','em','strong','i','b','a','br','hr','ul','ol','li',
  'figure','figcaption','sup','sub','table','thead','tbody','tr','th','td','img','pre','code','dl','dt','dd'];
const withId = new Set(['p', 'h2', 'h3', 'h4', 'h5', 'blockquote', 'li', 'figure', 'pre']);

async function cleanCopy(capture, loadImage, { imageDeadline, requirePunctuatedEnding }) {
  const images = new Map();
  const source = capture.article.publisherUrl ?? capture.pageUrl;
  const safeAbsolute = value => {
    try {
      return cleanUrl(new URL(value, source).href);
    } catch {
      return undefined;
    }
  };
  let block = 0;
  const html = sanitizeHtml(capture.content.html, {
    allowedTags: tags,
    allowedAttributes: { '*': ['id'], a: ['href'], img: ['src','alt'], td: ['colspan','rowspan'], th: ['colspan','rowspan'] },
    allowedSchemes: ['http', 'https'],
    allowProtocolRelative: false,
    nonTextTags: ['script','style','textarea','option','iframe','object','svg','math','template','form','noscript','button','audio','video'],
    transformTags: {
      '*': (tagName, attribs) => ({ tagName, attribs: {
        ...attribs, ...(withId.has(tagName) ? { id: 'block-' + ++block } : { id: undefined }),
      } }),
      a: (tagName, attrs) => ({ tagName, attribs: attrs.href?.startsWith('#') ? {} : { href: attrs.href && safeAbsolute(attrs.href) } }),
      img: (tagName, attrs) => {
        const url = attrs.src && safeAbsolute(attrs.src);
        if (url && !images.has(url)) images.set(url, 'image-' + (images.size + 1));
        return { tagName, attribs: { src: url && images.get(url), alt: attrs.alt ?? '' } };
      },
    },
    exclusiveFilter: frame => frame.tag === 'img' && !frame.attribs.src,
  });
  const { document } = parseHTML('<article>' + html + '</article>');
  const paragraphs = [...document.querySelectorAll('p,blockquote,li')]
    .map(node => node.textContent.trim()).filter(Boolean);
  const text = paragraphs.join(' ');
  if (!text) return { reason: 'insufficient_body' };
  if (!capture.content.partial) {
    if (previewMarker.test(text)) return { reason: 'publisher_preview' };
    if (text.split(/\s+/).length < 90 || paragraphs.length < 3) return { reason: 'insufficient_body' };
    const ending = paragraphs.at(-1)
      .replace(/\s*♦\s*$/, '')
      .replace(/\s*\p{Extended_Pictographic}\s*$/u, '.')
      .replace(/\s*[—–]\s*(?:With reporting by .+|[\p{Lu}][\p{L}'’.-]+(?: [\p{Lu}][\p{L}'’.-]+){0,4})$/u, '')
      .replace(/\s*\d+(?:\s+\d+)*$/, '');
    if (requirePunctuatedEnding && !/[.!?…][”’"')\]»]*$/.test(ending)) return { reason: 'unconfirmed_ending' };
  }

  const cover = capture.content.coverUrl && safeAbsolute(capture.content.coverUrl);
  if (cover && !images.has(cover)) images.set(cover, 'image-' + (images.size + 1));
  if (images.size > 40 && !imageDeadline) return { reason: 'too_many_images' };
  let body = html;
  const files = new Map();
  let coverPath;
  for (const [url, placeholder] of [...images].slice(0, 40)) {
    if (imageDeadline?.aborted) break;
    try {
      const { bytes, type } = await loadImage(url);
      const image = imageTypes[type];
      if (!image || bytes.length < 32 || !image[1](bytes)) throw new Error('invalid_image');
      const path = 'images/' + placeholder + '.' + image[0];
      files.set(path, { bytes, mediaType: type });
      body = body.replaceAll('src="' + placeholder + '"', 'src="' + path + '"');
      if (url === cover) coverPath = path;
    } catch (error) {
      console.log(JSON.stringify({ event: 'image', host: new URL(url).hostname, targetHost: error.hostname, outcome: error.message }));
      if (!imageDeadline && body.includes('src="' + placeholder + '"')) return { reason: 'required_image_unavailable' };
    }
  }
  if (imageDeadline) body = body.replace(/<img\b[^>]*\bsrc="image-\d+"[^>]*>/g, '');
  files.set('article.html', { bytes: encoder.encode(body), mediaType: 'text/html; charset=UTF-8' });
  return { files, coverPath };
}

async function recordEntry(env, capture, origin, favorite) {
  const page = cleanUrl(capture.pageUrl);
  const canonical = capture.article.publisherUrl ? cleanUrl(capture.article.publisherUrl) : page;
  const publisher = isArchive(canonical) ? null : canonical;
  const lookup = await first(env, `SELECT article_id, url FROM article_urls
    WHERE url IN (?, ?) ORDER BY url = ? DESC LIMIT 1`, canonical, page, canonical);
  const articleId = lookup?.article_id ?? 'a-' + (await sha256(encoder.encode(canonical))).slice(0, 32);
  const date = Date.now();
  const publication = capture.article.publication;
  const website = publication?.websiteUrl && new URL(publication.websiteUrl).origin;
  const readerPage = new URL(page);
  const resolvedReaderPost = publisher && canonical !== page && website === new URL(canonical).origin &&
    publication?.platform === 'substack' && readerPage.hostname === 'substack.com' &&
    /^\/home\/post\/p-\d+\/?$/.test(readerPage.pathname);
  const publicationId = publication && 'p-' + (await sha256(encoder.encode((website ?? '') + '\n' + publication.name))).slice(0, 22);
  const statements = [];
  const add = (sql, ...args) => statements.push(prepare(env, sql, ...args));
  if (publication) add('INSERT OR IGNORE INTO publications (id,name,website_url,platform) VALUES (?,?,?,?)', publicationId, publication.name, website ?? null, publication.platform);
  add(`INSERT INTO articles (id,publication_id,title,published_on,created_at)
    VALUES (?,COALESCE((SELECT id FROM publications WHERE website_url = ?),(SELECT id FROM publications WHERE id = ?)),?,?,?)
    ON CONFLICT(id) DO UPDATE SET
      title = CASE WHEN ? THEN excluded.title ELSE articles.title END,
      publication_id = CASE WHEN ? AND articles.publication_id IN
        (SELECT id FROM publications WHERE website_url = 'https://substack.com') THEN excluded.publication_id
        ELSE COALESCE(articles.publication_id, excluded.publication_id) END,
      published_on = COALESCE(articles.published_on, excluded.published_on)`,
    articleId, website ?? null, publicationId ?? null, capture.article.title, capture.article.publishedOn ?? null, date,
    capture.content && !capture.content.partial ? 1 : 0, resolvedReaderPost ? 1 : 0);
  if (resolvedReaderPost) {
    add("UPDATE article_urls SET kind='alias' WHERE article_id=? AND url=? AND kind='publisher'", articleId, page);
  }
  for (const url of new Set([canonical, page])) {
    add('INSERT OR IGNORE INTO article_urls (article_id,url,kind) VALUES (?,?,?)',
      articleId, url, isArchive(url) ? 'snapshot' : url === publisher && !resolvedReaderPost ? 'publisher' : 'alias');
  }
  if (resolvedReaderPost) {
    add(`UPDATE article_urls SET kind='publisher' WHERE article_id=? AND url=? AND kind='alias'
      AND NOT EXISTS (SELECT 1 FROM article_urls WHERE article_id=? AND kind='publisher')`, articleId, canonical, articleId);
  }
  for (const [position, name] of (capture.article.authors ?? []).slice(0, 20).entries()) {
    add('INSERT OR IGNORE INTO article_authors (article_id,position,name) VALUES (?,?,?)', articleId, position, name);
  }
  add('INSERT OR IGNORE INTO library_entries (article_id,added_at) VALUES (?,?)', articleId, date);
  if (favorite) add(`UPDATE library_entries SET is_favorite=1, favorited_at=${nextFavoriteTime}
    WHERE article_id=? AND is_favorite=0
    AND NOT EXISTS (SELECT 1 FROM library_saves WHERE origin=? AND request_id=?)`,
    date, articleId, origin, capture.requestId);
  add('INSERT OR IGNORE INTO library_saves (article_id,origin,request_id,saved_at) VALUES (?,?,?,?)',
    articleId, origin, capture.requestId, date);
  await env.DB.batch(statements);
  return articleId;
}

export async function saveCapture(env, input, options = {}) {
  const capture = parseBrowserCapture(input);
  const partial = Boolean(capture.content?.partial);
  const origin = options.origin ?? 'manual';
  const existingRequest = await first(env, 'SELECT article_id FROM library_saves WHERE origin=? AND request_id=?',
    origin, capture.requestId);
  const articleId = existingRequest?.article_id ?? await recordEntry(env, capture, origin,
    options.favorite && (partial || capture.content?.userConfirmedComplete));
  // Keep capture IDs stable so retries still resolve pre-migration attempts.
  const captureId = 'c-' + (await sha256(encoder.encode('owner\n' + origin + '\n' + capture.requestId))).slice(0, 40);
  const method = options.method ?? (isArchive(capture.pageUrl) ? 'archive_snapshot' : 'browser_tab');
  const evidence = partial ? 'user_confirmed'
    : options.evidence ?? (capture.content?.userConfirmedComplete ? 'user_confirmed' : null);
  const start = Date.now();
  const previous = await first(env, 'SELECT status,reason_code FROM capture_attempts WHERE id=?', captureId);
  let reason = options.reason ?? (!capture.content ? 'link_only' : 'unverified_body');
  if (!previous && capture.content && evidence) {
    const userConfirmed = evidence === 'user_confirmed';
    const imageDeadline = options.publicationCapture || userConfirmed ? AbortSignal.timeout(25_000) : undefined;
    const loadImage = options.loadImage ?? (url => boundedFetch(url, { assets: true, signal: imageDeadline }));
    const cleaned = await cleanCopy(capture, loadImage, { imageDeadline, requirePunctuatedEnding: !userConfirmed });
    if (cleaned.files) {
      const current = options.publicationCapture && await first(env, `SELECT version,is_partial FROM current_article_copies
        JOIN article_copies USING(article_id,version) WHERE article_id=?`, articleId);
      if (current && !current.is_partial && !partial) {
        const saved = await getManifest(env, articleId, current.version);
        if (saved && cleaned.files.size - 1 <= saved.manifest.images.length) {
          return { articleId, status: 'ready_to_download', imageCount: saved.manifest.images.length };
        }
      }
      const prefix = readingCopyPrefix(articleId, captureId + '-' + crypto.randomUUID());
      const assets = [];
      for (const [path, { bytes, mediaType }] of cleaned.files) {
        await env.COPIES.put(prefix + path, bytes, { httpMetadata: { contentType: mediaType } });
        assets.push({ path, mediaType, byteLength: bytes.length, sha256: await sha256(bytes) });
      }
      const key = prefix + 'manifest.json';
      let committed;
      // Concurrent saves can pick the same version before either commits its copy.
      for (let attempt = 0; attempt < 3 && !committed; attempt++) {
        const previousCopy = await first(env, 'SELECT MAX(version) AS version FROM article_copies WHERE article_id=?', articleId);
        const version = Math.max(Date.now(), (previousCopy?.version ?? 0) + 1);
        const manifest = {
          schemaVersion: 1, articleId, copyVersion: version, body: assets.at(-1), images: assets.slice(0, -1),
          coverPath: cleaned.coverPath,
        };
        await env.COPIES.put(key, JSON.stringify(manifest), { httpMetadata: { contentType: 'application/json' } });
        await env.DB.batch([
          prepare(env, `INSERT OR IGNORE INTO capture_attempts
            (id,article_id,method,source_url,started_at,finished_at,status,verification_method)
            SELECT ?,?,?,?,?,?,'verified',? WHERE NOT EXISTS (
              SELECT 1 FROM article_copies WHERE article_id=? AND version=?
            )`, captureId, articleId, method, capture.pageUrl, start, Date.now(), evidence, articleId, version),
          prepare(env, `INSERT OR IGNORE INTO article_copies (article_id,version,capture_attempt_id,manifest_key,created_at,is_partial)
            SELECT article_id,?,id,?,?,? FROM capture_attempts WHERE id=? AND status='verified'`,
          version, key, Date.now(), Number(partial), captureId),
          prepare(env, `INSERT INTO current_article_copies SELECT article_id,version FROM article_copies WHERE capture_attempt_id=?
            ON CONFLICT(article_id) DO UPDATE SET version=excluded.version WHERE EXISTS (
              SELECT 1 FROM article_copies AS incoming JOIN article_copies AS active USING(article_id)
              WHERE incoming.article_id=excluded.article_id AND incoming.version=excluded.version
                AND active.version=current_article_copies.version
                AND (incoming.is_partial < active.is_partial OR (
                  incoming.is_partial = active.is_partial AND incoming.version > active.version
                  AND (? = 0 OR active.version = ?)
                ))
            )`, captureId, Number(Boolean(options.publicationCapture)), current?.version ?? null),
        ]);
        committed = await first(env, 'SELECT manifest_key FROM article_copies WHERE capture_attempt_id=?', captureId);
      }
      if (committed?.manifest_key !== key) {
        await env.COPIES.delete([key, ...assets.map(asset => prefix + asset.path)]);
        if (!committed) throw new Error('copy_commit_conflict');
      }
    } else {
      reason = cleaned.reason;
    }
  }
  if (!previous) await prepare(env, `INSERT OR IGNORE INTO capture_attempts
    (id,article_id,method,source_url,started_at,finished_at,status,reason_code)
    VALUES (?,?,?,?,?,?,'needs_capture',?)`, captureId, articleId, method, capture.pageUrl, start, Date.now(), reason).run();
  const state = await first(env, 'SELECT reading_status,copy_version,is_partial FROM library_article_status WHERE article_id=?', articleId);
  const saved = options.publicationCapture && state.copy_version && await getManifest(env, articleId, state.copy_version);
  return { articleId, status: state.reading_status, reasonCode: state.reading_status === 'needs_capture' ? previous?.reason_code ?? reason : undefined,
    ...(state.is_partial ? { partial: true } : {}),
    ...(saved ? { imageCount: saved.manifest.images.length } : {}) };
}

export async function listLibrary(env) {
  const { results } = await prepare(env, `SELECT status.article_id AS id, status.reading_status AS status,
    status.copy_version AS version,status.is_partial,status.added_at,status.saved_manually,status.saved_automatically,
    entries.is_favorite,entries.favorited_at,
    articles.title, articles.published_on, COALESCE(publications.name,'Unknown publication') AS publication,
    publications.platform, publications.id AS publication_id, publications.website_url AS publication_website, COALESCE(
      (SELECT url FROM article_urls WHERE article_id=articles.id AND kind='publisher' LIMIT 1),
      (SELECT url FROM article_urls WHERE article_id=articles.id LIMIT 1)) AS url,
    (SELECT group_concat(name, ', ') FROM (SELECT name FROM article_authors WHERE article_id=articles.id ORDER BY position)) AS byline,
    (SELECT reason_code FROM capture_attempts WHERE article_id=articles.id ORDER BY rowid DESC LIMIT 1) AS reason,
    reading_progress.fraction_read AS fraction, reading_progress.block_id,
    reading_progress.updated_at, reading_progress.finished_at, reading_progress.copy_version AS progress_version
    FROM library_article_status AS status JOIN articles ON articles.id=status.article_id
    JOIN library_entries AS entries ON entries.article_id=status.article_id
    LEFT JOIN publications ON publications.id=articles.publication_id
    LEFT JOIN reading_progress ON reading_progress.article_id=articles.id
    ORDER BY status.added_at DESC, articles.title`).all();
  return results;
}

export async function putFavorite(env, id, favorite) {
  if (typeof favorite !== 'boolean') throw new TypeError('Invalid favorite status');
  const entry = favorite
    ? await first(env, `UPDATE library_entries SET is_favorite=1,
        favorited_at=COALESCE(favorited_at, ${nextFavoriteTime}) WHERE article_id=? RETURNING article_id`, Date.now(), id)
    : await first(env, `UPDATE library_entries SET is_favorite=0, favorited_at=NULL
        WHERE article_id=? RETURNING article_id`, id);
  return Boolean(entry);
}

export async function moveFavoriteToTop(env, id) {
  const entry = await first(env, `UPDATE library_entries SET favorited_at=${nextFavoriteTime}
    WHERE article_id=? AND is_favorite=1 RETURNING article_id`, Date.now(), id);
  return Boolean(entry);
}

export async function getManifest(env, id, version) {
  const row = await first(env, `SELECT manifest_key FROM article_copies
    WHERE article_id=? AND version=?`, id, version);
  if (!row) return undefined;
  const file = await env.COPIES.get(row.manifest_key);
  if (!file) return undefined;
  return { manifest: await file.json(), prefix: row.manifest_key.slice(0, -'manifest.json'.length) };
}

export async function putProgress(env, id, progress) {
  const { fraction, version, blockId, updatedAt, finished, finishedAt } = progress;
  if (!Number.isFinite(fraction) || fraction < 0 || fraction > 1 || !Number.isSafeInteger(version)
      || !Number.isSafeInteger(updatedAt) || updatedAt < 1 || updatedAt > Date.now() + 60_000
      || (finishedAt !== undefined && (!finished || !Number.isSafeInteger(finishedAt) || finishedAt < 1 || finishedAt > updatedAt))
      || (blockId != null && !/^block-\d+$/.test(blockId)) || typeof finished !== 'boolean') throw new TypeError('Invalid reading position');
  const completion = finished ? (finishedAt ?? updatedAt) : null;
  await prepare(env, `INSERT INTO reading_progress
    (article_id,copy_version,block_id,fraction_read,started_at,updated_at,finished_at)
    SELECT ?,?,?,?,?,?,? FROM article_copies JOIN library_entries USING(article_id)
    WHERE article_id=? AND version=?
    ON CONFLICT(article_id) DO UPDATE SET copy_version=excluded.copy_version, block_id=excluded.block_id,
    fraction_read=excluded.fraction_read,updated_at=excluded.updated_at,revision=reading_progress.revision+1,
    started_at=MIN(reading_progress.started_at, excluded.started_at),
    finished_at=COALESCE(reading_progress.finished_at, excluded.finished_at)
    WHERE excluded.updated_at >= reading_progress.updated_at`,
    id,version,blockId ?? null,fraction,completion ?? updatedAt,updatedAt,completion,id,version).run();
}
