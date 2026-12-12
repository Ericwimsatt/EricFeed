const choices = [
  { id: 'quick', title: 'Quick save', description: 'Two save buttons with the article title and the issue or listing they’ll add.' },
  { id: 'format', title: 'Pick what to save', description: 'Choose full text or link before saving the article. The publication has its own save action.' },
  { id: 'publication', title: 'Publication inbox', description: 'See which issue or listing EricFeed will add alongside the current article.' },
];

const pages = {
  subscriber: {
    title: 'The uses of an empty afternoon', author: 'Mara Ellis', date: 'Dec 8, 2026',
    publication: 'Field Notes Review', path: 'fieldnotes.example/essays/empty-afternoon', full: true,
  },
  public: {
    title: 'What happens to the night sky', author: 'Jon Park', date: 'Dec 4, 2026',
    publication: 'Common Hours', path: 'commonhours.example/essays/night-sky', full: true,
  },
  teaser: {
    title: 'A short history of waiting rooms', author: 'Mara Ellis', date: 'Dec 6, 2026',
    publication: 'Field Notes Review', path: 'fieldnotes.example/essays/waiting-rooms', incomplete: true,
  },
  issue: { title: 'December issue', publication: 'Field Notes Review', path: 'fieldnotes.example/december', listing: true },
  unclear: { title: 'Essays archive', publication: 'Margins', path: 'margins.example/archive/essays', listing: true },
};

const publications = {
  'Field Notes Review': {
    source: { label: 'Latest issue', title: 'December 2026', entries: ['The uses of an empty afternoon', 'A short history of waiting rooms', 'Reading old maps'] },
  },
  'Common Hours': {
    source: { label: 'Recently added', title: 'Latest posts', entries: ['What happens to the night sky', 'The edge of a garden', 'Walking after rain'] },
  },
  Margins: {
    options: [
      { label: 'Publication home page', title: 'margins.example', entries: ['On getting lost', 'Late light', 'A map of small towns'] },
      { label: 'Current listing', title: 'Essays archive', entries: ['On getting lost', 'Still waters'] },
    ],
  },
};

const grid = document.querySelector('#grid');
const restore = document.querySelector('#restore');
const pagination = document.querySelector('#pagination');
const prev = document.querySelector('#prev');
const next = document.querySelector('#next');
let scenario = 'subscriber';
const page = () => pages[scenario];
const preferred = () => scenario === 'subscriber' ? 'text' : 'link';
const publication = () => publications[page().publication];
const sourceState = () => ({
  format: preferred(), result: '', pending: '', request: null,
  confirmPreview: false, chooseSource: false, sourceIndex: 0,
});
const entries = choices.map(choice => ({ ...choice, visibility: 'active', ...sourceState(), savedPublications: new Map() }));

function button(label, action, className = 'text-button', attributes = '') {
  return `<button type="button" class="${className}" data-action="${action}" ${attributes}>${label}</button>`;
}

function saveButton(entry, label, action, variant = 'outline', attributes = '') {
  if (entry.id === 'quick') {
    return button(label, action, 'app-button', `data-variant="${variant}" ${attributes}`);
  }
  return button(label, action, variant === 'primary' ? 'fill' : 'outline', attributes);
}

function byline(entry) {
  const current = page();
  if (entry.id === 'quick') {
    return `<h3>${current.title}</h3>
      <p class="meta">${current.author} · ${current.publication}</p>`;
  }
  return `<span class="pub-name">${current.publication}</span><h3>${current.title}</h3>
    <p class="meta">${current.author} · ${current.date}</p>`;
}

function notice(text, detail) {
  return `<div class="notice" role="status" tabindex="-1"><strong>${text}</strong>${detail}</div>`;
}

