(() => {
  const { groups } = window.chooserConfig;
  const { choiceFor } = window.chooserSettings;
  const root = document.documentElement;
  const variables = new Set(groups.flatMap(group =>
    group.options.flatMap(option => Object.keys(option.vars ?? {}))
  ));
  const origin = location.protocol === 'file:' ? 'null' : location.origin;

  function apply(selection) {
    const params = new URLSearchParams(window.homepagePresets[root.dataset.preset].settings);
    for (const [key, value] of selection) params.set(key, value);
    for (const variable of variables) root.style.removeProperty(variable);
    for (const group of groups) {
      const option = choiceFor(group, params);
      root.setAttribute('data-' + group.id, option.id);
      for (const [key, value] of Object.entries(option.vars ?? {})) {
        root.style.setProperty(key, value);
      }
      if (group.edit?.type === 'fonts') {
        const heading = group.edit.heading;
        const headingPreset = group.options.find(preset => preset.vars[heading] === option.vars[heading]);
        root.style.setProperty('--heading-weight', headingPreset?.headingWeight ?? '');
      }
    }
  }

  window.addEventListener('message', event => {
    if (window.parent === window || event.source !== window.parent || event.origin !== origin) return;
    if (event.data?.type === 'design-chooser:selection' && typeof event.data.selection === 'string') {
      apply(new URLSearchParams(event.data.selection));
    }
  });

  function applyLink() {
    // Section anchors should leave URL-configured chooser options in place.
    if (!location.hash || location.hash.includes('=')) {
      apply(new URLSearchParams(location.hash.slice(1)));
    }
  }

  window.addEventListener('hashchange', applyLink);
  apply(new URLSearchParams(location.hash.slice(1)));
})();
