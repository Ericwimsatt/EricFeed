(() => {
  const { choiceFor, fontsFor, labelFor, numericScale, snap } = window.chooserSettings;

  function node(tag, properties = {}, ...children) {
    const element = Object.assign(document.createElement(tag), properties);
    element.append(...children);
    return element;
  }

  function createPopover(panel, { draftChanged, commit, dismissed }) {
    let anchor;
    const isOpen = () => panel.matches(':popover-open');

    function position() {
      if (!isOpen()) return;
      const box = anchor.getBoundingClientRect();
      const maxX = Math.max(8, document.documentElement.clientWidth - panel.offsetWidth - 8);
      const maxY = Math.max(8, window.innerHeight - panel.offsetHeight - 8);
      const below = box.bottom + 5;
      const above = box.top - panel.offsetHeight - 5;
      panel.style.left = Math.min(maxX, Math.max(8, box.right - panel.offsetWidth)) + 'px';
      panel.style.top = Math.min(maxY, Math.max(8, below > maxY && above >= 8 ? above : below)) + 'px';
    }

    window.addEventListener('resize', position);
    window.addEventListener('scroll', position, { passive: true });
    panel.addEventListener('toggle', event => {
      if (event.newState === 'closed' && !isOpen()) {
        anchor?.setAttribute('aria-expanded', 'false');
        anchor = undefined;
        dismissed();
      }
    });

    function open(group, target, params, color) {
      if (isOpen() && anchor === target) {
        panel.hidePopover();
        return;
      }
      anchor?.setAttribute('aria-expanded', 'false');
      anchor = target;
      target.setAttribute('aria-expanded', 'true');
      const current = choiceFor(group, params);
      const { edit } = group;
      const values = {};
      const heading = node('h2', { id: 'editor-title' }, color?.label ?? group.label);
      const done = node('button', { type: 'button', onclick: () => panel.hidePopover() }, 'Close');
      const body = node('div', { className: 'editor-body' });
      const save = node('button', { type: 'button', className: 'primary', hidden: true }, 'Save');
      save.setAttribute('aria-label', 'Save ' + group.label.toLowerCase());
      const actions = node('div', { className: 'editor-actions' }, save);
      panel.replaceChildren(node('div', { className: 'editor-header' }, heading, done), body, actions);

      function change() {
        const dirty = Object.entries(values).some(([key, value]) =>
          value !== (edit.type === 'palette' ? current.vars[key].toLowerCase() : current.vars[key])
        );
        save.hidden = !dirty;
        draftChanged(group, current, dirty ? { ...values } : null);
        position();
      }

      save.onclick = () => {
        panel.hidePopover();
        commit(group, current, { ...values });
      };

      if (edit.type === 'palette') {
        for (const { key } of edit.colors) values[key] = current.vars[key].toLowerCase();
        const { key, label } = color;
        const picker = node('input', { type: 'color', value: values[key] });
        const hex = node('input', { type: 'text', maxLength: 7, spellcheck: false, value: values[key] });
        picker.setAttribute('aria-label', label + ' color');
        hex.setAttribute('aria-label', label + ' hex');
        picker.oninput = () => {
          hex.value = values[key] = picker.value;
          change();
        };
        hex.oninput = () => {
          if (!/^#[0-9a-f]{6}$/i.test(hex.value)) return;
          picker.value = values[key] = hex.value.toLowerCase();
          change();
        };
        hex.onblur = () => { hex.value = values[key]; };
        body.append(picker, hex);
      } else if (edit.type === 'fonts') {
        for (const [role, key] of [['Heading', edit.heading], ['Body', edit.body]]) {
          values[key] = current.vars[key];
          const select = node('select');
          select.setAttribute('aria-label', role + ' font');
          for (const [value, name] of fontsFor(group)) select.add(new Option(name, value));
          select.value = values[key];
          select.onchange = () => {
            values[key] = select.value;
            change();
          };
          body.append(node('label', {}, role + ' font', select));
        }
      } else {
        const scale = numericScale(group, params);
        const discrete = Array.isArray(scale);
        const { min, max, step } = discrete
          ? { min: scale[0], max: scale.at(-1), step: 'any' } : scale;
        const key = edit.key;
        const value = snap(parseFloat(current.vars[key]), scale);
        const unit = edit.unit ?? '';
        values[key] = value + unit;
        const readout = node('p', { className: 'editor-value' }, labelFor(group, values));
        const range = node('input', {
          type: 'range', min: discrete ? 0 : min, max: discrete ? scale.length - 1 : max,
          step: discrete ? 1 : step, value: discrete ? scale.indexOf(value) : value,
        });
        const number = node('input', { type: 'number', min, max, step, value });
        range.setAttribute('aria-label', group.label + ' slider');
        number.setAttribute('aria-label', group.label + ' value');

        function setValue(next) {
          values[key] = next + unit;
          readout.textContent = labelFor(group, values);
          range.setAttribute('aria-valuetext', readout.textContent);
          change();
        }

        range.setAttribute('aria-valuetext', readout.textContent);
        range.oninput = () => {
          const next = discrete ? scale[range.valueAsNumber] : range.valueAsNumber;
          number.value = next;
          setValue(next);
        };
        number.oninput = () => {
          if (!Number.isFinite(number.valueAsNumber)) return;
          const next = snap(number.valueAsNumber, scale);
          range.value = discrete ? scale.indexOf(next) : next;
          setValue(next);
        };
        number.onblur = () => { number.value = parseFloat(values[key]); };
        number.onkeydown = event => {
          if (event.key === 'Enter' && !save.hidden && Number.isFinite(number.valueAsNumber)) save.click();
        };
        body.classList.add('editor-numeric');
        body.append(readout, range, number);
      }

      draftChanged(group, current, null);
      if (!isOpen()) panel.showPopover();
      position();
      body.querySelector('input, select')?.focus({ preventScroll: true });
    }

    return { open, close: () => { if (isOpen()) panel.hidePopover(); } };
  }

  window.createChooserEditor = createPopover;
})();
