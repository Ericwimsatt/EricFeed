import { XMLParser } from 'fast-xml-parser';
import { parseHTML } from 'linkedom';
import { inspectPage } from '../capture-page.mjs';
import { boundedFetch, cleanUrl, encoder, isArchive, prepare, saveCapture, sha256 } from './library.mjs';

export const sources = [
  ['atlantic', 'The Atlantic', 'https://www.theatlantic.com/feed/all/'],
  ['ft', 'FT Alphaville', 'https://www.ft.com/stream/89d15f70-640d-11e4-9803-0800200c9a66?format=rss'],
  ['trend', 'The Trend Report', 'https://1234kyle5678.substack.com/feed', 'substack'],
  ['ny', 'The New Yorker', 'https://www.newyorker.com/feed/magazine/rss'],
  ['harper', 'Harper’s Magazine', 'https://harpers.org/feed/'],
  ['time', 'TIME', 'https://time.com/feed/'],
  ['scholar', 'The American Scholar', 'https://theamericanscholar.org/feed/'],
  ['yale', 'The Yale Review', 'https://yalereview.org/issues', 'website', true],
].map(([id, name, url, platform = 'website', listing = false]) => ({ id, name, url, platform, listing }));

const decoder = new TextDecoder();
const asList = value => Array.isArray(value) ? value : value == null ? [] : [value];
const label = value => typeof value === 'string' ? value.trim() : value?.['#text']?.trim();
const xml = new XMLParser({ ignoreAttributes: false, parseTagValue: false, processEntities: true });

export function readFeed(markup, url) {
  if (/<!ENTITY/i.test(markup)) throw new Error('unsupported_feed');
  const parsed = xml.parse(markup);
  const feed = parsed.rss?.channel ?? parsed.feed;
  if (!feed) throw new Error('invalid_feed');
  return asList(feed.item ?? feed.entry).flatMap(entry => {
    const link = asList(entry.link).find(item => typeof item === 'string' || !item['@_rel'] || item['@_rel'] === 'alternate');
    const href = typeof link === 'string' ? link : link?.['@_href'];
    const title = label(entry.title);
    const date = new Date(label(entry.pubDate ?? entry.published ?? entry.updated ?? entry['dc:date']) ?? '');
    if (!href || !title) return [];
    try {
      return [{ url: cleanUrl(new URL(href, url).href), title, publishedOn: Number.isNaN(+date) ? undefined : date.toISOString().slice(0, 10) }];
    } catch {
      return [];
    }
  });
}

function inspectHTML(markup, url, mode) {
  const { document } = parseHTML(markup);
  // Bind the same DOM extractor used by the extension to this parsed response.
  return inspectPage(mode, { document, location: new URL(url) });
}

