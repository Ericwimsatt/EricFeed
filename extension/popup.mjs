import { inspectPage } from './capture-page.mjs';

const $ = selector => document.querySelector(selector);
let connection = (await chrome.storage.local.get('connection')).connection;
let tab;
let capture;
const status = message => { $('#status').textContent = message; };
const local = host => host === '127.0.0.1' || host === 'localhost';

function serviceLocation(value) {
  const url = new URL(value);
  if (url.username || url.password || (url.protocol !== 'https:' && !(url.protocol === 'http:' && local(url.hostname)))) {
    throw new Error('Enter an HTTPS EricFeed address or a local development address.');
  }
  return url;
}

async function api(path, value, target = connection) {
  const result = await fetch(target.origin + '/api/' + path, {
    method: 'POST', headers: {
      'Content-Type': 'application/json',
      ...(target.token ? { Authorization: 'Bearer ' + target.token } : {}),
    },
    body: JSON.stringify(value), signal: AbortSignal.timeout(90_000),
  });
  const response = await result.json();
  if (!result.ok) throw new Error(response.error ?? 'EricFeed could not complete the request.');
  return response;
}

const permission = url => chrome.permissions.request({ origins: [url.protocol + '//' + url.hostname + '/*'] });
async function inspect(tabId, mode) {
  const results = await chrome.scripting.executeScript({ target: { tabId }, func: inspectPage, args: [mode] });
  if (!results[0]?.result) throw new Error('Could not read this browser tab.');
  return results[0].result;
}
async function setup() {
  $('#pair').hidden = Boolean(connection);
  $('main').hidden = !connection;
  if (!connection) {
    $('#server').value ||= 'http://127.0.0.1:4173';
    return;
  }
  $('#library').href = connection.origin;
  $('#save').disabled = true;
  $('#list').disabled = true;
  try {
    [tab] = await chrome.tabs.query({ active: true, currentWindow: true, lastFocusedWindow: true });
    capture = await inspect(tab.id, 'article');
    $('#title').textContent = capture.article.title;
    $('#publication').textContent = capture.article.publication.name;
    $('#byline').textContent = capture.article.authors?.join(', ') ?? '';
    $('#listing').textContent = capture.listing ? new URL(capture.listing).hostname + new URL(capture.listing).pathname : 'Use a publication listing page';
    $('#listing-url').value = capture.listing ?? capture.article.publication.websiteUrl;
    $('#save').disabled = false;
    $('#list').disabled = false;
  } catch {
    status('Open an article or publication in Chrome, then reopen EricFeed.');
  }
}

$('#pair').onsubmit = async event => {
  event.preventDefault();
  try {
    const target = serviceLocation($('#server').value);
    if (!(await permission(target))) throw new Error('EricFeed needs access to the address you entered.');
    const result = await api('pair', { code: $('#code').value.trim() }, { origin: target.origin });
    connection = { origin: target.origin, token: result.token };
    await chrome.storage.local.set({ connection });
    status('Extension paired.');
    await setup();
  } catch (error) { status(error.message); }
};
$('#unpair').onclick = async () => {
  await chrome.storage.local.remove('connection');
  connection = undefined;
  $('#code').value = '';
  await setup();
  status('Extension unpaired.');
};
async function save(full) {
  $('#save').disabled = true;
  $('#link').disabled = true;
  status('Saving to EricFeed…');
  try {
    const value = { ...capture, requestId: crypto.randomUUID(), content: full
      ? { ...capture.content, userConfirmedComplete: true } : undefined };
    const result = await api('capture', value);
    if (result.status === 'ready_to_download') {
      $('#preview').hidden = true;
      status('Article saved. Ready to download.');
    } else {
      $('#preview').hidden = !full;
      status(full ? 'This copy needs attention (' + result.reasonCode?.replaceAll('_', ' ') + ').' : 'Link saved under Needs capture.');
    }
  } catch (error) { status(error.message); }
  finally { $('#save').disabled = false; $('#link').disabled = false; }
}
$('#save').onclick = () => {
  if (capture?.content) save(true);
  else { $('#preview').hidden = false; $('#link').focus(); }
};
$('#link').onclick = () => save(false);
$('#cancel').onclick = () => { $('#preview').hidden = true; $('#save').focus(); };

async function listingCapture(url, includeCurrent) {
  const target = serviceLocation(url);
  const current = new URL(capture.pageUrl);
  const needsTab = current.origin + current.pathname !== target.origin + target.pathname;
  if (needsTab && !(await permission(target))) throw new Error('Allow access to the publication listing to save its articles.');
  let listingTab;
  try {
    if (needsTab) {
      listingTab = await chrome.tabs.create({ url: target.href, active: false });
      for (let attempt = 0; attempt < 24; attempt++) {
        const active = await chrome.tabs.get(listingTab.id);
        if (active.status === 'complete') break;
        await new Promise(resolve => setTimeout(resolve, 250));
      }
    }
    const result = await inspect(listingTab?.id ?? tab.id, 'publication');
    if (!result.links.length) {
      $('#alternate').hidden = false;
      throw new Error('No issue or listing links found. Choose another publication page.');
    }
    if (includeCurrent && capture.article.publisherUrl && !result.links.some(link => link.url === capture.article.publisherUrl)) {
      result.links.unshift({ url: capture.article.publisherUrl, title: capture.article.title });
    }
    const queued = await api('publication', { ...result, links: result.links.slice(0, 40), requestId: crypto.randomUUID() });
    $('#alternate').hidden = true;
    status(queued.results.length + ' article links saved. Open a readable article to capture its full text.');
  } finally {
    if (listingTab) await chrome.tabs.remove(listingTab.id).catch(() => {});
  }
}
async function savePublication(url, includeCurrent) {
  $('#list').disabled = true;
  status('Finding article links…');
  try { await listingCapture(url, includeCurrent); }
  catch (error) { status(error.message); }
  finally { $('#list').disabled = false; }
}
$('#list').onclick = () => savePublication(capture.listing ?? capture.article.publication.websiteUrl, true);
$('#alternate').onsubmit = event => { event.preventDefault(); savePublication($('#listing-url').value, false); };

await setup();
