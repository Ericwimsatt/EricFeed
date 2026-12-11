const icons = {
  book: '<path d="M12 6c-3-2.5-6-3-9-2v14c3-1 6-.5 9 2 3-2.5 6-3 9-2V4c-3-1-6-.5-9 2zm0 0v14"/>',
  home: '<path d="m3 10 9-7 9 7v10H3z"/><path d="M9 20v-6h6v6"/>',
  shelf: '<path d="M4 4h4v15H4zM10 4h4v15h-4zM16 5l3-.8 4 14-3 .8z"/>',
  shuffle: '<path d="M3 7h3c4 0 6 10 10 10h5m-4-4 4 4-4 4M3 17h3c1.2 0 2.4-1 3.4-2.4m5.2-5.2C15 8 15.8 7 17 7h4m-4-4 4 4-4 4"/>',
  chevron: '<path d="m9 5 7 7-7 7"/>',
  arrow: '<path d="M5 12h14m-5-5 5 5-5 5"/>',
};
const icon = name => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${icons[name]}</svg>`;
const formatDate = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
const inProgress = essays.filter(essay => essay.progress > 0 && essay.progress < 100).sort((a, b) => a.opened - b.opened);
const recent = [...essays].sort((a, b) => b.savedAt - a.savedAt);
const eligible = essays.filter(essay => essay.progress === 0 && essay.savedAt <= demoDate && essay.savedAt > demoDate - 7 * day);
const sampleCount = Math.min(2, eligible.length);
let picked = [];

function article(essay, context) {
  const source = publications[essay.source];
  const minutes = context === 'continue'
    ? Math.max(1, Math.ceil(essay.minutes * (1 - essay.progress / 100)))
    : essay.minutes;
  const date = new Date(essay.savedAt);
  return `<li class="story" data-essay="${essay.id}">
    <a class="story-link" href="${essay.url}" target="_blank" rel="noopener noreferrer">
      <div class="cover"><img src="assets/${essay.id}.jpg" alt="" width="480" height="300"></div>
      <div class="story-text">
        <p class="publication">${source.label}</p>
        <h3>${essay.title}</h3>
        <p class="metadata"><span class="byline">${essay.author}<span aria-hidden="true"> · </span></span><span>${minutes} min ${context === 'continue' ? 'left' : 'read'}</span></p>
        <p class="summary">${essay.summary}</p>
        ${context === 'continue' ? `
          <div class="progress"><progress value="${essay.progress}" max="100" aria-label="Reading progress">${essay.progress}%</progress><span>${essay.progress}%</span></div>
          <span class="resume">Resume reading ${icon('arrow')}</span>`
          : context === 'recent' ? `<time class="saved" datetime="${date.toISOString().slice(0, 10)}">Added ${formatDate.format(date)}</time>` : ''}
      </div>
    </a>
  </li>`;
}

document.querySelector('#homepage').innerHTML = `
<div id="top"></div>
<header class="masthead">
  <div class="masthead-inner">
    <a class="brand" href="#top">${icon('book')}<span>EricFeed</span></a>
    <nav aria-label="Homepage sections" class="navigation">
      <a href="#top" aria-current="page">${icon('home')}<span>Home</span></a>
      <a href="#recent">${icon('shelf')}<span>Recently added</span></a>
      <a href="#surprise">${icon('shuffle')}<span>Surprise me</span></a>
    </nav>
  </div>
</header>
<main class="page" id="main" tabindex="-1">
  <div class="page-title"><h1>Your library</h1></div>
  <div class="sections">
    ${collectionMarkup({
      id: 'continue', title: 'Continue reading', className: 'currently', listClass: 'story-list reading',
      items: inProgress.map(essay => article(essay, 'continue')).join(''),
    })}
    ${collectionMarkup({
      id: 'sources', title: 'Publications', className: 'sources', listClass: 'publication-list', hidden: true,
      items: Object.entries(publications).map(([id, source]) => `<li><button type="button" class="publication-button" data-source="${id}" aria-pressed="false">
        <span class="source-mark" aria-hidden="true">${source.initials}</span><span>${source.name}</span>
      </button></li>`).join(''),
    })}
    ${collectionMarkup({
      id: 'recent', title: 'Recently added', className: 'recent', listClass: 'story-list recent-list',
      actions: '<button class="app-button filter-reset" type="button" hidden>Clear filter</button>',
      status: '<p id="recent-status" class="sr-only" role="status"></p>',
    })}
    ${collectionMarkup({
      id: 'surprise', title: 'Surprise me', className: 'surprise', listClass: 'story-list surprise-list',
      note: 'Unread from the last 7 days',
      actions: `<button class="app-button shuffle" type="button">${icon('shuffle')} Shuffle</button>`,
      status: '<p id="shuffle-status" class="sr-only" role="status"></p>',
    })}
  </div>
