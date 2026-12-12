import { readFile } from 'node:fs/promises';
import { resolve, basename } from 'node:path';
import { parseHTML } from 'linkedom';
import { saveCapture } from '../src/server/library.mjs';
import { initProfile, localStorage } from './local-storage.mjs';

const directory = resolve(process.argv[2] ?? '/tmp/ericfeed-nightly');
const env = localStorage(process.env.ERICFEED_DATA);
await initProfile(env);
const publications = {
  atlantic: ['The Atlantic', 'https://www.theatlantic.com'],
  ft: ['FT Alphaville', 'https://www.ft.com'],
  trend: ['The Trend Report', 'https://1234kyle5678.substack.com'],
  ny: ['The New Yorker', 'https://www.newyorker.com'],
  harper: ["Harper’s Magazine", 'https://harpers.org'],
  time: ['TIME', 'https://time.com'],
  scholar: ['The American Scholar', 'https://theamericanscholar.org'],
  yale: ['The Yale Review', 'https://yalereview.org'],
};
const mime = { jpg: 'image/jpeg', png: 'image/png', webp: 'image/webp', avif: 'image/avif', gif: 'image/gif' };
for (const line of (await readFile(resolve(directory, 'candidates.tsv'), 'utf8')).trim().split('\n')) {
  const [id, pageUrl, title] = line.split('\t');
  const key = id.replace(/\d+$/, '');
  const [name, websiteUrl] = publications[key];
  const capture = { schemaVersion: 1, requestId: 'pilot-2026-12-10-' + id + (id === 'harper1' ? '-footnotes-reviewed' : ['ny1','ny2','time2'].includes(id) ? '-ending-reviewed' : ''), pageUrl, article: {
    title, publisherUrl: pageUrl, publication: { name, websiteUrl, platform: key === 'trend' ? 'substack' : 'website' },
  } };
  const prepared = await readFile(resolve(directory, 'offline-check', id + '.html'), 'utf8').catch(error => {
    if (error.code !== 'ENOENT') throw error;
  });
  if (prepared) {
    const { document } = parseHTML(prepared);
    const original = parseHTML(await readFile(resolve(directory, id + '.html'), 'utf8')).document;
    const date = original.querySelector('meta[property="article:published_time"]')?.getAttribute('content')?.slice(0, 10);
    if (date && /^\d{4}-\d{2}-\d{2}$/.test(date)) capture.article.publishedOn = date;
    const author = original.querySelector('meta[name="author"]')?.getAttribute('content');
    if (author?.trim()) capture.article.authors = [author.trim()];
    capture.content = {
      html: document.querySelector('article').innerHTML,
      coverUrl: new URL(document.querySelector('img').getAttribute('src'), websiteUrl).href,
    };
  }
  const result = await saveCapture(env, 'owner', capture, {
    origin: 'automatic', method: 'publisher_page',
    ...(prepared ? { evidence: 'publisher_match' } : { reason: key === 'trend' ? 'publisher_preview' : 'publisher_blocked' }),
    async loadImage(url) {
      const filename = basename(new URL(url).pathname);
      if (!filename.startsWith(id + '-asset-')) throw new Error('Unrecognized pilot asset');
      return { bytes: await readFile(resolve(directory, 'offline-check', filename)), type: mime[filename.split('.').at(-1)] };
    },
  });
  console.log(id, result.status, result.reasonCode ?? '');
}
