import { inspectPage } from './capture-page.mjs';

const $ = selector => document.querySelector(selector);
const params = new URLSearchParams(location.search);
const publicationJob = params.get('publication');
const libraryOrigin = 'https://feeder.gingernet.net';
await chrome.storage.local.remove(['connection', 'libraryOrigin']);
let tab;
let capture;
let previewButton;
const status = message => { $('#status').textContent = message; };
const local = host => host === '127.0.0.1' || host === 'localhost';

function serviceLocation(value) {
  const url = new URL(value);
  if (url.username || url.password || (url.protocol !== 'https:' && !(url.protocol === 'http:' && local(url.hostname)))) {
    throw new Error('Enter an HTTPS publication URL.');
  }
  return url;
}

async function api(path, value) {
  const result = await fetch(libraryOrigin + '/api/' + path, {
    method: 'POST', credentials: 'omit', redirect: 'error', headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(value), signal: AbortSignal.timeout(90_000),
  }).catch(error => {
    if (!(error instanceof TypeError) && error.name !== 'TimeoutError') throw error;
    throw new Error('Could not reach the feeder library.');
  });
  const response = await result.json();
  if (!result.ok) throw new Error(response.error ?? 'feeder could not complete the request.');
  return response;
}

const hostAccess = url => ({ origins: [url.protocol + '//' + url.hostname + '/*'] });
const permission = url => chrome.permissions.request(hostAccess(url));
async function inspect(tabId, mode) {
  const results = await chrome.scripting.executeScript({ target: { tabId }, func: inspectPage, args: [mode] });
  if (!results[0]?.result) throw new Error('Could not read this browser tab.');
  return results[0].result;
}
async function setup() {
  try {
    [tab] = await chrome.tabs.query({ active: true, currentWindow: true, lastFocusedWindow: true });
    capture = await inspect(tab.id, 'article');
    $('#title').textContent = capture.article.title;
    $('#publication').textContent = capture.article.publication.name;
    $('#listing-url').value = capture.listing ?? capture.article.publication.websiteUrl;
    $('#article-details').hidden = false;
    $('#save').disabled = false;
    $('#favorite').disabled = false;
    $('#list').disabled = false;
  } catch {
    status('Open an article or publication in Chrome, then reopen feeder.');
  }
}

async function runAction(message, action) {
  const controls = ['#save', '#favorite', '#list', '#partial', '#link', '#cancel', '#save-listing'].map($).filter(control => !control.disabled);
  controls.forEach(control => { control.disabled = true; });
  status(message);
  try { await action(); }
  catch (error) { status(error.message); }
  finally { controls.forEach(control => { control.disabled = false; }); }
}

function save(kind, captureMode) {
  return runAction('Saving article…', async () => {
    $('#alternate').hidden = true;
    const { partialContent, ...value } = capture;
    const full = kind === 'full';
    const content = full ? { ...capture.content, userConfirmedComplete: true }
      : kind === 'partial' ? { ...partialContent, partial: true } : undefined;
    const result = await api('capture', { ...value, requestId: crypto.randomUUID(), captureMode, content });
    $('#preview').hidden = true;
    const favorite = Boolean(content) && captureMode === 'article';
    if (content && result.partial) status(favorite ? 'Partial article saved to Favorites.' : 'Partial article saved to Recently added.');
    else if (result.status === 'ready_to_download') status(favorite ? 'Saved to Favorites.' : 'Saved to Recently added.');
    else if (content) status(favorite ? 'Added to Favorites. The reading copy needs capture.' : 'Article saved. The reading copy needs capture.');
    else status('Link saved under Needs capture.');
  });
}
function requestArticleSave(event) {
  const button = event.currentTarget;
  if (capture.content) return save('full', button.dataset.captureMode);
  previewButton = button;
  $('#alternate').hidden = true;
  $('#preview').hidden = false;
  $('#partial').hidden = !capture.partialContent;
  status(capture.reason === 'publisher_preview'
    ? 'The publisher is showing a preview. Open the full article in this tab, then try saving again.'
    : 'Feeder couldn’t find enough article text on this page.');
  $(capture.partialContent ? '#partial' : '#link').focus();
}
$('#save').onclick = requestArticleSave;
$('#favorite').onclick = requestArticleSave;
$('#partial').onclick = () => save('partial', previewButton.dataset.captureMode);
$('#link').onclick = () => save('link', previewButton.dataset.captureMode);
$('#cancel').onclick = () => { $('#preview').hidden = true; status(''); previewButton.focus(); };

const wait = ms => new Promise(resolve => setTimeout(resolve, ms));

async function withLoadedTab(url, read) {
  const { id } = await chrome.tabs.create({ url, active: false });
  try {
    for (let attempt = 0; attempt < 48; attempt++) {
      const opened = await chrome.tabs.get(id);
      if (opened.status === 'complete' && opened.url && opened.url !== 'about:blank') return await read(id);
      await wait(250);
    }
    throw new Error('The page took too long to load.');
  } finally {
    await chrome.tabs.remove(id).catch(() => {});
  }
}

