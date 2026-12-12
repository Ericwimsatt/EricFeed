(() => {
  const { groups, fontWeights = {} } = window.chooserConfig;
  const fontGroup = groups.find(group => group.edit?.type === 'fonts');
  const weights = {
    100: 'Thin', 200: 'Extra Light', 300: 'Light', 400: 'Regular', 500: 'Medium',
    600: 'Semibold', 700: 'Bold', 800: 'Extra Bold', 900: 'Black',
  };
  const customKey = group => 'edit.' + group.id;
  const preset = (group, params) => group.options.find(option => option.id === params.get(group.id))
    ?? group.options.find(option => option.id === group.default);

  function readCustom(group, params) {
    try {
      return JSON.parse(params.get(customKey(group)));
    } catch {
      return null;
    }
  }

  function fontsFor(group) {
    return [...new Map(group.options.flatMap(option => [group.edit.heading, group.edit.body]
      .map(key => [option.vars[key], option.vars[key]?.split(',')[0].trim().replace(/^['"]|['"]$/g, '')])
      .filter(([value]) => value))).entries()];
  }

  function numericScale(group, params) {
    const { min, max, step = 1, fontRole, values } = group.edit;
    let scale = values ?? { min, max, step };
    if (fontRole && fontGroup) {
      const font = choiceFor(fontGroup, params).vars[fontGroup.edit[fontRole]];
      scale = fontWeights[font] ?? scale;
    }
    return scale;
  }

  function snap(value, scale) {
    if (Array.isArray(scale)) {
      return scale.reduce((closest, option) =>
        Math.abs(option - value) <= Math.abs(closest - value) ? option : closest
      );
    }
    const bounded = Math.min(scale.max, Math.max(scale.min, value));
    return Number((scale.min + Math.round((bounded - scale.min) / scale.step) * scale.step).toFixed(6));
  }

  function editedVars(group, values, params) {
    const edit = group.edit;
    if (!values || typeof values !== 'object') return null;
    if (edit.type === 'palette') {
      const pairs = edit.colors.map(({ key }) => [key, values[key]]);
      return pairs.every(([, value]) => typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value))
        ? Object.fromEntries(pairs.map(([key, value]) => [key, value.toLowerCase()])) : null;
    }
    if (edit.type === 'fonts') {
      const fonts = new Map(fontsFor(group));
      return [edit.heading, edit.body].every(key => fonts.has(values[key]))
        ? { [edit.heading]: values[edit.heading], [edit.body]: values[edit.body] } : null;
    }
    const unit = edit.unit ?? '';
    const raw = values[edit.key];
    if (typeof raw !== 'string' || !raw.endsWith(unit)) return null;
    const number = raw.slice(0, raw.length - unit.length);
    if (!/^-?\d+(\.\d+)?$/.test(number) || !Number.isFinite(Number(number))) return null;
    return { [edit.key]: snap(Number(number), numericScale(group, params)) + unit };
  }

  function choiceFor(group, params) {
    const base = preset(group, params);
    const custom = group.edit && readCustom(group, params);
    const overrides = custom && typeof custom.label === 'string' && custom.label.length <= 120
      ? editedVars(group, custom.values, params) : null;
    const values = overrides ?? (group.edit?.type === 'number' && group.edit.fontRole
      ? editedVars(group, base.vars, params) : null);
    if (!values || (!overrides && Object.entries(values).every(([key, value]) => base.vars[key] === value))) {
      return base;
    }
    const name = group.edit.type === 'palette' ? custom.label : labelFor(group, values);
    return { ...base, label: name, vars: { ...base.vars, ...values }, custom: { label: name, values } };
  }

  function labelFor(group, vars) {
    const edit = group.edit;
    if (edit.type === 'fonts') {
      const labels = new Map(fontsFor(group));
      return labels.get(vars[edit.heading]) + ' / ' + labels.get(vars[edit.body]);
    }
    const value = parseFloat(vars[edit.key]);
    if (edit.fontRole) return weights[value] ? weights[value] + ' (' + value + ')' : String(value);
    if (edit.unit) return value + ' ' + edit.unit;
    return edit.decimals === undefined ? String(value) : value.toFixed(edit.decimals);
  }

  function setChoice(params, group, choice) {
    params.set(group.id, choice.id);
    if (choice.custom) params.set(customKey(group), JSON.stringify(choice.custom));
    else params.delete(customKey(group));
    return params;
  }

  window.chooserSettings = { choiceFor, customKey, fontsFor, labelFor, numericScale, setChoice, snap };
})();
