function collectionMarkup({ id, title, className, listClass, items = '', note = '', actions = '', status = '', hidden = false }) {
  return `<section id="${id}" class="section collection ${className}" aria-labelledby="${id}-title"${hidden ? ' hidden' : ''}>
    <button class="collection-back" type="button" hidden>${icon('arrow')} Back to homepage</button>
    <div class="section-header">
      <div><h2 id="${id}-title" tabindex="-1">${title}</h2>${note ? `<p class="section-note">${note}</p>` : ''}</div>
      <div class="collection-actions">
        ${actions}
        <span class="carousel-buttons" hidden>
          <button class="collection-button carousel-previous" type="button" aria-label="Scroll ${title} left">${icon('chevron')}</button>
          <button class="collection-button carousel-next" type="button" aria-label="Scroll ${title} right">${icon('chevron')}</button>
        </span>
        <button class="collection-button collection-expand" aria-label="Expand ${title}" aria-expanded="false" aria-controls="${id}-items" type="button" hidden>${icon('arrow')}</button>
      </div>
    </div>
    <ul class="${listClass}" id="${id}-items">${items}</ul>
    ${status}
  </section>`;
}

function connectCollections(page) {
  const root = document.documentElement;
  let opened;
  const collections = [...page.querySelectorAll('.collection')].map(section => {
    const list = section.querySelector('ul');
    return {
      section, list, legacyClass: list.className,
      title: section.querySelector('h2'),
      expand: section.querySelector('.collection-expand'),
      back: section.querySelector('.collection-back'),
      controls: section.querySelector('.carousel-buttons'),
      previous: section.querySelector('.carousel-previous'),
      next: section.querySelector('.carousel-next'),
    };
  });

  function refresh(collection) {
    const { section, list, legacyClass, expand, back, controls, previous, next } = collection;
    const option = root.getAttribute('data-collection-' + section.id) || 'preset';
    const layout = root.dataset.layout;
    const defaultType = window.homepagePresets[layout].settings['collection-' + section.id] ?? 'preset';
    const configured = option === 'preset' ? defaultType : option;
    const expanded = opened === collection;
    const useExpandedGrid = expanded && (layout === 'shelves' || configured !== 'covers');
    const type = useExpandedGrid ? 'grid' : configured;
    if (section.dataset.type !== type) {
      section.dataset.type = type;
      list.className = type === 'preset' ? legacyClass : 'collection-items';
      list.scrollLeft = 0;
    }
    section.toggleAttribute('data-expanded', expanded);
    const items = [...list.children].filter(item => !item.classList.contains('empty'));
    const columns = Number(getComputedStyle(list).getPropertyValue('--collection-columns')) || 1;
    const rows = type === 'grid' ? 2 : 1;
    for (const [index, item] of items.entries()) {
      item.hidden = !expanded && (type === 'grid' || type === 'covers') && index >= columns * rows;
    }
    const max = list.scrollWidth - list.clientWidth;
    const scrollable = type === 'carousel' && max > 1;
    controls.hidden = !scrollable;
    previous.setAttribute('aria-disabled', String(list.scrollLeft < 2));
    next.setAttribute('aria-disabled', String(list.scrollLeft >= max - 2));
    expand.hidden = expanded || type === 'preset' || !items.length;
    expand.setAttribute('aria-expanded', String(expanded));
    back.hidden = !expanded;
  }

  function sync() {
    for (const collection of collections) refresh(collection);
  }

  function close({ restoreFocus = true } = {}) {
    if (!opened) return;
    const collection = opened;
    opened = undefined;
    page.removeAttribute('data-open-collection');
    sync();
    if (restoreFocus) collection.expand.focus();
  }

  for (const collection of collections) {
    const { section, list, expand, back, title, previous, next } = collection;
    expand.addEventListener('click', () => {
      opened = collection;
      page.setAttribute('data-open-collection', section.id);
      sync();
      title.focus();
      window.scrollTo(0, 0);
    });
    back.addEventListener('click', () => close());
    const scroll = direction => event => {
      if (event.currentTarget.getAttribute('aria-disabled') === 'true') return;
      const step = Math.max(list.firstElementChild?.getBoundingClientRect().width || 0, list.clientWidth * .75);
      const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
      list.scrollBy({ left: step * direction, behavior: reduced ? 'auto' : 'smooth' });
    };
    previous.addEventListener('click', scroll(-1));
    next.addEventListener('click', scroll(1));
    list.addEventListener('scroll', () => refresh(collection), { passive: true });
    new ResizeObserver(() => refresh(collection)).observe(list);
    new MutationObserver(() => refresh(collection)).observe(list, { childList: true });
  }
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && opened) close();
  });
  new MutationObserver(sync).observe(root, {
    attributes: true,
    attributeFilter: collections.map(({ section }) => 'data-collection-' + section.id),
  });
  sync();
  return { close };
}
