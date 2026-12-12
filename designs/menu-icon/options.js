window.chooserConfig = {
  title: 'EricFeed menu icon chooser',
  preview: 'preview.html',
  groups: [{
    id: 'menu-icon',
    label: 'Menu icon',
    default: 'classic',
    options: [
      { id: 'classic', label: 'Classic hamburger', note: 'Three equal bars' },
      { id: 'list', label: 'Bulleted list', note: 'Three rows with bullets' },
      { id: 'labeled', label: 'Labeled hamburger', note: 'Icon with a visible Menu label' },
      { id: 'panel', label: 'Navigation panel', note: 'Menu rows inside a panel outline' },
      { id: 'dropdown', label: 'Dropdown hamburger', note: 'Three bars with a down chevron' },
    ],
  }],
};

window.makeMenuMark = function (variant) {
  const mark = document.createElement('span');
  mark.className = 'menu-mark';
  mark.dataset.mark = variant;
  mark.setAttribute('aria-hidden', 'true');

  const glyph = document.createElement('span');
  glyph.className = 'menu-glyph';
  for (let row = 0; row < 3; row++) glyph.append(document.createElement('i'));
  mark.append(glyph);

  if (variant === 'dropdown' || variant === 'labeled') {
    const detail = document.createElement('span');
    detail.className = variant === 'dropdown' ? 'menu-caret' : 'menu-word';
    if (variant === 'labeled') detail.textContent = 'Menu';
    mark.append(detail);
  }
  return mark;
};