</main>
<footer class="page-footer"><a href="#top">EricFeed</a><a href="#main">Back to top ↑</a></footer>`;

const recentList = document.querySelector('.recent-list');
const sourceButtons = [...document.querySelectorAll('.publication-button')];
const sourceSection = document.querySelector('.sources');
const resetFilter = document.querySelector('.filter-reset');
let filter = '';

function showRecent(source = '', announce = false) {
  filter = source;
  const items = recent.filter(essay => !filter || essay.source === filter);
  recentList.innerHTML = items.map(essay => article(essay, 'recent')).join('');
  resetFilter.hidden = !filter;
  for (const button of sourceButtons) {
    button.setAttribute('aria-pressed', String(button.dataset.source === filter));
  }
  if (announce) {
    document.querySelector('#recent-status').textContent = `${items.length} essays${filter ? ' from ' + publications[filter].name : ''}.`;
  }
}

for (const button of sourceButtons) {
  button.addEventListener('click', () => {
    const fromExpanded = sourceSection.hasAttribute('data-expanded');
    collections.close({ restoreFocus: false });
    showRecent(button.dataset.source === filter ? '' : button.dataset.source, true);
    if (fromExpanded) document.querySelector('#recent-title').focus();
  });
}
resetFilter.addEventListener('click', () => {
  const activeSource = sourceButtons.find(button => button.dataset.source === filter);
  showRecent('', true);
  activeSource?.focus();
});

const shuffleButton = document.querySelector('.shuffle');
const surpriseList = document.querySelector('.surprise-list');
function shuffle(announce = false, random = Math.random) {
  // Draw without replacement and move at least one new essay into the visible sample.
  const pool = [...eligible];
  for (let index = pool.length - 1; index > 0; index--) {
    const draw = Math.floor(random() * (index + 1));
    [pool[index], pool[draw]] = [pool[draw], pool[index]];
  }
  if (pool.length > sampleCount && pool.slice(0, sampleCount).every(essay => picked.includes(essay))) {
    [pool[0], pool[sampleCount]] = [pool[sampleCount], pool[0]];
  }
  picked = pool.slice(0, sampleCount);
  surpriseList.innerHTML = picked.map(essay => article(essay, 'surprise')).join('');
  shuffleButton.disabled = eligible.length <= sampleCount;
  if (!picked.length) {
    surpriseList.innerHTML = '<li class="empty">You’re caught up on essays added this week.</li>';
  }
  if (announce) {
    document.querySelector('#shuffle-status').textContent = 'New picks: ' + picked.map(essay => essay.title).join(', ');
  }
}
shuffleButton.addEventListener('click', () => shuffle(true));

function syncLayout() {
  const layout = document.documentElement.dataset.layout;
  const isExplore = layout === 'explore';
  const isShelves = layout === 'shelves';
  const sourceType = document.documentElement.dataset.collectionSources;
  sourceSection.hidden = !isExplore && !isShelves && sourceType === 'preset';
  const titles = { explore: 'Explore', shelves: 'Explore', 'library-index': 'Library index' };
  document.querySelector('h1').textContent = titles[layout] ?? 'Your library';
  document.querySelector(".navigation a:first-child span").textContent = isExplore ? "Explore" : "Home";
  if (sourceSection.hidden && sourceSection.hasAttribute('data-expanded')) collections.close({ restoreFocus: false });
  if (sourceSection.hidden && filter) showRecent();
}
new MutationObserver(syncLayout).observe(document.documentElement, { attributes: true, attributeFilter: ['data-layout', 'data-collection-sources'] });
syncLayout();
showRecent();
// The chooser gives every comparison preview the same randomly chosen starting sample.
const seed = new URLSearchParams(location.search).get('seed');
if (seed !== null && /^\d+$/.test(seed)) {
  let state = Number(seed) >>> 0;
  shuffle(false, () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 0x100000000;
  });
} else {
  shuffle();
}

const collections = connectCollections(document.querySelector('#main'));
for (const link of document.querySelectorAll('a[href^="#"]')) {
  link.addEventListener('click', event => {
    if (link.closest('.masthead')) collections.close({ restoreFocus: false });
    if (!location.hash.includes('=')) return;
    const target = document.getElementById(link.hash.slice(1));
    if (!target) return;
    event.preventDefault();
    (target.querySelector('h2') ?? target).focus({ preventScroll: true });
    target.scrollIntoView();
  });
}
