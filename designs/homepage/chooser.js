(() => {
  const config = window.chooserConfig;
  const { choiceFor, customKey, labelFor, setChoice } = window.chooserSettings;
  const byId = id => document.getElementById(id);
  const device = byId('device');
  const view = byId('view');
  const views = config.views ?? [];
  const controls = byId('controls');
  const toggle = byId('toggle-controls');
  const workspace = controls.parentElement;
  const status = byId('status');
  const shelf = byId('previews');
  const cards = new Set();
  const sampleSeed = Math.floor(Math.random() * 0x100000000);
  const layoutGroup = config.groups.find(group => group.id === 'layout');
  const defaults = new URLSearchParams(window.homepagePresets[layoutGroup.default].settings);
  const fields = new Map();
  const saved = new Map();
  const storeKey = 'design-chooser-presets:' + location.pathname;
  const fieldsRoot = byId('fields');
  const colorLabels = byId('color-labels');
  let draftSelection;
  let selection;
  let nextPin = 1;

  document.title = config.title;
  byId('title').textContent = config.title;
  if (matchMedia('(max-width: 760px)').matches) device.value = '390';
  for (const { id, label } of views) view.add(new Option(label, id));
  view.hidden = views.length < 2;
  colorLabels.parentElement.hidden = !config.groups.some(group => group.edit?.type === 'palette');
  colorLabels.onchange = () => { fieldsRoot.dataset.colorLabels = String(colorLabels.checked); };

  const optionValue = option => option.custom
    ? JSON.stringify({ id: option.id, ...option.custom }) : option.id;

  function readSaved() {
    try {
      for (const [id, options] of Object.entries(JSON.parse(localStorage.getItem(storeKey) || '{}'))) {
        if (!Array.isArray(options)) continue;
        const choices = saved.get(id) ?? new Map();
        for (const option of options) choices.set(optionValue(option), option);
        saved.set(id, choices);
      }
    } catch {}
  }

  function persist(group, option) {
    readSaved();
    const choices = saved.get(group.id) ?? new Map();
    choices.set(optionValue(option), { id: option.id, custom: option.custom });
    saved.set(group.id, choices);
    try {
      localStorage.setItem(storeKey, JSON.stringify(Object.fromEntries(
        [...saved].map(([id, options]) => [id, [...options.values()]])
      )));
      return true;
    } catch {
      return false;
    }
  }

  function showControls(visible) {
    if (!visible) editor.close();
    controls.hidden = !visible;
    toggle.setAttribute('aria-expanded', String(visible));
    toggle.title = visible ? 'Hide design controls' : 'Show design controls';
    workspace.dataset.controls = visible ? 'open' : 'closed';
  }

  toggle.addEventListener('click', () => showControls(controls.hidden));

  function chosenOptions(settings) {
    return config.groups.map(group => choiceFor(group, settings));
  }

  function normalize(settings) {
    const layout = choiceFor(layoutGroup, settings).id;
    const resolved = new URLSearchParams(window.homepagePresets[layout].settings);
    for (const [key, value] of settings) resolved.set(key, value);
    const normalized = new URLSearchParams();
    for (const group of config.groups) setChoice(normalized, group, choiceFor(group, resolved));
    return normalized;
  }

  function editButton(group, label, color) {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = label;
    button.setAttribute('aria-label', 'Edit ' + (color?.label ?? group.label).toLowerCase());
    button.setAttribute('aria-controls', 'option-editor');
    button.setAttribute('aria-expanded', 'false');
    button.addEventListener('click', () => editor.open(group, button, selection, color));
    return button;
  }

  function buildField(group, parent) {
    const field = document.createElement('div');
    field.className = 'field';
    const label = document.createElement('label');
    const select = document.createElement('select');
    select.id = 'option-' + group.id;
    select.name = group.id;
    label.htmlFor = select.id;
    label.textContent = group.fieldLabel ?? group.label;
    select.setAttribute('aria-label', group.label);
    const actions = document.createElement('div');
    actions.className = 'field-actions';
    actions.append(select);
    const swatches = document.createElement('div');
    swatches.className = 'swatches';
    const samples = new Map();
    if (group.edit?.type === 'palette') {
      for (const color of group.edit.colors) {
        const button = editButton(group, color.label, color);
        button.className = 'swatch-edit';
        const chip = document.createElement('span');
        chip.className = 'swatch';
        const caption = document.createElement('span');
        caption.className = 'swatch-label';
        caption.textContent = color.label;
        button.replaceChildren(chip, caption);
        swatches.append(button);
        samples.set(color.key, chip);
      }
      actions.append(swatches);
    } else {
      if (group.edit) actions.append(editButton(group, group.edit.type === 'fonts' ? 'Edit font pair' : 'Edit'));
      swatches.setAttribute('aria-hidden', 'true');
      actions.append(swatches);
    }
    field.append(label, actions);
    parent.append(field);
    fields.set(group.id, { select, swatches, samples, choices: new Map() });

    select.addEventListener('change', () => {
      const next = new URLSearchParams(selection);
      setChoice(next, group, fields.get(group.id).choices.get(select.value));
      updateSelection(next);
    });
  }

  function buildFields() {
    const sections = new Map();
    for (const group of config.groups) {
      if (!group.section) {
        buildField(group, fieldsRoot);
        continue;
      }
      if (!sections.has(group.section)) {
        const section = document.createElement('section');
        section.className = 'field-section';
        const title = document.createElement('h3');
        title.textContent = group.section;
        const grid = document.createElement('div');
        grid.className = 'field-grid';
        section.append(title, grid);
        fieldsRoot.append(section);
        sections.set(group.section, grid);
      }
      buildField(group, sections.get(group.section));
    }
  }

  function paintSwatches(group, option) {
    const { swatches, samples } = fields.get(group.id);
    if (group.edit?.type === 'palette') {
      for (const [key, chip] of samples) chip.style.backgroundColor = option.vars[key];
      return;
    }
    swatches.replaceChildren();
    for (const color of option.swatches ?? []) {
      const sample = document.createElement('span');
      sample.className = 'swatch';
      sample.style.backgroundColor = color;
      swatches.append(sample);
    }
    swatches.hidden = !swatches.childElementCount;
  }

  function paintFields(options) {
    for (const [index, group] of config.groups.entries()) {
      const option = options[index];
      const field = fields.get(group.id);
      const choices = new Map();
      for (const candidate of [...group.options, ...(saved.get(group.id)?.values() ?? [])]) {
        const params = setChoice(new URLSearchParams(selection), group, candidate);
        const resolved = choiceFor(group, params);
        if (optionValue(resolved) === optionValue(candidate)) choices.set(optionValue(resolved), resolved);
      }
      choices.set(optionValue(option), option);
      field.choices = choices;
      field.select.replaceChildren(...[...choices].map(([value, item]) => new Option(item.label, value)));
      field.select.value = optionValue(option);
      paintSwatches(group, option);
    }
  }

  function previewDraft(group, option, values) {
    if (!values) {
      restorePreview();
      return;
    }
    draftSelection = normalize(setChoice(new URLSearchParams(selection), group, {
      ...option, custom: { label: option.label, values },
    }));
    paintSwatches(group, choiceFor(group, draftSelection));
    paintCard(live, draftSelection);
  }

  function restorePreview() {
    if (!draftSelection) return;
    draftSelection = undefined;
    config.groups.forEach(group => paintSwatches(group, choiceFor(group, selection)));
    paintCard(live, selection);
  }

  function savePreset(group, base, values) {
    const palette = group.edit.type === 'palette';
    const existing = [...fields.get(group.id).choices.values()];
    const matching = !palette && existing.find(choice =>
      Object.entries(values).every(([key, value]) => group.edit.type === 'number'
        ? parseFloat(choice.vars[key]) === parseFloat(value) : choice.vars[key] === value)
    );
    if (matching) {
      updateSelection(setChoice(new URLSearchParams(selection), group, matching));
      status.textContent = 'Selected ' + matching.label;
      fields.get(group.id).select.focus();
      return;
    }
    let label;
    if (palette) {
      const root = base.label.replace(/\(\d+\)$/, '');
      const names = new Set(existing.map(choice => choice.label));
      let version = 2;
      while (names.has(root + '(' + version + ')')) version++;
      label = root + '(' + version + ')';
    } else {
      label = labelFor(group, values);
    }
    const newChoice = { id: base.id, custom: { label, values } };
    const stored = persist(group, newChoice);
    updateSelection(setChoice(new URLSearchParams(selection), group, newChoice));
    status.textContent = stored ? 'Saved ' + label : 'Saved for this session: ' + label;
    fields.get(group.id).select.focus();
  }

  function resize(card) {
    const width = Number(device.value);
    const height = width === 390 ? 720 : 820;
    const scale = Math.min(card.area.clientWidth / width, 1);
    card.viewport.style.width = width * scale + 'px';
    card.viewport.style.height = height * scale + 'px';
    card.frame.style.width = width + 'px';
    card.frame.style.height = height + 'px';
    card.frame.style.transform = 'scale(' + scale + ')';
  }

  function renderCount() {
    const pinned = cards.size - 1;
    byId('count').textContent = pinned ? '1 live · ' + pinned + ' pinned' : '1 live preview';
  }

  function createCard(title, pinned = false) {
    const element = byId('preview-card').content.firstElementChild.cloneNode(true);
    const card = {
      element,
      area: element.querySelector('.preview-area'),
      viewport: element.querySelector('.viewport'),
      frame: element.querySelector('iframe'),
      open: element.querySelector('a'),
      summary: element.querySelector('.summary'),
    };
    element.querySelector('h2').textContent = title;
    card.frame.title = title;
    card.open.setAttribute('aria-label', 'Open ' + title.toLowerCase() + ' in a new tab');
    card.frame.addEventListener('load', () => sendSelection(card));
    if (pinned) {
      const remove = element.querySelector('button');
      remove.hidden = false;
      remove.setAttribute('aria-label', 'Remove ' + title.toLowerCase());
      remove.addEventListener('click', () => {
        card.observer.disconnect();
        cards.delete(card);
        element.remove();
        renderCount();
        byId('pin').focus();
      });
    }
    cards.add(card);
    shelf.append(element);
    card.observer = new ResizeObserver(() => resize(card));
    card.observer.observe(card.area);
    resize(card);
    renderCount();
    return card;
  }

  function sendSelection(card) {
    if (!card.url) return;
    const target = card.url.protocol === 'file:' ? '*' : card.url.origin;
    card.frame.contentWindow.postMessage({
      type: 'design-chooser:selection',
      selection: card.settings.toString(),
    }, target);
  }

  function paintCard(card, settings) {
    const options = chosenOptions(settings);
    const target = views.find(item => item.id === view.value);
    const src = target?.src ?? options.find(option => option.src)?.src ?? config.preview;
    const url = new URL(src, location.href);
    url.searchParams.set("seed", sampleSeed);
    for (const [key, value] of Object.entries(target?.params ?? {})) {
      url.searchParams.set(key, value);
    }
    const source = url.href.split('#')[0];
    url.hash = settings.toString();
    card.settings = settings;
    card.url = url;
    card.open.href = url.href;
    const preset = window.homepagePresets[settings.get('layout')];
    card.summary.textContent = options.flatMap((option, index) => {
      const group = config.groups[index];
      if (index < 2 || (group.section === 'Appearance' && option.id !== group.default)) return option.label;
      const presetValue = preset.settings[group.id] ?? group.default;
      if (group.section === 'Collection types' && option.id !== presetValue) return group.label + ' — ' + option.label;
      return [];
    }).join(' · ');
    if (card.source === source) {
      sendSelection(card);
    } else {
      card.source = source;
      card.frame.src = url.href;
    }
  }

  function updateSelection(settings) {
    editor.close();
    draftSelection = undefined;
    selection = normalize(settings);
    for (const button of byId('presets').children) {
      const preset = window.homepagePresets[button.dataset.preset];
      button.setAttribute('aria-pressed', config.groups.every(group => {
        const value = preset.settings[group.id] ?? group.default;
        return selection.get(group.id) === value && !selection.has('edit.' + group.id);
      }));
    }
    paintFields(chosenOptions(selection));
    paintCard(live, selection);
    byId('copy-fallback').hidden = true;
    status.textContent = '';
    history.replaceState(null, '', '#' + selection.toString());
  }

  async function copySelection() {
    const text = chosenOptions(selection)
      .map((option, index) => {
        const group = config.groups[index];
        const colors = group.edit?.type === 'palette' && option.custom
          ? ' (' + group.edit.colors.map(({ key, label }) => label + ' ' + option.vars[key]).join(', ') + ')' : '';
        return group.label + ': ' + option.label + colors;
      })
      .join('\n');
    const fallback = byId('copy-fallback');
    try {
      await navigator.clipboard.writeText(text);
      fallback.hidden = true;
      status.textContent = 'Selection copied';
    } catch {
      const field = fallback.querySelector('textarea');
      field.value = text;
      fallback.hidden = false;
      field.focus();
      field.select();
      if (document.execCommand('copy')) {
        fallback.hidden = true;
        byId('copy').focus();
        status.textContent = 'Selection copied';
      }
    }
  }

  const editor = window.createChooserEditor(byId('option-editor'), {
    draftChanged: previewDraft, commit: savePreset, dismissed: restorePreview,
  });
  readSaved();
  for (const [id, preset] of Object.entries(window.homepagePresets)) {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = preset.title;
    button.dataset.preset = id;
    button.addEventListener('click', () => updateSelection(new URLSearchParams(preset.settings)));
    byId('presets').append(button);
  }
  buildFields();
  const live = createCard('Live preview');
  updateSelection(new URLSearchParams(location.hash.slice(1)));
  window.addEventListener('hashchange', () =>
    updateSelection(new URLSearchParams(location.hash.slice(1)))
  );
  device.addEventListener('change', () => cards.forEach(resize));
  view.addEventListener('change', () => cards.forEach(card => paintCard(card, card.settings)));
  byId('reset').addEventListener('click', () => updateSelection(defaults));
  byId('copy').addEventListener('click', copySelection);
  byId('pin').addEventListener('click', () => {
    const card = createCard('Pinned ' + nextPin++, true);
    paintCard(card, selection);
  });
})();