function outcome(entry) {
  if (entry.pending) {
    const text = entry.pending === 'text';
    return notice(text ? 'Cleaning article…' : 'Sending link…', text ? 'Checking full text and extracting article details.' : 'Adding this URL to your library.');
  }
  if (entry.result === 'text') {
    return notice('Ready to download', 'Full text and article details saved to EricFeed.');
  }
  if (entry.result === 'link') {
    return page().incomplete
      ? notice('Needs capture', 'Link saved. Sign in on the publisher’s tab, then open EricFeed again to save the full text.')
      : notice('Link saved', 'EricFeed will try to fetch the full text.');
  }
  if (entry.confirmPreview) {
    return `<div class="notice error" role="alert" tabindex="-1"><strong>Couldn’t save the full article</strong>
      This tab only shows a preview. Save the link for later, or cancel and sign in to capture the full article.
    </div>
    <div class="actions confirmation">
      ${saveButton(entry, 'Save link only', 'confirm-preview', 'primary')}
      ${saveButton(entry, 'Cancel', 'cancel-preview')}
    </div>`;
  }
  return '';
}

function metadata() {
  return `<details><summary>Article details</summary><dl>
    <dt>Title</dt><dd>${page().title}</dd><dt>Author</dt><dd>${page().author}</dd>
    <dt>Published</dt><dd>${page().date}</dd><dt>Publication</dt><dd>${page().publication}</dd>
    <dt>URL</dt><dd>${page().path}</dd>
  </dl></details>`;
}

function formatPicker(entry) {
  const name = `format-${entry.id}`;
  const options = [
    ['text', 'Full text', 'Send this tab’s HTML for cleaning'],
    ['link', 'Link', 'Let EricFeed fetch the URL'],
  ];
  return `<fieldset class="formats"><legend>Article format</legend>
    ${options.map(([value, label, description]) => `<label class="format-option">
        <input type="radio" name="${name}" value="${value}" ${entry.format === value ? 'checked' : ''}>
        <span><b>${label}</b><small>${description}</small></span>
      </label>`).join('')}
  </fieldset>`;
}

function articlePanel(entry) {
  const current = page();
  if (current.listing) {
    return `<p class="hint">Open an article to save it on its own.</p>
      ${saveButton(entry, 'Save Article', 'article', 'outline', 'disabled')}`;
  }

  const canSave = !entry.pending && !entry.confirmPreview && !entry.result;
  const canUpgrade = entry.result === 'link' && current.full;
  const method = entry.id === 'publication' ? `<details class="article-method">
    <summary>${preferred() === 'text' ? 'Full text from this tab' : 'Fetch from the link'}</summary>
    <p class="hint">${preferred() === 'text' ? 'Send this tab’s HTML for cleaning and metadata extraction.' : 'Send the URL so EricFeed can fetch the article.'}</p>
    ${preferred() === 'text' ? button('Send the link instead', 'alternate-link') : button('Save full text from this tab', 'alternate-text')}
  </details>` : '';

  return byline(entry) + outcome(entry)
    + (canSave ? `${current.full && entry.id === 'format' ? formatPicker(entry) : ''}
      ${current.full ? method : ''}<div class="actions">${saveButton(entry, 'Save Article', 'article', 'primary')}</div>` : '')
    + (canUpgrade ? `<div class="actions">${saveButton(entry, 'Save full text instead', 'alternate-text')}</div>` : '')
    + (entry.id === 'quick' ? '' : metadata());
}

function sourceList(source) {
  return `<details class="source-list"><summary>${source.entries.length} article links</summary>
    <ul>${source.entries.map(title => `<li>${title}</li>`).join('')}</ul>
  </details>`;
}

function sourcePicker(entry) {
  return `<fieldset class="formats"><legend>Which page should EricFeed use?</legend>
    ${publication().options.map((source, index) => `<label class="format-option">
      <input type="radio" name="source-${entry.id}" value="${index}" ${index === entry.sourceIndex ? 'checked' : ''}>
      <span><b>${source.label}${index === 0 ? ' · Suggested' : ''}</b><small>${source.title} · ${source.entries.length} links</small></span>
    </label>`).join('')}
  </fieldset>
  <div class="actions confirmation">
    ${saveButton(entry, 'Add article links', 'confirm-source', 'primary')}
    ${saveButton(entry, 'Cancel', 'cancel-source')}
  </div>`;
}