export async function importArticle(env, item, { origin = 'manual', allowFetch = true } = {}) {
  const pageUrl = cleanUrl(item.url);
  const site = new URL(pageUrl);
  const source = item.publication ?? sources.find(entry => new URL(entry.url).hostname === site.hostname);
  const article = {
    title: item.title || site.pathname.split('/').filter(Boolean).at(-1)?.replaceAll('-', ' ') || site.hostname,
    publisherUrl: isArchive(pageUrl) ? undefined : pageUrl,
    publication: source && { name: source.name, websiteUrl: new URL(source.websiteUrl ?? source.url).origin, platform: source.platform },
    publishedOn: item.publishedOn,
  };
  const requestId = item.requestId ?? (origin === 'automatic'
    ? 'feed-' + await sha256(encoder.encode(pageUrl)) + '-' + new Date().toISOString().slice(0, 10)
    : crypto.randomUUID());
  let capture = { schemaVersion: 1, pageUrl, requestId, article };
  let reason = 'link_only';
  let evidence;
  if (allowFetch) {
    try {
      const page = await boundedFetch(pageUrl);
      const extracted = inspectHTML(decoder.decode(page.bytes), page.url);
      if (extracted.article.title && extracted.stats.words >= 90) {
        capture = { ...capture, article: { ...article, ...extracted.article, publication: article.publication ?? extracted.article.publication } };
      }
      const espnStory = /^https:\/\/(?:www\.)?espn\.com\/[^?#]*\/story\/_\/id\/\d+(?:[/?#]|$)/;
      const validated = (source && ['ny', 'harper', 'time', 'scholar', 'yale'].includes(source.id))
        || (espnStory.test(pageUrl) && espnStory.test(page.url));
      if (extracted.content && validated && !isArchive(pageUrl)) {
        capture.content = extracted.content;
        evidence = 'validated_full_text_source';
      }
      reason = extracted.reason ?? 'unverified_body';
    } catch (error) {
      reason = /^http_/.test(error.message) ? error.message : 'publisher_unavailable';
    }
  }
  const result = await saveCapture(env, capture, {
    origin, reason, evidence, method: isArchive(pageUrl) ? 'archive_snapshot' : 'publisher_page',
  });
  console.log(JSON.stringify({ event: 'capture', source: source?.id, articleId: result.articleId, path: isArchive(pageUrl) ? 'archive_snapshot' : 'publisher_page',
    outcome: result.status, reason: result.reasonCode }));
  return result;
}

export async function startImport(env, ctx) {
  const now = Date.now();
  const disabled = await prepare(env, 'SELECT source_id FROM feed_sources WHERE enabled=0').all();
  const selected = sources.filter(source => !disabled.results.some(row => row.source_id === source.id));
  await prepare(env, "UPDATE import_runs SET finished_at=?,errors='[\"Previous run expired\"]' WHERE finished_at IS NULL AND created_at<?",
    now, now - 30 * 60_000).run();
  const id = crypto.randomUUID();
  await prepare(env, 'INSERT OR IGNORE INTO import_runs(id,created_at,sources) VALUES (?,?,?)',
    id, now, selected.length).run();
  const row = await prepare(env, 'SELECT id FROM import_runs WHERE id=? OR finished_at IS NULL', id).first();
  if (row.id === id) ctx.waitUntil(runImport(env, id, selected));
  return row.id;
}

async function runImport(env, id, selected) {
  const candidates = new Map();
  const errors = [];
  const update = (changes, ...args) => prepare(env, 'UPDATE import_runs SET ' + changes + ' WHERE id=?', ...args, id).run();
  try {
    for (const source of selected) {
      const started = Date.now();
      try {
        const page = await boundedFetch(source.url);
        const markup = decoder.decode(page.bytes);
        const items = source.listing ? inspectHTML(markup, page.url, 'publication').links : readFeed(markup, page.url);
        if (!items.length) throw new Error('no_candidates');
        const cutoff = Date.now() - 14 * 86_400_000;
        for (const item of items.filter(item => !item.publishedOn || +new Date(item.publishedOn) >= cutoff).slice(0, 4)) {
          candidates.set(item.url, { ...item, publication: source });
        }
        console.log(JSON.stringify({ event: 'discovery', runId: id, source: source.id, durationMs: Date.now() - started, bytes: page.bytes.length, contentType: page.type, count: items.length }));
      } catch (error) {
        errors.push(source.name + ' · ' + error.message);
      } finally {
        await update('checked=checked+1,errors=?', JSON.stringify(errors));
      }
    }
    await update('candidates=?', candidates.size);
    for (const item of candidates.values()) {
      try {
        const known = await prepare(env, `SELECT status.reading_status,status.is_partial FROM article_urls JOIN library_article_status AS status
          USING(article_id) WHERE url=?`, item.url).first();
        const result = known?.reading_status === 'ready_to_download' && !known.is_partial ? { status: known.reading_status }
          : await importArticle(env, item, { origin: 'automatic' });
        await update(result.status === 'ready_to_download' && !result.partial
          ? 'processed=processed+1,ready=ready+1' : 'processed=processed+1,needs_capture=needs_capture+1');
      } catch {
        errors.push(item.publication.name + ' · capture failed');
        await update('processed=processed+1,errors=?', JSON.stringify(errors));
      }
    }
  } finally {
    await update('finished_at=?,errors=?', Date.now(), JSON.stringify(errors));
  }
}
