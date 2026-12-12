(() => {
  const { groups } = window.chooserConfig;
  const { choiceFor } = window.chooserSettings;
  const root = document.documentElement;
  const variables = new Set(groups.flatMap(group =>
    group.options.flatMap(option => Object.keys(option.vars ?? {}))
  ));
  const origin = location.protocol === 'file:' ? 'null' : location.origin;

  function apply(params) {
    for (const variable of variables) root.style.removeProperty(variable);
    for (const group of groups) {
      const option = choiceFor(group, params);
      root.setAttribute('data-' + group.id, option.id);
      for (const [key, value] of Object.entries(option.vars ?? {})) {
        root.style.setProperty(key, value);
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
    apply(new URLSearchParams(location.hash.slice(1)));
  }

  window.addEventListener('hashchange', applyLink);
  applyLink();
})();