function publicationPanel(entry) {
  const source = publication().source;
  const saved = entry.savedPublications.get(page().publication);
  return `<div class="publication-save">
    ${entry.id === 'quick' && !page().listing ? '' : `<h3>${page().publication}</h3>`}
    ${saved ? notice('Publication saved', `${saved.title} · ${saved.entries.length} article links queued. Open any incomplete article while signed in to capture the full text.`)
      : entry.chooseSource
        ? `<p class="hint source-prompt" tabindex="-1">EricFeed couldn’t identify the latest issue. Use the publication home page or this listing.</p>${sourcePicker(entry)}`
        : `<p class="hint">${source ? `${source.label} · ${source.title}` : 'Suggested · Publication home page'}</p>
          ${entry.id === 'publication' && source ? sourceList(source) : ''}
          <div class="actions">${saveButton(entry, 'Save Publication', 'publication', page().listing ? 'primary' : 'outline')}</div>`}
  </div>`;
}

function popup(entry) {
  return `<section class="popup${entry.id === 'quick' ? ' app-theme' : ''}" data-style="${entry.id}" aria-label="${entry.title} popup">
    <div class="popup-header"><span class="popup-brand"><span class="wordmark-icon" aria-hidden="true"></span>EricFeed</span></div>
    ${page().listing ? publicationPanel(entry) : ''}
    <div class="popup-body">${articlePanel(entry)}</div>
    ${page().listing ? '' : publicationPanel(entry)}
  </section>`;
}

function card(entry) {
  const minimized = entry.visibility === 'minimized';
  const controls = minimized ? button('Restore', 'expand', 'quiet', `aria-label="Restore ${entry.title}"`)
    : button('Minimize', 'minimize', 'quiet', `aria-label="Minimize ${entry.title}"`);
  return `<article class="choice ${minimized ? 'is-minimized' : ''}" data-id="${entry.id}"
      aria-labelledby="choice-${entry.id}" ${entry.visibility === 'discarded' ? 'hidden' : ''}>
    <div class="choice-head">
      <h2 id="choice-${entry.id}">${entry.title}</h2>
      <div class="choice-tools">${controls}${button('Discard', 'discard', 'quiet', `aria-label="Discard ${entry.title}"`)}</div>
    </div>
    <p class="choice-desc">${entry.description}</p>
    ${minimized ? '<p class="hint">Minimized</p>' : popup(entry)}
  </article>`;
}

function updateArrows() {
  const scrollable = grid.classList.contains('carousel') && grid.scrollWidth > grid.clientWidth + 2;
  pagination.hidden = !scrollable;
  prev.disabled = grid.scrollLeft < 2;
  next.disabled = grid.scrollLeft + grid.clientWidth >= grid.scrollWidth - 2;
}

function updateLayout() {
  grid.classList.remove('carousel');
  const tall = entries.filter(entry => entry.visibility !== 'discarded').length > 1
    && grid.offsetHeight > window.innerHeight / 2;
  grid.classList.toggle('carousel', tall);
  updateArrows();
}

function draw() {
  grid.innerHTML = entries.map(card).join('');
  document.querySelector('#current-tab').textContent = `Current tab · ${page().path}`;
  document.querySelector('#active-count').textContent = `${entries.filter(entry => entry.visibility === 'active').length} shown`;
  for (const item of document.querySelectorAll('[data-scenario]')) {
    item.setAttribute('aria-pressed', String(item.dataset.scenario === scenario));
  }

  const discarded = entries.filter(entry => entry.visibility === 'discarded');
  restore.hidden = discarded.length === 0;
  restore.innerHTML = discarded.length
    ? '<span>Discarded designs</span>' + discarded.map(entry =>
      button(`Restore ${entry.title}`, 'restore', 'quiet', `data-id="${entry.id}"`)).join('')
    : '';
  updateLayout();
}

function redraw(entry, targetSelector) {
  const existing = grid.querySelector(`[data-id="${entry.id}"]`);
  const wasFocused = existing.contains(document.activeElement);
  const currentScroll = grid.scrollLeft;
  existing.outerHTML = card(entry);
  if (wasFocused && targetSelector) {
    const replacement = grid.querySelector(`[data-id="${entry.id}"]`);
    replacement.querySelector(targetSelector)?.focus({ preventScroll: true });
  }
  updateLayout();
  grid.scrollLeft = currentScroll;
  updateArrows();
}