async function startPublication(url, includeCurrent) {
  const target = serviceLocation(url);
  const current = new URL(capture.pageUrl);
  const onListing = current.origin === target.origin && current.pathname === target.pathname;
  let listing;
  if (onListing) {
    listing = await inspect(tab.id, 'publication');
    if (!listing.links.length) {
      $('#alternate').hidden = false;
      throw new Error('No article links found. Try another publication listing.');
    }
  }
  const currentArticle = includeCurrent && !onListing && capture.article.publisherUrl
    ? { url: capture.article.publisherUrl, title: capture.article.title } : undefined;
  const key = 'publication-' + crypto.randomUUID();
  await chrome.storage.session.set({ [key]: { url: target.href, listing, currentArticle } });
  await chrome.tabs.create({ url: chrome.runtime.getURL('popup.html?publication=' + key) });
}

async function readPublicationEssay(url) {
  return withLoadedTab(url, async id => {
    for (let attempt = 0; attempt < 4; attempt++) {
      const essay = await inspect(id, 'article');
      const page = new URL(essay.pageUrl);
      const requested = new URL(url);
      if (page.origin !== requested.origin || page.pathname.replace(/\/$/, '') !== requested.pathname.replace(/\/$/, '')) return;
      if (essay.content) return essay;
      if (essay.reason === 'publisher_preview') return;
      await wait(500);
    }
  }).catch(() => undefined);
}

async function runPublication() {
  document.body.dataset.publicationSave = '';
  $('#publication-save').hidden = false;
  status('Finding article links…');
  try {
    const { [publicationJob]: job } = await chrome.storage.session.get(publicationJob);
    if (!job) throw new Error('Open the publication and choose Save Publication to start a new save.');
    await chrome.storage.session.remove(publicationJob);
    const target = new URL(job.url);
    if (!(await chrome.permissions.contains(hostAccess(target)))) {
      const allow = $('#allow-publication');
      status(`Allow access to ${target.hostname} so feeder can read the essays.`);
      allow.hidden = false;
      await new Promise(resolve => {
        allow.onclick = async () => {
          if (await permission(target).catch(() => false)) resolve();
          else status(`Access to ${target.hostname} is needed to read its essays.`);
        };
      });
      allow.hidden = true;
      status('Finding article links…');
    }
    const result = job.listing ?? await withLoadedTab(job.url, id => inspect(id, 'publication'));
    if (!result.links.length) {
      throw new Error('No article links found. Try another publication listing.');
    }
    if (job.currentArticle && !result.links.some(link => link.url === job.currentArticle.url)) {
      result.links.unshift(job.currentArticle);
    }
    $('#publication-title').textContent = result.publication.name;
    const links = result.links.slice(0, 40);
    const requestId = crypto.randomUUID();
    status(`Saving ${links.length} article links…`);
    const queued = await api('publication', { ...result, links, requestId });
    const allowedOrigin = target.origin;
    let readable = 0;
    let illustrated = 0;
    let checked = 0;
    let uploadErrors = 0;
    for (const [index, link] of links.entries()) {
      status(`Checking essay ${index + 1} of ${links.length}. ${readable} ready to read.`);
      let outcome = queued.results[index];
      if (new URL(link.url).origin === allowedOrigin) {
        const essay = await readPublicationEssay(link.url);
        if (essay && (outcome?.status !== 'ready_to_download' || outcome.partial || essay.content.coverUrl || essay.content.html.includes('<img '))) {
          try {
            outcome = await api('capture', {
              ...essay, requestId: requestId + ':essay:' + index, captureMode: 'publication', pageUrl: link.url,
              article: { ...essay.article, publisherUrl: link.url, publication: result.publication },
            });
          } catch {
            uploadErrors++;
          }
        }
      }
      if (outcome?.status === 'ready_to_download' && !outcome.partial) {
        readable++;
        if (outcome.imageCount > 0) illustrated++;
      }
      checked++;
    }
    status(`${readable} of ${checked} essays ready to read. ${checked - readable} need capture.` +
      (illustrated ? ` ${illustrated} with images.` : '') +
      (uploadErrors ? ` Upload failed for ${uploadErrors}. Run Save Publication again to retry.` : ''));
    $('#publication-library').href = libraryOrigin;
    $('#publication-library').hidden = false;
  } catch (error) {
    status(error.message);
  } finally {
    $('#publication-save p').hidden = true;
  }
}
function savePublication(url, includeCurrent) {
  $('#preview').hidden = true;
  return runAction('Finding article links…', () => startPublication(url, includeCurrent));
}
$('#list').onclick = () => savePublication(capture.listing ?? capture.article.publication.websiteUrl, true);
$('#alternate').onsubmit = event => { event.preventDefault(); savePublication($('#listing-url').value, false); };

$('#library').href = libraryOrigin;
if (publicationJob) {
  $('main').hidden = true;
  await runPublication();
} else {
  await setup();
}