function move(entry, action) {
  entry.visibility = action === 'discard' ? 'discarded' : action === 'minimize' ? 'minimized' : 'active';
  const currentScroll = grid.scrollLeft;
  draw();
  grid.scrollLeft = currentScroll;
  const target = action === 'discard' ? restore.querySelector(`[data-id="${entry.id}"]`)
    : grid.querySelector(`[data-id="${entry.id}"] .choice-tools button`);
  target?.focus();
}

function save(entry, format) {
  if (entry.pending || (format === 'text' && !page().full)) return;
  const request = Symbol();
  entry.request = request;
  entry.pending = format;
  redraw(entry, '.popup-body .notice');
  window.setTimeout(() => {
    if (entry.request !== request) return;
    entry.request = null;
    entry.pending = '';
    entry.result = format;
    redraw(entry, '.popup-body .notice');
  }, 650);
}

grid.addEventListener('click', event => {
  const control = event.target.closest('[data-action]');
  if (!control) return;
  const entry = entries.find(item => item.id === control.closest('.choice').dataset.id);
  const action = control.dataset.action;
  if (['expand', 'minimize', 'discard'].includes(action)) {
    move(entry, action);
  } else if (action === 'article') {
    if (page().incomplete) {
      entry.confirmPreview = true;
      redraw(entry, '.error');
    } else {
      save(entry, entry.format);
    }
  } else if (action === 'confirm-preview' || action === 'alternate-link' || action === 'alternate-text') {
    entry.confirmPreview = false;
    save(entry, action === 'alternate-text' ? 'text' : 'link');
  } else if (action === 'cancel-preview') {
    entry.confirmPreview = false;
    redraw(entry, '[data-action="article"]');
  } else if (action === 'publication' || action === 'confirm-source') {
    const source = action === 'publication' ? publication().source : publication().options[entry.sourceIndex];
    if (source) {
      entry.savedPublications.set(page().publication, source);
      entry.chooseSource = false;
      redraw(entry, '.publication-save .notice');
    } else {
      entry.chooseSource = true;
      entry.sourceIndex = 0;
      redraw(entry, '.source-prompt');
    }
  } else if (action === 'cancel-source') {
    entry.chooseSource = false;
    redraw(entry, '[data-action="publication"]');
  }
});

grid.addEventListener('change', event => {
  const input = event.target;
  const entry = entries.find(item => item.id === input.closest('.choice').dataset.id);
  if (input.name.startsWith('format-')) entry.format = input.value;
  else if (input.name.startsWith('source-')) entry.sourceIndex = Number(input.value);
});

restore.addEventListener('click', event => {
  const control = event.target.closest('[data-action="restore"]');
  if (control) move(entries.find(entry => entry.id === control.dataset.id), 'expand');
});

document.querySelector('.scenarios').addEventListener('click', event => {
  const control = event.target.closest('[data-scenario]');
  if (!control || scenario === control.dataset.scenario) return;
  scenario = control.dataset.scenario;
  for (const entry of entries) Object.assign(entry, sourceState());
  draw();
});

document.querySelector('#reset').addEventListener('click', () => {
  scenario = 'subscriber';
  for (const entry of entries) {
    Object.assign(entry, sourceState(), { visibility: 'active' });
    entry.savedPublications.clear();
  }
  draw();
  grid.scrollLeft = 0;
  updateArrows();
});

function scrollChoice(direction) {
  const distance = (grid.querySelector('.choice:not([hidden])')?.offsetWidth ?? 0)
    + Number.parseFloat(getComputedStyle(grid).columnGap);
  grid.scrollBy({
    left: direction * distance,
    behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth',
  });
}
prev.addEventListener('click', () => scrollChoice(-1));
next.addEventListener('click', () => scrollChoice(1));
grid.addEventListener('scroll', updateArrows, { passive: true });
window.addEventListener('resize', updateLayout);

draw();
document.fonts.ready.then(updateLayout);
